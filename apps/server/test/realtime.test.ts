import type { RealtimeClientMessage, RealtimeServerMessage } from '@titoforce/shared';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import { buildApp } from '../src/app.ts';
import type { RecordChangeEvent } from '../src/platform/events.ts';
import { RealtimeHub } from '../src/platform/realtime.ts';
import type { Services } from '../src/services.ts';
import type { Platform } from '../src/tenancy/platform.ts';
import { createTestPlatform, principal } from './helpers.ts';

type Message<T extends RealtimeServerMessage['type']> = Extract<RealtimeServerMessage, { type: T }>;

interface Client {
  messages: RealtimeServerMessage[];
  send(msg: RealtimeClientMessage | Record<string, unknown> | string): void;
  /** The first message of this type (and matching `match`) not returned before; waits up to 2 seconds. */
  next<T extends RealtimeServerMessage['type']>(type: T, match?: (m: Message<T>) => boolean): Promise<Message<T>>;
  /** Resolves once everything the server sent before has arrived. */
  sync(): Promise<void>;
  closed: Promise<{ code: number; reason: string }>;
  /** Drops the connection, like a closed tab or a lost network. */
  drop(): void;
}

let platform: Platform;
let app: FastifyInstance;
let s: Services;
const sessions: Record<string, { cookie: string; token: string; id: string }> = {};
const open: Client[] = [];

function cookieOf(res: LightMyRequestResponse): string {
  const c = res.cookies.find((x) => x.name.startsWith('tf_session'));
  if (!c) throw new Error(`No session cookie (status ${res.statusCode}: ${res.body})`);
  return `${c.name}=${c.value}`;
}

async function signIn(key: string): Promise<{ cookie: string; token: string; id: string }> {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: `${key}@titoforce.example`, password: 'titoforce', issueToken: true } });
  expect(res.statusCode, res.body).toBe(200);
  return { cookie: cookieOf(res), token: res.json().token, id: res.json().user.id };
}

async function connect(headers: Record<string, string> = {}, url = '/api/realtime'): Promise<Client> {
  const messages: RealtimeServerMessage[] = [];
  const taken = new Set<number>();
  const waiters = new Set<() => void>();
  let socket!: WebSocket;
  let closedWith: (v: { code: number; reason: string }) => void = () => {};
  const closed = new Promise<{ code: number; reason: string }>((resolve) => (closedWith = resolve));
  await app.injectWS(url, { headers }, {
    onInit: (ws) => {
      socket = ws;
      ws.on('message', (data) => {
        messages.push(JSON.parse(String(data)) as RealtimeServerMessage);
        for (const w of [...waiters]) w();
      });
      ws.on('close', (code, reason) => closedWith({ code, reason: String(reason) }));
    },
  });
  const client: Client = {
    messages,
    closed,
    send: (msg) => socket.send(typeof msg === 'string' ? msg : JSON.stringify(msg)),
    drop: () => socket.terminate(),
    next: (type, match) =>
      new Promise((resolve, reject) => {
        const check = () => {
          const i = messages.findIndex((m, idx) => !taken.has(idx) && m.type === type && (!match || match(m as never)));
          if (i < 0) return;
          taken.add(i);
          waiters.delete(check);
          clearTimeout(timer);
          resolve(messages[i] as never);
        };
        const timer = setTimeout(() => {
          waiters.delete(check);
          reject(new Error(`No "${type}" message arrived; received ${JSON.stringify(messages)}`));
        }, 2000);
        waiters.add(check);
        check();
      }),
    sync: async () => {
      client.send({ type: 'ping' });
      await client.next('pong');
    },
  };
  open.push(client);
  return client;
}

/** Connected and authenticated (the session cookie) as a demo user. */
async function connectAs(key: string): Promise<Client> {
  const c = await connect({ cookie: sessions[key]!.cookie });
  await c.next('ready');
  return c;
}

const viewerIds = (m: Message<'presence'>) => m.viewers.map((v) => v.userId).sort();

beforeAll(async () => {
  platform = await createTestPlatform({ env: { TITO_ALLOW_SIGNUP: 'true', TITO_CORS_ORIGINS: 'capacitor://localhost' } });
  app = await buildApp(platform);
  await app.ready();
  s = await platform.servicesFor(platform.defaultTenant());
  for (const key of ['maria', 'james', 'noah', 'admin']) sessions[key] = await signIn(key);
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const c of open.splice(0)) c.drop();
});

afterAll(async () => {
  await app?.close();
  await platform?.close();
});

describe('realtime connections', () => {
  it('require a signed-in user', async () => {
    const anonymous = await connect();
    anonymous.send({ type: 'ping' });
    expect(await anonymous.closed).toEqual({ code: 4001, reason: 'Sign-in required' });

    const forged = await connect();
    forged.send({ type: 'auth', token: 'not-a-session' });
    expect((await forged.closed).code).toBe(4001);
  });

  it('accept a session token as the first message (apps without cookies)', async () => {
    const c = await connect();
    c.send({ type: 'auth', token: sessions.maria!.token });
    expect(await c.next('ready')).toEqual({ type: 'ready', userId: sessions.maria!.id });
    await c.sync();
  });

  it('only accept tokens of the organization they were opened for', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/signup',
      payload: { organization: 'globex', organizationName: 'Globex', name: 'Hank Scorpio', email: 'hank@globex.test', password: 'correct-horse-battery', issueToken: true },
    });
    expect(res.statusCode, res.body).toBe(201);
    const token = res.json().token as string;

    const wrongOrg = await connect();
    wrongOrg.send({ type: 'auth', token });
    expect((await wrongOrg.closed).code).toBe(4001);

    const globex = await connect({}, '/api/realtime?org=globex');
    globex.send({ type: 'auth', token });
    expect((await globex.next('ready')).userId).toBe(res.json().user.id);
  });

  it('refuse pages of other sites, which could otherwise use the session cookie', async () => {
    const evil = await connect({ cookie: sessions.maria!.cookie, host: 'crm.example', origin: 'https://evil.example' });
    expect(await evil.closed).toEqual({ code: 4003, reason: 'Origin not allowed' });

    const sameSite = await connect({ cookie: sessions.maria!.cookie, host: 'crm.example', origin: 'https://crm.example' });
    await sameSite.next('ready');
    // The mobile app's origin is allowed by TITO_CORS_ORIGINS, but signs in with its token: cookies only count on the server's own pages.
    const withCookie = await connect({ cookie: sessions.maria!.cookie, host: 'crm.example', origin: 'capacitor://localhost' });
    withCookie.send({ type: 'ping' });
    expect(await withCookie.closed).toEqual({ code: 4001, reason: 'Sign-in required' });
    const mobile = await connect({ host: 'crm.example', origin: 'capacitor://localhost' });
    mobile.send({ type: 'auth', token: sessions.maria!.token });
    expect((await mobile.next('ready')).userId).toBe(sessions.maria!.id);
  });

  it('end when the session ends', async () => {
    const session = await signIn('maria');
    const c = await connect({ cookie: session.cookie });
    await c.next('ready');
    const out = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie: session.cookie, 'content-type': 'application/json' }, payload: '{}' });
    expect(out.statusCode).toBe(200);
    // Sessions are checked again once a minute.
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 61_000);
    c.send({ type: 'ping' });
    expect(await c.closed).toEqual({ code: 4001, reason: 'Session ended' });
  });
});

describe('realtime messages', () => {
  it('announce record changes to the users who can read the record', async () => {
    const maria = await connectAs('maria');
    const noah = await connectAs('noah'); // employees cannot see accounts
    const created = await app.inject({
      method: 'POST',
      url: '/api/records/account',
      headers: { cookie: sessions.james!.cookie, 'content-type': 'application/json' },
      payload: JSON.stringify({ fields: { name: 'Realtime Inc' } }),
    });
    expect(created.statusCode, created.body).toBe(201);
    const id = created.json().record.id as string;
    expect(await maria.next('records')).toEqual({ type: 'records', object: 'account', ids: [id], action: 'created', by: sessions.james!.id });

    const updated = await app.inject({
      method: 'PATCH',
      url: `/api/records/account/${id}`,
      headers: { cookie: sessions.james!.cookie, 'content-type': 'application/json' },
      payload: JSON.stringify({ fields: { name: 'Realtime Incorporated' } }),
    });
    expect(updated.statusCode, updated.body).toBe(200);
    expect(await maria.next('records', (m) => m.action === 'updated')).toMatchObject({ object: 'account', ids: [id] });

    await s.realtime.flush();
    await noah.sync();
    expect(noah.messages.filter((m) => m.type === 'records')).toEqual([]);
  });

  it('announce changes of records that sharing rules share, including the change that unshares them', async () => {
    await s.users.upsertRole({
      id: 'territory_rep',
      name: 'Territory Rep',
      description: 'Sees only their own accounts.',
      permissions: { setup: false, viewSensitive: false, manageAutomations: false, manageAgents: false, objects: { account: { read: 'own', create: true, edit: 'own', delete: 'own' } } },
    });
    await s.users.createUser({ email: 'territory@titoforce.example', name: 'Territory Rep', roleId: 'territory_rep', password: 'titoforce' });
    sessions.territory = await signIn('territory');
    const rule = await s.sharing.create({
      object: 'account',
      name: 'Energy accounts',
      description: '',
      type: 'criteria',
      ownerRoles: [],
      criteria: { match: 'all', rules: [{ field: 'industry', op: 'eq', value: 'Energy' }] },
      shareWith: ['territory_rep'],
      access: 'read',
      active: true,
    });
    try {
      const rep = await connectAs('territory');
      const asMaria = async (method: 'POST' | 'PATCH' | 'DELETE', url: string, fields?: Record<string, unknown>) => {
        const res = await app.inject({ method, url, headers: { cookie: sessions.maria!.cookie, ...(fields ? { 'content-type': 'application/json' } : {}) }, payload: fields ? JSON.stringify({ fields }) : undefined });
        expect(res.statusCode, res.body).toBeLessThan(300);
        // One batch per request, so the messages below do not depend on timing.
        await s.realtime.flush();
        return res.json().record?.id as string;
      };
      await asMaria('POST', '/api/records/account', { name: 'Unshared Retail', industry: 'Retail' });
      const shared = await asMaria('POST', '/api/records/account', { name: 'Shared Energy', industry: 'Energy' });
      await asMaria('PATCH', `/api/records/account/${shared}`, { industry: 'Retail' });
      await asMaria('PATCH', `/api/records/account/${shared}`, { phone: '555-0199' });
      const gone = await asMaria('POST', '/api/records/account', { name: 'Gone Energy', industry: 'Energy' });
      await asMaria('DELETE', `/api/records/account/${gone}`);

      await s.realtime.flush();
      await rep.sync();
      expect(rep.messages.flatMap((m) => (m.type === 'records' ? [[m.action, m.ids]] : []))).toEqual([
        ['created', [shared]],
        ['updated', [shared]],
        ['created', [gone]],
        ['deleted', [gone]],
      ]);
    } finally {
      await s.sharing.delete(rule.id);
    }
  });

  it('uses SQL date and checkbox equality for unshare and delete notifications', async () => {
    await s.users.upsertRole({
      id: 'filter_rep',
      name: 'Filter Rep',
      description: '',
      permissions: { setup: false, viewSensitive: false, manageAutomations: false, manageAgents: false, objects: { account: { read: 'own', create: true, edit: 'own', delete: 'own' } } },
    });
    await s.users.createUser({ email: 'filter@titoforce.example', name: 'Filter Rep', roleId: 'filter_rep', password: 'titoforce' });
    sessions.filter = await signIn('filter');
    await s.metadata.addField('account', { apiName: 'realtime_date', label: 'Realtime Date', type: 'datetime' });
    await s.metadata.addField('account', { apiName: 'realtime_check', label: 'Realtime Check', type: 'checkbox' });

    const rep = await connectAs('filter');
    const request = async (method: 'POST' | 'PATCH' | 'DELETE', url: string, fields?: Record<string, unknown>) => {
      const res = await app.inject({ method, url, headers: { cookie: sessions.maria!.cookie, ...(fields ? { 'content-type': 'application/json' } : {}) }, payload: fields ? JSON.stringify({ fields }) : undefined });
      expect(res.statusCode, res.body).toBeLessThan(300);
      await s.realtime.flush();
      return res.json().record?.id as string;
    };
    for (const [field, value, matching, other] of [
      ['realtime_date', '2024-01-15', '2024-01-15T12:00:00.000Z', '2024-01-16T12:00:00.000Z'],
      ['realtime_check', 1, true, false],
      ['realtime_check', '1', true, false],
    ] as const) {
      for (const op of ['eq', 'neq'] as const) {
        const rule = await s.sharing.create({
          object: 'account', name: `Realtime ${field} ${op} ${value}`, description: '', type: 'criteria', ownerRoles: [],
          criteria: { match: 'all', rules: [{ field, op, value }] }, shareWith: ['filter_rep'], access: 'read', active: true,
        });
        try {
          const visible = op === 'eq' ? matching : other;
          const hidden = op === 'eq' ? other : matching;
          const create = (v: unknown) => request('POST', '/api/records/account', { name: 'Filter parity', [field]: v });
          const unshared = await create(visible);
          const deleted = await create(visible);
          const hiddenUpdate = await create(hidden);
          const hiddenDelete = await create(hidden);
          for (const [id, status] of [[unshared, 200], [deleted, 200], [hiddenUpdate, 404], [hiddenDelete, 404]] as const) {
            const res = await app.inject({ method: 'GET', url: `/api/records/account/${id}`, headers: { cookie: sessions.filter!.cookie } });
            expect(res.statusCode, res.body).toBe(status);
          }
          await request('PATCH', `/api/records/account/${unshared}`, { [field]: hidden });
          await request('DELETE', `/api/records/account/${deleted}`);
          await request('PATCH', `/api/records/account/${hiddenUpdate}`, { phone: '555-0199' });
          await request('DELETE', `/api/records/account/${hiddenDelete}`);
          await rep.sync();
          const events = rep.messages.flatMap((m) => m.type === 'records' ? m.ids.map((id) => [m.action, id]) : []);
          expect(events.filter(([, id]) => [unshared, deleted, hiddenUpdate, hiddenDelete].includes(id!))).toEqual([
            ['created', unshared], ['created', deleted], ['updated', unshared], ['deleted', deleted],
          ]);
        } finally {
          await s.sharing.delete(rule.id);
        }
      }
    }
  });

  it('looks up each owner once per delivery batch across recipients and refreshes the cache next batch', async () => {
    await s.users.upsertRole({
      id: 'owner_share_rep', name: 'Owner Share Rep', description: '',
      permissions: { setup: false, viewSensitive: false, manageAutomations: false, manageAgents: false, objects: { account: { read: 'own', create: true, edit: 'own', delete: 'own' } } },
    });
    for (const key of ['ownerrep1', 'ownerrep2']) {
      await s.users.createUser({ email: `${key}@titoforce.example`, name: key, roleId: 'owner_share_rep', password: 'titoforce' });
      sessions[key] = await signIn(key);
    }
    const rule = await s.sharing.create({
      object: 'account', name: 'Manager owners', description: '', type: 'owner', ownerRoles: ['sales_manager'],
      criteria: null, shareWith: ['owner_share_rep'], access: 'read', active: true,
    });
    try {
      const clients = await Promise.all([connectAs('ownerrep1'), connectAs('ownerrep2')]);
      const row = (await s.db.get<{ id: string }>("SELECT id FROM records WHERE object_api_name = 'account' LIMIT 1"))!;
      const record = (await s.records.getRaw(row.id))!;
      const principal = await s.users.principalForUser(sessions.maria!.id);
      const lookup = vi.spyOn(s.users, 'getUser');
      const sendBatch = (suffix: string) => {
        for (const [id, ownerId] of [['shared1', sessions.maria!.id], ['shared2', sessions.maria!.id], ['hidden', sessions.james!.id], ['missing1', 'usr_missing'], ['missing2', 'usr_missing']] as const) {
          s.realtime.recordChanged({ type: 'deleted', object: 'account', record: { ...record, id: `${id}_${suffix}`, ownerId }, previous: null, changed: [], principal });
        }
        return s.realtime.flush();
      };
      await sendBatch('first');
      await Promise.all(clients.map((client) => client.sync()));
      for (const client of clients) {
        expect(client.messages.filter((m) => m.type === 'records')).toMatchObject([{ action: 'deleted', ids: ['shared1_first', 'shared2_first'] }]);
      }
      expect(lookup.mock.calls.map(([id]) => id).sort()).toEqual([sessions.james!.id, sessions.maria!.id, 'usr_missing'].sort());
      await s.users.updateUser(sessions.maria!.id, { roleId: 'sales_rep' });
      lookup.mockClear();
      await sendBatch('second');
      await Promise.all(clients.map((client) => client.sync()));
      for (const client of clients) {
        expect(client.messages.filter((m) => m.type === 'records')).toMatchObject([{ action: 'deleted', ids: ['shared1_first', 'shared2_first'] }]);
      }
      expect(lookup.mock.calls.map(([id]) => id).sort()).toEqual([sessions.james!.id, sessions.maria!.id, 'usr_missing'].sort());
    } finally {
      await s.users.updateUser(sessions.maria!.id, { roleId: 'sales_manager' });
      await s.sharing.delete(rule.id);
    }
  });

  it('show who is viewing and editing a record, to people who can read it', async () => {
    const accountId = (await s.db.get<{ id: string }>("SELECT id FROM records WHERE object_api_name = 'account' ORDER BY id LIMIT 1"))!.id;
    const maria = await connectAs('maria');
    const james = await connectAs('james');

    maria.send({ type: 'watch', recordId: accountId });
    expect(viewerIds(await maria.next('presence'))).toEqual([sessions.maria!.id]);
    james.send({ type: 'watch', recordId: accountId });
    const both = [sessions.maria!.id, sessions.james!.id].sort();
    expect(viewerIds(await maria.next('presence', (m) => m.viewers.length === 2))).toEqual(both);
    expect(viewerIds(await james.next('presence'))).toEqual(both);

    james.send({ type: 'editing', recordId: accountId, field: 'industry' });
    const editing = await maria.next('presence', (m) => m.viewers.some((v) => v.editing));
    expect(editing.viewers.find((v) => v.userId === sessions.james!.id)).toMatchObject({ name: 'James Chen', editing: 'industry' });

    // Noah cannot read the account, so he neither appears nor learns who is there.
    const noah = await connectAs('noah');
    noah.send({ type: 'watch', recordId: accountId });
    await noah.sync();
    expect(noah.messages.filter((m) => m.type === 'presence')).toEqual([]);
    expect(s.realtime.presence(accountId).map((v) => v.userId).sort()).toEqual(both);

    james.drop();
    expect(viewerIds(await maria.next('presence', (m) => m.viewers.length === 1))).toEqual([sessions.maria!.id]);
  });

  it('name the field being edited only to people who can see that field', async () => {
    const accountId = (await s.db.get<{ id: string }>("SELECT id FROM records WHERE object_api_name = 'account' ORDER BY id LIMIT 1"))!.id;
    const rep = (await s.users.getRole('sales_rep'))!;
    await s.users.upsertRole({ ...rep, permissions: { ...rep.permissions, fields: { account: { industry: 'none' } } } });
    try {
      const maria = await connectAs('maria');
      const james = await connectAs('james');
      maria.send({ type: 'watch', recordId: accountId });
      james.send({ type: 'watch', recordId: accountId });
      await james.next('presence', (m) => m.viewers.length === 2);

      const editedBy = (m: Message<'presence'>) => m.viewers.find((v) => v.userId === sessions.maria!.id)?.editing;
      maria.send({ type: 'editing', recordId: accountId, field: 'industry' });
      expect(editedBy(await maria.next('presence', (m) => !!editedBy(m)))).toBe('industry');
      expect(editedBy(await james.next('presence', (m) => !!editedBy(m)))).toBe('*');

      maria.send({ type: 'editing', recordId: accountId, field: 'phone' });
      // Earlier presence messages (sent before Maria edited anything) may still be unread, so wait for one naming a field.
      expect(editedBy(await james.next('presence', (m) => !!editedBy(m) && editedBy(m) !== '*'))).toBe('phone');
    } finally {
      await s.users.upsertRole(rep);
    }
  });

  it('deliver new notifications to their recipient only', async () => {
    const maria = await connectAs('maria');
    const james = await connectAs('james');
    await s.notifications.notify([sessions.maria!.id], 'Quarterly review', 'Starts at 10', '/app/sales');
    expect((await maria.next('notification')).notification).toMatchObject({ title: 'Quarterly review', body: 'Starts at 10', link: '/app/sales', read: false });
    await james.sync();
    expect(james.messages.filter((m) => m.type === 'notification')).toEqual([]);
  });

  it('tell everyone to reload metadata after a setup change', async () => {
    const maria = await connectAs('maria');
    const res = await app.inject({
      method: 'POST',
      url: '/api/objects/account/fields',
      headers: { cookie: sessions.admin!.cookie, 'content-type': 'application/json' },
      payload: JSON.stringify({ apiName: 'realtime_score', label: 'Realtime Score', type: 'number' }),
    });
    expect(res.statusCode, res.body).toBe(201);
    expect(await maria.next('metadata')).toEqual({ type: 'metadata' });
  });

  it('report malformed messages and ignore invalid record IDs', async () => {
    const c = await connectAs('maria');
    c.send('not json');
    expect(await c.next('error')).toEqual({ type: 'error', message: 'Messages must be JSON' });
    c.send({ type: 'watch', recordId: '../../etc/passwd' });
    await c.sync();
    expect(c.messages.filter((m) => m.type === 'presence')).toEqual([]);
  });
});

describe('realtime hub', () => {
  it('publishes notifications before discovering any peers', async () => {
    const hub = new RealtimeHub();
    const publish = vi.fn();
    hub.publish = publish;
    const notification = { id: 'ntf_peerless', title: 'Review', body: null, link: null, read: false, createdAt: new Date().toISOString() };
    hub.notify('usr_recipient', notification);
    expect(publish).toHaveBeenCalledWith({ kind: 'notification', userId: 'usr_recipient', notification });
    await hub.close();
  });

  it('publishes record changes before discovering any peers', async () => {
    const hub = new RealtimeHub();
    const publish = vi.fn();
    hub.publish = publish;
    const by = await principal(s, 'maria');

    hub.recordChanged({
      type: 'created',
      object: 'account',
      record: { id: 'rec_1' } as RecordChangeEvent['record'],
      previous: null,
      changed: [],
      principal: by,
    });
    await hub.flush();

    expect(publish).toHaveBeenCalledWith({
      kind: 'records',
      changes: [{ type: 'created', object: 'account', record: { id: 'rec_1' }, previous: null, by: by.userId }],
    });
    await hub.close();
  });

  it('closes every connection when the organization shuts down', async () => {
    const maria = await connectAs('maria');
    expect(s.realtime.connectionCount).toBeGreaterThan(0);
    await s.realtime.close();
    expect((await maria.closed).code).toBe(1012);
    expect(s.realtime.connectionCount).toBe(0);
  });
});
