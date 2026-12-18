import type {
  FieldDef,
  JoinedTableColumn,
  JoinedTableColumnInfo,
  JoinedTableDef,
  JoinedTableInput,
  JoinedTableResult,
  JoinedTableRow,
  JoinedTableSource,
  ObjectDef,
} from '@titoforce/shared';
import { type Db, jsonText, parseJson, type SqlParam } from '../db/database.ts';
import type { MetadataService } from '../platform/metadata.ts';
import { canSeeField, objectPermission, type Principal } from '../platform/principal.ts';
import { fieldExpr, filterSql } from '../platform/query-builder.ts';
import type { RecordService } from '../platform/records.ts';
import { badRequest, clamp, conflict, forbidden, newId, notFound, nowIso } from '../util.ts';

export const JOINED_TABLE_API_NAME_RE = /^[a-z][a-z0-9_]{0,39}$/;
/** No underscores, so a column key `<alias>_<field>` always splits back into its source and field. */
export const JOINED_TABLE_ALIAS_RE = /^[a-z][a-z0-9]{0,19}$/;
export const MAX_JOINED_SOURCES = 6;
export const MAX_JOINED_COLUMNS = 50;

/** The record columns every object has, usable as joined-table columns. */
const SYSTEM_COLUMNS = ['name', 'owner_id', 'created_by', 'updated_by', 'created_at', 'updated_at'] as const;
const SUB_COLUMNS = ['id', 'name', 'owner_id', 'created_by', 'updated_by', 'created_at', 'updated_at', 'data'] as const;

interface JoinedTableRowDb {
  id: string;
  api_name: string;
  definition: unknown;
  created_at: string;
  updated_at: string;
}

export interface JoinedTableRunOptions {
  page?: number;
  pageSize?: number;
  sort?: { column: string; dir: 'asc' | 'desc' } | null;
}

/** Field definition of a joined-table column: a real field, or a synthesized one for the record's system columns. */
export function joinedColumnField(def: ObjectDef, field: string): FieldDef | undefined {
  switch (field) {
    case 'name':
      return { apiName: 'name', label: def.fields.find((f) => f.apiName === def.nameField)?.label ?? 'Name', type: 'text' };
    case 'owner_id':
      return { apiName: 'owner_id', label: 'Owner', type: 'user' };
    case 'created_by':
      return { apiName: 'created_by', label: 'Created By', type: 'user' };
    case 'updated_by':
      return { apiName: 'updated_by', label: 'Last Modified By', type: 'user' };
    case 'created_at':
      return { apiName: 'created_at', label: 'Created Date', type: 'datetime' };
    case 'updated_at':
      return { apiName: 'updated_at', label: 'Last Modified', type: 'datetime' };
    default:
      return def.fields.find((f) => f.apiName === field);
  }
}

/** Default heading of a column: the field label, prefixed with the object's unless it already names it (e.g. "Account Name"). */
export const joinedColumnLabel = (def: ObjectDef, field: FieldDef): string => (field.label.toLowerCase().startsWith(def.label.toLowerCase()) ? field.label : `${def.label} ${field.label}`);

export const joinedColumnKey = (c: Pick<JoinedTableColumn, 'source' | 'field'>): string => `${c.source}_${c.field}`;

/**
 * Joined tables: saved definitions that join several objects through their lookup fields into one denormalized table.
 * Every source is read with the requesting user's object, record (sharing) and field access, exactly as list views are.
 */
export class JoinedTableService {
  private db: Db;
  private metadata: MetadataService;
  private records: RecordService;
  /** Called after a joined table is created, changed or deleted (the GraphQL schema is rebuilt). */
  onChange: (() => void) | null = null;

  constructor(db: Db, metadata: MetadataService, records: RecordService) {
    this.db = db;
    this.metadata = metadata;
    this.records = records;
  }

  private toDef(r: JoinedTableRowDb): JoinedTableDef {
    return { ...parseJson<JoinedTableInput>(r.definition, {} as JoinedTableInput), id: r.id, apiName: r.api_name, createdAt: r.created_at, updatedAt: r.updated_at };
  }

  async list(): Promise<JoinedTableDef[]> {
    const rows = await this.db.all<JoinedTableRowDb>('SELECT * FROM joined_tables ORDER BY created_at, id');
    return rows.map((r) => this.toDef(r));
  }

  /** Whether the principal can read every object the table joins (the table is hidden from them otherwise). */
  canRead(principal: Principal, table: Pick<JoinedTableDef, 'sources'>): boolean {
    return table.sources.every((s) => !!this.metadata.get(s.object) && objectPermission(principal, s.object).read !== 'none');
  }

  async get(idOrApiName: string): Promise<JoinedTableDef> {
    const row = await this.db.get<JoinedTableRowDb>('SELECT * FROM joined_tables WHERE id = ? OR api_name = ?', [idOrApiName, idOrApiName]);
    if (!row) throw notFound('Joined table not found');
    return this.toDef(row);
  }

  validate(input: JoinedTableInput): JoinedTableInput {
    if (!input || typeof input !== 'object') throw badRequest('Invalid joined table');
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name) throw badRequest('Joined table name is required');
    if (!JOINED_TABLE_API_NAME_RE.test(input.apiName ?? '')) {
      throw badRequest('API name must start with a letter and use only lowercase letters, digits and underscores (max 40)');
    }
    const sources = Array.isArray(input.sources) ? input.sources : [];
    if (!sources.length) throw badRequest('Add at least one object');
    if (sources.length > MAX_JOINED_SOURCES) throw badRequest(`A joined table can join at most ${MAX_JOINED_SOURCES} objects`);
    const defs = new Map<string, ObjectDef>();
    const cleanSources: JoinedTableSource[] = sources.map((s, i) => {
      if (!JOINED_TABLE_ALIAS_RE.test(s?.alias ?? '')) throw badRequest(`Alias "${s?.alias ?? ''}" must start with a letter and use only lowercase letters and digits (max 20)`);
      if (defs.has(s.alias)) throw badRequest(`Alias "${s.alias}" is used twice`);
      const def = this.metadata.get(s.object);
      if (!def) throw badRequest(`Unknown object "${s.object}"`);
      let join: JoinedTableSource['join'] = null;
      if (i === 0) {
        if (s.join) throw badRequest('The first object is the base of the table and does not join another one');
      } else {
        if (!s.join) throw badRequest(`Choose how ${def.label} joins the table`);
        const fromDef = defs.get(s.join.from);
        if (!fromDef) throw badRequest(`${def.label} must join an object listed before it`);
        if (s.join.direction !== 'parent' && s.join.direction !== 'child') throw badRequest('Join direction must be parent or child');
        const [holder, target] = s.join.direction === 'parent' ? [fromDef, def] : [def, fromDef];
        const field = holder.fields.find((f) => f.apiName === s.join!.field);
        if (!field || field.type !== 'lookup') throw badRequest(`"${s.join.field}" is not a lookup field on ${holder.label}`);
        if (field.referenceTo !== target.apiName && field.referenceTo !== '*') throw badRequest(`${holder.label} ${field.label} does not point at ${target.label}`);
        join = { from: s.join.from, field: field.apiName, direction: s.join.direction, required: !!s.join.required };
      }
      const filters = s.filters?.rules?.length ? s.filters : null;
      // Compiling the filters checks their fields and operators.
      if (filters) filterSql(this.records.ctx(null, def), filters);
      defs.set(s.alias, def);
      return { alias: s.alias, object: def.apiName, join, filters };
    });
    const columns = Array.isArray(input.columns) ? input.columns : [];
    if (!columns.length) throw badRequest('Add at least one column');
    if (columns.length > MAX_JOINED_COLUMNS) throw badRequest(`A joined table can have at most ${MAX_JOINED_COLUMNS} columns`);
    const keys = new Set<string>();
    const cleanColumns: JoinedTableColumn[] = columns.map((c) => {
      const def = defs.get(c?.source);
      if (!def) throw badRequest(`Column source "${c?.source ?? ''}" is not one of the table's aliases`);
      if (!joinedColumnField(def, c.field) || c.field === 'id') throw badRequest(`Unknown field "${c.field}" on ${def.label}`);
      const key = joinedColumnKey(c);
      if (keys.has(key)) throw badRequest(`Column ${key} is listed twice`);
      keys.add(key);
      const label = typeof c.label === 'string' ? c.label.trim().slice(0, 120) : '';
      return label ? { source: c.source, field: c.field, label } : { source: c.source, field: c.field };
    });
    let sort: JoinedTableInput['sort'] = null;
    if (input.sort?.column) {
      if (!keys.has(input.sort.column)) throw badRequest(`Sort column ${input.sort.column} is not a column of the table`);
      sort = { column: input.sort.column, dir: input.sort.dir === 'desc' ? 'desc' : 'asc' };
    }
    return {
      apiName: input.apiName,
      name: name.slice(0, 120),
      description: typeof input.description === 'string' ? input.description.slice(0, 1000) : '',
      sources: cleanSources,
      columns: cleanColumns,
      sort,
    };
  }

  private async assertApiNameFree(apiName: string, exceptId: string | null): Promise<void> {
    const row = await this.db.get<{ id: string }>('SELECT id FROM joined_tables WHERE api_name = ?', [apiName]);
    if (row && row.id !== exceptId) throw conflict(`A joined table named ${apiName} already exists`);
  }

  async create(input: JoinedTableInput, createdBy: string | null): Promise<JoinedTableDef> {
    const t = this.validate(input);
    await this.assertApiNameFree(t.apiName, null);
    const id = newId('jtb');
    const now = nowIso();
    const { apiName, ...definition } = t;
    await this.db.run('INSERT INTO joined_tables (id, api_name, definition, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [
      id,
      apiName,
      JSON.stringify(definition),
      createdBy,
      now,
      now,
    ]);
    this.onChange?.();
    return this.get(id);
  }

  async update(id: string, input: Partial<JoinedTableInput>): Promise<JoinedTableDef> {
    const { id: currentId, createdAt: _c, updatedAt: _u, ...current } = await this.get(id);
    const t = this.validate({ ...current, ...input });
    await this.assertApiNameFree(t.apiName, currentId);
    const { apiName, ...definition } = t;
    await this.db.run('UPDATE joined_tables SET api_name = ?, definition = ?, updated_at = ? WHERE id = ?', [apiName, JSON.stringify(definition), nowIso(), currentId]);
    this.onChange?.();
    return this.get(currentId);
  }

  async delete(id: string): Promise<void> {
    const t = await this.get(id);
    await this.db.run('DELETE FROM joined_tables WHERE id = ?', [t.id]);
    this.onChange?.();
  }

  /**
   * Runs a joined table for a user. Each source is a subquery of the records the user can read (with the source's
   * filters), so sharing applies to every object; joins only follow lookup fields the user can see, and columns of
   * fields hidden from the user are left out.
   */
  async run(principal: Principal, table: JoinedTableDef, opts: JoinedTableRunOptions = {}): Promise<JoinedTableResult> {
    const defs: ObjectDef[] = table.sources.map((s) => {
      const def = this.metadata.get(s.object);
      if (!def) throw badRequest(`The object ${s.object} of joined table ${table.name} no longer exists`);
      return def;
    });
    const aliasIndex = new Map(table.sources.map((s, i) => [s.alias, i]));
    const params: SqlParam[] = [];
    let from = '';
    for (const [i, s] of table.sources.entries()) {
      const def = defs[i]!;
      const where = await this.records.buildWhere(principal, def, s.filters ?? null);
      const sub = `(SELECT ${SUB_COLUMNS.map((c) => `records.${c}`).join(', ')} FROM records WHERE ${where.sql}) t${i}`;
      params.push(...where.params);
      if (i === 0 || !s.join) {
        from = sub;
        continue;
      }
      const j = aliasIndex.get(s.join.from);
      if (j === undefined || j >= i) throw badRequest(`Joined table ${table.name} has an invalid join`);
      const fromDef = defs[j]!;
      const holder = s.join.direction === 'parent' ? fromDef : def;
      const field = holder.fields.find((f) => f.apiName === s.join!.field);
      if (!field) throw badRequest(`The field ${s.join.field} of joined table ${table.name} no longer exists`);
      if (!canSeeField(principal, holder.apiName, field)) throw forbidden(`You do not have access to ${field.label}`);
      const on =
        s.join.direction === 'parent' ? `t${i}.id = ${jsonText(this.db, field.apiName, `t${j}.data`)}` : `${jsonText(this.db, field.apiName, `t${i}.data`)} = t${j}.id`;
      from += ` ${s.join.required ? 'INNER' : 'LEFT'} JOIN ${sub} ON ${on}`;
    }

    const columns: (JoinedTableColumnInfo & { index: number })[] = [];
    for (const c of table.columns) {
      const index = aliasIndex.get(c.source);
      if (index === undefined) continue;
      const def = defs[index]!;
      const field = joinedColumnField(def, c.field);
      // Columns of deleted fields disappear, as do fields hidden from the user.
      if (!field || !canSeeField(principal, def.apiName, field)) continue;
      columns.push({ key: joinedColumnKey(c), label: c.label || joinedColumnLabel(def, field), source: c.source, object: def.apiName, field, index });
    }

    const pageSize = clamp(Math.floor(opts.pageSize ?? 50), 1, 500);
    const page = Math.max(1, Math.floor(opts.page ?? 1));
    const order: string[] = [];
    const sort = opts.sort === undefined ? table.sort : opts.sort;
    const sortColumn = sort ? columns.find((c) => c.key === sort.column) : undefined;
    if (sort && !sortColumn && !table.columns.some((c) => joinedColumnKey(c) === sort.column)) throw badRequest(`Unknown sort column ${sort.column}`);
    if (sort && sortColumn) {
      const fe = fieldExpr(this.db, defs[sortColumn.index]!, sortColumn.field.apiName, `t${sortColumn.index}`);
      order.push(`${fe.kind === 'text' ? `LOWER(${fe.expr})` : fe.expr} ${sort.dir === 'desc' ? 'DESC' : 'ASC'} NULLS LAST`);
    }
    order.push(...table.sources.map((_, i) => `t${i}.id ASC NULLS LAST`));

    const total = await this.db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM ${from}`, params);
    const select = table.sources.flatMap((_, i) => SUB_COLUMNS.map((c) => `t${i}.${c} AS t${i}_${c}`)).join(', ');
    const raw = await this.db.all<Record<string, unknown>>(`SELECT ${select} FROM ${from} ORDER BY ${order.join(', ')} LIMIT ? OFFSET ?`, [
      ...params,
      pageSize,
      (page - 1) * pageSize,
    ]);

    const refIds: string[] = [];
    const rows: JoinedTableRow[] = raw.map((r) => {
      const ids: Record<string, string | null> = {};
      const data = table.sources.map((s, i) => {
        ids[s.alias] = (r[`t${i}_id`] as string | null) ?? null;
        return parseJson<Record<string, unknown>>(r[`t${i}_data`], {});
      });
      const values: Record<string, unknown> = {};
      for (const c of columns) {
        const system = (SYSTEM_COLUMNS as readonly string[]).includes(c.field.apiName);
        const v = ids[c.source] === null ? null : system ? r[`t${c.index}_${c.field.apiName}`] : data[c.index]![c.field.apiName];
        values[c.key] = v ?? null;
        if ((c.field.type === 'lookup' || c.field.type === 'user') && typeof v === 'string') refIds.push(v);
      }
      return { ids, values };
    });
    return {
      table,
      columns: columns.map(({ index: _i, ...c }) => c),
      rows,
      total: Number(total?.c ?? 0),
      page,
      pageSize,
      refs: await this.records.resolveIds(principal, refIds),
    };
  }
}
