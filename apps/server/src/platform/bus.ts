import { createHash, randomUUID } from 'node:crypto';
import type { CrmRecord, NotificationDTO, PresenceViewer } from '@titoforce/shared';
import pg from 'pg';
import { type Db, PostgresDb } from '../db/database.ts';
import type { RecordChangeEvent } from './events.ts';

/** A record change as other processes need it to decide who may learn about it. */
export interface RemoteChange extends Pick<RecordChangeEvent, 'type' | 'object' | 'previous'> {
  /** Only the id, unless the record was deleted: the others can be looked up. */
  record: CrmRecord | Pick<CrmRecord, 'id'>;
  by: string | null;
}

/** Who is viewing which record on one server process. */
export type PresenceState = Record<string, PresenceViewer[]>;

export type BusMessage =
  /** A process started and asks the others for their presence. */
  | { kind: 'hello' }
  | { kind: 'bye' }
  | { kind: 'records'; changes: RemoteChange[] }
  | { kind: 'notification'; userId: string; notification: NotificationDTO }
  /** Configuration that processes keep in memory changed. */
  | { kind: 'config' }
  | { kind: 'presence'; recordId: string; viewers: PresenceViewer[] }
  /** Everything a process knows about presence; sent regularly, which also shows that it is alive. */
  | { kind: 'state'; presence: PresenceState };

export interface BusHandlers {
  onMessage(from: string, msg: BusMessage): void;
  /** The connection was lost for a while, so messages may have been missed. */
  onResync(): void;
}

/** PostgreSQL accepts payloads below 8000 bytes; longer messages are sent in parts. */
const PART_SIZE = 7000;
const PART_TTL_MS = 60_000;
const RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;

/**
 * Connects the server processes that serve the same organization, through PostgreSQL's LISTEN/NOTIFY on one connection
 * of its own. The same connection holds locks between processes, which PostgreSQL releases when a process dies.
 * SQLite databases are used by one process, so there the bus does nothing and every lock is free.
 */
export class MessageBus {
  readonly id = randomUUID();
  /** Whether no other process served the organization when this one started: work found running was interrupted. */
  startedAlone = true;
  private db: Db;
  private handlers: BusHandlers | null = null;
  private client: pg.Client | null = null;
  private channel = '';
  private held = new Set<string>();
  private parts = new Map<string, { from: string; at: number; received: number; data: string[] }>();
  private retryTimer: NodeJS.Timeout | null = null;
  private attempts = 0;
  private stopped = false;
  private sending: Promise<void> = Promise.resolve();

  constructor(db: Db) {
    this.db = db;
  }

  /** Whether messages can reach other processes. */
  get shared(): boolean {
    return this.db instanceof PostgresDb;
  }

  /** Connects, and runs `recover` with whether this is the only process; if so, others wait until it is done. */
  async start(handlers: BusHandlers, recover: (alone: boolean) => Promise<void>): Promise<void> {
    this.handlers = handlers;
    if (!(this.db instanceof PostgresDb)) return recover(true);
    const client = await this.connect(this.db);
    const key = this.lockKey('process');
    const r = await client.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1) AS ok', [key]);
    this.startedAlone = r.rows[0]!.ok;
    try {
      await recover(this.startedAlone);
    } finally {
      if (this.startedAlone) await client.query('SELECT pg_advisory_lock_shared($1), pg_advisory_unlock($1)', [key]);
    }
    if (!this.startedAlone) await client.query('SELECT pg_advisory_lock_shared($1)', [key]);
  }

  private async connect(db: PostgresDb): Promise<pg.Client> {
    const client = db.dedicatedClient();
    // Without a listener, a lost connection would end the process.
    client.on('error', () => this.lost(client));
    client.on('end', () => this.lost(client));
    client.on('notification', (n) => this.receive(n.payload ?? ''));
    try {
      await client.connect();
      const { rows } = await client.query<{ schema: string | null }>('SELECT current_schema() AS schema');
      // Organizations are schemas of one database, and channels are shared by the whole database.
      this.channel = `titoforce_${createHash('sha256').update(rows[0]?.schema ?? '').digest('hex').slice(0, 24)}`;
      await client.query(`LISTEN ${this.channel}`);
    } catch (err) {
      await client.end().catch(() => {});
      throw err;
    }
    this.client = client;
    this.attempts = 0;
    return client;
  }

  private lost(client: pg.Client): void {
    if (this.client !== client) return;
    this.client = null;
    this.parts.clear();
    if (this.stopped) return;
    console.warn('[bus] connection lost; reconnecting');
    void client.end().catch(() => {});
    this.retry();
  }

  private retry(): void {
    if (this.stopped || this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.reconnect();
    }, Math.min(MAX_RETRY_MS, RETRY_MS * 2 ** Math.min(this.attempts++, 10)));
    this.retryTimer.unref();
  }

  private async reconnect(): Promise<void> {
    try {
      const client = await this.connect(this.db as PostgresDb);
      if (this.stopped) return void (await client.end());
      await client.query('SELECT pg_advisory_lock_shared($1)', [this.lockKey('process')]);
      this.handlers?.onResync();
      this.publish({ kind: 'config' });
    } catch (err) {
      console.error('[bus] reconnecting failed', err);
      if (!this.client) this.retry();
    }
  }

  /** Sends a message to the other processes, in order. Failures are logged: the change itself was saved. */
  publish(msg: BusMessage): void {
    if (!this.client || this.stopped) return;
    this.enqueue(msg);
  }

  private enqueue(msg: BusMessage): void {
    const data = Buffer.from(JSON.stringify(msg)).toString('base64');
    const id = randomUUID();
    const count = Math.ceil(data.length / PART_SIZE);
    const payloads = Array.from({ length: count }, (_, i) => `${this.id}|${id}|${i}|${count}|${data.slice(i * PART_SIZE, (i + 1) * PART_SIZE)}`);
    this.sending = this.sending.then(async () => {
      try {
        await this.client?.query('SELECT pg_notify($1, part) FROM unnest($2::text[]) AS part', [this.channel, payloads]);
      } catch (err) {
        console.error('[bus] sending failed', err);
      }
    });
  }

  private receive(payload: string): void {
    const [from, id, index, count, data] = payload.split('|');
    if (!from || !id || !count || data === undefined || from === this.id || this.stopped) return;
    const total = Number(count);
    let text = data;
    if (total > 1) {
      const now = Date.now();
      for (const [k, p] of this.parts) if (now - p.at > PART_TTL_MS) this.parts.delete(k);
      const message = this.parts.get(id) ?? { from, at: now, received: 0, data: [] };
      this.parts.set(id, message);
      message.data[Number(index)] = data;
      if (++message.received < total) return;
      this.parts.delete(id);
      text = message.data.join('');
    }
    try {
      this.handlers?.onMessage(from, JSON.parse(Buffer.from(text, 'base64').toString()) as BusMessage);
    } catch (err) {
      console.error('[bus] handling a message failed', err);
    }
  }

  /**
   * Runs `fn` unless it is running already, on this process or another one; returns whether it ran. While the
   * PostgreSQL work is deferred while the shared connection is unavailable.
   */
  async exclusively(name: string, fn: () => Promise<void>): Promise<boolean> {
    if (this.held.has(name) || (this.shared && (!this.client || this.stopped))) return false;
    this.held.add(name);
    const client = this.client;
    const key = client ? this.lockKey(name) : null;
    try {
      if (client) {
        const r = await client.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1) AS ok', [key]);
        if (!r.rows[0]!.ok || client !== this.client || this.stopped) return false;
      }
      try {
        await fn();
      } finally {
        if (client && client === this.client) await client.query('SELECT pg_advisory_unlock($1)', [key]).catch((err) => console.error('[bus] unlocking failed', err));
      }
      return true;
    } finally {
      this.held.delete(name);
    }
  }

  /** The PostgreSQL advisory lock used for a name. */
  lockKey(name: string): string {
    return createHash('sha256').update(`${this.channel}:${name}`).digest().readBigInt64BE(0).toString();
  }

  async stop(): Promise<void> {
    if (this.stopped) return;
    if (this.client) this.enqueue({ kind: 'bye' });
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    await this.sending;
    const client = this.client;
    this.client = null;
    await client?.end().catch(() => {});
  }
}
