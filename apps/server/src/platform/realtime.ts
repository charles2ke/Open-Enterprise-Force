import type { NotificationDTO, PresenceViewer, RealtimeServerMessage } from '@titoforce/shared';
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

/** The changes a principal may learn about (wired to `RecordService.visibleChanges`). */
export type ChangeFilter = (principal: Principal, events: RecordChangeEvent[], ownerRoles: OwnerRoleCache) => Promise<RecordChangeEvent[]>;

/** Whether a principal can see a field (wired to field permissions). */
export type FieldFilter = (principal: Principal, object: string, field: string) => boolean;

/**
 * Pushes changes to connected users of one organization: record changes (ids only, filtered by read access; clients
 * refetch through the normal API), new notifications, metadata changes and who is viewing or editing a record.
 * State is in-process, so all users of an organization must be served by the same server process.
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
    if (st.watching) this.broadcastPresence(st.watching);
  }

  /** The record a connection is looking at (null: none), and its object. */
  watch(conn: RealtimeConnection, recordId: string | null, object: string | null = null): void {
    const st = this.clients.get(conn);
    if (!st) return;
    const previous = st.watching;
    st.watching = recordId;
    st.object = recordId ? object : null;
    st.editing = null;
    if (previous && previous !== recordId) this.broadcastPresence(previous);
    if (recordId) this.broadcastPresence(recordId);
  }

  /** The field being edited on the watched record ('*' for the whole form, null when done). */
  editing(conn: RealtimeConnection, recordId: string, field: string | null): void {
    const st = this.clients.get(conn);
    if (!st || st.watching !== recordId || st.editing === field) return;
    st.editing = field;
    this.broadcastPresence(recordId);
  }

  /** Everyone viewing a record, one entry per user (several tabs merge). */
  presence(recordId: string): PresenceViewer[] {
    const byUser = new Map<string, PresenceViewer>();
    for (const [conn, st] of this.clients) {
      if (st.watching !== recordId) continue;
      const existing = byUser.get(conn.userId);
      if (existing) existing.editing ??= st.editing;
      else byUser.set(conn.userId, { userId: conn.userId, name: conn.name, avatarColor: conn.avatarColor, editing: st.editing });
    }
    return [...byUser.values()];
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
    if (!this.clients.size) return;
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
    for (const conn of this.clients.keys()) if (conn.userId === userId) this.send(conn, { type: 'notification', notification });
  }

  /** Objects, fields, layouts, translations or apps changed: clients reload their metadata. */
  metadataChanged(): void {
    for (const conn of this.clients.keys()) this.send(conn, { type: 'metadata' });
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
    this.pending = [];
    const conns = [...this.clients.keys()];
    this.clients.clear();
    for (const conn of conns) {
      try {
        conn.close();
      } catch {
        // Already closed.
      }
    }
    await this.delivering;
  }
}
