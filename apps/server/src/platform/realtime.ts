import type { NotificationDTO, PresenceViewer, RealtimeServerMessage } from '@titoforce/shared';
import type { BusMessage, PresenceState } from './bus.ts';
import type { RecordChangeEvent } from './events.ts';
import type { Principal } from './principal.ts';
import type { OwnerRoleCache } from './sharing.ts';

/** One signed-in browser tab (or app) connected to `/api/realtime`. */
export interface RealtimeConnection {
  readonly userId: string;
  readonly name: string;
  readonly avatarColor: string;
  /** Updated when the session is re-validated (e.g. after a role change). */
  principal: Principal;
  send(msg: RealtimeServerMessage): void;
  /** Ends the connection (the organization is closing); clients reconnect. */
  close(): void;
}

interface ClientState {
  watching: string | null;
  /** The object of the watched record. */
  object: string | null;
  editing: string | null;
}

/** Record changes are batched briefly so bulk edits and imports become a few messages. */
const FLUSH_MS = 40;

/** How often processes repeat their presence, and how long a silent one is believed to be alive. */
const STATE_MS = 30_000;
const PEER_TTL_MS = 100_000;

/** The changes a principal may learn about (wired to `RecordService.visibleChanges`). */
export type ChangeFilter = (principal: Principal, events: RecordChangeEvent[], ownerRoles: OwnerRoleCache) => Promise<RecordChangeEvent[]>;

/** Whether a principal can see a field (wired to field permissions). */
export type FieldFilter = (principal: Principal, object: string, field: string) => boolean;

/**
 * Pushes changes to connected users of one organization: record changes (ids only, filtered by read access; clients
 * refetch through the normal API), new notifications, metadata changes and who is viewing or editing a record.
 * Each server process has a hub for its own connections; `publish` and `receive` keep the hubs of an organization in step.
 */
export class RealtimeHub {
  private clients = new Map<RealtimeConnection, ClientState>();
  private pending: RecordChangeEvent[] = [];
  private timer: NodeJS.Timeout | null = null;
  /** Deliveries run one after another, so each connection receives changes in order. */
  private delivering: Promise<void> = Promise.resolve();
  /** Until set, record changes reach nobody. */
  visibleChanges: ChangeFilter = async () => [];
  fieldVisible: FieldFilter = () => true;
  /** Sends a message to the hubs of other server processes (wired to the message bus). */
  publish: ((msg: BusMessage) => void) | null = null;
  /** Other server processes: who is viewing records there, and when they were last heard of. */
  private peers = new Map<string, { at: number; presence: PresenceState }>();
  private stateTimer: NodeJS.Timeout | null = null;

  get connectionCount(): number {
    return this.clients.size;
  }

  connect(conn: RealtimeConnection): void {
    this.clients.set(conn, { watching: null, object: null, editing: null });
  }

  disconnect(conn: RealtimeConnection): void {
    const st = this.clients.get(conn);
    if (!st) return;
    this.clients.delete(conn);
    if (st.watching) this.presenceChanged(st.watching);
  }

  /** The record a connection is looking at (null: none), and its object. */
  watch(conn: RealtimeConnection, recordId: string | null, object: string | null = null): void {
    const st = this.clients.get(conn);
    if (!st) return;
    const previous = st.watching;
    st.watching = recordId;
    st.object = recordId ? object : null;
    st.editing = null;
    if (previous && previous !== recordId) this.presenceChanged(previous);
    if (recordId) this.presenceChanged(recordId);
  }

  /** The field being edited on the watched record ('*' for the whole form, null when done). */
  editing(conn: RealtimeConnection, recordId: string, field: string | null): void {
    const st = this.clients.get(conn);
    if (!st || st.watching !== recordId || st.editing === field) return;
    st.editing = field;
    this.presenceChanged(recordId);
  }

  /** Everyone viewing a record on any server process, one entry per user (several tabs merge). */
  presence(recordId: string): PresenceViewer[] {
    const byUser = new Map(this.localPresence(recordId).map((v) => [v.userId, v]));
    for (const { presence } of this.peers.values()) {
      for (const v of presence[recordId] ?? []) {
        const existing = byUser.get(v.userId);
        if (existing) existing.editing ??= v.editing;
        else byUser.set(v.userId, { ...v });
      }
    }
    return [...byUser.values()];
  }

  private localPresence(recordId: string): PresenceViewer[] {
    const byUser = new Map<string, PresenceViewer>();
    for (const [conn, st] of this.clients) {
      if (st.watching !== recordId) continue;
      const existing = byUser.get(conn.userId);
      if (existing) existing.editing ??= st.editing;
      else byUser.set(conn.userId, { userId: conn.userId, name: conn.name, avatarColor: conn.avatarColor, editing: st.editing });
    }
    return [...byUser.values()];
  }

  private presenceChanged(recordId: string): void {
    this.broadcastPresence(recordId);
    if (this.peers.size) this.publish?.({ kind: 'presence', recordId, viewers: this.localPresence(recordId) });
  }

  private broadcastPresence(recordId: string): void {
    const viewers = this.presence(recordId);
    for (const [conn, st] of this.clients) {
      if (st.watching !== recordId) continue;
      // Someone editing a field the recipient cannot see shows as editing the record, so the field name stays hidden.
      const { object } = st;
      const shown = object
        ? viewers.map((v) => (v.editing && v.editing !== '*' && !this.fieldVisible(conn.principal, object, v.editing) ? { ...v, editing: '*' } : v))
        : viewers;
      this.send(conn, { type: 'presence', recordId, viewers: shown });
    }
  }

  recordChanged(event: RecordChangeEvent): void {
    if (!this.clients.size && !this.peers.size) return;
    this.pending.push(event);
    if (!this.timer) {
      this.timer = setTimeout(() => void this.flush(), FLUSH_MS);
      this.timer.unref();
    }
  }

  /** Sends batched record changes now; resolves once they were sent. */
  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const events = this.pending.splice(0);
    if (events.length) {
      if (this.peers.size) {
        this.publish?.({
          kind: 'records',
          changes: events.map((e) => ({ type: e.type, object: e.object, record: e.type === 'deleted' ? e.record : { id: e.record.id }, previous: e.previous, by: e.principal.userId ?? null })),
        });
      }
      this.delivering = this.delivering.then(() => this.deliver(events)).catch((err) => console.error('[realtime] sending record changes failed', err));
    }
    return this.delivering;
  }

  private async deliver(events: RecordChangeEvent[]): Promise<void> {
    // Read access depends on the user and their role (with sharing rules): tabs of the same user share the check.
    const checks = new Map<string, Promise<RecordChangeEvent[]>>();
    const ownerRoles: OwnerRoleCache = new Map();
    const visibleTo = (principal: Principal) => {
      const key = `${principal.userId}\u0000${principal.roleId}`;
      let check = checks.get(key);
      if (!check) {
        check = this.visibleChanges(principal, events, ownerRoles).catch((err) => {
          console.error('[realtime] checking read access failed', err);
          return [];
        });
        checks.set(key, check);
      }
      return check;
    };
    await Promise.all(
      [...this.clients.keys()].map(async (conn) => {
        const groups = new Map<string, Extract<RealtimeServerMessage, { type: 'records' }>>();
        for (const e of await visibleTo(conn.principal)) {
          const by = e.principal.userId ?? null;
          const key = `${e.object}\u0000${e.type}\u0000${by}`;
          const group = groups.get(key);
          if (group) {
            if (!group.ids.includes(e.record.id)) group.ids.push(e.record.id);
          } else {
            groups.set(key, { type: 'records', object: e.object, ids: [e.record.id], action: e.type, by });
          }
        }
        if (!this.clients.has(conn)) return;
        for (const msg of groups.values()) this.send(conn, msg);
      }),
    );
  }

  notify(userId: string, notification: NotificationDTO): void {
    this.notifyLocal(userId, notification);
    if (this.peers.size) this.publish?.({ kind: 'notification', userId, notification });
  }

  private notifyLocal(userId: string, notification: NotificationDTO): void {
    for (const conn of this.clients.keys()) if (conn.userId === userId) this.send(conn, { type: 'notification', notification });
  }

  /** Objects, fields, layouts, translations or apps changed: clients reload their metadata. */
  metadataChanged(): void {
    for (const conn of this.clients.keys()) this.send(conn, { type: 'metadata' });
  }

  // ---------- Other server processes ----------

  /** Announces this process to the others, and keeps telling them who is connected here. */
  join(): void {
    this.publish?.({ kind: 'hello' });
    this.publishState();
    if (this.stateTimer) return;
    this.stateTimer = setInterval(() => {
      this.publishState();
      for (const [id, peer] of this.peers) if (Date.now() - peer.at > PEER_TTL_MS) this.removePeer(id);
    }, STATE_MS);
    this.stateTimer.unref();
  }

  /** Handles a message from another process ('config' is handled by the services). */
  receive(from: string, msg: BusMessage): void {
    if (msg.kind === 'bye') return this.removePeer(from);
    const peer = this.peers.get(from) ?? { at: 0, presence: {} };
    peer.at = Date.now();
    this.peers.set(from, peer);
    switch (msg.kind) {
      case 'hello':
        return this.publishState();
      case 'state': {
        const before = peer.presence;
        peer.presence = msg.presence;
        for (const recordId of new Set([...Object.keys(before), ...Object.keys(msg.presence)])) {
          if (JSON.stringify(before[recordId]) !== JSON.stringify(msg.presence[recordId])) this.broadcastPresence(recordId);
        }
        return;
      }
      case 'presence':
        if (msg.viewers.length) peer.presence[msg.recordId] = msg.viewers;
        else delete peer.presence[msg.recordId];
        return this.broadcastPresence(msg.recordId);
      case 'notification':
        return this.notifyLocal(msg.userId, msg.notification);
      case 'records': {
        if (!this.clients.size) return;
        const events = msg.changes.map(
          ({ by, ...e }): RecordChangeEvent => ({ ...e, record: e.record as RecordChangeEvent['record'], changed: [], principal: { type: 'user', userId: by } as Principal }),
        );
        this.delivering = this.delivering.then(() => this.deliver(events)).catch((err) => console.error('[realtime] sending record changes failed', err));
        return;
      }
      default:
        return;
    }
  }

  private publishState(): void {
    const presence: PresenceState = {};
    for (const { watching } of this.clients.values()) if (watching) presence[watching] ??= this.localPresence(watching);
    this.publish?.({ kind: 'state', presence });
  }

  private removePeer(id: string): void {
    const peer = this.peers.get(id);
    if (!peer || !this.peers.delete(id)) return;
    for (const recordId of Object.keys(peer.presence)) this.broadcastPresence(recordId);
  }

  /** Changes elsewhere may have been missed: clients reconnect, which makes them load everything again. */
  resync(): void {
    this.closeConnections();
    this.join();
  }

  private send(conn: RealtimeConnection, msg: RealtimeServerMessage): void {
    try {
      conn.send(msg);
    } catch {
      // A closing socket; its close handler disconnects it.
    }
  }

  /** Closes every connection; resolves once a delivery in progress (which may read the database) has finished. */
  async close(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.stateTimer) clearInterval(this.stateTimer);
    this.stateTimer = null;
    this.pending = [];
    this.closeConnections();
    await this.delivering;
  }

  private closeConnections(): void {
    const conns = [...this.clients.keys()];
    this.clients.clear();
    for (const conn of conns) {
      try {
        conn.close();
      } catch {
        // Already closed.
      }
    }
  }
}
