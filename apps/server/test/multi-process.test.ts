import type { RealtimeServerMessage } from '@titoforce/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RealtimeConnection } from '../src/platform/realtime.ts';
import { MessageBus } from '../src/platform/bus.ts';
import { createServices, type Services } from '../src/services.ts';
import { createTestServices, demoUser, principal } from './helpers.ts';

/** Two service graphs on one database behave like two server processes: they share nothing but the database. */
describe.skipIf(!process.env.TITO_TEST_DATABASE_URL)('several server processes on PostgreSQL', () => {
  let a: Services;
  let b: Services;

  beforeAll(async () => {
    a = await createTestServices();
    b = await createServices(a.config, {});
  });
  afterAll(async () => {
    await b?.close();
    await a?.close();
  });

  async function connect(s: Services, key: string) {
    const user = await demoUser(s, key);
    const messages: RealtimeServerMessage[] = [];
    let closed = false;
    const conn: RealtimeConnection = {
      userId: user.id,
      name: user.name,
      avatarColor: user.avatarColor,
      principal: await principal(s, key),
      send: (msg) => messages.push(msg),
      close: () => (closed = true),
    };
    s.realtime.connect(conn);
    return { conn, messages, isClosed: () => closed, of: <T extends RealtimeServerMessage['type']>(type: T) => messages.filter((m) => m.type === type) };
  }

  it('delivers record changes to users of the other process who may see them', async () => {
    const admin = await connect(b, 'admin');
    const outsider = await connect(b, 'liam');
    const role = (await b.users.listRoles()).find((r) => r.id === outsider.conn.principal.roleId)!;
    outsider.conn.principal = { ...outsider.conn.principal, permissions: { ...role.permissions, objects: {} } };
    const by = await principal(a, 'admin');
    // Longer than one PostgreSQL notification can be.
    const account = await a.records.create(by, 'account', { name: 'Bus GmbH', description: 'ü'.repeat(20_000) });
    await vi.waitFor(() => expect(admin.of('records')).toContainEqual({ type: 'records', object: 'account', ids: [account.id], action: 'created', by: by.userId }));
    await a.records.update(by, 'account', account.id, { description: 'x'.repeat(20_000) });
    await vi.waitFor(() => expect(admin.of('records')).toContainEqual(expect.objectContaining({ ids: [account.id], action: 'updated' })));
    await a.records.delete(by, 'account', account.id);
    await vi.waitFor(() => expect(admin.of('records')).toContainEqual(expect.objectContaining({ ids: [account.id], action: 'deleted' })));
    expect(outsider.of('records')).toEqual([]);
    b.realtime.disconnect(admin.conn);
    b.realtime.disconnect(outsider.conn);
  });

  it('delivers notifications once, to the right user', async () => {
    const maria = await connect(b, 'maria');
    const james = await connect(b, 'james');
    await a.notifications.notify([maria.conn.userId], 'From the other process');
    await vi.waitFor(() => expect(maria.of('notification')).toHaveLength(1));
    expect(james.of('notification')).toEqual([]);
    b.realtime.disconnect(maria.conn);
    b.realtime.disconnect(james.conn);
  });

  it('shows viewers of both processes, until they leave or their process stops', async () => {
    const third = await createServices(a.config, {});
    const maria = await connect(a, 'maria');
    const james = await connect(third, 'james');
    a.realtime.watch(maria.conn, 'rec_1', 'account');
    third.realtime.watch(james.conn, 'rec_1', 'account');
    third.realtime.editing(james.conn, 'rec_1', 'name');
    const names = (s: Services) => s.realtime.presence('rec_1').map((v) => [v.userId, v.editing]).sort();
    const both = [[maria.conn.userId, null], [james.conn.userId, 'name']].sort();
    await vi.waitFor(() => {
      expect(names(a)).toEqual(both);
      expect(names(b)).toEqual(both);
      expect(names(third)).toEqual(both);
    });
    await third.close();
    await vi.waitFor(() => expect(names(a)).toEqual([[maria.conn.userId, null]]));
    a.realtime.disconnect(maria.conn);
    await vi.waitFor(() => expect(names(b)).toEqual([]));
  });

  it('picks up fields, automations and roles changed by the other process', async () => {
    const admin = await connect(b, 'admin');
    await b.automations.list();
    await a.metadata.addField('account', { apiName: 'bus_code', label: 'Bus code', type: 'text' });
    await vi.waitFor(() => expect(b.metadata.field('account', 'bus_code')?.label).toBe('Bus code'));
    expect(admin.of('metadata').length).toBeGreaterThan(0);

    const automation = await a.automations.create(
      { name: 'Shared', description: '', object: 'account', trigger: { type: 'created' }, conditions: null, actions: [{ type: 'update_record', fields: { bus_code: 'set' } }], active: true },
      null,
    );
    await vi.waitFor(async () => expect((await b.automations.list()).map((x) => x.id)).toContain(automation.id));

    const role = (await a.users.listRoles()).find((r) => r.id !== 'admin')!;
    await a.users.upsertRole({ ...role, permissions: { ...role.permissions, fields: { ...role.permissions.fields, account: { ...role.permissions.fields?.account, bus_code: 'none' } } } });
    await vi.waitFor(() => expect(b.users.fieldsHiddenFromSomeRole('account').has('bus_code')).toBe(true));
    b.realtime.disconnect(admin.conn);
  });

  it('runs exclusive work on one process at a time', async () => {
    let release = () => {};
    let started = () => {};
    const acquired = new Promise<void>((resolve) => (started = resolve));
    const running = a.bus.exclusively('job', () => new Promise<void>((resolve) => {
      release = resolve;
      started();
    }));
    await acquired;
    expect(await b.bus.exclusively('job', async () => {})).toBe(false);
    expect(await a.bus.exclusively('job', async () => {})).toBe(false);
    expect(await b.bus.exclusively('another job', async () => {})).toBe(true);
    release();
    expect(await running).toBe(true);
    expect(await b.bus.exclusively('job', async () => {})).toBe(true);
  });

  it('defers exclusive work without a shared connection even when the query pool works', async () => {
    const disconnected = new MessageBus(a.db);
    const work = vi.fn(async () => {});
    expect(await a.db.get('SELECT 1 AS ok')).toEqual({ ok: 1 });
    expect(await disconnected.exclusively('job', work)).toBe(false);
    expect(work).not.toHaveBeenCalled();
  });

  it('leaves work of a running process alone when another one starts', async () => {
    const insert = (id: string, at: string) =>
      a.db.run(`INSERT INTO agent_runs (id, agent_id, trigger_type, status, input, provider, steps, created_at) VALUES (?, 'agt_copilot', 'chat', 'running', '', 'offline', '[]', ?)`, [id, at]);
    await insert('run_live', new Date().toISOString());
    await insert('run_old', new Date(Date.now() - 2 * 3600_000).toISOString());
    const c = await createServices(a.config, {});
    try {
      expect(a.bus.startedAlone).toBe(true);
      expect(c.bus.startedAlone).toBe(false);
      const rows = await a.db.all<{ id: string; status: string }>(`SELECT id, status FROM agent_runs WHERE id IN ('run_live', 'run_old') ORDER BY id`);
      expect(rows).toEqual([{ id: 'run_live', status: 'running' }, { id: 'run_old', status: 'failed' }]);
    } finally {
      await c.close();
    }
  });

  it('reconnects after losing the connection, and has clients load everything again', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const maria = await connect(b, 'maria');
    // Both buses of this test database, and no other connection.
    await a.db.all(
      `SELECT pg_terminate_backend(l.pid) FROM pg_locks l JOIN pg_locks mine ON mine.locktype = 'advisory' AND l.locktype = 'advisory'
         AND (l.classid, l.objid) = (mine.classid, mine.objid)
       WHERE (mine.classid::bigint << 32 | mine.objid::bigint) = ?::bigint GROUP BY l.pid`,
      [a.bus.lockKey('process')],
    );
    await vi.waitFor(() => expect(maria.isClosed()).toBe(true), { timeout: 8000 });
    const again = await connect(b, 'maria');
    await vi.waitFor(async () => {
      await a.notifications.notify([again.conn.userId], 'After the outage');
      expect(again.of('notification').length).toBeGreaterThan(0);
    }, { timeout: 8000, interval: 300 });
    expect(await a.bus.exclusively('job', async () => {})).toBe(true);
    b.realtime.disconnect(again.conn);
    warn.mockRestore();
  }, 20_000);
});
