import type { CrmRecord, PostingAccountKey, PostingAccounts, PostingSettingsInput, PostingStatusDTO, RecordData } from '@titoforce/shared';
import { type Db, jsonText, parseJson } from '../db/database.ts';
import { EventBus, type RecordChangeEvent } from '../platform/events.ts';
import { currencyDate, currencyOf, loadCurrencies, rateOn } from '../platform/currency.ts';
import type { MetadataService } from '../platform/metadata.ts';
import type { NotificationService } from '../platform/notifications.ts';
import { assertSetup, objectPermission, type Principal, systemPrincipal } from '../platform/principal.ts';
import { lockDeploymentRecords, lockShipmentPosting, RecordService } from '../platform/records.ts';
import type { SharingService } from '../platform/sharing.ts';
import type { UserService } from '../platform/users.ts';
import { badRequest, forbidden, isoDate, newId, nowIso, truncate } from '../util.ts';

/** Documents that are posted, and the line whose changes affect them. */
const DOCUMENTS = ['invoice', 'vendor_bill', 'payment', 'shipment'];
const LINES: Record<string, string> = { invoice_line: 'invoice' };
const LEDGER = ['gl_account', 'journal_entry', 'journal_line'];
const SHIPPED = ['Shipped', 'Delivered'];
const SETTING = 'gl_posting';
const RETRY_INTERVAL_MS = 60_000;
const MAX_RETRY_MS = 3_600_000;

/** Accounts created when an organization has none that fit. */
const CHART: Record<PostingAccountKey, { number: string; name: string; type: string }> = {
  cash: { number: '1000', name: 'Cash', type: 'Asset' },
  receivable: { number: '1100', name: 'Accounts Receivable', type: 'Asset' },
  inventory: { number: '1300', name: 'Inventory', type: 'Asset' },
  payable: { number: '2000', name: 'Accounts Payable', type: 'Liability' },
  sales_tax: { number: '2200', name: 'Sales Tax Payable', type: 'Liability' },
  revenue: { number: '4000', name: 'Sales Revenue', type: 'Revenue' },
  cogs: { number: '5000', name: 'Cost of Goods Sold', type: 'Expense' },
  expense: { number: '6900', name: 'General Expenses', type: 'Expense' },
  fx: { number: '7000', name: 'Foreign Exchange Gain or Loss', type: 'Expense' },
};
const ACCOUNT_KEYS = Object.keys(CHART) as PostingAccountKey[];

interface StoredSettings {
  enabled: boolean;
  accounts: Partial<PostingAccounts>;
}

/** An amount in cents: positive is a debit, negative a credit. */
interface Line {
  account: string;
  amount: number;
  text: string;
}

interface Entry {
  date: string;
  source: 'Sales' | 'Purchasing';
  lines: Line[];
}

interface LedgerState {
  /** The document's name and owner, still known after it is deleted. */
  name: string;
  ownerId: string | null;
  entry: Entry | null;
  /** How often the document was posted, to number the entries of later versions. */
  version: number;
  /** The rate the document was posted with. It stays when rates are edited, as long as its currency and date do. */
  rate?: BookedRate;
  /** The rates used to convert a payment into its invoice or bill currency when it was posted. */
  settlementRate?: SettlementRate;
  cancellationDate?: string;
}

interface BookedRate {
  currency: string;
  date: string;
  rate: number;
}

interface SettlementRate {
  document: string;
  documentCurrency: string;
  paymentCurrency: string;
  date: string;
  paymentRate: number;
  documentRate: number;
}

interface Move {
  item: string;
  quantity: number;
  unitCost: number;
}

interface StockState {
  name: string;
  ownerId: string | null;
  /** The order and warehouse the moves were made for; null while the shipment is not shipped. */
  key: string | null;
  date: string;
  moves: Move[];
  /** Movements were entered by hand for the shipment, so none were created (and none are reversed). */
  manual: boolean;
}

interface QueueRow {
  record_id: string;
  object_api_name: string;
  token: string;
  attempts: number;
  cancellation_date: string | null;
}

interface DocumentRow {
  excluded: number;
  state: unknown;
}

/** Work done once the posting's transaction has committed. */
interface AfterCommit {
  events: RecordChangeEvent[];
}

/** A shipment whose goods cannot all be deducted: nothing of it is posted, and its owner hears why. */
class MissingStockError extends Error {
  ownerId: string;
  title: string;

  constructor(ownerId: string, shipment: string, products: string[]) {
    super(`The shipment's warehouse has no inventory item for ${products.join(', ')}. Add the missing inventory items, then retry.`);
    this.ownerId = ownerId;
    this.title = `Stock not deducted: ${shipment}`;
  }
}

const cents = (v: unknown): number => Math.round((Number(v) || 0) * 100);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const today = () => isoDate(new Date());
const later = (a: string, b: string) => (a > b ? a : b);

/** Compares field by field: PostgreSQL returns the keys of stored JSON in another order. */
function sameEntry(a: Entry | null, b: Entry | null): boolean {
  const key = (e: Entry | null) => e && JSON.stringify([e.date, e.source, e.lines.map((l) => [l.account, l.amount, l.text])]);
  return key(a) === key(b);
}

function controlAccount(entry: Entry | null | undefined, object: 'invoice' | 'vendor_bill'): string | undefined {
  const suffix = object === 'invoice' ? ': receivable' : ': payable';
  const lines = entry?.lines.filter((line) => line.text.endsWith(suffix)) ?? [];
  return lines.length === 1 ? lines[0]!.account : undefined;
}

async function lockPostingSettings(tx: Db): Promise<void> {
  if (tx.dialect === 'postgres') {
    await tx.get("SELECT pg_advisory_xact_lock(hashtextextended(current_schema() || ':' || ?, 0))", ['posting-settings']);
  }
}

/** Adds up the lines of each account; accounts that net to zero are left out. */
function combine(lines: Line[]): Line[] {
  const out = new Map<string, Line>();
  for (const l of lines) {
    const existing = out.get(l.account);
    if (existing) existing.amount += l.amount;
    else out.set(l.account, { ...l });
  }
  return [...out.values()].filter((l) => l.amount !== 0);
}

/**
 * Posts invoices, vendor bills, payments and shipments to the general ledger, and deducts shipped goods from stock.
 *
 * Every write to such a document queues it in the same transaction (`RecordService.onWrite`), so nothing is lost when
 * the server stops. Posting a queued document compares what it should have in the ledger and in stock with what was
 * posted for it, and writes the difference, the new state and the removal from the queue in one transaction. Posting
 * twice therefore changes nothing. Posted entries are never edited: they are reversed and, if needed, posted again.
 */
export class PostingService {
  private db: Db;
  private metadata: MetadataService;
  private users: UserService;
  private sharing: SharingService;
  private records: RecordService;
  private events: EventBus;
  private notifications: NotificationService;
  private timer: NodeJS.Timeout | null = null;
  private active: Promise<unknown> = Promise.resolve();

  constructor(db: Db, metadata: MetadataService, users: UserService, sharing: SharingService, records: RecordService, notifications: NotificationService, events: EventBus) {
    this.db = db;
    this.metadata = metadata;
    this.users = users;
    this.sharing = sharing;
    this.records = records;
    this.events = events;
    this.notifications = notifications;
    records.onWrite = (tx, object, id, before, after) => this.enqueueWrite(tx, object, id, before, after);
    events.on(async (e) => {
      if (DOCUMENTS.includes(e.object) || e.object in LINES) await this.drain();
    });
  }

  /** Posts what was left when the server stopped, and retries failed postings from time to time. */
  async start(): Promise<void> {
    await this.drain();
    this.timer = setInterval(() => {
      this.active = this.drain().catch((err) => console.error('[posting] failed', err));
    }, RETRY_INTERVAL_MS);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.active;
  }

  // ---------- queue ----------

  private standard(...objects: string[]): boolean {
    return objects.every((o) => {
      const def = this.metadata.get(o);
      return !!def && !def.isCustom;
    });
  }

  private async enqueueWrite(tx: Db, object: string, id: string, before: RecordData | null, after: RecordData | null): Promise<void> {
    if (DOCUMENTS.includes(object) && this.standard(object)) {
      const wasIssued = !!before && isIssued({ object, fields: before });
      const issued = !!after && isIssued({ object, fields: after });
      await this.enqueue(tx, object, id, issued ? null : wasIssued ? today() : undefined);
    }
    if (object === 'payment' && this.standard(object) && this.metadata.currencies.enabled) {
      // Payments of one document share its rounding: together they clear exactly what it posted.
      for (const field of ['invoice', 'vendor_bill']) {
        for (const doc of new Set([str(before?.[field]), str(after?.[field])])) if (doc) await this.enqueuePayments(tx, field, doc);
      }
    }
    const parentField = LINES[object];
    if (!parentField || !this.standard(object, parentField)) return;
    for (const parent of new Set([str(before?.[parentField]), str(after?.[parentField])])) if (parent) await this.enqueue(tx, parentField, parent);
  }

  private async enqueuePayments(tx: Db, field: string, document: string): Promise<void> {
    const rows = await tx.all<{ id: string }>(`SELECT id FROM records WHERE object_api_name = 'payment' AND ${jsonText(tx, field)} = ? ORDER BY id`, [document]);
    for (const row of rows) await this.enqueue(tx, 'payment', row.id);
  }

  private async enqueue(tx: Db, object: string, id: string, cancellationDate?: string | null): Promise<void> {
    await tx.run(
      `INSERT INTO posting_queue (record_id, object_api_name, token, created_at, cancellation_date) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (record_id) DO UPDATE SET token = excluded.token, attempts = 0, error = NULL, retry_at = NULL,
       cancellation_date = ${cancellationDate === undefined ? 'posting_queue.cancellation_date' : 'excluded.cancellation_date'}`,
      [id, object, newId('pq'), nowIso(), cancellationDate ?? null],
    );
  }

  /** Posts every queued document that is due. Safe to run several times at once, also from several processes. */
  async drain(): Promise<void> {
    const failed = new Set<string>();
    for (;;) {
      // Payments last: they settle what the invoice or bill posted.
      const rows = await this.db.all<QueueRow>(
        `SELECT record_id, object_api_name, token, attempts, cancellation_date FROM posting_queue WHERE retry_at IS NULL OR retry_at <= ?
         ORDER BY CASE WHEN object_api_name = 'payment' THEN 1 ELSE 0 END, created_at, record_id LIMIT 100`,
        [nowIso()],
      );
      const due = rows.filter((r) => !failed.has(r.record_id));
      if (!due.length) return;
      for (const row of due) {
        const after: AfterCommit = { events: [] };
        try {
          await this.db.transaction((tx) => this.post(tx, row, after));
        } catch (err) {
          failed.add(row.record_id);
          const delay = Math.min(RETRY_INTERVAL_MS * 2 ** Math.min(Number(row.attempts), 10), MAX_RETRY_MS);
          const updated = await this.db.run('UPDATE posting_queue SET attempts = attempts + 1, error = ?, retry_at = ? WHERE record_id = ? AND token = ? AND attempts = ?', [
            truncate(err instanceof Error ? err.message : String(err), 500),
            new Date(Date.now() + delay).toISOString(),
            row.record_id,
            row.token,
            Number(row.attempts),
          ]);
          // Retries of the same change do not notify again.
          if (err instanceof MissingStockError && updated.changes && !Number(row.attempts)) {
            await this.notifications.notify([err.ownerId], err.title, err.message, `/r/${row.record_id}`);
          }
          continue;
        }
        for (const e of after.events) await this.events.emit(e);
      }
    }
  }

  private async post(tx: Db, queued: QueueRow, after: AfterCommit): Promise<void> {
    await lockDeploymentRecords(tx);
    await lockPostingSettings(tx);
    const lock = tx.dialect === 'postgres' ? ' FOR UPDATE' : '';
    // Whoever holds the row posts the document; everyone else finds it gone.
    const row = await tx.get<QueueRow>(`SELECT record_id, object_api_name, token, attempts, cancellation_date FROM posting_queue WHERE record_id = ?${lock}`, [queued.record_id]);
    if (!row) return;
    const buffer = new EventBus();
    buffer.on(async (e) => {
      after.events.push(e);
    });
    const records = new RecordService(tx, this.metadata, this.users, this.sharing, buffer);
    records.writesPostings = true;
    const doc = (await records.getRaw(row.record_id)) ?? null;
    const run = { tx, records, id: row.record_id, object: row.object_api_name, doc, after, cancellationDate: row.cancellation_date };
    if (row.object_api_name === 'shipment') await this.postStock(run);
    await this.postLedger(run);
    await tx.run('DELETE FROM posting_queue WHERE record_id = ?', [row.record_id]);
  }

  private async state<T>(tx: Db, id: string, kind: 'gl' | 'stock'): Promise<{ excluded: boolean; state: T | null }> {
    const row = await tx.get<DocumentRow>('SELECT excluded, state FROM posting_documents WHERE record_id = ? AND kind = ?', [id, kind]);
    return { excluded: !!Number(row?.excluded ?? 0), state: parseJson<T | null>(row?.state, null) };
  }

  private async saveState(tx: Db, id: string, kind: 'gl' | 'stock', object: string, state: unknown, excluded = false): Promise<void> {
    await tx.run(
      `INSERT INTO posting_documents (record_id, kind, object_api_name, excluded, state, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (record_id, kind) DO UPDATE SET excluded = excluded.excluded, state = excluded.state, updated_at = excluded.updated_at`,
      [id, kind, object, excluded ? 1 : 0, state === null ? null : JSON.stringify(state), nowIso()],
    );
  }

  private forget(tx: Db, id: string, kind: 'gl' | 'stock') {
    return tx.run('DELETE FROM posting_documents WHERE record_id = ? AND kind = ?', [id, kind]);
  }

  /** The document's owner while active, else an administrator. */
  private async owner(tx: Db, preferred: string | null): Promise<string> {
    const row =
      (preferred ? await tx.get<{ id: string }>('SELECT id FROM users WHERE id = ? AND active = 1', [preferred]) : undefined) ??
      (await tx.get<{ id: string }>("SELECT id FROM users WHERE role_id = 'admin' AND active = 1 AND is_agent = 0 ORDER BY created_at LIMIT 1"));
    if (!row) throw badRequest('There is no active administrator to own the posting');
    return row.id;
  }

  private mark(tx: Db, recordId: string, sourceId: string, kind: 'gl' | 'stock') {
    return tx.run('INSERT INTO posting_records (record_id, source_id, kind) VALUES (?, ?, ?)', [recordId, sourceId, kind]);
  }

  // ---------- stock ----------

  private async postStock({ tx, records, id, object, doc, cancellationDate }: PostingRun): Promise<void> {
    if (!this.standard('shipment', 'sales_order', 'sales_order_line', 'inventory_item', 'stock_movement')) return;
    await lockShipmentPosting(tx, id);
    const { excluded, state } = await this.state<StockState>(tx, id, 'stock');
    const shipped = !!doc && SHIPPED.includes(String(doc.fields.status));
    if (excluded) {
      if (!shipped) await this.forget(tx, id, 'stock');
      return;
    }
    const orderId = str(doc?.fields.sales_order);
    const order = shipped && orderId ? await records.getRaw(orderId) : undefined;
    const warehouse = str(doc?.fields.warehouse) ?? str(order?.fields.warehouse);
    const key = shipped ? `${orderId}|${warehouse}` : null;
    // A missing ship date must not turn later edits into date corrections.
    const date = str(doc?.fields.ship_date) ?? (state?.key ? state.date : today());
    const sameKey = key === (state?.key ?? null);
    const dateOnlyChange = !!key && sameKey && !!state && date !== state.date;
    if (sameKey && (!key || !dateOnlyChange)) return;
    const lock = tx.dialect === 'postgres';
    // Two shipments of one order must not both ship its remaining goods.
    if (lock && order) await tx.get('SELECT id FROM records WHERE id = ? FOR UPDATE', [order.id]);

    const actor = systemPrincipal('Operations', 'automation', 1);
    const name = doc?.name ?? state?.name ?? 'Shipment';
    const ownerId = await this.owner(tx, doc?.ownerId ?? state?.ownerId ?? null);
    const move = async (item: string, type: 'Shipment' | 'Return', quantity: number, date: string) => {
      const movement = await records.create(actor, 'stock_movement', {
        name: truncate(type === 'Shipment' ? `Ship ${name}` : `Return ${name}`, 255),
        inventory_item: item,
        type,
        quantity,
        movement_date: date,
        shipment: doc ? id : null,
        owner_id: ownerId,
      });
      await this.mark(tx, movement.id, id, 'stock');
    };
    const lockItems = async (items: string[]) => {
      if (lock) for (const item of [...new Set(items)].sort()) await tx.get('SELECT id FROM records WHERE id = ? FOR UPDATE', [item]);
    };

    if (dateOnlyChange && state) {
      if (!state.manual) {
        await lockItems(state.moves.map((m) => m.item));
        // Restate the stock effect on the corrected date without changing its quantity or booked cost.
        for (const m of state.moves) {
          if (await records.getRaw(m.item)) {
            await move(m.item, 'Return', m.quantity, state.date);
            await move(m.item, 'Shipment', m.quantity, date);
          }
        }
      }
      await this.saveState(tx, id, 'stock', object, {
        ...state,
        name,
        ownerId: doc?.ownerId ?? state.ownerId,
        date,
      });
      return;
    }

    if (state?.key && !state.manual) {
      await lockItems(state.moves.map((m) => m.item));
      const correctionDate = key ? state.date : later(cancellationDate ?? today(), state.date);
      for (const m of state.moves) if (await records.getRaw(m.item)) await move(m.item, 'Return', m.quantity, correctionDate);
    }
    const next: StockState = { name, ownerId: doc?.ownerId ?? state?.ownerId ?? null, key, date, moves: [], manual: false };
    if (key) {
      const own = await tx.all<{ id: string }>(
        `SELECT id FROM records WHERE object_api_name = 'stock_movement' AND ${jsonText(tx, 'shipment')} = ? AND id NOT IN (SELECT record_id FROM posting_records)`,
        [id],
      );
      if (own.length) {
        next.manual = true;
        for (const { id: movementId } of own) {
          const movement = await records.getRaw(movementId);
          const item = str(movement?.fields.inventory_item);
          if (movement && item) next.moves.push({ item, quantity: -(Number(movement.fields.quantity_change) || 0), unitCost: Number((await records.getRaw(item))?.fields.unit_cost) || 0 });
        }
      } else if (order) {
        const missing: string[] = [];
        for (const [product, quantity] of await this.unshipped(tx, order.id, id)) {
          const items = await this.children(tx, records, 'inventory_item', 'product', product);
          const here = items.filter((i) => i.fields.warehouse === warehouse);
          const item = here.find((i) => Number(i.fields.on_hand) >= quantity) ?? here[0];
          if (item) next.moves.push({ item: item.id, quantity, unitCost: Number(item.fields.unit_cost) || 0 });
          // Services and subscriptions are never in stock anywhere, so only stocked products are reported.
          else if (items.length) missing.push((await records.getRaw(product))?.name ?? product);
        }
        if (missing.length) throw new MissingStockError(ownerId, name, missing);
        await lockItems(next.moves.map((m) => m.item));
        for (const m of next.moves) await move(m.item, 'Shipment', m.quantity, next.date);
      }
    }
    await this.saveState(tx, id, 'stock', object, next);
  }

  /** Quantities of an order's products that its other shipments have not moved out of stock. */
  private async unshipped(tx: Db, orderId: string, shipmentId: string): Promise<Map<string, number>> {
    const left = new Map<string, number>();
    const rows = await tx.all<{ data: unknown }>(`SELECT data FROM records WHERE object_api_name = 'sales_order_line' AND ${jsonText(tx, 'sales_order')} = ? ORDER BY created_at, id`, [orderId]);
    for (const { data } of rows) {
      const line = parseJson<RecordData>(data, {});
      const product = str(line.product);
      if (product) left.set(product, (left.get(product) ?? 0) + (Number(line.quantity) || 0));
    }
    const moved = await tx.all<{ movement: unknown; item: unknown }>(
      `SELECT m.data AS movement, i.data AS item FROM records m
       JOIN records s ON s.id = ${jsonText(tx, 'shipment', 'm.data')} AND s.object_api_name = 'shipment'
       JOIN records i ON i.id = ${jsonText(tx, 'inventory_item', 'm.data')}
       WHERE m.object_api_name = 'stock_movement' AND ${jsonText(tx, 'sales_order', 's.data')} = ? AND s.id <> ?`,
      [orderId, shipmentId],
    );
    for (const row of moved) {
      const product = str(parseJson<RecordData>(row.item, {}).product);
      if (product && left.has(product)) left.set(product, left.get(product)! + (Number(parseJson<RecordData>(row.movement, {}).quantity_change) || 0));
    }
    return new Map([...left].filter(([, quantity]) => quantity > 0));
  }

  private async children(tx: Db, records: RecordService, object: string, field: string, id: string): Promise<CrmRecord[]> {
    const rows = await tx.all<{ id: string }>(`SELECT id FROM records WHERE object_api_name = ? AND ${jsonText(tx, field)} = ? ORDER BY created_at, id`, [object, id]);
    const out: CrmRecord[] = [];
    for (const row of rows) out.push((await records.getRaw(row.id))!);
    return out;
  }

  // ---------- general ledger ----------

  private async postLedger({ tx, records, id, object, doc, cancellationDate }: PostingRun): Promise<void> {
    const settings = await this.settings(tx);
    if (!this.standard(...LEDGER)) return;
    const { excluded, state } = await this.state<LedgerState>(tx, id, 'gl');
    const issued = !!doc && isIssued(doc);
    if (!settings.enabled) {
      if (state?.entry && ((issued && state.cancellationDate) || (!issued && cancellationDate))) {
        await this.saveState(tx, id, 'gl', object, { ...state, cancellationDate: issued ? undefined : cancellationDate }, excluded);
      }
      return;
    }
    if (excluded) {
      if (!issued) await this.forget(tx, id, 'gl');
      return;
    }
    const rate = issued ? await this.rateFor(tx, doc, state) : undefined;
    const settlementRate = rate && object === 'payment' ? await this.settlementRateFor(tx, doc!, state, rate) : undefined;
    const entry = rate ? await this.entryFor(tx, records, doc!, settings, rate, settlementRate) : null;
    const current = state?.entry ?? null;
    const sameRate = state?.rate?.currency === rate?.currency && state?.rate?.date === rate?.date && state?.rate?.rate === rate?.rate;
    if (sameEntry(entry, current) && sameRate) {
      if (state && JSON.stringify(state.settlementRate) !== JSON.stringify(settlementRate)) {
        await this.saveState(tx, id, 'gl', object, { ...state, settlementRate });
      }
      return;
    }

    const name = doc?.name ?? state?.name ?? 'Document';
    const ownerId = doc?.ownerId ?? state?.ownerId ?? null;
    const owner = await this.owner(tx, ownerId);
    const link = this.metadata.field('journal_entry', object);
    const write = async (title: string, posting: Entry, date: string, memo: string) => {
      const actor = systemPrincipal('General ledger', 'automation', 1);
      const journal = await records.create(actor, 'journal_entry', {
        name: truncate(title, 255),
        entry_date: date,
        status: 'Draft',
        source: posting.source,
        memo,
        owner_id: owner,
        ...(doc && link && !link.isCustom ? { [object]: id } : {}),
      });
      for (const l of posting.lines) {
        await records.create(actor, 'journal_line', {
          name: truncate(l.text, 255),
          journal_entry: journal.id,
          gl_account: l.account,
          ...(l.amount > 0 ? { debit: l.amount / 100 } : { credit: -l.amount / 100 }),
          owner_id: owner,
        });
      }
      await records.update(actor, 'journal_entry', journal.id, { status: 'Posted' });
      await this.mark(tx, journal.id, id, 'gl');
    };
    const version = state?.version ?? 0;
    const suffix = (v: number) => (v > 1 ? ` #${v}` : '');
    if (current) {
      const reversed = { ...current, lines: current.lines.map((l) => ({ ...l, amount: -l.amount })) };
      // A correction belongs to the original date; a cancellation happens when the document is voided or deleted.
      await write(`${name}${suffix(version)} (reversal)`, reversed, issued ? current.date : later(cancellationDate ?? state?.cancellationDate ?? today(), current.date), `Reversal of the posting for ${name}`);
    }
    if (entry) await write(`${name}${suffix(version + 1)}`, entry, entry.date, `Posted automatically for ${name}`);
    await this.saveState(tx, id, 'gl', object, { name, ownerId, entry, version: entry ? version + 1 : version, rate, settlementRate } satisfies LedgerState);
    if (object === 'invoice' || object === 'vendor_bill') {
      const accountChanged = controlAccount(current, object) !== controlAccount(entry, object);
      if (accountChanged || (this.metadata.currencies.enabled && (!sameRate || !current !== !entry))) {
        await this.enqueuePayments(tx, object, id);
      }
    }
  }

  private async rateFor(tx: Db, doc: CrmRecord, state: LedgerState | null): Promise<BookedRate> {
    const currencies = await loadCurrencies(tx);
    const currency = currencyOf(currencies, doc);
    const date = currencyDate(doc.object, doc);
    if (state?.rate?.currency === currency && state.rate.date === date) return state.rate;
    return { currency, date, rate: rateOn(currencies, currency, date) };
  }

  private async settlementRateFor(tx: Db, payment: CrmRecord, state: LedgerState | null, rate: BookedRate): Promise<SettlementRate | undefined> {
    const object = payment.fields.direction === 'Incoming' ? 'invoice' : 'vendor_bill';
    const documentId = str(payment.fields[object]);
    const document = documentId ? await tx.get<{ id: string; data: unknown; created_at: string }>(
      'SELECT id, data, created_at FROM records WHERE id = ? AND object_api_name = ?',
      [documentId, object],
    ) : undefined;
    if (!document) return undefined;
    const fields = parseJson<RecordData>(document.data, {});
    const record = { fields, createdAt: document.created_at };
    const currencies = await loadCurrencies(tx);
    const documentCurrency = currencyOf(currencies, record);
    const paymentCurrency = currencyOf(currencies, payment);
    const date = currencyDate('payment', payment);
    const saved = state?.settlementRate;
    if (
      saved?.document === documentId &&
      saved.documentCurrency === documentCurrency &&
      saved.paymentCurrency === paymentCurrency &&
      saved.date === date
    ) return saved;
    if (state?.entry && !saved && documentCurrency !== paymentCurrency) {
      // Old entries did not retain the target-currency rate, which may have since been edited.
      throw badRequest('Cannot re-post this legacy foreign-currency payment: its original settlement rate was not recorded');
    }
    return {
      document: document.id,
      documentCurrency,
      paymentCurrency,
      date,
      paymentRate: rate.rate,
      documentRate: rateOn(currencies, documentCurrency, date),
    };
  }

  /**
   * What a payment settles of its invoice or bill, in corporate cents at the rate the document was posted with, so a
   * document paid in full leaves nothing open. Null when the document is not in the ledger: there is no difference.
   */
  private async settled(
    tx: Db,
    records: RecordService,
    payment: CrmRecord,
    settlementRate: SettlementRate | undefined,
  ): Promise<number | null> {
    const object = payment.fields.direction === 'Incoming' ? 'invoice' : 'vendor_bill';
    const id = str(payment.fields[object]);
    const document = id ? await records.getRaw(id) : undefined;
    if (!document) return null;
    const { state } = await this.state<LedgerState>(tx, document.id, 'gl');
    if (!state?.entry) return null;
    const booked = state.rate?.rate ?? 1;
    const currencies = await loadCurrencies(tx);
    const currency = currencyOf(currencies, document);
    const payments = (await this.children(tx, records, 'payment', object, document.id)).filter((p) => p.fields.direction === payment.fields.direction);
    const key = (p: CrmRecord) => `${currencyDate('payment', p)} ${p.createdAt} ${p.id}`;
    payments.sort((a, b) => (key(a) < key(b) ? -1 : 1));
    let before = 0;
    for (const p of payments) {
      const paidIn = currencyOf(currencies, p);
      const date = currencyDate('payment', p);
      const paymentState = p.id === payment.id ? null : (await this.state<LedgerState>(tx, p.id, 'gl')).state;
      const saved = p.id === payment.id ? settlementRate : paymentState?.settlementRate;
      const matches = saved?.document === document.id &&
        saved.documentCurrency === currency &&
        saved.paymentCurrency === paidIn &&
        saved.date === date;
      if (p.id !== payment.id && paymentState?.entry && !saved && paidIn !== currency) {
        throw badRequest('Cannot re-post a payment because a preceding legacy foreign-currency settlement rate was not recorded');
      }
      const paymentRate = matches ? saved.paymentRate : paymentState?.rate?.currency === paidIn && paymentState.rate.date === date
        ? paymentState.rate.rate
        : rateOn(currencies, paidIn, date);
      const documentRate = matches ? saved.documentRate : rateOn(currencies, currency, date);
      const amount = cents(p.fields.amount) * (paidIn === currency ? 1 : paymentRate / documentRate);
      if (p.id === payment.id) return Math.round((before + amount) * booked) - Math.round(before * booked);
      before += amount;
    }
    return null;
  }

  /** What an issued document posts, or null when it amounts to nothing. */
  private async entryFor(
    tx: Db,
    records: RecordService,
    doc: CrmRecord,
    settings: StoredSettings,
    { rate }: BookedRate,
    settlementRate?: SettlementRate,
  ): Promise<Entry | null> {
    // The ledger is kept in the corporate currency.
    const booked = (v: unknown) => Math.round(cents(v) * rate);
    const f = doc.fields;
    const account = (key: PostingAccountKey) => this.account(tx, records, settings, key);
    const line = async (key: PostingAccountKey, amount: number, text: string): Promise<Line[]> => (amount ? [{ account: await account(key), amount, text }] : []);
    const lines: Line[] = [];
    let date = today();
    let source: Entry['source'] = 'Sales';
    switch (doc.object) {
      case 'invoice': {
        date = str(f.invoice_date) ?? date;
        const total = booked(f.total);
        const tax = booked(f.tax);
        lines.push(...(await line('receivable', total, `${doc.name}: receivable`)));
        let revenue = total - tax;
        const field = this.standard('product') ? this.metadata.field('product', 'revenue_account') : undefined;
        const productAccounts = !!field && !field.isCustom && field.type === 'lookup' && field.referenceTo === 'gl_account';
        for (const l of await this.children(tx, records, 'invoice_line', 'invoice', doc.id)) {
          const product = str(l.fields.product);
          const chosen = productAccounts && product ? str((await records.getRaw(product))?.fields.revenue_account) : null;
          const own = chosen && (await records.getRaw(chosen))?.object === 'gl_account' ? chosen : null;
          const amount = booked(l.fields.line_total);
          if (!own || !amount) continue;
          lines.push({ account: own, amount: -amount, text: `${doc.name}: revenue` });
          revenue -= amount;
        }
        lines.push(...(await line('revenue', -revenue, `${doc.name}: revenue`)));
        lines.push(...(await line('sales_tax', -tax, `${doc.name}: sales tax`)));
        break;
      }
      case 'vendor_bill': {
        source = 'Purchasing';
        date = str(f.bill_date) ?? date;
        const amount = booked(f.amount);
        const debit = str(f.expense_account) ?? (await account(str(f.purchase_order) ? 'inventory' : 'expense'));
        lines.push({ account: debit, amount, text: `${doc.name}: cost` }, ...(await line('payable', -amount, `${doc.name}: payable`)));
        break;
      }
      case 'payment': {
        const incoming = f.direction === 'Incoming';
        source = incoming ? 'Sales' : 'Purchasing';
        date = str(f.payment_date) ?? date;
        const amount = booked(f.amount);
        const documentObject = incoming ? 'invoice' : 'vendor_bill';
        const documentId = str(f[documentObject]);
        const documentState = documentId ? (await this.state<LedgerState>(tx, documentId, 'gl')).state : null;
        const bookedSettlement = await this.settled(tx, records, doc, settlementRate);
        const settled = bookedSettlement ?? amount;
        const savedAccount = bookedSettlement === null ? undefined : controlAccount(documentState?.entry, documentObject);
        lines.push(...(await line('cash', incoming ? amount : -amount, `${doc.name}: ${incoming ? 'received' : 'paid'}`)));
        if (settled) lines.push({
          account: savedAccount ?? await account(incoming ? 'receivable' : 'payable'),
          amount: incoming ? -settled : settled,
          text: `${doc.name}: ${incoming ? 'receivable' : 'payable'} settled`,
        });
        lines.push(...(await line('fx', incoming ? settled - amount : amount - settled, `${doc.name}: exchange rate difference`)));
        break;
      }
      case 'shipment': {
        const { state } = await this.state<StockState>(tx, doc.id, 'stock');
        if (!state?.key) return null;
        date = state.date;
        const cost = state.moves.reduce((sum, m) => sum + Math.round(m.quantity * m.unitCost * 100), 0);
        lines.push(...(await line('cogs', cost, `${doc.name}: cost of goods sold`)), ...(await line('inventory', -cost, `${doc.name}: goods shipped`)));
        break;
      }
    }
    const combined = combine(lines);
    return combined.length ? { date, source, lines: combined } : null;
  }

  // ---------- settings ----------

  private async settings(db: Db): Promise<StoredSettings> {
    const row = await db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [SETTING]);
    const stored = parseJson<Partial<StoredSettings>>(row?.value, {});
    return { enabled: stored.enabled === true, accounts: stored.accounts ?? {} };
  }

  private async saveSettings(db: Db, settings: StoredSettings): Promise<void> {
    await db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [SETTING, JSON.stringify(settings)]);
  }

  /** The configured account; when it is missing (e.g. in a sandbox without records), one that fits, else a new one. */
  private async account(tx: Db, records: RecordService, settings: StoredSettings, key: PostingAccountKey): Promise<string> {
    const configured = settings.accounts[key];
    if (configured && (await records.getRaw(configured))?.object === 'gl_account') return configured;
    const { number, name, type } = CHART[key];
    const match = await tx.get<{ id: string }>(
      `SELECT id FROM records WHERE object_api_name = 'gl_account' AND ${jsonText(tx, 'account_number')} = ? AND ${jsonText(tx, 'account_type')} = ? ORDER BY created_at, id LIMIT 1`,
      [number, type],
    );
    const id =
      match?.id ??
      (await records.create(systemPrincipal('General ledger', 'automation', 1), 'gl_account', { account_number: number, account_name: name, account_type: type, active: true, owner_id: await this.owner(tx, null) })).id;
    settings.accounts = { ...settings.accounts, [key]: id };
    await this.saveSettings(tx, settings);
    return id;
  }

  /** Whether posting is on, its accounts, and what is waiting (with the reason when posting failed). */
  async status(principal: Principal): Promise<PostingStatusDTO> {
    if (!this.standard(...LEDGER) || objectPermission(principal, 'journal_entry').read !== 'all') throw forbidden('You do not have access to general ledger postings');
    const settings = await this.settings(this.db);
    const pending = await this.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM posting_queue');
    const scopes = await Promise.all(
      DOCUMENTS.map(async (object) => {
        const def = this.metadata.get(object);
        return def ? { object, readAll: objectPermission(principal, object).read === 'all', read: (await this.records.accessScope(principal, def)).read } : null;
      }),
    );
    const visible = scopes.filter((scope) => scope !== null);
    const failed = await this.db.all<{ record_id: string; object_api_name: string; error: string; name: string | null }>(
      `SELECT q.record_id, q.object_api_name, q.error, records.name FROM posting_queue q
       LEFT JOIN records ON records.id = q.record_id AND records.object_api_name = q.object_api_name
       WHERE q.error IS NOT NULL AND (${visible.map(({ read, readAll }) => `(q.object_api_name = ? AND (${readAll ? '' : 'records.id IS NOT NULL AND '}(${read.sql})))`).join(' OR ') || '1 = 0'})
       ORDER BY q.created_at, q.record_id LIMIT 50`,
      visible.flatMap(({ object, read }) => [object, ...read.params]),
    );
    return {
      enabled: settings.enabled,
      accounts: Object.fromEntries(ACCOUNT_KEYS.map((k) => [k, settings.accounts[k] ?? null])) as PostingAccounts,
      canConfigure: !principal.permissions || principal.permissions.setup,
      pending: Number(pending?.n ?? 0),
      failed: failed.map((r) => ({ recordId: r.record_id, object: r.object_api_name, name: r.name ?? r.record_id, error: r.error })),
    };
  }

  /**
   * Turns posting on or off and chooses its accounts. Documents issued while it was off stay out of the ledger (they
   * may have been entered by hand) unless `includeExisting` posts them too.
   */
  async configure(principal: Principal, input: PostingSettingsInput): Promise<PostingStatusDTO> {
    assertSetup(principal);
    if (!this.standard(...LEDGER)) throw badRequest('The Operations app is not installed');
    await this.db.transaction((tx) => this.apply(tx, input));
    await this.drain();
    return this.status(principal);
  }

  /** `configure` inside a transaction, without posting anything yet (also used when an organization is created). */
  async apply(tx: Db, input: PostingSettingsInput): Promise<void> {
    await lockDeploymentRecords(tx);
    await lockPostingSettings(tx);
    const records = new RecordService(tx, this.metadata, this.users, this.sharing, new EventBus());
    records.onWrite = (inner, object, id, before, after) => this.enqueueWrite(inner, object, id, before, after);
    const settings = await this.settings(tx);
    for (const [key, id] of Object.entries(input.accounts ?? {}) as [PostingAccountKey, string | null][]) {
      if (!id) continue;
      const record = await records.getRaw(id);
      if (record?.object !== 'gl_account') throw badRequest(`${CHART[key].name}: choose a GL account`);
      settings.accounts[key] = id;
    }
    const enabling = input.enabled && !settings.enabled;
    settings.enabled = input.enabled;
    await this.saveSettings(tx, settings);
    if (!enabling) return;
    // The account for exchange rate differences is only created once there are any.
    for (const key of ACCOUNT_KEYS) if (key !== 'fx') await this.account(tx, records, settings, key);
    for (const object of DOCUMENTS) {
      const rows = await tx.all<{ id: string; data: unknown; excluded: number | null; kind: string | null }>(
        `SELECT r.id, r.data, d.excluded, d.kind FROM records r LEFT JOIN posting_documents d ON d.record_id = r.id AND d.kind = 'gl' WHERE r.object_api_name = ?`,
        [object],
      );
      for (const row of rows) {
        const tracked = row.kind !== null && !Number(row.excluded ?? 0);
        const issued = isIssued({ object, fields: parseJson<RecordData>(row.data, {}) });
        if (tracked || (issued && input.includeExisting)) {
          if (row.kind !== null && !tracked) await this.forget(tx, row.id, 'gl');
          await this.enqueue(tx, object, row.id);
        } else if (issued) await this.saveState(tx, row.id, 'gl', object, null, true);
      }
    }
    // Documents deleted while posting was off still have entries to reverse.
    const gone = await tx.all<{ record_id: string; object_api_name: string }>("SELECT record_id, object_api_name FROM posting_documents WHERE kind = 'gl' AND excluded = 0 AND record_id NOT IN (SELECT id FROM records)");
    for (const row of gone) await this.enqueue(tx, row.object_api_name, row.record_id);
  }

  /** Marks shipments shipped so far as handled: their movements were entered by hand. */
  async excludeShipped(tx: Db): Promise<void> {
    if (!this.standard('shipment')) return;
    const rows = await tx.all<{ id: string; data: unknown }>("SELECT id, data FROM records WHERE object_api_name = 'shipment'");
    for (const row of rows) if (isIssued({ object: 'shipment', fields: parseJson<RecordData>(row.data, {}) })) await this.saveState(tx, row.id, 'stock', 'shipment', null, true);
  }

  /** Tries failed postings again now. */
  async retry(principal: Principal): Promise<PostingStatusDTO> {
    assertSetup(principal);
    await this.db.run('UPDATE posting_queue SET retry_at = NULL');
    await this.drain();
    return this.status(principal);
  }
}

interface PostingRun {
  tx: Db;
  records: RecordService;
  id: string;
  object: string;
  doc: CrmRecord | null;
  after: AfterCommit;
  cancellationDate: string | null;
}

/** Whether a document counts: drafts and void documents do not, and goods count once they are shipped. */
function isIssued({ object, fields }: Pick<CrmRecord, 'object' | 'fields'>): boolean {
  if (object === 'payment') return true;
  if (object === 'shipment') return SHIPPED.includes(String(fields.status));
  return !['Draft', 'Void'].includes(String(fields.status ?? 'Draft'));
}
