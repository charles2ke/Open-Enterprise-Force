import type { CrmRecord, FieldDef, FilterGroup, JoinedTableDef, JoinedTableResult, ObjectDef } from '@titoforce/shared';
import {
  type DocumentNode,
  type ExecutionResult,
  execute,
  type FragmentDefinitionNode,
  GraphQLBoolean,
  GraphQLEnumType,
  GraphQLError,
  type GraphQLFieldConfig,
  type GraphQLFieldConfigMap,
  GraphQLFloat,
  GraphQLID,
  GraphQLInputObjectType,
  GraphQLInt,
  GraphQLInterfaceType,
  GraphQLList,
  GraphQLNonNull,
  GraphQLObjectType,
  type GraphQLOutputType,
  GraphQLSchema,
  GraphQLString,
  Kind,
  parse,
  type SelectionSetNode,
  validate,
} from 'graphql';
import { joinedColumnField, joinedColumnKey, type JoinedTableService } from '../analytics/joined-tables.ts';
import type { Db } from '../db/database.ts';
import { AppError, chunk, clamp, placeholders } from '../util.ts';
import type { MetadataService } from './metadata.ts';
import { canSeeField, objectPermission, type Principal } from './principal.ts';
import { rowToRecord, type RecordService } from './records.ts';

/** Most records one request may load, across all lists, lookups and tables. */
export const GRAPHQL_RECORD_BUDGET = 5000;
/** Most database queries one request may run (each list or child relation is one). */
export const GRAPHQL_QUERY_BUDGET = 200;
export const GRAPHQL_MAX_DEPTH = 10;
export const GRAPHQL_MAX_PAGE_SIZE = 200;

const RECORD_COLUMNS = 'records.id, records.object_api_name, records.name, records.owner_id, records.data, records.created_at, records.updated_at, records.created_by, records.updated_by';
const REF_RE = /^[a-z0-9_]{1,64}$/;

export interface GraphqlRequest {
  query: string;
  variables?: Record<string, unknown> | null;
  operationName?: string | null;
}

export interface GraphqlResponse {
  /** 400 when the query cannot be parsed or is invalid; 200 otherwise (field errors are reported in `errors`). */
  status: number;
  body: ExecutionResult;
}

interface Context {
  principal: Principal;
  loaded: number;
  queries: number;
  records: Loader<CrmRecord>;
  users: Loader<{ id: string; name: string }>;
}

/** Collects the ids asked for during one tick of execution and loads them with one query (avoids N+1 lookups). */
class Loader<T> {
  private pending = new Map<string, { resolve: (v: T | null) => void; reject: (e: unknown) => void }[]>();
  private cache = new Map<string, Promise<T | null>>();
  private scheduled = false;
  private fetch: (ids: string[]) => Promise<Map<string, T>>;
  constructor(fetch: (ids: string[]) => Promise<Map<string, T>>) {
    this.fetch = fetch;
  }

  load(id: string): Promise<T | null> {
    const cached = this.cache.get(id);
    if (cached) return cached;
    const p = new Promise<T | null>((resolve, reject) => {
      const waiters = this.pending.get(id) ?? [];
      waiters.push({ resolve, reject });
      this.pending.set(id, waiters);
    });
    this.cache.set(id, p);
    if (!this.scheduled) {
      this.scheduled = true;
      void Promise.resolve().then(() => process.nextTick(() => void this.flush()));
    }
    return p;
  }

  private async flush(): Promise<void> {
    const batch = this.pending;
    this.pending = new Map();
    this.scheduled = false;
    try {
      const found = await this.fetch([...batch.keys()]);
      for (const [id, waiters] of batch) for (const w of waiters) w.resolve(found.get(id) ?? null);
    } catch (e) {
      for (const waiters of batch.values()) for (const w of waiters) w.reject(e);
    }
  }
}

const pascal = (s: string): string =>
  s
    .split('_')
    .filter(Boolean)
    .map((p) => p[0]!.toUpperCase() + p.slice(1))
    .join('');

function floatOf(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

const stringOf = (v: unknown): string | null => (v === null || v === undefined ? null : typeof v === 'string' ? v : typeof v === 'object' ? JSON.stringify(v) : String(v));

/** GraphQL scalar for a field's value, and how to coerce the stored value to it. */
function scalarOf(f: FieldDef): { type: GraphQLOutputType; coerce: (v: unknown) => unknown } {
  const t = f.type === 'formula' ? (f.formulaType ?? 'text') : f.type;
  switch (t) {
    case 'number':
    case 'currency':
    case 'percent':
    case 'rollup':
      return { type: GraphQLFloat, coerce: floatOf };
    case 'checkbox':
      return { type: GraphQLBoolean, coerce: (v) => (v === null || v === undefined ? null : v === true || v === 'true' || v === 1) };
    case 'multipicklist':
      return { type: new GraphQLList(new GraphQLNonNull(GraphQLString)), coerce: (v) => (Array.isArray(v) ? v.map(String) : v ? [String(v)] : []) };
    default:
      return { type: GraphQLString, coerce: stringOf };
  }
}

/** Longest chain of nested selections in the operation, not counting introspection (which has a fixed shape). */
function maxDepth(
  selections: SelectionSetNode | undefined,
  fragments: Map<string, FragmentDefinitionNode>,
  fragmentDepths: Map<string, number>,
): number {
  let max = 0;
  for (const s of selections?.selections ?? []) {
    if (s.kind === Kind.FIELD) {
      if (s.name.value === '__schema' || s.name.value === '__type') continue;
      max = Math.max(max, s.selectionSet ? 1 + maxDepth(s.selectionSet, fragments, fragmentDepths) : 1);
    } else if (s.kind === Kind.INLINE_FRAGMENT) {
      max = Math.max(max, maxDepth(s.selectionSet, fragments, fragmentDepths));
    } else {
      const f = fragments.get(s.name.value);
      if (f) {
        let depth = fragmentDepths.get(f.name.value);
        if (depth === undefined) {
          depth = maxDepth(f.selectionSet, fragments, fragmentDepths);
          fragmentDepths.set(f.name.value, depth);
        }
        max = Math.max(max, depth);
      }
    }
  }
  return max;
}

function depthOf(doc: DocumentNode): number {
  const fragments = new Map<string, FragmentDefinitionNode>();
  for (const d of doc.definitions) if (d.kind === Kind.FRAGMENT_DEFINITION) fragments.set(d.name.value, d);
  const fragmentDepths = new Map<string, number>();
  let max = 0;
  for (const d of doc.definitions) if (d.kind === Kind.OPERATION_DEFINITION) max = Math.max(max, maxDepth(d.selectionSet, fragments, fragmentDepths));
  return max;
}

const budgetError = (what: string) => new AppError(400, 'query_too_large', `The query ${what}; ask for fewer records or use smaller pages`);

function reserveRecords(ctx: Context, n: number): (loaded: number) => void {
  if (ctx.loaded + n > GRAPHQL_RECORD_BUDGET) throw budgetError(`loads more than ${GRAPHQL_RECORD_BUDGET} records`);
  ctx.loaded += n;
  return (loaded) => { ctx.loaded -= n - loaded; };
}

function countQuery(ctx: Context): void {
  ctx.queries += 1;
  if (ctx.queries > GRAPHQL_QUERY_BUDGET) throw budgetError(`runs more than ${GRAPHQL_QUERY_BUDGET} lists`);
}

/**
 * A read-only GraphQL API generated from the metadata: one type per object (lookups and child relations become edges
 * of the graph) and one per joined table. Schemas are built per set of permissions, so users only see the objects
 * and fields they can read, and every resolver reads with the user's record access.
 */
export class GraphqlService {
  private cache = new Map<string, GraphQLSchema>();

  private db: Db;
  private metadata: MetadataService;
  private records: RecordService;
  private joinedTables: JoinedTableService;

  constructor(db: Db, metadata: MetadataService, records: RecordService, joinedTables: JoinedTableService) {
    this.db = db;
    this.metadata = metadata;
    this.records = records;
    this.joinedTables = joinedTables;
  }

  /** Drops the cached schemas (metadata or joined tables changed). */
  invalidate(): void {
    this.cache.clear();
  }

  async schemaFor(principal: Principal): Promise<GraphQLSchema> {
    const key = JSON.stringify(principal.permissions ?? null);
    const cached = this.cache.get(key);
    if (cached) return cached;
    const schema = this.build(principal, await this.joinedTables.list());
    if (this.cache.size >= 50) this.cache.clear();
    this.cache.set(key, schema);
    return schema;
  }

  async execute(principal: Principal, req: GraphqlRequest): Promise<GraphqlResponse> {
    let document: DocumentNode;
    try {
      document = parse(req.query, { maxTokens: 5000 });
    } catch (e) {
      return { status: 400, body: { errors: [e instanceof GraphQLError ? e : new GraphQLError('Invalid query')] } };
    }
    const schema = await this.schemaFor(principal);
    const errors = validate(schema, document);
    if (errors.length) return { status: 400, body: { errors } };
    if (depthOf(document) > GRAPHQL_MAX_DEPTH) {
      return { status: 400, body: { errors: [new GraphQLError(`The query is nested more than ${GRAPHQL_MAX_DEPTH} levels deep`)] } };
    }
    const context: Context = {
      principal,
      loaded: 0,
      queries: 0,
      records: new Loader((ids) => this.loadRecords(context, ids)),
      users: new Loader((ids) => this.loadUsers(ids)),
    };
    const result = (await execute({ schema, document, variableValues: req.variables ?? undefined, operationName: req.operationName ?? undefined, contextValue: context })) as ExecutionResult;
    if (!result.errors?.length) return { status: 200, body: result };
    // Only the platform's own errors (access, validation) are shown; anything else could leak internals.
    const masked = result.errors.map((e) => {
      const original = e.originalError;
      if (!original || original instanceof GraphQLError) return e;
      if (original instanceof AppError) return new GraphQLError(original.message, { nodes: e.nodes, path: e.path, extensions: { code: original.code } });
      console.error('GraphQL resolver error:', original);
      return new GraphQLError('Internal error', { nodes: e.nodes, path: e.path, extensions: { code: 'internal' } });
    });
    return { status: 200, body: { ...result, errors: masked } };
  }

  /** Loads records by id (any object), keeping only those the user can read, with hidden fields removed. */
  private async loadRecords(ctx: Context, ids: string[]): Promise<Map<string, CrmRecord>> {
    const out = new Map<string, CrmRecord>();
    const valid = ids.filter((id) => REF_RE.test(id));
    const release = reserveRecords(ctx, valid.length);
    try {
      for (const part of chunk(valid, 300)) {
        const objects = await this.db.all<{ id: string; object_api_name: string }>(`SELECT id, object_api_name FROM records WHERE id IN (${placeholders(part.length)})`, part);
        for (const object of new Set(objects.map((r) => r.object_api_name))) {
          const def = this.metadata.get(object);
          if (!def || objectPermission(ctx.principal, object).read === 'none') continue;
          const of = objects.filter((r) => r.object_api_name === object).map((r) => r.id);
          const where = await this.records.buildWhere(ctx.principal, def);
          const rows = await this.db.all<Parameters<typeof rowToRecord>[0]>(
            `SELECT ${RECORD_COLUMNS} FROM records WHERE ${where.sql} AND records.id IN (${placeholders(of.length)})`,
            [...where.params, ...of],
          );
          for (const r of rows) out.set(r.id, this.records.redact(ctx.principal, rowToRecord(r)));
        }
      }
      return out;
    } finally {
      release(out.size);
    }
  }

  private async loadUsers(ids: string[]): Promise<Map<string, { id: string; name: string }>> {
    const out = new Map<string, { id: string; name: string }>();
    for (const part of chunk(ids.filter((id) => REF_RE.test(id)), 300)) {
      for (const u of await this.db.all<{ id: string; name: string }>(`SELECT id, name FROM users WHERE id IN (${placeholders(part.length)})`, part)) out.set(u.id, u);
    }
    return out;
  }

  private build(principal: Principal, tables: JoinedTableDef[]): GraphQLSchema {
    const readable = this.metadata.list().filter((d) => objectPermission(principal, d.apiName).read !== 'none');
    const visible = (def: ObjectDef) => def.fields.filter((f) => canSeeField(principal, def.apiName, f));
    const typeNames = new Set([
      'Query',
      'AnyRecord',
      'User',
      'Ref',
      'FilterInput',
      'FilterRuleInput',
      'FilterOp',
      'FilterMatch',
      'SortInput',
      'TableSortInput',
      'SortDir',
      'TableColumn',
      'TableRowId',
      'String',
      'Int',
      'Float',
      'Boolean',
      'ID',
    ]);
    const allocType = (wanted: string): string => {
      let name = /^[A-Z]/.test(wanted) ? wanted : `T${wanted}`;
      while (typeNames.has(name) || name.startsWith('__')) name += '_';
      typeNames.add(name);
      return name;
    };

    const sortDir = new GraphQLEnumType({ name: 'SortDir', values: { asc: {}, desc: {} } });
    const filterOp = new GraphQLEnumType({
      name: 'FilterOp',
      values: Object.fromEntries(['eq', 'neq', 'contains', 'not_contains', 'starts_with', 'gt', 'gte', 'lt', 'lte', 'in', 'not_in', 'is_empty', 'is_not_empty'].map((v) => [v, {}])),
    });
    const filterInput = new GraphQLInputObjectType({
      name: 'FilterInput',
      description: 'Conditions on the records, like list view filters. `value` is compared as text, number, date or checkbox depending on the field.',
      fields: {
        match: { type: new GraphQLEnumType({ name: 'FilterMatch', values: { all: {}, any: {} } }), defaultValue: 'all' },
        rules: {
          type: new GraphQLNonNull(
            new GraphQLList(
              new GraphQLNonNull(
                new GraphQLInputObjectType({
                  name: 'FilterRuleInput',
                  fields: {
                    field: { type: new GraphQLNonNull(GraphQLString) },
                    op: { type: new GraphQLNonNull(filterOp) },
                    value: { type: GraphQLString, description: 'A date literal such as THIS_MONTH, or CURRENT_USER, also works.' },
                    values: { type: new GraphQLList(new GraphQLNonNull(GraphQLString)), description: 'For `in` and `not_in`.' },
                  },
                }),
              ),
            ),
          ),
        },
      },
    });
    const sortInput = new GraphQLInputObjectType({
      name: 'SortInput',
      fields: { field: { type: new GraphQLNonNull(GraphQLString) }, dir: { type: sortDir, defaultValue: 'asc' } },
    });
    const toFilter = (f: unknown): FilterGroup | null => {
      const g = f as { match?: 'all' | 'any'; rules?: { field: string; op: FilterGroup['rules'][number]['op']; value?: string | null; values?: string[] | null }[] } | null;
      if (!g?.rules?.length) return null;
      if (g.rules.length > 20) throw new AppError(400, 'bad_request', 'A filter can have at most 20 rules');
      return { match: g.match ?? 'all', rules: g.rules.map((r) => ({ field: r.field, op: r.op, value: r.values ?? r.value ?? undefined })) };
    };
    const listArgs = {
      filter: { type: filterInput },
      q: { type: GraphQLString, description: 'Free-text search, as in the search box.' },
      sort: { type: sortInput },
      page: { type: GraphQLInt, defaultValue: 1 },
      pageSize: { type: GraphQLInt, defaultValue: 50, description: `At most ${GRAPHQL_MAX_PAGE_SIZE}.` },
    };
    type ListArgs = { filter?: unknown; q?: string | null; sort?: { field: string; dir: 'asc' | 'desc' } | null; page?: number; pageSize?: number };
    const runList = async (ctx: Context, object: string, args: ListArgs, extra: FilterGroup | null = null) => {
      countQuery(ctx);
      const pageSize = clamp(args.pageSize ?? 50, 1, GRAPHQL_MAX_PAGE_SIZE);
      const release = reserveRecords(ctx, pageSize);
      let loaded = 0;
      try {
        const res = await this.records.query(ctx.principal, object, {
          filters: extra,
          andFilters: [toFilter(args.filter)].filter((g): g is FilterGroup => !!g),
          q: args.q ?? undefined,
          sort: args.sort ?? undefined,
          page: Math.max(1, args.page ?? 1),
          pageSize,
        });
        loaded = res.records.length;
        return res;
      } finally {
        release(loaded);
      }
    };

    const userType = new GraphQLObjectType({ name: 'User', fields: { id: { type: new GraphQLNonNull(GraphQLID) }, name: { type: GraphQLString } } });
    const userField = (get: (r: CrmRecord) => string | null | undefined, description?: string): GraphQLFieldConfig<CrmRecord, Context> => ({
      type: userType,
      description,
      resolve: (r, _a, ctx) => {
        const id = get(r);
        return typeof id === 'string' && id ? ctx.users.load(id) : null;
      },
    });
    const anyRecord: GraphQLInterfaceType = new GraphQLInterfaceType({
      name: 'AnyRecord',
      description: 'Any record (the target of polymorphic lookups).',
      fields: { id: { type: new GraphQLNonNull(GraphQLID) }, name: { type: GraphQLString }, object: { type: new GraphQLNonNull(GraphQLString) } },
      resolveType: (r: CrmRecord) => objectTypes.get(r.object)?.name,
    });

    const objectTypes = new Map<string, GraphQLObjectType>();
    const listTypes = new Map<string, GraphQLObjectType>();
    const names = new Map(readable.map((d) => [d.apiName, allocType(pascal(d.apiName))]));
    for (const def of readable) {
      const typeName = names.get(def.apiName)!;
      const type: GraphQLObjectType = new GraphQLObjectType<CrmRecord, Context>({
        name: typeName,
        description: def.description || def.label,
        interfaces: [anyRecord],
        fields: () => {
          const fields: GraphQLFieldConfigMap<CrmRecord, Context> = Object.assign(Object.create(null), {
            id: { type: new GraphQLNonNull(GraphQLID) },
            name: { type: GraphQLString },
            object: { type: new GraphQLNonNull(GraphQLString) },
            owner_id: { type: GraphQLID, resolve: (r) => r.ownerId },
            created_by: userField((r) => r.createdBy, 'User who created the record.'),
            updated_by: userField((r) => r.updatedBy, 'User who last changed the record.'),
            created_at: { type: GraphQLString, resolve: (r) => r.createdAt },
            updated_at: { type: GraphQLString, resolve: (r) => r.updatedAt },
          } satisfies GraphQLFieldConfigMap<CrmRecord, Context>);
          const add = (name: string, config: GraphQLFieldConfig<CrmRecord, Context>) => {
            if (!(name in fields) && !name.startsWith('__')) fields[name] = config;
          };
          const declared = new Set(def.fields.map((f) => f.apiName));
          if (!declared.has('owner')) add('owner', userField((r) => r.ownerId, 'Owner of the record.'));
          for (const f of visible(def)) {
            const get = (r: CrmRecord) => r.fields[f.apiName];
            if (f.type === 'lookup') {
              const target = f.referenceTo && f.referenceTo !== '*' ? objectTypes.get(f.referenceTo) : undefined;
              add(f.apiName, {
                type: target ?? anyRecord,
                description: f.helpText || f.label,
                resolve: async (r, _a, ctx) => {
                  const id = get(r);
                  if (typeof id !== 'string' || !id) return null;
                  const rec = await ctx.records.load(id);
                  return rec && (!target || rec.object === f.referenceTo) && objectTypes.has(rec.object) ? rec : null;
                },
              });
              if (!declared.has(`${f.apiName}_id`)) add(`${f.apiName}_id`, { type: GraphQLID, description: `Id of ${f.label}.`, resolve: (r) => stringOf(get(r)) });
            } else if (f.type === 'user') {
              add(f.apiName, userField((r) => stringOf(get(r)), f.helpText || f.label));
            } else {
              const s = scalarOf(f);
              add(f.apiName, { type: s.type, description: f.helpText || f.label, resolve: (r) => s.coerce(get(r)) });
            }
          }
          // Child relations: the records of other objects whose lookup points at this record.
          for (const child of readable) {
            for (const f of visible(child)) {
              if (f.type !== 'lookup' || f.referenceTo !== def.apiName) continue;
              const name = `${child.apiName}_by_${f.apiName}`;
              if (declared.has(name)) continue;
              add(name, {
                type: new GraphQLNonNull(listTypes.get(child.apiName)!),
                description: `${child.pluralLabel} whose ${f.label} is this record.`,
                args: listArgs,
                resolve: (r, args: ListArgs, ctx) => runList(ctx, child.apiName, args, { match: 'all', rules: [{ field: f.apiName, op: 'eq', value: r.id }] }),
              });
            }
          }
          return fields;
        },
      });
      objectTypes.set(def.apiName, type);
      listTypes.set(
        def.apiName,
        new GraphQLObjectType({
          name: allocType(`${typeName}List`),
          description: `A page of ${def.pluralLabel}.`,
          fields: {
            total: { type: new GraphQLNonNull(GraphQLInt) },
            page: { type: new GraphQLNonNull(GraphQLInt) },
            pageSize: { type: new GraphQLNonNull(GraphQLInt) },
            records: { type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(type))) },
          },
        }),
      );
    }

    const readableTables = tables.filter((table) => this.joinedTables.canRead(principal, table));
    const wantedRoots = new Set([
      ...readableTables.map((t) => `table_${t.apiName}`),
      ...readable.flatMap((d) => [d.apiName, `${d.apiName}_list`]),
    ]);
    const usedRoots = new Set<string>();
    const rootName = (wanted: string): string => {
      let name = wanted;
      while (usedRoots.has(name) || (name !== wanted && wantedRoots.has(name))) name += '_';
      usedRoots.add(name);
      return name;
    };
    const tableRoots = new Map(readableTables.map((t) => [t.id, rootName(`table_${t.apiName}`)]));
    const objectRoots = new Map(readable.map((d) => [d.apiName, rootName(d.apiName)]));
    const listRoots = new Map(readable.map((d) => [d.apiName, rootName(`${d.apiName}_list`)]));
    const rootFields: GraphQLFieldConfigMap<unknown, Context> = Object.create(null);
    for (const def of readable) {
      rootFields[objectRoots.get(def.apiName)!] = {
        type: objectTypes.get(def.apiName)!,
        description: `One ${def.label} by id.`,
        args: { id: { type: new GraphQLNonNull(GraphQLID) } },
        resolve: async (_s, args: { id: string }, ctx) => {
          const rec = await ctx.records.load(args.id);
          return rec?.object === def.apiName ? rec : null;
        },
      };
      rootFields[listRoots.get(def.apiName)!] = {
        type: new GraphQLNonNull(listTypes.get(def.apiName)!),
        description: `${def.pluralLabel} you can read.`,
        args: listArgs,
        resolve: (_s, args: ListArgs, ctx) => runList(ctx, def.apiName, args),
      };
    }

    // Joined tables the user can read: rows typed by column.
    const refType = new GraphQLObjectType({
      name: 'Ref',
      description: 'A record or user a lookup column points at.',
      fields: { id: { type: new GraphQLNonNull(GraphQLID) }, name: { type: GraphQLString }, object: { type: GraphQLString } },
    });
    const columnType = new GraphQLObjectType({
      name: 'TableColumn',
      fields: {
        key: { type: new GraphQLNonNull(GraphQLString) },
        label: { type: new GraphQLNonNull(GraphQLString) },
        source: { type: new GraphQLNonNull(GraphQLString) },
        object: { type: new GraphQLNonNull(GraphQLString) },
        field: { type: new GraphQLNonNull(GraphQLString), resolve: (c: { field: FieldDef }) => c.field.apiName },
        type: { type: new GraphQLNonNull(GraphQLString), resolve: (c: { field: FieldDef }) => c.field.type },
      },
    });
    const rowIdType = new GraphQLObjectType({
      name: 'TableRowId',
      description: 'The record of each source in a row (null when a join found none).',
      fields: { source: { type: new GraphQLNonNull(GraphQLString) }, id: { type: GraphQLID } },
    });
    const tableSortInput = new GraphQLInputObjectType({
      name: 'TableSortInput',
      fields: { column: { type: new GraphQLNonNull(GraphQLString) }, dir: { type: sortDir, defaultValue: 'asc' } },
    });
    type Row = JoinedTableResult['rows'][number] & { refs: JoinedTableResult['refs'] };
    for (const table of readableTables) {
      const base = allocType(`Table${pascal(table.apiName)}`);
      const rowFields: GraphQLFieldConfigMap<Row, Context> = {
        ids: {
          type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(rowIdType))),
          resolve: (row) => Object.entries(row.ids).map(([source, id]) => ({ source, id })),
        },
      };
      for (const c of table.columns) {
        const src = table.sources.find((s) => s.alias === c.source);
        const def = src && this.metadata.get(src.object);
        const f = def && joinedColumnField(def, c.field);
        if (!def || !f || !canSeeField(principal, def.apiName, f)) continue;
        const key = joinedColumnKey(c);
        if (f.type === 'lookup' || f.type === 'user') {
          rowFields[key] = {
            type: refType,
            description: c.label || f.label,
            resolve: (row) => {
              const id = row.values[key];
              return typeof id === 'string' && id ? { id, name: row.refs[id]?.name ?? null, object: row.refs[id]?.object ?? null } : null;
            },
          };
        } else {
          const s = scalarOf(f);
          rowFields[key] = { type: s.type, description: c.label || f.label, resolve: (row) => s.coerce(row.values[key]) };
        }
      }
      const rowType = new GraphQLObjectType<Row, Context>({ name: allocType(`${base}Row`), fields: rowFields });
      const pageType = new GraphQLObjectType({
        name: base,
        description: table.description || table.name,
        fields: {
          name: { type: new GraphQLNonNull(GraphQLString) },
          total: { type: new GraphQLNonNull(GraphQLInt) },
          page: { type: new GraphQLNonNull(GraphQLInt) },
          pageSize: { type: new GraphQLNonNull(GraphQLInt) },
          columns: { type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(columnType))) },
          rows: { type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(rowType))) },
        },
      });
      rootFields[tableRoots.get(table.id)!] = {
        type: new GraphQLNonNull(pageType),
        description: `Joined table ${table.name}.`,
        args: {
          page: { type: GraphQLInt, defaultValue: 1 },
          pageSize: { type: GraphQLInt, defaultValue: 50, description: `At most ${GRAPHQL_MAX_PAGE_SIZE}.` },
          sort: { type: tableSortInput },
        },
        resolve: async (_s, args: { page?: number; pageSize?: number; sort?: { column: string; dir: 'asc' | 'desc' } | null }, ctx) => {
          countQuery(ctx);
          const pageSize = clamp(args.pageSize ?? 50, 1, GRAPHQL_MAX_PAGE_SIZE);
          const release = reserveRecords(ctx, pageSize);
          let loaded = 0;
          try {
            const res = await this.joinedTables.run(ctx.principal, table, {
              page: Math.max(1, args.page ?? 1),
              pageSize,
              sort: args.sort ?? undefined,
            });
            loaded = res.rows.length;
            return { name: res.table.name, total: res.total, page: res.page, pageSize: res.pageSize, columns: res.columns, rows: res.rows.map((r) => ({ ...r, refs: res.refs })) };
          } finally {
            release(loaded);
          }
        },
      };
    }

    if (!Object.keys(rootFields).length) {
      rootFields.empty = { type: GraphQLBoolean, description: 'You cannot read any object.', resolve: () => null };
    }
    return new GraphQLSchema({
      query: new GraphQLObjectType({ name: 'Query', fields: rootFields }),
      types: [...objectTypes.values()],
    });
  }
}
