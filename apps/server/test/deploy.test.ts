import type { DeployComponent, DeploymentRecord, ObjectDef, PageLayoutDef, RoleDef } from '@titoforce/shared';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.ts';
import { parseJson } from '../src/db/database.ts';
import { currencyDocument } from '../src/platform/currency.ts';
import type { Services } from '../src/services.ts';
import { Platform } from '../src/tenancy/platform.ts';
import { createTestPlatform, principal } from './helpers.ts';

let platform: Platform;
let app: FastifyInstance;
let production: Services;
let sandboxId: string;
const sessions: Record<string, Record<string, string>> = {};

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** Calls the API as one of the signed-in users: "admin"/"maria" in production, "sandbox" for the sandbox's administrator. */
const call = (who: string, method: Method, url: string, payload?: unknown): Promise<LightMyRequestResponse> =>
  app.inject({
    method,
    url,
    headers: { ...sessions[who], ...(method === 'GET' ? {} : { 'content-type': 'application/json' }) },
    payload: method === 'GET' ? undefined : JSON.stringify(payload ?? {}),
  });

async function signIn(who: string, email: string, org?: string): Promise<void> {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', headers: org ? { 'x-tito-org': org } : {}, payload: { email, password: 'titoforce' } });
  expect(res.statusCode, res.body).toBe(200);
  const cookie = res.cookies.find((c) => c.name.startsWith('tf_session'))!;
  sessions[who] = { cookie: `${cookie.name}=${cookie.value}`, ...(org ? { 'x-tito-org': org } : {}) };
}

const compare = async (): Promise<DeployComponent[]> => (await call('admin', 'GET', `/api/sandboxes/${sandboxId}/compare`)).json();
const find = (list: DeployComponent[], type: DeployComponent['type'], id: string) => list.find((c) => c.type === type && c.id === id);
const deploy = (components: { type: DeployComponent['type']; id: string }[], who = 'admin') => call(who, 'POST', `/api/sandboxes/${sandboxId}/deploy`, { components });

let layoutId: string;
let sandboxAutomation: string;
let productionAutomation: string;

beforeAll(async () => {
  platform = await createTestPlatform();
  app = await buildApp(platform);
  production = await platform.servicesFor(platform.defaultTenant());
  await signIn('admin', 'admin@titoforce.example');
  await signIn('maria', 'maria@titoforce.example');
  await signIn('james', 'james@titoforce.example');
  const created = await call('admin', 'POST', '/api/sandboxes', { name: 'build', type: 'developer' });
  expect(created.statusCode, created.body).toBe(202);
  sandboxId = created.json().id;
  await platform.idle();
  await signIn('sandbox', 'admin@titoforce.example', 'default--build');

  // Configuration built in the sandbox.
  const ok = async (res: Promise<LightMyRequestResponse>) => {
    const r = await res;
    expect(r.statusCode, r.body).toBeLessThan(300);
    return r.json();
  };
  await ok(call('sandbox', 'POST', '/api/objects', { label: 'Site Visit', pluralLabel: 'Site Visits' }));
  await ok(call('sandbox', 'POST', '/api/objects/site_visit/fields', { label: 'Notes', type: 'text' }));
  await ok(call('sandbox', 'POST', '/api/objects/site_visit/fields', { label: 'Account', apiName: 'visit_account', type: 'lookup', referenceTo: 'account' }));
  await ok(call('sandbox', 'POST', '/api/objects/account/fields', { label: 'Region', type: 'picklist', options: [{ value: 'North' }, { value: 'South' }] }));
  const layout: PageLayoutDef = (await call('sandbox', 'GET', '/api/objects/account/layouts')).json().layouts[0];
  const saved: PageLayoutDef = await ok(
    call('sandbox', 'PUT', '/api/objects/account/layouts/default', {
      name: layout.name,
      isDefault: true,
      highlights: layout.highlights,
      sections: [
        { id: 'territory', title: 'Territory', columns: 1, fields: ['region'] },
        ...layout.sections.map((s) => ({ ...s, fields: s.fields.filter((f) => f !== 'region') })),
      ],
      relatedLists: layout.relatedLists,
      roleIds: [],
    }),
  );
  layoutId = saved.id;
  await ok(
    call('sandbox', 'PUT', '/api/translations/es', {
      entries: [
        { key: 'object.account.label', value: 'Empresa' },
        { key: 'field.account.region.label', value: 'Región' },
      ],
    }),
  );
  sandboxAutomation = (
    await ok(
      call('sandbox', 'POST', '/api/automations', {
        name: 'Note new visits',
        object: 'site_visit',
        trigger: { type: 'created' },
        conditions: null,
        actions: [{ type: 'update_record', fields: { notes: 'Scheduled' } }],
        active: true,
      }),
    )
  ).id;
  const rep: RoleDef = (await call('sandbox', 'GET', '/api/roles')).json().find((r: RoleDef) => r.id === 'sales_rep');
  await ok(
    call('sandbox', 'PUT', '/api/roles/sales_rep', {
      name: rep.name,
      description: rep.description,
      permissions: { ...rep.permissions, objects: { ...rep.permissions.objects, site_visit: { read: 'all', create: true, edit: 'own', delete: 'none' } } },
    }),
  );

  // Changed in production meanwhile.
  productionAutomation = (
    await ok(
      call('admin', 'POST', '/api/automations', {
        name: 'Production only',
        object: 'account',
        trigger: { type: 'created' },
        conditions: null,
        actions: [{ type: 'update_record', fields: { description: 'New' } }],
        active: false,
      }),
    )
  ).id;
  await ok(call('admin', 'POST', '/api/objects/account/fields', { label: 'Legacy Code', type: 'text' }));
});
afterAll(async () => {
  await app?.close();
  await platform?.close();
});

describe('deploying from a sandbox', () => {
  it('compares the sandbox configuration with production', async () => {
    const components = await compare();
    expect(find(components, 'object', 'site_visit')).toMatchObject({ status: 'new', label: 'Site Visit', items: { added: 3, changed: 0, productionOnly: 0 } });
    expect(find(components, 'object', 'account')).toMatchObject({ status: 'changed', items: { added: 1, changed: 0, productionOnly: 1 } });
    expect(find(components, 'object', 'contact')!.status).toBe('unchanged');
    expect(find(components, 'layout', layoutId)).toMatchObject({ status: 'new', object: 'account', objectLabel: 'Account' });
    expect(find(components, 'translation', 'es')).toMatchObject({ status: 'new', items: { added: 2, changed: 0, productionOnly: 0 } });
    expect(find(components, 'automation', sandboxAutomation)).toMatchObject({ status: 'new', object: 'site_visit', objectLabel: 'Site Visit' });
    expect(find(components, 'automation', productionAutomation)!.status).toBe('production_only');
    expect(find(components, 'role', 'sales_rep')!.status).toBe('changed');
    expect(find(components, 'role', 'admin')!.status).toBe('unchanged');
    expect(components.map((c) => c.type).indexOf('layout')).toBeGreaterThan(components.map((c) => c.type).lastIndexOf('object'));
  });

  it('rolls everything back when a deployed component depends on something left behind', async () => {
    const res = await deploy([
      { type: 'translation', id: 'es' },
      { type: 'layout', id: layoutId },
    ]);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatchObject({
      code: 'deploy_failed',
      message: 'Page layout "Account Layout": Unknown field region',
      details: { component: { type: 'layout', id: layoutId } },
    });
    // Nothing was written: the layout, the translations and the default layout are as before.
    expect((await call('maria', 'GET', '/api/objects/account/layout')).json().id).toBe('default');
    expect(await production.db.all('SELECT * FROM translations')).toEqual([]);
    const history: DeploymentRecord[] = (await call('admin', 'GET', '/api/deployments')).json();
    expect(history[0]).toMatchObject({ status: 'failed', sourceName: 'build', deployedBy: 'Alex Morgan', components: [{ type: 'layout' }, { type: 'translation' }] });
    expect(history[0]!.error).toContain('Unknown field region');

    // Translations of labels production does not have are refused too.
    const labels = await deploy([{ type: 'translation', id: 'es' }]);
    expect(labels.json().error.message).toBe(
      'Translations "es": these labels are not in production: field.account.region.label. Deploy the components they belong to as well',
    );
  });

  it('deploys new and changed components together, keeping their ids and what only production has', async () => {
    const notify = vi.spyOn(production.realtime, 'metadataChanged');
    const res = await deploy([
      { type: 'object', id: 'site_visit' },
      { type: 'object', id: 'account' },
      { type: 'layout', id: layoutId },
      { type: 'translation', id: 'es' },
      { type: 'automation', id: sandboxAutomation },
      { type: 'role', id: 'sales_rep' },
    ]);
    expect(res.statusCode, res.body).toBe(201);
    const { deployment, components } = res.json() as { deployment: DeploymentRecord; components: DeployComponent[] };
    expect(deployment).toMatchObject({ status: 'succeeded', error: null, sourceId: sandboxId });
    expect(deployment.components.map((c) => c.type)).toEqual(['object', 'object', 'layout', 'translation', 'automation', 'role']);
    for (const [type, id] of [['object', 'site_visit'], ['object', 'account'], ['layout', layoutId], ['translation', 'es'], ['automation', sandboxAutomation], ['role', 'sales_rep']] as const) {
      expect(find(components, type, id)!.status, `${type} ${id}`).toBe('unchanged');
    }
    expect(find(components, 'object', 'account')!.items).toEqual({ added: 0, changed: 0, productionOnly: 1 });
    expect(find(components, 'automation', productionAutomation)!.status).toBe('production_only');
    expect(notify).toHaveBeenCalled();
    notify.mockRestore();

    const account: ObjectDef = (await call('admin', 'GET', '/api/objects/account')).json();
    expect(account.fields.map((f) => f.apiName)).toEqual(expect.arrayContaining(['region', 'legacy_code']));
    const layout: PageLayoutDef = (await call('maria', 'GET', '/api/objects/account/layout')).json();
    expect(layout.id).toBe(layoutId);
    // Production's own new field, unknown to the sandbox, is added to the first section like any field created after a layout was saved.
    expect(layout.sections[0]).toEqual({ id: 'territory', title: 'Territory', columns: 1, fields: ['region', 'legacy_code'] });
    expect(layout.sections.flatMap((s) => s.fields).filter((f) => f === 'region')).toHaveLength(1);
    const es: ObjectDef = (await app.inject({ url: '/api/objects/account', headers: { ...sessions.maria, 'x-tito-locale': 'es' } })).json();
    expect(es.label).toBe('Empresa');
    expect(es.fields.find((f) => f.apiName === 'region')!.label).toBe('Región');

    // The new object works in production for the roles granted access in the sandbox, automation included.
    expect((await call('maria', 'POST', '/api/records/site_visit', { fields: { name: 'Manager visit' } })).statusCode).toBe(403);
    const visit = await call('james', 'POST', '/api/records/site_visit', { fields: { name: 'First visit' } });
    expect(visit.statusCode, visit.body).toBe(201);
    await production.jobs.drain();
    expect((await call('james', 'GET', `/api/records/site_visit/${visit.json().record.id}`)).json().record.fields.notes).toBe('Scheduled');
    const rep = (await production.users.getRole('sales_rep'))!;
    expect(rep.permissions.objects.site_visit).toEqual({ read: 'all', create: true, edit: 'own', delete: 'none' });

    const history: DeploymentRecord[] = (await call('admin', 'GET', '/api/deployments')).json();
    expect(history.map((d) => d.status)).toEqual(['succeeded', 'failed', 'failed']);
  });

  it('publishes role invalidation when a deployed role cannot be reindexed', async () => {
    const rep: RoleDef = (await call('sandbox', 'GET', '/api/roles')).json().find((r: RoleDef) => r.id === 'sales_rep');
    const productionRole = (await production.users.getRole('sales_rep'))!;
    const updated = await call('sandbox', 'PUT', '/api/roles/sales_rep', {
      name: rep.name,
      description: rep.description,
      permissions: { ...rep.permissions, fields: { ...rep.permissions.fields, account: { ...rep.permissions.fields?.account, description: 'none' } } },
    });
    expect(updated.statusCode, updated.body).toBe(200);

    const reindex = vi.spyOn(production.records, 'reindexSearch').mockRejectedValueOnce(new Error('temporary reindex failure'));
    const originalNotify = production.users.onRolesChanged;
    const notifyRoles = vi.fn();
    production.users.onRolesChanged = notifyRoles;
    try {
      const res = await deploy([{ type: 'role', id: 'sales_rep' }]);
      expect(res.statusCode).toBe(500);
      expect(reindex).toHaveBeenCalledWith('account');
      expect(notifyRoles).toHaveBeenCalledOnce();
      expect((await production.users.getRole('sales_rep'))?.permissions.fields?.account?.description).toBe('none');
      expect(production.users.fieldsHiddenFromSomeRole('account')).toContain('description');
    } finally {
      reindex.mockRestore();
      production.users.onRolesChanged = originalNotify;
      await production.users.upsertRole(productionRole);
      await call('sandbox', 'PUT', '/api/roles/sales_rep', {
        name: rep.name,
        description: rep.description,
        permissions: rep.permissions,
      });
    }
  });

  it('explains that the message bus may be unavailable when deployment cannot acquire its lock', async () => {
    const exclusive = vi.spyOn(production.bus, 'exclusively').mockResolvedValue(false);
    try {
      const res = await deploy([{ type: 'role', id: 'sales_rep' }]);
      expect(res.statusCode).toBe(409);
      expect(res.json().error.message).toContain('the message bus is unavailable');
      expect(res.json().error.message).toContain('Try again shortly');
    } finally {
      exclusive.mockRestore();
    }
  });

  it('deploys reports, dashboards and apps, which depend on each other', async () => {
    const ok = async (res: Promise<LightMyRequestResponse>) => {
      const r = await res;
      expect(r.statusCode, r.body).toBeLessThan(300);
      return r.json();
    };
    const report = await ok(
      call('sandbox', 'POST', '/api/reports', { name: 'Visits by account', object: 'opportunity', groupBy: { field: 'stage' }, metric: { fn: 'count' }, chart: 'bar' }),
    );
    const dashboard = await ok(call('sandbox', 'POST', '/api/dashboards', { name: 'Field team', widgets: [{ reportId: report.id }] }));
    const created = await ok(call('sandbox', 'POST', '/api/apps', { name: 'Field', nav: [{ type: 'object', object: 'site_visit' }], dashboardId: dashboard.id }));

    const missing = await deploy([
      { type: 'app', id: created.id },
      { type: 'dashboard', id: dashboard.id },
    ]);
    expect(missing.json().error.message).toBe(`Dashboard "Field team": Unknown report ${report.id}`);
    expect((await production.db.all('SELECT id FROM dashboards WHERE id = ?', [dashboard.id])).length).toBe(0);

    const res = await deploy([
      { type: 'app', id: created.id },
      { type: 'dashboard', id: dashboard.id },
      { type: 'report', id: report.id },
    ]);
    expect(res.statusCode, res.body).toBe(201);
    const rendered = (await call('maria', 'GET', `/api/dashboards/${dashboard.id}`)).json();
    expect(rendered.dashboard).toMatchObject({ name: 'Field team' });
    // Owned by the sandbox user who built it, who exists in production too (users are copied into sandboxes).
    const owner = await production.db.get<{ email: string }>('SELECT u.email FROM dashboards d JOIN users u ON u.id = d.created_by WHERE d.id = ?', [dashboard.id]);
    expect(owner?.email).toBe('admin@titoforce.example');
    const apps: { id: string; dashboardId: string | null }[] = (await call('maria', 'GET', '/api/apps')).json();
    expect(apps.find((a) => a.id === created.id)).toMatchObject({ dashboardId: dashboard.id });
  });

  it('deploys joined tables, which production then serves over GraphQL', async () => {
    const definition = {
      apiName: 'deal_accounts',
      name: 'Deal accounts',
      sources: [
        { alias: 'o', object: 'opportunity' },
        { alias: 'a', object: 'account', join: { from: 'o', field: 'account', direction: 'parent' } },
      ],
      columns: [
        { source: 'o', field: 'name' },
        { source: 'a', field: 'name' },
      ],
    };
    const created = await call('sandbox', 'POST', '/api/joined-tables', definition);
    expect(created.statusCode, created.body).toBe(201);
    const table = created.json();
    expect(find(await compare(), 'joined_table', table.id)).toMatchObject({ status: 'new', label: 'Deal accounts' });

    const taken = await call('admin', 'POST', '/api/joined-tables', { ...definition, name: 'Production deals' });
    expect(taken.statusCode).toBe(201);
    const conflict = await deploy([{ type: 'joined_table', id: table.id }]);
    expect(conflict.statusCode).toBe(400);
    expect(conflict.json().error.message).toBe('Joined table "Deal accounts": production has another joined table named deal_accounts');
    await call('admin', 'DELETE', `/api/joined-tables/${taken.json().id}`);

    const res = await deploy([{ type: 'joined_table', id: table.id }]);
    expect(res.statusCode, res.body).toBe(201);
    const graph = await call('maria', 'POST', '/api/graphql', { query: '{ table_deal_accounts(pageSize: 2) { name rows { o_name a_name } } }' });
    expect(graph.json()).toMatchObject({ data: { table_deal_accounts: { name: 'Deal accounts' } } });
    expect(graph.json().data.table_deal_accounts.rows).toHaveLength(2);
  });

  it('refuses deployments that would change field types, select nothing new, or come from the wrong place', async () => {
    expect((await call('sandbox', 'DELETE', '/api/objects/account/fields/region')).statusCode).toBe(200);
    expect((await call('sandbox', 'POST', '/api/objects/account/fields', { label: 'Region', type: 'text' })).statusCode).toBe(201);
    const typeChange = await deploy([{ type: 'object', id: 'account' }]);
    expect(typeChange.json().error.message).toBe('Object "Account": Changing the type of Region is not supported; create a new field instead');

    const before = (await call('admin', 'GET', '/api/deployments')).json().length;
    const unchanged = await deploy([{ type: 'object', id: 'contact' }]);
    expect(unchanged.json().error).toMatchObject({ code: 'nothing_to_deploy' });
    expect((await call('admin', 'GET', '/api/deployments')).json()).toHaveLength(before);

    expect((await deploy([{ type: 'automation', id: productionAutomation }])).json().error.message).toMatch(/is not in the sandbox/);
    expect((await deploy([{ type: 'object', id: 'contact' }], 'maria')).statusCode).toBe(403);
    const fromSandbox = await deploy([{ type: 'object', id: 'contact' }], 'sandbox');
    expect(fromSandbox.json().error.message).toBe('Sandboxes are managed from the production organization');
  });

  it("recalculates production's records when a deployment changes their formulas", async () => {
    const opportunities = async () =>
      (await production.db.all<{ data: unknown }>("SELECT data FROM records WHERE object_api_name = 'opportunity'")).map((r) =>
        parseJson<{ amount?: number | null; double_amount?: number | null }>(r.data, {}),
      );
    const added = await call('sandbox', 'POST', '/api/objects/opportunity/fields', { label: 'Double Amount', type: 'formula', formula: 'BLANKVALUE(amount, 0) * 2', formulaType: 'currency' });
    expect(added.statusCode, added.body).toBe(201);
    expect((await deploy([{ type: 'object', id: 'opportunity' }])).statusCode).toBe(201);
    const deployed = await opportunities();
    expect(deployed.length).toBeGreaterThan(0);
    for (const o of deployed) expect(o.double_amount).toBeCloseTo((o.amount ?? 0) * 2, 2);

    const changed = await call('sandbox', 'PATCH', '/api/objects/opportunity/fields/double_amount', { formula: 'BLANKVALUE(amount, 0) * 3' });
    expect(changed.statusCode, changed.body).toBe(200);
    expect((await deploy([{ type: 'object', id: 'opportunity' }])).statusCode).toBe(201);
    for (const o of await opportunities()) expect(o.double_amount).toBeCloseTo((o.amount ?? 0) * 3, 2);
  });

  it('deploys sharing rules with the roles they need, and refuses changes that would show a role values it cannot see', async () => {
    const ok = async (res: Promise<LightMyRequestResponse>) => {
      const r = await res;
      expect(r.statusCode, r.body).toBeLessThan(300);
      return r.json();
    };
    const roleOf = async (who: string, id: string): Promise<RoleDef> => (await call(who, 'GET', '/api/roles')).json().find((r: RoleDef) => r.id === id);
    await ok(call('sandbox', 'PUT', '/api/roles/inside_sales', { name: 'Inside Sales', description: '', permissions: (await roleOf('sandbox', 'sales_rep')).permissions }));
    const rule = await ok(
      call('sandbox', 'POST', '/api/sharing-rules', {
        object: 'opportunity',
        name: 'Manager deals',
        description: '',
        type: 'owner',
        ownerRoles: ['sales_manager'],
        criteria: null,
        shareWith: ['inside_sales'],
        access: 'read',
        active: true,
      }),
    );
    expect(find(await compare(), 'sharing_rule', rule.id)).toMatchObject({ status: 'new', label: 'Manager deals', object: 'opportunity' });
    expect((await deploy([{ type: 'sharing_rule', id: rule.id }])).json().error.message).toBe('Sharing rule "Manager deals": Unknown role inside_sales');
    const deployed = await deploy([
      { type: 'sharing_rule', id: rule.id },
      { type: 'role', id: 'inside_sales' },
    ]);
    expect(deployed.statusCode, deployed.body).toBe(201);
    expect((await call('admin', 'GET', '/api/sharing-rules')).json()).toContainEqual(expect.objectContaining({ id: rule.id, name: 'Manager deals', shareWith: ['inside_sales'] }));

    // Production hides Next Step from sales reps, while the sandbox adds a formula that would show it to them.
    const rep = await roleOf('admin', 'sales_rep');
    await ok(call('admin', 'PUT', '/api/roles/sales_rep', { name: rep.name, description: rep.description, permissions: { ...rep.permissions, fields: { opportunity: { next_step: 'none' } } } }));
    await ok(call('sandbox', 'POST', '/api/objects/opportunity/fields', { label: 'Next Step Copy', type: 'formula', formula: 'next_step', formulaType: 'text' }));
    const res = await deploy([{ type: 'object', id: 'opportunity' }]);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toBe(`Object "Opportunity": Formula Opportunity Next Step Copy is calculated from Next Step, which the ${rep.name} role cannot see; hide it as well`);
    expect(production.metadata.require('opportunity').fields.map((f) => f.apiName)).not.toContain('next_step_copy');
  });

  describe('deletions and undo', () => {
    type Ref = { type: DeployComponent['type']; id: string };
    const ok = async (res: Promise<LightMyRequestResponse>) => {
      const r = await res;
      expect(r.statusCode, r.body).toBeLessThan(300);
      return r.json();
    };
    const run = (components: Ref[], deletions: Ref[]) => call('admin', 'POST', `/api/sandboxes/${sandboxId}/deploy`, { components, deletions });
    const undo = (id: string, who = 'admin') => call(who, 'POST', `/api/deployments/${id}/undo`);
    const history = async (): Promise<DeploymentRecord[]> => (await call('admin', 'GET', '/api/deployments')).json();
    /** Production's configuration as stored, without timestamps. */
    const configuration = async () => {
      const out: Record<string, unknown[]> = {};
      const order: Record<string, string> = { objects: 'api_name', fields: 'object_api_name, api_name', translations: 'locale, key' };
      for (const table of ['objects', 'fields', 'page_layouts', 'translations', 'apps', 'automations', 'reports', 'dashboards', 'joined_tables', 'agents', 'roles', 'sharing_rules', 'list_views']) {
        const rows = await production.db.all<Record<string, unknown>>(`SELECT * FROM ${table} ORDER BY ${order[table] ?? 'id'}`);
        out[table] = rows.map(({ updated_at: _u, sort_order: _s, ...r }) => {
          for (const k of ['definition', 'permissions']) {
            if (!(k in r)) continue;
            const { updatedAt: _ua, createdAt: _ca, sortOrder: _so, ...def } = parseJson<Record<string, unknown>>(r[k], {});
            r[k] = def;
          }
          return r;
        });
      }
      return out;
    };

    it('clears automation run history on ordinary deletion', async () => {
      const automation = await ok(
        call('admin', 'POST', '/api/automations', {
          name: 'Ordinary delete',
          object: 'account',
          trigger: { type: 'created' },
          conditions: null,
          actions: [{ type: 'update_record', fields: { description: 'Updated' } }],
          active: true,
        }),
      );
      await production.db.run(
        'INSERT INTO automation_runs (id, automation_id, record_id, status, detail, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        ['arn_ordinary_delete', automation.id, null, 'success', JSON.stringify({ actions: [] }), null, '2025-01-01T00:00:00.000Z'],
      );

      expect((await call('admin', 'DELETE', `/api/automations/${automation.id}`)).statusCode).toBe(200);
      expect(await production.automations.runs({ automationId: automation.id })).toEqual([]);
    });

    it('deletes selected components only production has, and puts them back when undone', async () => {
      await ok(call('admin', 'POST', '/api/objects', { label: 'Old Thing', pluralLabel: 'Old Things' }));
      const automation = await ok(
        call('admin', 'POST', '/api/automations', { name: 'Old automation', object: 'old_thing', trigger: { type: 'created' }, conditions: null, actions: [{ type: 'update_record', fields: { name: 'x' } }], active: true }),
      );
      const view = await ok(call('admin', 'POST', '/api/views', { object: 'old_thing', name: 'My old things', shared: true, columns: ['name'], filters: null, sort: null, type: 'list' }));
      const listed = await compare();
      expect(find(listed, 'object', 'old_thing')!.status).toBe('production_only');
      expect(find(listed, 'field', 'account.legacy_code')).toMatchObject({ status: 'production_only', label: 'Legacy Code', objectLabel: 'Account' });
      const withView = await run([], [{ type: 'object', id: 'old_thing' }]);
      expect(withView.statusCode).toBe(409);
      expect(withView.json().error.message).toContain('List view "My old things"');
      expect(await production.db.get('SELECT id FROM automations WHERE id = ?', [automation.id])).toBeDefined();
      await ok(call('admin', 'DELETE', `/api/views/${view.id}`));

      const withAutomation = await run([], [{ type: 'object', id: 'old_thing' }]);
      expect(withAutomation.statusCode).toBe(409);
      expect(withAutomation.json().error.message).toContain('Automation "Old automation" would also be deleted');
      expect(await production.db.get('SELECT id FROM automations WHERE id = ?', [automation.id])).toBeDefined();

      const implicit: PageLayoutDef = (await call('admin', 'GET', '/api/objects/old_thing/layouts')).json().layouts[0];
      const layout = await ok(call('admin', 'PUT', '/api/objects/old_thing/layouts/default', {
        name: implicit.name, isDefault: true, highlights: implicit.highlights, sections: implicit.sections,
        relatedLists: implicit.relatedLists, roleIds: [],
      }));
      const withLayout = await run([], [{ type: 'object', id: 'old_thing' }, { type: 'automation', id: automation.id }]);
      expect(withLayout.statusCode).toBe(409);
      expect(withLayout.json().error.message).toContain(`Page layout "${layout.name}" would also be deleted`);
      expect(await production.db.get('SELECT id FROM page_layouts WHERE id = ?', [layout.id])).toBeDefined();

      const rule = await ok(call('admin', 'POST', '/api/sharing-rules', {
        object: 'old_thing', name: 'Old sharing', description: '', type: 'owner', ownerRoles: ['sales_manager'],
        criteria: null, shareWith: ['sales_rep'], access: 'read', active: true,
      }));
      const withRule = await run([], [
        { type: 'object', id: 'old_thing' }, { type: 'automation', id: automation.id }, { type: 'layout', id: layout.id },
      ]);
      expect(withRule.statusCode).toBe(409);
      expect(withRule.json().error.message).toContain('Sharing rule "Old sharing" would also be deleted');
      expect(await production.db.get('SELECT id FROM sharing_rules WHERE id = ?', [rule.id])).toBeDefined();

      await ok(call('admin', 'PUT', '/api/translations/es', { entries: [
        { key: 'field.account.legacy_code.label', value: 'Código' },
        { key: 'object.old_thing.label', value: 'Antiguo' },
      ] }));
      const withTranslation = await run([], [{ type: 'field', id: 'account.legacy_code' }]);
      expect(withTranslation.statusCode).toBe(409);
      expect(withTranslation.json().error.message).toContain('Translations "es" would lose labels');
      expect(production.metadata.field('account', 'legacy_code')).toBeDefined();
      await ok(call('admin', 'PUT', '/api/translations/es', { entries: [
        { key: 'field.account.legacy_code.label', value: null },
        { key: 'object.old_thing.label', value: null },
      ] }));

      const role = (await production.db.get<{ permissions: string }>('SELECT permissions FROM roles WHERE id = ?', ['admin']))!;
      const permissions = JSON.parse(role.permissions);
      const fields = permissions.fields ?? {};
      const withFieldPermission = JSON.stringify({ ...permissions, fields: { ...fields, account: { ...fields.account, legacy_code: 'none' } } });
      await production.db.run('UPDATE roles SET permissions = ? WHERE id = ?', [withFieldPermission, 'admin']);
      try {
        const withPermissions = await run([], [{ type: 'field', id: 'account.legacy_code' }]);
        expect(withPermissions.statusCode).toBe(409);
        expect(withPermissions.json().error.message).toContain('Role "');
        expect((await production.db.get<{ permissions: string }>('SELECT permissions FROM roles WHERE id = ?', ['admin']))!.permissions).toBe(withFieldPermission);
      } finally {
        await production.db.run('UPDATE roles SET permissions = ? WHERE id = ?', [role.permissions, 'admin']);
      }
      const before = await configuration();
      await production.db.run(
        'INSERT INTO automation_runs (id, automation_id, record_id, status, detail, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        ['arn_preserved_deployment', productionAutomation, null, 'success', JSON.stringify({ actions: [] }), null, '2025-01-01T00:00:00.000Z'],
      );
      const historyBefore = await production.automations.runs({ automationId: productionAutomation });
      expect(historyBefore).toHaveLength(1);
      expect(historyBefore[0]!.automationName).toBe('Production only');

      const res = await run([], [
        { type: 'object', id: 'old_thing' },
        { type: 'field', id: 'account.legacy_code' },
        { type: 'automation', id: productionAutomation },
        { type: 'automation', id: automation.id },
        { type: 'layout', id: layout.id },
        { type: 'sharing_rule', id: rule.id },
      ]);
      expect(res.statusCode, res.body).toBe(201);
      const { deployment } = res.json() as { deployment: DeploymentRecord };
      expect(deployment.components).toEqual(expect.arrayContaining([
        expect.objectContaining({ type: 'automation', id: productionAutomation, action: 'delete' }),
        expect.objectContaining({ type: 'field', id: 'account.legacy_code', action: 'delete' }),
        expect.objectContaining({ type: 'object', id: 'old_thing', action: 'delete' }),
        expect.objectContaining({ type: 'automation', id: automation.id, action: 'delete' }),
        expect.objectContaining({ type: 'layout', id: layout.id, action: 'delete' }),
        expect.objectContaining({ type: 'sharing_rule', id: rule.id, action: 'delete' }),
      ]));
      expect((await history())[0]!.components).toEqual(deployment.components);
      expect(production.metadata.get('old_thing')).toBeUndefined();
      expect(production.metadata.require('account').fields.map((f) => f.apiName)).not.toContain('legacy_code');
      expect(await production.db.all('SELECT id FROM automations WHERE id IN (?, ?)', [automation.id, productionAutomation])).toEqual([]);
      expect(await production.automations.runs({ automationId: productionAutomation })).toMatchObject([
        { id: 'arn_preserved_deployment', automationId: productionAutomation, automationName: '(deleted)' },
      ]);

      expect((await undo(deployment.id, 'maria')).statusCode).toBe(403);
      const undone = await undo(deployment.id);
      expect(undone.statusCode, undone.body).toBe(201);
      expect(await configuration()).toEqual(before);
      expect(await production.automations.runs({ automationId: productionAutomation })).toEqual(historyBefore);
      const [last, original] = await history();
      expect(last).toMatchObject({ status: 'succeeded', undoOf: deployment.id, canUndo: false });
      expect(last!.components).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'object', id: 'old_thing', action: 'restore' }), expect.objectContaining({ id: automation.id, action: 'restore' })]));
      expect(original).toMatchObject({ id: deployment.id, canUndo: false, undoneBy: 'Alex Morgan' });
      expect((await undo(deployment.id)).statusCode).toBe(409);
    });

    it('allows deletion of a selected language together with a field whose labels it contains', async () => {
      await ok(call('admin', 'PUT', '/api/translations/fr', { entries: [{ key: 'field.account.legacy_code.label', value: 'Code' }] }));
      const { deployment } = await ok(run([], [{ type: 'field', id: 'account.legacy_code' }, { type: 'translation', id: 'fr' }]));
      expect(deployment.components).toEqual(expect.arrayContaining([
        expect.objectContaining({ type: 'field', id: 'account.legacy_code', action: 'delete' }),
        expect.objectContaining({ type: 'translation', id: 'fr', action: 'delete' }),
      ]));
      await ok(undo(deployment.id));
      await ok(call('admin', 'PUT', '/api/translations/fr', { entries: [{ key: 'field.account.legacy_code.label', value: null }] }));
    });

    it('undoes additions and changes together', async () => {
      await ok(call('sandbox', 'POST', '/api/objects', { label: 'Tour', pluralLabel: 'Tours' }));
      await ok(call('sandbox', 'POST', '/api/objects/contact/fields', { label: 'Shoe Size', type: 'number' }));
      await ok(call('sandbox', 'PATCH', '/api/objects/contact', { pluralLabel: 'People' }));
      const tours = await ok(call('sandbox', 'POST', '/api/reports', { name: 'Tours', object: 'tour', groupBy: { field: 'owner_id' }, metric: { fn: 'count' }, chart: 'bar' }));
      await ok(call('sandbox', 'PUT', '/api/translations/es', { entries: [{ key: 'object.contact.label', value: 'Persona' }] }));
      const before = await configuration();
      const { deployment } = await ok(run([{ type: 'object', id: 'tour' }, { type: 'object', id: 'contact' }, { type: 'report', id: tours.id }, { type: 'translation', id: 'es' }], []));
      expect(production.metadata.require('contact').pluralLabel).toBe('People');
      await ok(undo(deployment.id));
      expect(await configuration()).toEqual(before);
      expect(production.metadata.get('tour')).toBeUndefined();
    });

    it('refuses to undo a new object when later components would be deleted with it', async () => {
      await ok(call('sandbox', 'POST', '/api/objects', { label: 'Undo Baseline', pluralLabel: 'Undo Baselines' }));
      const { deployment: baselineDeployment } = await ok(run([{ type: 'object', id: 'undo_baseline' }], []));
      expect((await undo(baselineDeployment.id)).statusCode).toBe(201);
      expect(production.metadata.get('undo_baseline')).toBeUndefined();
      expect(await production.db.all('SELECT * FROM list_views WHERE object_api_name = ?', ['undo_baseline'])).toEqual([]);

      await ok(call('sandbox', 'POST', '/api/objects', { label: 'Undo Guard', pluralLabel: 'Undo Guards' }));
      const { deployment } = await ok(run([{ type: 'object', id: 'undo_guard' }], []));
      const automation = await ok(
        call('admin', 'POST', '/api/automations', {
          name: 'Later automation',
          object: 'undo_guard',
          trigger: { type: 'created' },
          conditions: null,
          actions: [{ type: 'update_record', fields: { name: 'x' } }],
          active: true,
        }),
      );

      const refused = await undo(deployment.id);
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error.message).toMatch(/Automation "Later automation" was changed after this deployment/);
      expect(production.metadata.get('undo_guard')).toBeDefined();
      expect(await production.db.get('SELECT id FROM automations WHERE id = ?', [automation.id])).toBeDefined();

      await ok(call('sandbox', 'POST', '/api/objects', { label: 'Undo View Guard', pluralLabel: 'Undo View Guards' }));
      const { deployment: viewDeployment } = await ok(run([{ type: 'object', id: 'undo_view_guard' }], []));
      const view = await ok(call('admin', 'POST', '/api/views', { object: 'undo_view_guard', name: 'Later view', shared: true, columns: ['name'], filters: null, sort: null, type: 'list' }));
      const refusedView = await undo(viewDeployment.id);
      expect(refusedView.statusCode).toBe(409);
      expect(refusedView.json().error.message).toMatch(/has list views that changed after this deployment/);
      expect(production.metadata.get('undo_view_guard')).toBeDefined();
      expect(await production.db.get('SELECT id FROM list_views WHERE id = ?', [view.id])).toBeDefined();
    });

    it('never loses data: refuses to delete or undo what holds records or values', async () => {
      const { deployment } = await ok(run([{ type: 'object', id: 'tour' }, { type: 'object', id: 'contact' }], []));
      const tour = await ok(call('admin', 'POST', '/api/records/tour', { fields: { name: 'Factory' } }));
      const refused = await undo(deployment.id);
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error.message).toBe('Object "Tour": Tour has 1 record; delete them or the object in Setup first');
      await ok(call('admin', 'DELETE', `/api/records/tour/${tour.record.id}`));
      const contact = (await production.db.get<{ id: string }>("SELECT id FROM records WHERE object_api_name = 'contact' LIMIT 1"))!;
      await ok(call('admin', 'PATCH', `/api/records/contact/${contact.id}`, { fields: { shoe_size: 42 } }));
      expect((await undo(deployment.id)).json().error.message).toBe('Object "Contact": 1 Contact record has a value in Shoe Size; clear the values or delete the field in Setup first');
      expect((await history())[0]).toMatchObject({ status: 'failed', undoOf: deployment.id });
      await ok(call('admin', 'PATCH', `/api/records/contact/${contact.id}`, { fields: { shoe_size: null } }));
      await ok(undo(deployment.id));

      const account = (await production.db.get<{ id: string }>("SELECT id FROM records WHERE object_api_name = 'account' LIMIT 1"))!;
      await ok(call('admin', 'PATCH', `/api/records/account/${account.id}`, { fields: { legacy_code: 'A1' } }));
      expect((await run([], [{ type: 'field', id: 'account.legacy_code' }])).json().error.message).toContain('1 Account record has a value in Legacy Code');
      await ok(call('admin', 'PATCH', `/api/records/account/${account.id}`, { fields: { legacy_code: null } }));
    });

    it.skipIf(!process.env.TITO_TEST_DATABASE_URL)('waits for ordinary record writes before checking deletions and undo', async () => {
      const by = await principal(production, 'admin');
      const heldCreate = async (object: string, fields: Record<string, unknown>, remove: () => Promise<LightMyRequestResponse>) => {
        let release!: () => void;
        let entered!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const inserted = new Promise<void>((resolve) => { entered = resolve; });
        const writing = production.records.create(by, object, fields, { afterInsert: async () => { entered(); await gate; } });
        await inserted;
        const deleting = remove();
        try {
          await vi.waitFor(async () => {
            const waiting = await production.db.get<{ c: string }>(
              "SELECT COUNT(*) AS c FROM pg_stat_activity WHERE wait_event = 'advisory' AND query LIKE 'SELECT pg_advisory_xact_lock(%'",
            );
            expect(Number(waiting?.c)).toBeGreaterThan(0);
          });
        } finally {
          release();
        }
        const record = await writing;
        const response = await deleting;
        expect(response.statusCode, response.body).toBe(400);
        expect(response.json().error.message).toMatch(/record.*(value|delete)/);
        await production.records.delete(by, object, record.id);
      };

      await heldCreate('account', { name: 'Has code', legacy_code: 'A' }, () => run([], [{ type: 'field', id: 'account.legacy_code' }]));
      expect(production.metadata.field('account', 'legacy_code')).toBeDefined();

      await ok(call('sandbox', 'POST', '/api/objects', { label: 'Concurrent Undo', pluralLabel: 'Concurrent Undos' }));
      const { deployment } = await ok(run([{ type: 'object', id: 'concurrent_undo' }], []));
      await heldCreate('concurrent_undo', { name: 'New record' }, () => undo(deployment.id));
      expect(production.metadata.get('concurrent_undo')).toBeDefined();
    });

    it.skipIf(!process.env.TITO_TEST_DATABASE_URL)('rejects writes prepared with metadata deleted before their transaction', async () => {
      const by = await principal(production, 'admin');
      const internals = production.records as unknown as { validateReferences: (...args: unknown[]) => Promise<void> };
      const validate = internals.validateReferences.bind(production.records);
      const delayedWrite = async (write: () => Promise<unknown>, change: () => Promise<unknown>) => {
        let release!: () => void;
        let entered!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const ready = new Promise<void>((resolve) => { entered = resolve; });
        const spy = vi.spyOn(internals, 'validateReferences').mockImplementation(async (...args) => {
          entered();
          await gate;
          await validate(...args);
        });
        const writing = write();
        try {
          await ready;
          await change();
        } finally {
          release();
          spy.mockRestore();
        }
        await expect(writing).rejects.toThrow(/Configuration .* changed/);
      };

      await ok(call('admin', 'POST', '/api/objects', { label: 'Stale Object', pluralLabel: 'Stale Objects' }));
      await delayedWrite(
        () => production.records.create(by, 'stale_object', { name: 'Too late' }),
        () => ok(run([], [{ type: 'object', id: 'stale_object' }])),
      );
      expect(await production.db.get('SELECT id FROM records WHERE object_api_name = ?', ['stale_object'])).toBeUndefined();

      await ok(call('sandbox', 'POST', '/api/objects', { label: 'Stale Field Object', pluralLabel: 'Stale Field Objects' }));
      await ok(run([{ type: 'object', id: 'stale_field_object' }], []));
      await ok(call('sandbox', 'POST', '/api/objects/stale_field_object/fields', { label: 'Stale Code', type: 'text' }));
      const { deployment } = await ok(run([{ type: 'object', id: 'stale_field_object' }], []));
      const record = await production.records.create(by, 'stale_field_object', { name: 'Existing' });
      await delayedWrite(
        () => production.records.update(by, 'stale_field_object', record.id, { stale_code: 'Too late' }),
        () => ok(undo(deployment.id)),
      );
      expect((await production.records.getRaw(record.id))!.fields.stale_code).toBeUndefined();

      await production.metadata.createCustomObject({ label: 'Stale Revision', apiName: 'stale_revision_object' });
      await production.metadata.addField('stale_revision_object', { apiName: 'revision_code', label: 'Revision Code', type: 'text' });
      const revisionRecord = await production.records.create(by, 'stale_revision_object', { name: 'Existing' });
      await delayedWrite(
        () => production.records.update(by, 'stale_revision_object', revisionRecord.id, { revision_code: 'Too late' }),
        () => production.metadata.updateField('stale_revision_object', 'revision_code', { label: 'Revised Code' }),
      );
      expect((await production.records.getRaw(revisionRecord.id))!.fields.revision_code).toBeUndefined();
    });

    it('refuses deletions that break other components, and undoing what changed since', async () => {
      const report = await ok(call('admin', 'POST', '/api/reports', { name: 'By code', object: 'account', groupBy: { field: 'legacy_code' }, metric: { fn: 'count' }, chart: 'bar' }));
      const before = await configuration();
      const broken = await run([], [{ type: 'field', id: 'account.legacy_code' }]);
      expect(broken.statusCode).toBe(400);
      expect(broken.json().error.message).toMatch(/^Report "By code": /);
      expect(await configuration()).toEqual(before);
      // Together with the report it works.
      const { deployment } = await ok(run([], [{ type: 'field', id: 'account.legacy_code' }, { type: 'report', id: report.id }]));
      await ok(call('admin', 'PATCH', '/api/objects/account', { description: 'Edited later' }));
      expect((await undo(deployment.id)).json().error.message).toBe('Object "Account" was changed after this deployment, so it can no longer be undone');

      expect((await run([], [{ type: 'object', id: 'contact' }])).json().error.message).toMatch(/is not a component that only production has/);
      expect((await run([], [])).statusCode).toBe(400);
    });

    it('requires document currency options to match production settings before deploying', async () => {
      const configure = (who: string, currency: string) => call(who, 'PUT', '/api/currencies', { add: [{ currency, rate: 1.2 }] });
      expect([200, 204, 404]).toContain((await call('sandbox', 'DELETE', '/api/objects/opportunity/fields/next_step_copy')).statusCode);
      const single = await call('admin', 'POST', '/api/sandboxes', { name: 'single-currency', type: 'developer' });
      expect(single.statusCode, single.body).toBe(202);
      await platform.idle();
      await signIn('single', 'admin@titoforce.example', 'default--single-currency');
      expect((await configure('sandbox', 'EUR')).statusCode).toBe(200);
      expect((await call('sandbox', 'PATCH', '/api/objects/opportunity', { description: 'Sandbox changes' })).statusCode).toBe(200);
      expect((await call('sandbox', 'PATCH', '/api/objects/contact', { description: 'Contact changes' })).statusCode).toBe(200);
      const before = production.metadata.require('opportunity');
      const contactBefore = production.metadata.require('contact');

      const disabled = await deploy([{ type: 'object', id: 'contact' }, { type: 'object', id: 'opportunity' }]);
      expect(disabled.statusCode).toBe(400);
      expect(disabled.json().error.message).toContain('Currency options must match production currency settings');
      expect(production.metadata.require('opportunity')).toEqual(before);
      expect(production.metadata.require('contact')).toEqual(contactBefore);
      expect(production.metadata.field('opportunity', 'currency_code')).toBeUndefined();

      expect((await configure('admin', 'GBP')).statusCode).toBe(200);
      expect((await call('single', 'PATCH', '/api/objects/opportunity', { description: 'Single-currency change' })).statusCode).toBe(200);
      const singleDeploy = () => call('admin', 'POST', `/api/sandboxes/${single.json().id}/deploy`, { components: [{ type: 'object', id: 'opportunity' }] });
      const retained = await singleDeploy();
      expect(retained.statusCode, retained.body).toBe(201);
      expect(production.metadata.field('opportunity', 'currency_code')).toMatchObject({ isCustom: false, options: [{ value: 'USD' }, { value: 'GBP' }] });
      expect(currencyDocument(production.metadata, 'opportunity')).toBe('opportunity');
      expect(production.metadata.require('opportunity').description).toBe('Single-currency change');
      expect((await call('single', 'POST', '/api/objects/opportunity/fields', { label: 'Currency Code', type: 'picklist', options: [{ value: 'USD' }, { value: 'EUR' }] })).statusCode).toBe(201);
      const customCollision = await singleDeploy();
      expect(customCollision.statusCode).toBe(400);
      expect(customCollision.json().error.message).toContain('a custom field cannot replace it');
      expect(production.metadata.field('opportunity', 'currency_code')!.options!.map((o) => o.value)).toEqual(['USD', 'GBP']);
      expect(currencyDocument(production.metadata, 'opportunity')).toBe('opportunity');
      const different = await deploy([{ type: 'object', id: 'opportunity' }]);
      expect(different.statusCode).toBe(400);
      expect(production.metadata.field('opportunity', 'currency_code')!.options!.map((o) => o.value)).toEqual(['USD', 'GBP']);
      expect(production.metadata.require('opportunity').description).toBe('Single-currency change');

      expect((await configure('admin', 'EUR')).statusCode).toBe(200);
      const missingProductionOption = await deploy([{ type: 'object', id: 'opportunity' }]);
      expect(missingProductionOption.statusCode).toBe(400);
      expect(production.metadata.field('opportunity', 'currency_code')!.options!.map((o) => o.value)).toEqual(['USD', 'GBP', 'EUR']);

      expect((await configure('sandbox', 'GBP')).statusCode).toBe(200);
      const matching = await deploy([{ type: 'object', id: 'opportunity' }]);
      expect(matching.statusCode, matching.body).toBe(201);
      expect(production.metadata.require('opportunity').description).toBe('Sandbox changes');
      expect(production.metadata.field('opportunity', 'currency_code')!.options!.map((o) => o.value)).toEqual(['USD', 'EUR', 'GBP']);

      expect((await call('sandbox', 'POST', '/api/objects', { label: 'Currency Note', pluralLabel: 'Currency Notes' })).statusCode).toBe(201);
      expect((await call('sandbox', 'POST', '/api/objects/currency_note/fields', { label: 'Currency Code', type: 'text' })).statusCode).toBe(201);
      const custom = await deploy([{ type: 'object', id: 'currency_note' }]);
      expect(custom.statusCode, custom.body).toBe(201);
      expect(production.metadata.field('currency_note', 'currency_code')).toMatchObject({ isCustom: true, type: 'text' });
    });
  });
});
