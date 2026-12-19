import type { JoinedTableInput } from '@titoforce/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.ts';
import { systemPrincipal } from '../src/platform/principal.ts';
import type { Services } from '../src/services.ts';
import { createTestServices, principal } from './helpers.ts';

let s: Services;
let app: FastifyInstance;
const cookies: Record<string, string> = {};
const JSON_HEADERS = { 'content-type': 'application/json' };
const system = systemPrincipal();

async function login(key: string): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: `${key}@titoforce.example`, password: 'titoforce' } });
  expect(res.statusCode).toBe(200);
  return `tf_session=${res.cookies.find((c) => c.name === 'tf_session')!.value}`;
}

async function gql(user: string, query: string, variables?: Record<string, unknown>) {
  const res = await app.inject({ method: 'POST', url: '/api/graphql', headers: { ...JSON_HEADERS, cookie: cookies[user]! }, payload: { query, variables } });
  return { status: res.statusCode, body: res.json() as { data?: Record<string, any>; errors?: { message: string; extensions?: { code?: string } }[] } };
}

const dealsWithAccounts: JoinedTableInput = {
  apiName: 'deals_with_accounts',
  name: 'Deals with accounts',
  description: '',
  sources: [
    { alias: 'o', object: 'opportunity' },
    { alias: 'a', object: 'account', join: { from: 'o', field: 'account', direction: 'parent' } },
  ],
  columns: [
    { source: 'o', field: 'name' },
    { source: 'o', field: 'amount', label: 'Deal size' },
    { source: 'a', field: 'name' },
    { source: 'a', field: 'industry' },
    { source: 'o', field: 'owner_id' },
  ],
  sort: { column: 'o_amount', dir: 'desc' },
};

const timeOff: JoinedTableInput = {
  apiName: 'time_off_by_employee',
  name: 'Time off by employee',
  description: '',
  sources: [
    { alias: 't', object: 'time_off_request' },
    { alias: 'e', object: 'employee', join: { from: 't', field: 'employee', direction: 'parent', required: true } },
  ],
  columns: [
    { source: 't', field: 'type' },
    { source: 't', field: 'days' },
    { source: 'e', field: 'name' },
    { source: 'e', field: 'salary' },
  ],
  sort: null,
};

beforeAll(async () => {
  s = await createTestServices();
  app = await buildApp(s);
  for (const key of ['admin', 'maria', 'noah', 'hannah']) cookies[key] = await login(key);
});
afterAll(async () => {
  await app?.close();
  await s?.close();
});

describe('joined tables', () => {
  it('joins parents into a denormalized table, in the saved order', async () => {
    const table = await s.joinedTables.create(dealsWithAccounts, null);
    const res = await s.joinedTables.run(system, table, { pageSize: 500 });
    const opps = await s.records.query(system, 'opportunity', { pageSize: 500 });
    expect(res.total).toBe(opps.total);
    expect(res.columns.map((c) => c.key)).toEqual(['o_name', 'o_amount', 'a_name', 'a_industry', 'o_owner_id']);
    expect(res.columns[1]!.label).toBe('Deal size');
    const amounts = res.rows.map((r) => Number(r.values.o_amount ?? -1));
    expect(amounts).toEqual([...amounts].sort((x, y) => y - x));
    for (const row of res.rows) {
      const opp = opps.records.find((r) => r.id === row.ids.o)!;
      expect(row.values.o_name).toBe(opp.name);
      expect(row.ids.a).toBe(opp.fields.account ?? null);
      if (row.ids.a) expect(row.values.a_name).toBe((await s.records.get(system, 'account', row.ids.a)).name);
      expect(res.refs[row.values.o_owner_id as string]?.object).toBe('user');
    }
  });

  it('repeats a parent for each of its children, keeping parents without children unless the join is required', async () => {
    const accounts = await s.records.query(system, 'account', { pageSize: 500 });
    const opps = await s.records.query(system, 'opportunity', { pageSize: 500 });
    const withAccount = opps.records.filter((o) => o.fields.account);
    const childless = accounts.records.filter((a) => !withAccount.some((o) => o.fields.account === a.id));
    const input: JoinedTableInput = {
      apiName: 'accounts_and_deals',
      name: 'Accounts and deals',
      description: '',
      sources: [
        { alias: 'a', object: 'account' },
        { alias: 'o', object: 'opportunity', join: { from: 'a', field: 'account', direction: 'child' } },
      ],
      columns: [
        { source: 'a', field: 'name' },
        { source: 'o', field: 'name' },
      ],
      sort: null,
    };
    const table = s.joinedTables.validate(input);
    const now = new Date().toISOString();
    const outer = await s.joinedTables.run(system, { ...table, id: '', createdAt: now, updatedAt: now }, { pageSize: 500 });
    expect(outer.total).toBe(withAccount.length + childless.length);
    expect(outer.rows.filter((r) => r.ids.o === null)).toHaveLength(childless.length);
    const inner = await s.joinedTables.run(system, { ...table, sources: [table.sources[0]!, { ...table.sources[1]!, join: { ...table.sources[1]!.join!, required: true } }], id: '', createdAt: now, updatedAt: now });
    expect(inner.total).toBe(withAccount.length);
  });

  it('applies each source\'s filters', async () => {
    const won = await s.records.query(system, 'opportunity', { filters: { match: 'all', rules: [{ field: 'stage', op: 'eq', value: 'Closed Won' }] } });
    const table = s.joinedTables.validate({ ...dealsWithAccounts, sources: [{ ...dealsWithAccounts.sources[0]!, filters: { match: 'all', rules: [{ field: 'stage', op: 'eq', value: 'Closed Won' }] } }, dealsWithAccounts.sources[1]!] });
    const res = await s.joinedTables.run(system, { ...table, id: '', createdAt: '', updatedAt: '' });
    expect(won.total).toBeGreaterThan(0);
    expect(res.total).toBe(won.total);
  });

  it('reads every source with the user\'s record and field access', async () => {
    const table = await s.joinedTables.create(timeOff, null);
    const noah = await principal(s, 'noah');
    const own = await s.records.query(noah, 'time_off_request', { pageSize: 500 });
    const all = await s.records.query(system, 'time_off_request', { pageSize: 500 });
    expect(own.total).toBeGreaterThan(0);
    expect(own.total).toBeLessThan(all.total);
    const res = await s.joinedTables.run(noah, table, { pageSize: 500 });
    expect(res.rows.map((r) => r.ids.t).sort()).toEqual(own.records.map((r) => r.id).sort());
    // Salary is sensitive: the column is left out for Noah, but HR sees it.
    expect(res.columns.map((c) => c.key)).toEqual(['t_type', 't_days', 'e_name']);
    expect(res.rows.every((r) => !('e_salary' in r.values))).toBe(true);
    const hr = await s.joinedTables.run(await principal(s, 'hannah'), table, { pageSize: 500 });
    expect(hr.columns.map((c) => c.key)).toContain('e_salary');
    expect(hr.rows.some((r) => typeof r.values.e_salary === 'number')).toBe(true);
    // Sorting by a hidden column is ignored rather than leaking the order.
    const sorted = await s.joinedTables.run(noah, table, { sort: { column: 'e_salary', dir: 'desc' } });
    expect(sorted.total).toBe(own.total);
    // Noah cannot read opportunities at all.
    await expect(s.joinedTables.run(noah, await s.joinedTables.get('deals_with_accounts'))).rejects.toMatchObject({ status: 403 });
    expect(s.joinedTables.canRead(noah, table)).toBe(true);
    expect(s.joinedTables.canRead(noah, dealsWithAccounts)).toBe(false);
  });

  it('only joins through lookups the user can see', async () => {
    const roles = await s.users.listRoles();
    const rep = roles.find((r) => r.id === 'sales_rep')!;
    const table = await s.joinedTables.get('deals_with_accounts');
    const james = await principal(s, 'james');
    await expect(s.joinedTables.run(james, table)).resolves.toBeTruthy();
    const hidden = { ...james, permissions: { ...james.permissions!, fields: { ...rep.permissions.fields, opportunity: { account: 'none' as const } } } };
    await expect(s.joinedTables.run(hidden, table)).rejects.toMatchObject({ status: 403 });
  });

  it('validates definitions', () => {
    const bad = (patch: Partial<JoinedTableInput>) => () => s.joinedTables.validate({ ...dealsWithAccounts, ...patch });
    expect(bad({ apiName: 'Bad Name' })).toThrow(/API name/);
    expect(bad({ sources: [{ alias: 'o_1', object: 'opportunity' }] })).toThrow(/Alias/);
    expect(bad({ sources: [{ alias: 'o', object: 'nope' }] })).toThrow(/Unknown object/);
    expect(bad({ sources: [{ alias: 'o', object: 'opportunity', join: { from: 'x', field: 'account', direction: 'parent' } }] })).toThrow(/first object/);
    expect(bad({ sources: [{ alias: 'o', object: 'opportunity' }, { alias: 'a', object: 'account', join: { from: 'o', field: 'amount', direction: 'parent' } }] })).toThrow(/not a lookup/);
    expect(bad({ sources: [{ alias: 'o', object: 'opportunity' }, { alias: 'a', object: 'contact', join: { from: 'o', field: 'account', direction: 'parent' } }] })).toThrow(/does not point at/);
    expect(bad({ sources: [{ alias: 'o', object: 'opportunity' }, { alias: 'a', object: 'account', join: { from: 'o', field: 'account', direction: 'child' } }] })).toThrow(/not a lookup field on Account/);
    expect(bad({ columns: [{ source: 'z', field: 'name' }] })).toThrow(/aliases/);
    expect(bad({ columns: [{ source: 'o', field: 'nope' }] })).toThrow(/Unknown field/);
    expect(bad({ sort: { column: 'o_stage', dir: 'asc' } })).toThrow(/Sort column/);
    expect(bad({ sources: [{ alias: 'o', object: 'opportunity', filters: { match: 'all', rules: [{ field: 'nope', op: 'eq', value: 'x' }] } }] })).toThrow(/Unknown field/);
  });
});

describe('joined table API', () => {
  it('lets setup users manage tables and lists only the tables a user can read', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/joined-tables',
      headers: { ...JSON_HEADERS, cookie: cookies.admin! },
      payload: { ...dealsWithAccounts, apiName: 'api_deals', name: 'API deals' },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id as string;
    const duplicate = await app.inject({ method: 'POST', url: '/api/joined-tables', headers: { ...JSON_HEADERS, cookie: cookies.admin! }, payload: { ...dealsWithAccounts, apiName: 'api_deals' } });
    expect(duplicate.statusCode).toBe(409);
    const denied = await app.inject({ method: 'POST', url: '/api/joined-tables', headers: { ...JSON_HEADERS, cookie: cookies.noah! }, payload: { ...dealsWithAccounts, apiName: 'noah_deals' } });
    expect(denied.statusCode).toBe(403);

    const data = await app.inject({ url: `/api/joined-tables/${id}/data?pageSize=3&sort=a_name&dir=asc`, headers: { cookie: cookies.maria! } });
    expect(data.statusCode).toBe(200);
    expect(data.json().rows).toHaveLength(3);
    expect((await app.inject({ url: `/api/joined-tables/${id}/data`, headers: { cookie: cookies.noah! } })).statusCode).toBe(403);
    const forNoah = (await app.inject({ url: '/api/joined-tables', headers: { cookie: cookies.noah! } })).json() as { apiName: string }[];
    expect(forNoah.map((t) => t.apiName)).toEqual(['time_off_by_employee']);

    const preview = await app.inject({ method: 'POST', url: '/api/joined-tables/preview', headers: { ...JSON_HEADERS, cookie: cookies.admin! }, payload: { table: { ...timeOff, apiName: 'preview' }, pageSize: 2 } });
    expect(preview.statusCode).toBe(200);
    expect(preview.json().rows).toHaveLength(2);

    const patched = await app.inject({ method: 'PATCH', url: `/api/joined-tables/${id}`, headers: { ...JSON_HEADERS, cookie: cookies.maria! }, payload: { name: 'Renamed' } });
    expect(patched.statusCode).toBe(200);
    expect(patched.json()).toMatchObject({ name: 'Renamed', apiName: 'api_deals' });
    expect((await app.inject({ method: 'DELETE', url: `/api/joined-tables/${id}`, headers: { cookie: cookies.admin! } })).statusCode).toBe(200);
    expect((await app.inject({ url: `/api/joined-tables/${id}`, headers: { cookie: cookies.admin! } })).statusCode).toBe(404);
  });

  it('limits how often each user runs joined tables', async () => {
    const run = () => app.inject({ url: '/api/joined-tables/missing/data', headers: { cookie: cookies.hannah! } });
    for (let i = 0; i < 120; i++) expect((await run()).statusCode).toBe(404);
    const limited = await run();
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('rate_limited');
    expect((await app.inject({ url: '/api/joined-tables/missing/data', headers: { cookie: cookies.maria! } })).statusCode).toBe(404);
  });
});

describe('GraphQL API', () => {
  it('requires a session', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/graphql', headers: JSON_HEADERS, payload: { query: '{ __typename }' } });
    expect(res.statusCode).toBe(401);
  });

  it('lists records with lookups and child relations as edges of the graph', async () => {
    const { status, body } = await gql(
      'maria',
      `query Deals($stage: String) {
        opportunity_list(filter: { rules: [{ field: "stage", op: eq, value: $stage }] }, sort: { field: "amount", dir: desc }, pageSize: 5) {
          total
          records { id name amount owner { name } account { name industry opportunity_by_account { total records { id } } } }
        }
      }`,
      { stage: 'Closed Won' },
    );
    expect(status).toBe(200);
    expect(body.errors).toBeUndefined();
    const list = body.data!.opportunity_list;
    const won = await s.records.query(system, 'opportunity', { filters: { match: 'all', rules: [{ field: 'stage', op: 'eq', value: 'Closed Won' }] } });
    expect(list.total).toBe(won.total);
    const amounts = list.records.map((r: { amount: number }) => r.amount);
    expect(amounts).toEqual([...amounts].sort((x: number, y: number) => y - x));
    for (const r of list.records) {
      expect(typeof r.owner.name).toBe('string');
      const opp = await s.records.get(system, 'opportunity', r.id);
      if (!opp.fields.account) continue;
      const account = await s.records.get(system, 'account', opp.fields.account as string);
      expect(r.account.name).toBe(account.name);
      expect(r.account.opportunity_by_account.records.map((o: { id: string }) => o.id)).toContain(r.id);
    }
  });

  it('loads the lookups of a list with one query per object', async () => {
    const all = vi.spyOn(s.db, 'all');
    try {
      const { body } = await gql('admin', '{ opportunity_list(pageSize: 50) { records { account { name } primary_contact { name } owner { name } } } }');
      expect(body.errors).toBeUndefined();
      const lookups = all.mock.calls.filter(([sql]) => /records\.id IN|FROM users WHERE id IN/.test(sql));
      expect(body.data!.opportunity_list.records.length).toBeGreaterThan(10);
      expect(lookups.length).toBeLessThanOrEqual(4);
    } finally {
      all.mockRestore();
    }
  });

  it('reads one record by id, and polymorphic lookups as AnyRecord', async () => {
    const opp = (await s.records.query(system, 'opportunity', { pageSize: 1 })).records[0]!;
    const { body } = await gql('maria', `{ opportunity(id: "${opp.id}") { id name } account(id: "${opp.id}") { id } }`);
    expect(body.data).toEqual({ opportunity: { id: opp.id, name: opp.name }, account: null });
    const related = await gql('admin', '{ activity_list(pageSize: 50, filter: { rules: [{ field: "related_to", op: is_not_empty }] }) { records { related_to_id related_to { id object ... on Account { industry } } } } }');
    expect(related.body.errors).toBeUndefined();
    const records = related.body.data!.activity_list.records as { related_to_id: string; related_to: { id: string; object: string; industry?: string } }[];
    expect(records.length).toBeGreaterThan(0);
    for (const r of records) expect(r.related_to.id).toBe(r.related_to_id);
    expect(records.some((r) => r.related_to.object === 'account' && typeof r.related_to.industry === 'string')).toBe(true);
  });

  it('builds the schema from what the user can read', async () => {
    const hidden = await gql('noah', '{ opportunity_list { total } }');
    expect(hidden.status).toBe(400);
    expect(hidden.body.errors![0]!.message).toMatch(/opportunity_list/);
    const salary = await gql('noah', '{ employee_list(pageSize: 1) { records { name salary } } }');
    expect(salary.status).toBe(400);
    expect(salary.body.errors![0]!.message).toMatch(/salary/);
    const hr = await gql('hannah', '{ employee_list(pageSize: 1) { records { name salary } } }');
    expect(hr.body.errors).toBeUndefined();
    expect(typeof hr.body.data!.employee_list.records[0].salary).toBe('number');

    const noah = await principal(s, 'noah');
    const own = await s.records.query(noah, 'time_off_request', { pageSize: 200 });
    const res = await gql('noah', '{ time_off_request_list(pageSize: 200) { total records { id employee { name } } } }');
    expect(res.body.data!.time_off_request_list.total).toBe(own.total);
  });

  it('returns joined tables with typed columns', async () => {
    const { body } = await gql(
      'maria',
      '{ table_deals_with_accounts(pageSize: 3, sort: { column: "o_amount", dir: asc }) { name total columns { key type } rows { ids { source id } o_name o_amount a_name o_owner_id { id name object } } } }',
    );
    expect(body.errors).toBeUndefined();
    const t = body.data!.table_deals_with_accounts;
    expect(t.name).toBe('Deals with accounts');
    expect(t.rows).toHaveLength(3);
    expect(t.columns.find((c: { key: string }) => c.key === 'o_amount').type).toBe('currency');
    expect(t.rows[0].o_owner_id.object).toBe('user');
    expect(t.rows[0].ids.map((i: { source: string }) => i.source)).toEqual(['o', 'a']);

    // Noah cannot read opportunities, so the table is not in his schema; new tables appear without a restart.
    expect((await gql('noah', '{ table_deals_with_accounts { total } }')).status).toBe(400);
    await s.joinedTables.create({ ...timeOff, apiName: 'my_time_off' }, null);
    const mine = await gql('noah', '{ table_my_time_off { total rows { t_type e_name } } }');
    expect(mine.body.errors).toBeUndefined();
    expect(mine.body.data!.table_my_time_off.total).toBeGreaterThan(0);
  });

  it('is read-only and bounds the work a request can do', async () => {
    expect((await gql('admin', 'mutation { x }')).status).toBe(400);
    expect((await gql('admin', '{ nope')).status).toBe(400);
    const repeatedFragments = Array.from(
      { length: 18 },
      (_, i) => `fragment F${i} on Query { ${i === 0 ? '__typename' : `...F${i - 1} ...F${i - 1}`} }`,
    ).join('\n');
    const fragments = await gql('admin', `{ ...F17 } ${repeatedFragments}`);
    expect(fragments.body.errors).toBeUndefined();
    expect(fragments.body.data!.__typename).toBe('Query');
    const deep = await gql('admin', '{ opportunity_list { records { account { opportunity_by_account { records { account { opportunity_by_account { records { account { opportunity_by_account { records { id } } } } } } } } } } } }');
    expect(deep.status).toBe(400);
    expect(deep.body.errors![0]!.message).toMatch(/nested/);
    const wide = await gql(
      'admin',
      `{ account_list(pageSize: 200) { records { ${Array.from({ length: 12 }, (_, i) => `o${i}: opportunity_by_account(pageSize: 200) { total }`).join(' ')} } } }`,
    );
    expect(wide.body.errors?.[0]?.extensions?.code).toBe('query_too_large');
    // Introspection works (the explorer and client tools use it).
    const intro = await gql('admin', '{ __schema { queryType { fields { name } } } }');
    expect(intro.body.data!.__schema.queryType.fields.map((f: { name: string }) => f.name)).toContain('account_list');
  });

  it('reserves the shared record budget before dispatching concurrent lists and tables', async () => {
    const table = await s.joinedTables.create({ ...timeOff, apiName: 'budget_table' }, null);
    await s.graphql.schemaFor(system);
    let unblock!: () => void;
    const gate = new Promise<void>((resolve) => { unblock = resolve; });
    const query = vi.spyOn(s.records, 'query').mockImplementation(async () => {
      await gate;
      return { records: [], refs: {}, total: 0, page: 1, pageSize: 200 };
    });
    const run = vi.spyOn(s.joinedTables, 'run').mockImplementation(async () => {
      await gate;
      return { table, columns: [], rows: [], refs: {}, total: 0, page: 1, pageSize: 200 };
    });
    try {
      const request = s.graphql.execute(system, {
        query: `{ ${Array.from({ length: 24 }, (_, i) => `l${i}: account_list(pageSize: 200) { total }`).join(' ')}
          t: table_budget_table(pageSize: 200) { total }
          overflow: account_list(pageSize: 200) { total } }`,
      });
      await vi.waitFor(() => {
        expect(query).toHaveBeenCalledTimes(24);
        expect(run).toHaveBeenCalledTimes(1);
      });
      unblock();
      const result = await request;
      expect(result.body.errors?.some((e) => e.extensions.code === 'query_too_large')).toBe(true);
      expect(query).toHaveBeenCalledTimes(24);
    } finally {
      unblock();
      query.mockRestore();
      run.mockRestore();
      await s.joinedTables.delete(table.id);
    }
  });

  it('reserves capacity for lookup batches before issuing their database queries', async () => {
    const account = (await s.records.query(system, 'account', { pageSize: 1 })).records[0]!;
    await s.graphql.schemaFor(system);
    let unblock!: () => void;
    const gate = new Promise<void>((resolve) => { unblock = resolve; });
    const query = vi.spyOn(s.records, 'query').mockImplementation(async () => {
      await gate;
      return { records: [], refs: {}, total: 0, page: 1, pageSize: 200 };
    });
    const all = vi.spyOn(s.db, 'all');
    try {
      const request = s.graphql.execute(system, {
        query: `{ one: account(id: "${account.id}") { id } ${Array.from({ length: 25 }, (_, i) => `l${i}: account_list(pageSize: 200) { total }`).join(' ')} }`,
      });
      await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(25));
      await new Promise<void>((resolve) => setImmediate(resolve));
      unblock();
      const result = await request;
      expect(result.body.errors?.some((e) => e.extensions.code === 'query_too_large')).toBe(true);
      expect(all.mock.calls.some(([sql]) => sql.startsWith('SELECT id, object_api_name FROM records'))).toBe(false);
    } finally {
      unblock();
      query.mockRestore();
      all.mockRestore();
    }
  });

  it('releases unused reservation capacity for nested lists', async () => {
    const account = (await s.records.query(system, 'account', { pageSize: 1 })).records[0]!;
    const query = vi.spyOn(s.records, 'query').mockImplementation(async (_principal, object) => ({
      records: object === 'account' ? [account] : [], refs: {}, total: 0, page: 1, pageSize: 200,
    }));
    try {
      const result = await s.graphql.execute(system, {
        query: `{ account_list(pageSize: 200) { records { ${Array.from({ length: 25 }, (_, i) => `l${i}: contact_by_account(pageSize: 199) { total }`).join(' ')} } } }`,
      });
      expect(result.body.errors).toBeUndefined();
      expect(query).toHaveBeenCalledTimes(26);
    } finally {
      query.mockRestore();
    }
  });

  it('keeps declared fields when generated aliases would collide', async () => {
    await s.metadata.createCustomObject({ apiName: 'field_collision', label: 'Field collision' });
    try {
      await s.metadata.addField('field_collision', { apiName: 'owner', label: 'Owner text', type: 'text' });
      await s.metadata.addField('field_collision', { apiName: 'account', label: 'Account', type: 'lookup', referenceTo: 'account' });
      await s.metadata.addField('field_collision', { apiName: 'account_id', label: 'Account text', type: 'text' });
      const rec = await s.records.create(system, 'field_collision', { name: 'Example', owner: 'Text owner', account_id: 'Text account' });
      const result = await s.graphql.execute(system, { query: `{ field_collision(id: "${rec.id}") { owner account_id } }` });
      expect(result.body.errors).toBeUndefined();
      expect(result.body.data?.field_collision).toMatchObject({ owner: 'Text owner', account_id: 'Text account' });
    } finally {
      await s.metadata.deleteObject('field_collision');
    }
  });

  it('exposes every root field when object, list and table names collide', async () => {
    await s.metadata.createCustomObject({ apiName: 'account_list', label: 'Account list object' });
    await s.metadata.createCustomObject({ apiName: 'table_sales', label: 'Table sales object' });
    const table = await s.joinedTables.create({ apiName: 'sales', name: 'Sales', description: '', sort: null, sources: [{ alias: 'a', object: 'account' }], columns: [{ source: 'a', field: 'name' }] }, null);
    try {
      const first = await s.records.create(system, 'account_list', { name: 'First' });
      const second = await s.records.create(system, 'table_sales', { name: 'Second' });
      const result = await s.graphql.execute(system, {
        query: `{ account_list(id: "${first.id}") { name } account_list_ { total } table_sales { total } table_sales_(id: "${second.id}") { name } }`,
      });
      expect(result.body.errors).toBeUndefined();
      expect(result.body.data?.account_list).toMatchObject({ name: 'First' });
      expect(result.body.data?.account_list_).toHaveProperty('total');
      expect(result.body.data?.table_sales).toHaveProperty('total');
      expect(result.body.data?.table_sales_).toMatchObject({ name: 'Second' });
    } finally {
      await s.joinedTables.delete(table.id);
      await s.metadata.deleteObject('account_list');
      await s.metadata.deleteObject('table_sales');
    }
  });

  it('reports access errors from resolvers and hides other failures', async () => {
    const res = await gql('maria', '{ opportunity_list(sort: { field: "nope", dir: asc }) { total } }');
    expect(res.status).toBe(200);
    expect(res.body.errors![0]).toMatchObject({ message: expect.stringMatching(/Unknown field/), extensions: { code: 'bad_request' } });
    // Only the records table's own columns are read as columns: other names, inherited object properties included, must be fields.
    const inherited = await gql('maria', '{ opportunity_list(sort: { field: "constructor", dir: asc }) { total } }');
    expect(inherited.body.errors![0]).toMatchObject({ message: expect.stringMatching(/Unknown field/), extensions: { code: 'bad_request' } });
  });

  it('limits how often each user sends requests', async () => {
    const fresh = await buildApp(s);
    try {
      const send = (user: string) => fresh.inject({ method: 'POST', url: '/api/graphql', headers: { ...JSON_HEADERS, cookie: cookies[user]! }, payload: { query: '{ __typename }' } });
      for (let i = 0; i < 120; i++) expect((await send('hannah')).statusCode).toBe(200);
      const limited = await send('hannah');
      expect(limited.statusCode).toBe(429);
      expect(limited.json().error.code).toBe('rate_limited');
      expect(limited.headers['ratelimit-limit']).toBe('120');
      expect((await send('noah')).statusCode).toBe(200);
    } finally {
      await fresh.close();
    }
  });
});
