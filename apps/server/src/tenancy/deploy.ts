import type { AppDef, DeployComponent, DeployComponentStatus, DeployComponentType, DeploymentRecord, FieldDef, FilterGroup, ObjectDef, RolePermissions } from '@titoforce/shared';
import { CURRENCY_DOCUMENTS, CURRENCY_FIELD } from '@titoforce/shared';
import type { AgentInput } from '../ai/runtime.ts';
import type { DashboardInput, ReportInput } from '../analytics/reports.ts';
import type { JoinedTableInput } from '@titoforce/shared';
import type { ApprovalProcessInput } from '../automation/approvals.ts';
import type { AutomationInput } from '../automation/engine.ts';
import { type Db, parseJson, type Row } from '../db/database.ts';
import { cleanFieldPermissions, fieldSecurityProblems, firstNewProblem } from '../platform/field-security.ts';
import type { LayoutRow } from '../platform/layouts.ts';
import { systemPrincipal } from '../platform/principal.ts';
import { isComputedField, RECALC_FIELD_KEYS, RECALC_OBJECT_KEYS } from '../platform/metadata.ts';
import { lockDeploymentRecords } from '../platform/records.ts';
import { checkRole, type FieldRestrictions } from '../platform/users.ts';
import { buildServices, type Services } from '../services.ts';
import { AppError, badRequest, conflict, notFound, nowIso } from '../util.ts';
import { toParam } from './copy.ts';

/** Display order; deployments apply objects first so everything else can be checked against them. */
const TYPES: DeployComponentType[] = ['object', 'field', 'layout', 'translation', 'app', 'automation', 'approval_process', 'agent', 'report', 'dashboard', 'joined_table', 'role', 'sharing_rule'];
const TYPE_NAMES: Record<DeployComponentType, string> = {
  object: 'Object',
  field: 'Field',
  layout: 'Page layout',
  translation: 'Translations',
  app: 'App',
  automation: 'Automation',
  approval_process: 'Approval process',
  agent: 'Agent',
  report: 'Report',
  dashboard: 'Dashboard',
  joined_table: 'Joined table',
  role: 'Role',
  sharing_rule: 'Sharing rule',
};

/** Components that use others are deleted before the ones they use. */
const DELETE_ORDER: DeployComponentType[] = ['joined_table', 'app', 'dashboard', 'report', 'approval_process', 'sharing_rule', 'automation', 'agent', 'role', 'layout', 'translation', 'field', 'object'];

/** A deployable component as stored in an organization's database. */
export interface DeployItem {
  type: DeployComponentType;
  id: string;
  label: string;
  object: string | null;
  /** Canonical JSON of the component's own settings. */
  content: string;
  /** Compared one by one (canonical JSON by name): an object's fields or a language's labels. */
  parts?: Map<string, string>;
  /** An object's fields in order. */
  order?: string[];
  row: Row;
  /** An object's field rows. */
  children?: Row[];
}

type Snapshot = Map<string, DeployItem>;

type ComponentRef = { type: DeployComponentType; id: string };

export interface DeploymentPlan {
  items: DeployItem[];
  /** Components the sandbox does not have, deleted from production. */
  deletions: (ComponentRef & { label: string })[];
  /** The selection as listed in the deployment history. */
  components: DeploymentRecord['components'];
}

const keyOf = (type: DeployComponentType, id: string) => `${type}:${id}`;
const json = (v: unknown) => parseJson<Record<string, unknown>>(v, {});
const nameIn = (definition: unknown, fallback: string) => {
  const name = json(definition).name;
  return typeof name === 'string' && name ? name : fallback;
};
const describe = (item: Pick<DeployItem, 'type' | 'id' | 'label'>) => ({ type: item.type, id: item.id, label: item.label });

/** JSON with sorted keys, so equal settings compare equal whatever order they were written in. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v,
  );
}

function objectBound(type: 'automation' | 'approval_process' | 'report', row: Row): DeployItem {
  const active = row.active === undefined ? undefined : !!Number(row.active);
  return {
    type,
    id: String(row.id),
    label: nameIn(row.definition, String(row.id)),
    object: String(row.object_api_name),
    content: canonical({ object: row.object_api_name, active, definition: json(row.definition) }),
    row,
  };
}

/** Reads every deployable component of an organization in one consistent snapshot. */
async function snapshot(db: Db): Promise<Snapshot> {
  return db.transaction(
    async (tx) => {
      const items: Snapshot = new Map();
      const add = (item: DeployItem) => items.set(keyOf(item.type, item.id), item);
      const fields = await tx.all<Row>('SELECT * FROM fields ORDER BY object_api_name, sort_order, api_name');
      for (const row of await tx.all<Row>('SELECT * FROM objects ORDER BY api_name')) {
        const api = String(row.api_name);
        // The key prefix stays production's: records already use it.
        const { apiName: _a, keyPrefix: _k, isCustom: _c, createdAt: _ca, updatedAt: _ua, ...settings } = json(row.definition);
        const own = fields.filter((f) => f.object_api_name === api);
        const parts = new Map(
          own.map((f) => {
            const { sortOrder: _s, ...def } = json(f.definition);
            return [String(f.api_name), canonical(def)];
          }),
        );
        add({ type: 'object', id: api, label: String(settings.label ?? api), object: null, content: canonical(settings), parts, order: own.map((f) => String(f.api_name)), row, children: own });
      }
      for (const row of await tx.all<Row>('SELECT * FROM page_layouts ORDER BY id')) {
        add({
          type: 'layout',
          id: String(row.id),
          label: String(row.name),
          object: String(row.object_api_name),
          content: canonical({ object: row.object_api_name, name: row.name, isDefault: !!Number(row.is_default), definition: json(row.definition) }),
          row,
        });
      }
      const translations = await tx.all<Row>('SELECT * FROM translations ORDER BY locale, key');
      for (const locale of new Set(translations.map((r) => String(r.locale)))) {
        const rows = translations.filter((r) => r.locale === locale);
        add({ type: 'translation', id: locale, label: locale, object: null, content: '', parts: new Map(rows.map((r) => [String(r.key), String(r.value)])), row: { locale } });
      }
      for (const row of await tx.all<Row>('SELECT * FROM apps ORDER BY id')) {
        add({ type: 'app', id: String(row.id), label: nameIn(row.definition, String(row.id)), object: null, content: canonical(json(row.definition)), row });
      }
      for (const row of await tx.all<Row>('SELECT * FROM automations ORDER BY id')) add(objectBound('automation', row));
      for (const row of await tx.all<Row>('SELECT * FROM approval_processes ORDER BY id')) add(objectBound('approval_process', row));
      for (const row of await tx.all<Row>('SELECT * FROM agents ORDER BY id')) {
        const content = canonical({ active: !!Number(row.active), definition: json(row.definition) });
        add({ type: 'agent', id: String(row.id), label: nameIn(row.definition, String(row.id)), object: null, content, row });
      }
      for (const row of await tx.all<Row>('SELECT * FROM reports ORDER BY id')) add(objectBound('report', row));
      for (const row of await tx.all<Row>('SELECT * FROM dashboards ORDER BY id')) {
        add({ type: 'dashboard', id: String(row.id), label: nameIn(row.definition, String(row.id)), object: null, content: canonical(json(row.definition)), row });
      }
      for (const row of await tx.all<Row>('SELECT * FROM joined_tables ORDER BY id')) {
        const content = canonical({ apiName: row.api_name, definition: json(row.definition) });
        add({ type: 'joined_table', id: String(row.id), label: nameIn(row.definition, String(row.api_name)), object: null, content, row });
      }
      for (const row of await tx.all<Row>('SELECT * FROM roles ORDER BY id')) {
        const content = canonical({ name: row.name, description: row.description, permissions: json(row.permissions) });
        add({ type: 'role', id: String(row.id), label: String(row.name), object: null, content, row });
      }
      for (const row of await tx.all<Row>('SELECT * FROM sharing_rules ORDER BY id')) {
        const { id: _i, created_at: _c, updated_at: _u, ...settings } = row;
        const content = canonical({ ...settings, active: !!Number(row.active), owner_roles: json(row.owner_roles), share_with: json(row.share_with), criteria: json(row.criteria) });
        add({ type: 'sharing_rule', id: String(row.id), label: String(row.name), object: String(row.object_api_name), content, row });
      }
      return items;
    },
    { snapshot: true },
  );
}

/** How a sandbox component differs from production's. Production-only fields and labels do not count: deployments keep them. */
function diff(item: DeployItem, prod: DeployItem | undefined): { status: DeployComponentStatus; items?: DeployComponent['items']; changedParts: string[] } {
  if (!prod) return { status: 'new', items: item.parts && { added: item.parts.size, changed: 0, productionOnly: 0 }, changedParts: [...(item.parts?.keys() ?? [])] };
  let changed = item.content !== prod.content;
  if (!item.parts || !prod.parts) return { status: changed ? 'changed' : 'unchanged', changedParts: [] };
  const items = { added: 0, changed: 0, productionOnly: 0 };
  const changedParts: string[] = [];
  for (const [name, value] of item.parts) {
    const other = prod.parts.get(name);
    if (other === value) continue;
    if (other === undefined) items.added++;
    else items.changed++;
    changedParts.push(name);
  }
  for (const name of prod.parts.keys()) if (!item.parts.has(name)) items.productionOnly++;
  if (item.order && prod.order) {
    const shared = (order: string[], other: Map<string, string>) => order.filter((n) => other.has(n)).join(',');
    if (shared(item.order, prod.parts) !== shared(prod.order, item.parts)) changed = true;
  }
  return { status: changed || changedParts.length ? 'changed' : 'unchanged', items, changedParts };
}

/** Custom fields of a shared object that only production has, which a deployment can delete one by one. */
function productionOnlyFields(prod: DeployItem, sandbox: DeployItem): DeployItem[] {
  return prod.children!.flatMap((row) => {
    const def = json(row.definition);
    if (!def.isCustom || sandbox.parts!.has(String(row.api_name))) return [];
    return [{ type: 'field' as const, id: `${prod.id}.${String(row.api_name)}`, label: String(def.label ?? row.api_name), object: prod.id, content: '', row }];
  });
}

function compareSnapshots(sandbox: Snapshot, production: Snapshot): DeployComponent[] {
  const component = (item: DeployItem, status: DeployComponentStatus, items: DeployComponent['items'], labels: Snapshot): DeployComponent => ({
    ...describe(item),
    object: item.object,
    objectLabel: item.object ? (labels.get(keyOf('object', item.object))?.label ?? item.object) : null,
    status,
    ...(items ? { items } : {}),
  });
  const out: DeployComponent[] = [];
  for (const [key, item] of sandbox) {
    const { status, items } = diff(item, production.get(key));
    out.push(component(item, status, items, sandbox));
  }
  for (const [key, item] of production) {
    const other = sandbox.get(key);
    if (!other) out.push(component(item, 'production_only', undefined, production));
    else if (item.type === 'object') for (const field of productionOnlyFields(item, other)) out.push(component(field, 'production_only', undefined, production));
  }
  return out.sort(
    (a, b) =>
      TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || (a.objectLabel ?? '').localeCompare(b.objectLabel ?? '') || a.label.localeCompare(b.label) || a.id.localeCompare(b.id),
  );
}

/** Compares a sandbox's configuration with its production organization's. */
export async function compareConfiguration(sandbox: Services, production: Services): Promise<DeployComponent[]> {
  return compareSnapshots(await snapshot(sandbox.db), await snapshot(production.db));
}

/** Reads the selected components from the sandbox, and checks that the deletions are components only production has. */
export async function planDeployment(sandbox: Services, production: Services, selection: ComponentRef[], deletions: ComponentRef[] = []): Promise<DeploymentPlan> {
  const source = await snapshot(sandbox.db);
  const items = new Map<string, DeployItem>();
  for (const s of selection) {
    const item = source.get(keyOf(s.type, s.id));
    if (!item) throw badRequest(`${TYPE_NAMES[s.type]} "${s.id}" is not in the sandbox; select it for deletion to remove it from production`);
    items.set(keyOf(s.type, s.id), item);
  }
  const removed = new Map<string, DeploymentPlan['deletions'][number]>();
  if (deletions.length) {
    const candidates = new Map(
      compareSnapshots(source, await snapshot(production.db)).flatMap((c) => (c.status === 'production_only' ? [[keyOf(c.type, c.id), describe(c)] as const] : [])),
    );
    for (const d of deletions) {
      const component = candidates.get(keyOf(d.type, d.id));
      if (!component) throw badRequest(`${TYPE_NAMES[d.type]} "${d.id}" is not a component that only production has, so it cannot be deleted by a deployment`);
      removed.set(keyOf(d.type, d.id), component);
    }
  }
  const sorted = [...items.values()].sort((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type));
  const deleted = [...removed.values()].sort((a, b) => DELETE_ORDER.indexOf(a.type) - DELETE_ORDER.indexOf(b.type));
  return {
    items: sorted,
    deletions: deleted,
    components: [...sorted.map((i) => ({ ...describe(i), action: 'deploy' as const })), ...deleted.map((d) => ({ ...d, action: 'delete' as const }))],
  };
}

/** Runs `fn`, attributing a validation error to the component it is about. */
async function attempt<T>(item: Pick<DeployItem, 'type' | 'id' | 'label'>, fn: () => T | Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!(err instanceof AppError) || err.status >= 500) throw err;
    throw new AppError(400, 'deploy_failed', `${TYPE_NAMES[item.type]} "${item.label}": ${err.message}`, { component: describe(item as DeployItem) });
  }
}

async function upsert(db: Db, table: string, row: Record<string, unknown>, keep: string[]): Promise<void> {
  const columns = Object.keys(row);
  const updates = columns.filter((c) => c !== 'id' && !keep.includes(c)).map((c) => `${c} = excluded.${c}`);
  await db.run(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')}) ON CONFLICT (id) DO UPDATE SET ${updates.join(', ')}`,
    columns.map((c) => toParam(row[c])),
  );
}

/** Copies an object's settings and fields; fields only production has are kept unless their deletion is planned. */
async function deployObject(s: Services, item: DeployItem, inProduction: boolean): Promise<void> {
  const settings = json(item.row.definition) as unknown as ObjectDef;
  const fields = item.children!.map((f) => json(f.definition) as unknown as FieldDef);
  const currency = fields.find((f) => f.apiName === CURRENCY_FIELD);
  if (!settings.isCustom && Object.hasOwn(CURRENCY_DOCUMENTS, item.id) && currency) {
    const targetCurrency = s.metadata.field(item.id, CURRENCY_FIELD);
    if (currency.isCustom && (s.metadata.currencies.enabled || (targetCurrency && !targetCurrency.isCustom))) {
      throw badRequest('Production has a standard currency_code field; a custom field cannot replace it');
    }
    if (!currency.isCustom) {
      const active = s.metadata.currencies.active;
      const values = currency.options?.map((option) => option.value) ?? [];
      if (!s.metadata.currencies.enabled || values.length !== active.length || active.some((code) => !values.includes(code))) {
        throw badRequest('Currency options must match production currency settings; configure the same currencies in both organizations before deploying');
      }
      if (targetCurrency?.isCustom) {
        throw badRequest('Production has a custom currency_code field; remove it before deploying the standard currency field');
      }
    }
  }
  const ordered = (list: FieldDef[]) => list.map((f, i) => ({ ...f, sortOrder: i }));
  if (!inProduction) {
    const taken = s.metadata.list().some((o) => o.keyPrefix === settings.keyPrefix);
    const keyPrefix = taken ? s.metadata.uniqueKeyPrefix(item.id) : settings.keyPrefix;
    await s.metadata.saveObject({ ...settings, apiName: item.id, isCustom: !!Number(item.row.is_custom), keyPrefix, fields: ordered(fields) });
    return;
  }
  const current = s.metadata.require(item.id);
  for (const f of fields) {
    const existing = current.fields.find((x) => x.apiName === f.apiName);
    if (existing && existing.type !== f.type) throw badRequest(`Changing the type of ${existing.label} is not supported; create a new field instead`);
  }
  const names = new Set(fields.map((f) => f.apiName));
  await s.metadata.saveObject({
    ...settings,
    apiName: item.id,
    isCustom: current.isCustom,
    keyPrefix: current.keyPrefix,
    createdAt: current.createdAt,
    fields: ordered([...fields, ...current.fields.filter((f) => !names.has(f.apiName))]),
  });
}

/** Checks a deployed component with production's own validation, against production as it is after the deployment. */
async function check(s: Services, item: DeployItem, labels: () => Promise<Set<string>>, changedParts: string[]): Promise<void> {
  const def = json(item.row.definition);
  const active = !!Number(item.row.active);
  switch (item.type) {
    case 'object':
      s.metadata.validateAll([s.metadata.require(item.id)]);
      return;
    case 'field':
      return;
    case 'layout':
      await s.layouts.validateStored(item.object!, item.id);
      return;
    case 'translation': {
      const known = await labels();
      const unknown = changedParts.filter((key) => !known.has(key));
      if (unknown.length) {
        const more = unknown.length > 5 ? ` and ${unknown.length - 5} more` : '';
        throw badRequest(`these labels are not in production: ${unknown.slice(0, 5).join(', ')}${more}. Deploy the components they belong to as well`);
      }
      return;
    }
    case 'app':
      await s.apps.validate({ ...(def as unknown as AppDef), id: item.id });
      return;
    case 'automation':
      await s.automations.validate({ ...(def as unknown as AutomationInput), object: item.object!, active });
      return;
    case 'approval_process':
      await s.approvals.validateProcess({ ...(def as unknown as ApprovalProcessInput), object: item.object!, active });
      return;
    case 'agent':
      s.agents.validate({ ...(def as unknown as AgentInput), active });
      return;
    case 'report':
      s.analytics.validateReport({ ...(def as unknown as ReportInput), object: item.object! });
      return;
    case 'dashboard':
      await s.analytics.validateDashboard(def as unknown as DashboardInput);
      return;
    case 'joined_table':
      s.joinedTables.validate({ ...(def as unknown as JoinedTableInput), apiName: String(item.row.api_name) });
      return;
    case 'role': {
      const permissions = json(item.row.permissions) as unknown as RolePermissions;
      checkRole(s.metadata, { id: item.id, name: String(item.row.name), description: String(item.row.description ?? ''), permissions });
      // Field permissions follow the same rules as in Setup, and only name fields production has.
      if (canonical(cleanFieldPermissions(s.metadata, permissions)) !== canonical(permissions.setup ? {} : (permissions.fields ?? {}))) {
        throw badRequest('its field permissions name fields that are not in production. Deploy their objects as well');
      }
      return;
    }
    case 'sharing_rule': {
      const row = item.row;
      await s.sharing.validate({
        object: String(row.object_api_name),
        name: String(row.name),
        description: String(row.description ?? ''),
        type: row.type === 'criteria' ? 'criteria' : 'owner',
        ownerRoles: parseJson<string[]>(row.owner_roles, []),
        criteria: parseJson<FilterGroup | null>(row.criteria, null),
        shareWith: parseJson<string[]>(row.share_with, []),
        access: row.access === 'edit' ? 'edit' : 'read',
        active: !!Number(row.active),
      });
      return;
    }
  }
}

/**
 * Rejects a deployment that would show some role values it cannot see (see platform/field-security.ts), comparing
 * every role after the deployment with production before it, so problems production already had do not block it.
 */
async function checkFieldSecurity(staged: Services, objectsBefore: ObjectDef[], rolesBefore: Map<string, RolePermissions>, deployed: DeployItem[]): Promise<void> {
  const objects = staged.metadata.list();
  for (const role of await staged.users.listRoles()) {
    const ref = `the ${role.name} role`;
    const old = rolesBefore.get(role.id);
    const problem = firstNewProblem(old ? fieldSecurityProblems(objectsBefore, old, ref) : [], fieldSecurityProblems(objects, role.permissions, ref));
    if (!problem) continue;
    // Blamed on the role if it was deployed, else on a deployed object the problem is about (keys name `:<object>.<field>`).
    const culprit =
      deployed.find((i) => i.type === 'role' && i.id === role.id) ?? deployed.find((i) => i.type === 'object' && problem.key.includes(`:${i.id}.`));
    if (!culprit) throw new AppError(400, 'deploy_failed', problem.message);
    await attempt(culprit, () => {
      throw badRequest(problem.message);
    });
  }
}

const differs = <T extends object>(a: T, b: T, keys: readonly (keyof T)[]) => keys.some((k) => canonical(a[k]) !== canonical(b[k]));

/** Whether production's records must be recalculated, as Setup does when the same settings change. */
function needsRecalculation(before: ObjectDef, after: ObjectDef): boolean {
  if (differs(before, after, RECALC_OBJECT_KEYS)) return true;
  return after.fields.some((f) => {
    const old = before.fields.find((x) => x.apiName === f.apiName);
    return old ? differs(old, f, RECALC_FIELD_KEYS) : isComputedField(f);
  });
}

/**
 * Recomputes the names, formulas and roll-ups of production's records where the deployment changed how they are
 * computed. Objects with roll-ups go last, so they add up recalculated values.
 */
async function recalculate(production: Services, deployed: ComponentRef[], before: Map<string, ObjectDef>): Promise<void> {
  const objects = deployed.flatMap((c) => {
    const [old, def] = [before.get(c.id), production.metadata.get(c.id)];
    return c.type === 'object' && old && def && needsRecalculation(old, def) ? [def] : [];
  });
  const hasRollups = (def: ObjectDef) => Number(def.fields.some((f) => f.type === 'rollup'));
  for (const def of objects.sort((a, b) => hasRollups(a) - hasRollups(b))) {
    try {
      await production.records.recalculateObject(def.apiName);
    } catch (err) {
      // The deployment is committed: report it as it is, and the failure in the server log.
      console.error(`[deploy] recalculating ${def.apiName} records failed`, err);
    }
  }
}

/** What a deployment did to one component, and what is needed to take it back. */
interface ComponentChange {
  type: DeployComponentType;
  id: string;
  label: string;
  /** The rows before the deployment; null when it created the component. */
  before: { row: Row; children?: Row[]; views?: Row[] } | null;
  /** The settings after the deployment (see `fingerprint`); null when it deleted the component. */
  after: string | null;
  /** Views created alongside a new object; later views must not be deleted by undoing that object. */
  viewsAfter?: Row[];
  /** Translations: only the labels the deployment touched; null where a label did not exist. */
  labels?: Record<string, { before: string | null; after: string | null }>;
}
export type UndoState = ComponentChange[];

export interface DeploymentOutcome {
  components: DeploymentRecord['components'];
  undo: UndoState;
}

const fingerprint = (item: DeployItem) => canonical([item.content, item.parts ? Object.fromEntries(item.parts) : null, item.order ?? null]);

/** Everything that differs between two snapshots, including what was changed or deleted along with other components. */
function changesBetween(before: Snapshot, after: Snapshot, views: Row[], viewsAfter: Row[]): UndoState {
  const out: UndoState = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const [old, now] = [before.get(key), after.get(key)];
    if (old && now && fingerprint(old) === fingerprint(now)) continue;
    const base = describe((now ?? old)!);
    if (base.type === 'translation') {
      const labels: NonNullable<ComponentChange['labels']> = {};
      for (const name of new Set([...(old?.parts?.keys() ?? []), ...(now?.parts?.keys() ?? [])])) {
        const values = { before: old?.parts?.get(name) ?? null, after: now?.parts?.get(name) ?? null };
        if (values.before !== values.after) labels[name] = values;
      }
      out.push({ ...base, before: null, after: null, labels });
      continue;
    }
    const deletedObject = old?.type === 'object' && !now;
    out.push({
      ...base,
      before: old ? { row: old.row, ...(old.children ? { children: old.children } : {}), ...(deletedObject ? { views: views.filter((v) => v.object_api_name === old.id) } : {}) } : null,
      after: now ? fingerprint(now) : null,
      ...(!old && now?.type === 'object' ? { viewsAfter: viewsAfter.filter((v) => v.object_api_name === now.id) } : {}),
    });
  }
  return out;
}

/** Records of `object` that have a value in `field`, or all its records. */
async function countRecords(db: Db, object: string, field?: string): Promise<number> {
  const value = field === undefined ? '' : db.dialect === 'sqlite' ? ` AND json_extract(data, '$.' || ?) IS NOT NULL` : ' AND data ->> ? IS NOT NULL';
  const row = await db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM records WHERE object_api_name = ?${value}`, field === undefined ? [object] : [object, field]);
  return Number(row?.c ?? 0);
}

/** Deployments and undoing them never delete data: only fields without values and objects without records can go. */
async function assertFieldEmpty(db: Db, object: ObjectDef, field: FieldDef): Promise<void> {
  if (isComputedField(field)) return;
  const count = await countRecords(db, object.apiName, field.apiName);
  if (count) throw conflict(`${count} ${object.label} record${count === 1 ? ' has' : 's have'} a value in ${field.label}; clear the values or delete the field in Setup first`);
}

async function assertObjectEmpty(db: Db, object: ObjectDef): Promise<void> {
  const count = await countRecords(db, object.apiName);
  if (count) throw conflict(`${object.label} has ${count} record${count === 1 ? '' : 's'}; delete them or the object in Setup first`);
}

/** Deletes a component by the same rules as Setup, plus the rule that no data is lost. */
async function removeComponent(s: Services, { type, id }: ComponentRef, preserveAutomationRunHistory = false): Promise<void> {
  const system = systemPrincipal('Deployment');
  switch (type) {
    case 'object': {
      await assertObjectEmpty(s.db, s.metadata.require(id));
      await s.metadata.deleteObject(id);
      await s.users.removeFieldPermissions(id);
      return;
    }
    case 'field': {
      const [object, field] = id.split('.') as [string, string];
      const def = s.metadata.require(object);
      const target = def.fields.find((f) => f.apiName === field);
      if (!target) throw notFound(`Unknown field ${field}`);
      await assertFieldEmpty(s.db, def, target);
      await s.sharing.assertFieldUnused(object, field);
      await s.metadata.deleteField(object, field);
      await s.users.removeFieldPermissions(object, field);
      return;
    }
    case 'layout': {
      const layout = await s.db.get<{ object_api_name: string }>('SELECT object_api_name FROM page_layouts WHERE id = ?', [id]);
      if (!layout) throw notFound('Layout not found');
      const others = await s.db.get('SELECT id FROM page_layouts WHERE object_api_name = ? AND id <> ? LIMIT 1', [layout.object_api_name, id]);
      // Without its only layout an object goes back to the built-in one.
      if (others) await s.layouts.delete(layout.object_api_name, id);
      else await s.db.run('DELETE FROM page_layouts WHERE id = ?', [id]);
      return;
    }
    case 'translation':
      await s.db.run('DELETE FROM translations WHERE locale = ?', [id]);
      return;
    case 'app':
      return s.apps.delete(system, id);
    case 'automation':
      return s.automations.delete(id, preserveAutomationRunHistory);
    case 'approval_process':
      return s.approvals.deleteProcess(id);
    case 'agent':
      return s.agents.delete(system, id);
    case 'report':
      return s.analytics.deleteReport(id);
    case 'dashboard':
      return s.analytics.deleteDashboard(id);
    case 'joined_table':
      return s.joinedTables.delete(id);
    case 'role':
      return s.users.deleteRole(id);
    case 'sharing_rule':
      return s.sharing.delete(id);
  }
}

/**
 * Validation errors by component. Layouts, translations and roles are left out: they leave out what no longer exists
 * when they are read.
 */
async function configurationErrors(s: Services, items: Snapshot): Promise<Map<string, { item: DeployItem; message: string }>> {
  const errors = new Map<string, { item: DeployItem; message: string }>();
  for (const [key, item] of items) {
    if (item.type === 'layout' || item.type === 'translation' || item.type === 'role') continue;
    try {
      await check(s, item, () => Promise.resolve(new Set()), []);
    } catch (err) {
      if (!(err instanceof AppError) || err.status >= 500) throw err;
      errors.set(key, { item, message: err.message });
    }
  }
  return errors;
}

/** Rejects a change that breaks components which were valid before it, such as a report on a deleted field. */
async function assertNothingBroken(s: Services, before: Awaited<ReturnType<typeof configurationErrors>>, after: Snapshot): Promise<void> {
  for (const [key, { item, message }] of await configurationErrors(s, after)) {
    if (!before.has(key)) await attempt(item, () => Promise.reject(badRequest(message)));
  }
}

/** Makes the committed configuration live, and brings the records up to date with it. */
async function publish(production: Services, components: ComponentRef[], before: Map<string, ObjectDef>, restrictions: FieldRestrictions): Promise<void> {
  await production.metadata.load();
  production.automations.invalidate();
  production.translations.invalidate();
  production.graphql.invalidate();
  try {
    // Deployed roles may hide other fields than before, which search must leave out.
    for (const object of await production.users.refreshFieldRestrictions(restrictions)) {
      await production.records.reindexSearch(object);
    }
  } finally {
    // Other processes must reload committed role changes even when reindexing fails.
    production.users.onRolesChanged?.();
  }
  // Outside the deployment's transaction: recalculating uses transactions of its own.
  await recalculate(production, components, before);
  for (const [object, old] of before) {
    const def = production.metadata.get(object);
    if (!def) continue;
    // Calculated values of fields that are gone; the other deleted fields had none.
    for (const f of old.fields) {
      if (!isComputedField(f) || def.fields.some((x) => x.apiName === f.apiName)) continue;
      await production.records.purgeField(object, f.apiName).catch((err) => console.error(`[deploy] removing ${object}.${f.apiName} values failed`, err));
    }
  }
}

/** Only one deployment or undo at a time per organization, on any server process. */
async function exclusively<T>(production: Services, fn: () => Promise<T>): Promise<T> {
  let result: { value: T } | null = null;
  await production.bus.exclusively('deploy', async () => {
    result = { value: await fn() };
  });
  if (!result) throw conflict('Another deployment to this organization is running, or the message bus is unavailable. Try again shortly.');
  return (result as { value: T }).value;
}

/**
 * Copies the planned components into production in one transaction, keeping their ids. Everything deployed is then
 * checked with production's own validation against production as it will be after the deployment, and any error
 * rolls the whole deployment back. Only the planned deletions are deleted; what else production has of its own is
 * kept. Returns what is needed to undo the deployment as well.
 */
export async function applyDeployment(production: Services, plan: DeploymentPlan, deployerId: string): Promise<DeploymentOutcome> {
  const db = production.db;
  return exclusively(production, async () => {
    const before = new Map(production.metadata.list().map((o) => [o.apiName, o]));
    const restrictions = production.users.fieldRestrictions;
    const outcome = await db.transaction(async (tx) => {
      await lockDeploymentRecords(tx, true);
      const target = await snapshot(tx);
      const views = await tx.all<Row>('SELECT * FROM list_views ORDER BY id');
      const changes = plan.items.map((item) => ({ item, diff: diff(item, target.get(keyOf(item.type, item.id))) })).filter((c) => c.diff.status !== 'unchanged');
      if (!changes.length && !plan.deletions.length) throw new AppError(400, 'nothing_to_deploy', 'The selected components are already the same in production');
      const staged = await buildServices(production.config, tx, { tenantId: production.tenantId });
      const rolesBefore = new Map((await staged.users.listRoles()).map((r) => [r.id, r.permissions]));
      const errorsBefore = plan.deletions.length ? await configurationErrors(staged, target) : null;
      const remove = async (list: DeploymentPlan['deletions']) => {
        for (const d of list) await attempt(d, () => removeComponent(staged, d, d.type === 'automation'));
      };
      // First, so a deployed joined table can take over the name of a deleted one. Everything else goes last, when
      // nothing deployed uses it any more.
      await remove(plan.deletions.filter((d) => d.type === 'joined_table'));
      const now = nowIso();
      const users = new Set((await tx.all<{ id: string }>('SELECT id FROM users')).map((r) => r.id));
      const createdBy = (row: Row) => (typeof row.created_by === 'string' && users.has(row.created_by) ? row.created_by : deployerId);
      const ofType = (type: DeployComponentType) => changes.filter((c) => c.item.type === type);

      for (const { item, diff: d } of ofType('object')) await attempt(item, () => deployObject(staged, item, d.status !== 'new'));
      const layouts = ofType('layout').map((c) => c.item);
      for (const object of new Set(layouts.map((l) => l.object!))) {
        const group = layouts.filter((l) => l.object === object);
        await attempt(group[0]!, () => staged.layouts.deploy(object, group.map((l) => l.row as unknown as LayoutRow)));
      }
      for (const { item, diff: d } of ofType('translation')) {
        for (const key of d.changedParts) {
          await tx.run(
            `INSERT INTO translations (locale, key, value, updated_at) VALUES (?, ?, ?, ?)
             ON CONFLICT (locale, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
            [item.id, key, item.parts!.get(key)!, now],
          );
        }
      }
      for (const { item } of ofType('app')) await upsert(tx, 'apps', { id: item.id, definition: item.row.definition, sort_order: item.row.sort_order }, ['sort_order']);
      for (const { item: { id, row } } of ofType('automation')) {
        const values = { id, object_api_name: row.object_api_name, active: row.active, definition: row.definition, created_by: createdBy(row), created_at: now, updated_at: now };
        await upsert(tx, 'automations', values, ['created_by', 'created_at']);
      }
      for (const { item: { id, row } } of ofType('approval_process')) {
        const values = { id, object_api_name: row.object_api_name, active: row.active, definition: row.definition, created_at: now, updated_at: now };
        await upsert(tx, 'approval_processes', values, ['created_at']);
      }
      for (const { item: { id, row } } of ofType('agent')) {
        await upsert(tx, 'agents', { id, active: row.active, definition: row.definition, created_at: now, updated_at: now }, ['created_at']);
      }
      for (const { item: { id, row } } of ofType('report')) {
        const values = { id, object_api_name: row.object_api_name, definition: row.definition, created_by: createdBy(row), created_at: now, updated_at: now };
        await upsert(tx, 'reports', values, ['created_by', 'created_at']);
      }
      for (const { item: { id, row } } of ofType('dashboard')) {
        await upsert(tx, 'dashboards', { id, definition: row.definition, created_by: createdBy(row), created_at: now, updated_at: now }, ['created_by', 'created_at']);
      }
      for (const { item } of ofType('joined_table')) {
        const { id, row } = item;
        const taken = await tx.get<{ id: string }>('SELECT id FROM joined_tables WHERE api_name = ? AND id <> ?', [String(row.api_name), id]);
        if (taken) await attempt(item, () => Promise.reject(badRequest(`production has another joined table named ${String(row.api_name)}`)));
        const values = { id, api_name: row.api_name, definition: row.definition, created_by: createdBy(row), created_at: now, updated_at: now };
        await upsert(tx, 'joined_tables', values, ['created_by', 'created_at']);
      }
      for (const { item: { id, row } } of ofType('role')) {
        await upsert(tx, 'roles', { id, name: row.name, description: row.description ?? '', permissions: row.permissions }, []);
      }
      for (const { item: { id, row } } of ofType('sharing_rule')) {
        const { created_at: _c, updated_at: _u, ...values } = row;
        await upsert(tx, 'sharing_rules', { ...values, id, created_at: now, updated_at: now }, ['created_at']);
      }

      await staged.metadata.load();
      staged.automations.invalidate();
      const beforeRemoval = plan.deletions.length ? await snapshot(tx) : null;
      const viewsBeforeRemoval = plan.deletions.length ? await tx.all<Row>('SELECT * FROM list_views ORDER BY id') : [];
      await remove(plan.deletions.filter((d) => d.type !== 'joined_table'));
      let labels: Promise<Set<string>> | null = null;
      const knownLabels = () => (labels ??= staged.translations.texts().then((texts) => new Set(texts.map((t) => t.key))));
      for (const { item, diff: d } of changes) await attempt(item, () => check(staged, item, knownLabels, d.changedParts));
      // Objects that look up or roll up deployed objects must still be valid.
      const objects = new Set(ofType('object').map((c) => c.item.id));
      for (const def of staged.metadata.list()) {
        if (objects.has(def.apiName)) continue;
        const dependent = def.fields.some((f) => (f.type === 'lookup' && objects.has(f.referenceTo ?? '')) || (f.type === 'rollup' && objects.has(f.rollup?.childObject ?? '')));
        if (dependent) await attempt({ type: 'object', id: def.apiName, label: def.label }, () => staged.metadata.validateAll([def]));
      }
      await checkFieldSecurity(staged, [...before.values()], rolesBefore, changes.map((c) => c.item));
      const result = await snapshot(tx);
      const viewsAfter = await tx.all<Row>('SELECT * FROM list_views ORDER BY id');
      if (errorsBefore) await assertNothingBroken(staged, errorsBefore, result);
      const selectedDeletions = new Set(plan.deletions.map((d) => keyOf(d.type, d.id)));
      if (beforeRemoval) {
        const remainingViews = new Set(viewsAfter.map((v) => String(v.id)));
        const deletedView = viewsBeforeRemoval.find((v) => !remainingViews.has(String(v.id)));
        if (deletedView) throw conflict(`List view "${String(deletedView.name)}" would also be deleted; remove it in Setup first`);
        for (const [key, item] of beforeRemoval) {
          const after = result.get(key);
          if (selectedDeletions.has(key)) continue;
          if (item.type === 'translation' && [...item.parts!.keys()].some((name) => !after?.parts?.has(name))) {
            throw conflict(`Translations "${item.label}" would lose labels; remove them in Setup first or select the language for deletion`);
          }
          if (item.type === 'role' && after && fingerprint(item) !== fingerprint(after)) {
            throw conflict(`Role "${item.label}" would lose settings; update it in Setup first`);
          }
        }
      }
      const deployedKeys = new Set(changes.map(({ item }) => keyOf(item.type, item.id)));
      for (const key of deployedKeys) {
        if (!result.has(key)) throw conflict('A selected component would also be deleted by this deployment');
      }
      for (const [key, item] of new Map<string, DeployItem>([...target, ...(beforeRemoval ?? [])])) {
        if (!result.has(key) && !selectedDeletions.has(key)) {
          throw conflict(`${TYPE_NAMES[item.type]} "${item.label}" would also be deleted; select it for deletion first`);
        }
      }
      return {
        components: [
          ...changes.map((c) => ({ ...describe(c.item), action: 'deploy' as const })),
          ...plan.deletions.map((d) => ({ ...d, action: 'delete' as const })),
        ],
        undo: changesBetween(target, result, views, viewsAfter),
      };
    });
    await publish(production, outcome.undo, before, restrictions);
    return outcome;
  });
}

const RESTORE_TABLES: Partial<Record<DeployComponentType, string>> = {
  layout: 'page_layouts',
  app: 'apps',
  automation: 'automations',
  approval_process: 'approval_processes',
  agent: 'agents',
  report: 'reports',
  dashboard: 'dashboards',
  joined_table: 'joined_tables',
  role: 'roles',
  sharing_rule: 'sharing_rules',
};

async function restoreObject(s: Services, c: ComponentChange): Promise<void> {
  const { row, children } = c.before!;
  const fields = children!.map((f) => ({ ...(json(f.definition) as unknown as FieldDef), apiName: String(f.api_name) }));
  const current = s.metadata.get(c.id);
  if (current) {
    for (const f of current.fields) if (!fields.some((x) => x.apiName === f.apiName)) await assertFieldEmpty(s.db, current, f);
  }
  const settings = json(row.definition) as unknown as ObjectDef;
  const taken = !current && s.metadata.list().some((o) => o.keyPrefix === settings.keyPrefix);
  await s.metadata.saveObject({ ...settings, apiName: c.id, isCustom: !!Number(row.is_custom), createdAt: String(row.created_at), ...(taken ? { keyPrefix: s.metadata.uniqueKeyPrefix(c.id) } : {}), fields });
}

/**
 * Puts the components a deployment touched back as they were before it, in one transaction: created ones are deleted,
 * changed ones restored and deleted ones recreated. Refused when one of them changed since, or when data would be lost.
 */
export async function undoDeployment(production: Services, state: UndoState, userId: string): Promise<DeploymentRecord['components']> {
  const db = production.db;
  return exclusively(production, async () => {
    const before = new Map(production.metadata.list().map((o) => [o.apiName, o]));
    const restrictions = production.users.fieldRestrictions;
    const components = await db.transaction(async (tx) => {
      await lockDeploymentRecords(tx, true);
      const current = await snapshot(tx);
      for (const c of state) {
        const item = current.get(keyOf(c.type, c.id));
        const same = c.labels
          ? Object.entries(c.labels).every(([name, v]) => (item?.parts?.get(name) ?? null) === v.after)
          : (item ? fingerprint(item) : null) === c.after;
        if (!same) throw conflict(`${TYPE_NAMES[c.type]} "${c.label}" was changed after this deployment, so it can no longer be undone`);
      }
      for (const c of state.filter((x) => x.type === 'object' && !x.before)) {
        const views = await tx.all<Row>('SELECT * FROM list_views WHERE object_api_name = ? ORDER BY id', [c.id]);
        if (c.viewsAfter === undefined ? views.length > 0 : canonical(views) !== canonical(c.viewsAfter)) {
          throw conflict(`Object "${c.label}" has list views that changed after this deployment, so it can no longer be undone`);
        }
      }
      const staged = await buildServices(production.config, tx, { tenantId: production.tenantId });
      const rolesBefore = new Map((await staged.users.listRoles()).map((r) => [r.id, r.permissions]));
      const errorsBefore = await configurationErrors(staged, current);
      const users = new Set((await tx.all<{ id: string }>('SELECT id FROM users')).map((r) => r.id));
      const existing = (row: Row) => (typeof row.created_by === 'string' && !users.has(row.created_by) ? { ...row, created_by: userId } : row);

      const created = state.filter((c) => !c.before && !c.labels).sort((a, b) => DELETE_ORDER.indexOf(a.type) - DELETE_ORDER.indexOf(b.type));
      const remove = async (list: ComponentChange[]) => {
        for (const c of list) {
          if (c.type === 'layout') await tx.run('DELETE FROM page_layouts WHERE id = ?', [c.id]);
          else await attempt(c, () => removeComponent(staged, c));
        }
      };
      await remove(created.filter((c) => c.type === 'joined_table'));
      for (const c of state.filter((x) => x.type === 'object' && x.before)) {
        await attempt(c, () => restoreObject(staged, c));
        for (const view of c.before!.views ?? []) {
          if (view.owner_id === null || users.has(String(view.owner_id))) await upsert(tx, 'list_views', view, []);
        }
      }
      for (const c of state) {
        const table = RESTORE_TABLES[c.type];
        if (!table || !c.before) continue;
        if (c.type === 'joined_table') {
          const taken = await tx.get('SELECT id FROM joined_tables WHERE api_name = ? AND id <> ?', [String(c.before.row.api_name), c.id]);
          if (taken) await attempt(c, () => Promise.reject(conflict(`another joined table is named ${String(c.before!.row.api_name)} now`)));
        }
        await upsert(tx, table, existing(c.before.row), []);
      }
      await staged.metadata.load();
      staged.automations.invalidate();
      await remove(created.filter((c) => c.type !== 'joined_table'));
      const now = nowIso();
      for (const c of state) {
        for (const [name, v] of Object.entries(c.labels ?? {})) {
          await tx.run('DELETE FROM translations WHERE locale = ? AND key = ?', [c.id, name]);
          if (v.before !== null) await tx.run('INSERT INTO translations (locale, key, value, updated_at) VALUES (?, ?, ?, ?)', [c.id, name, v.before, now]);
        }
      }

      const result = await snapshot(tx);
      const undoKeys = new Set(state.map((c) => keyOf(c.type, c.id)));
      for (const [key, item] of current) {
        if (!undoKeys.has(key) && (!result.has(key) || fingerprint(result.get(key)!) !== fingerprint(item))) {
          throw conflict(`${TYPE_NAMES[item.type]} "${item.label}" was changed after this deployment, so it can no longer be undone`);
        }
      }
      for (const [key, item] of result) {
        if (!undoKeys.has(key) && !current.has(key)) {
          throw conflict(`${TYPE_NAMES[item.type]} "${item.label}" was added after this deployment, so it can no longer be undone`);
        }
      }
      for (const c of state.filter((x) => x.labels)) {
        const key = keyOf(c.type, c.id);
        const original = current.get(key);
        const restored = result.get(key);
        const changedLabels = new Set(Object.keys(c.labels!));
        if ([...(original?.parts?.keys() ?? []), ...(restored?.parts?.keys() ?? [])].some((name) =>
          !changedLabels.has(name) && original?.parts?.get(name) !== restored?.parts?.get(name),
        )) {
          throw conflict(`${TYPE_NAMES[c.type]} "${c.label}" was changed after this deployment, so it can no longer be undone`);
        }
      }
      await assertNothingBroken(staged, errorsBefore, result);
      const touched = state.flatMap((c) => result.get(keyOf(c.type, c.id)) ?? []);
      await checkFieldSecurity(staged, [...before.values()], rolesBefore, touched);
      return state.map((c) => {
        const gone = c.labels ? !result.has(keyOf(c.type, c.id)) : !c.before;
        return { ...describe(c), action: gone ? ('delete' as const) : ('restore' as const) };
      });
    });
    await publish(production, state, before, restrictions);
    return components;
  });
}
