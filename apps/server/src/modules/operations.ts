import type { AutomationService } from '../automation/engine.ts';
import type { EventBus, RecordChangeEvent } from '../platform/events.ts';
import type { MetadataService } from '../platform/metadata.ts';
import { type Principal, systemPrincipal } from '../platform/principal.ts';
import { type RecordService, same } from '../platform/records.ts';

/** The status a document returns to once no payment is applied to it. */
const UNPAID_STATUS = { invoice: 'Sent', vendor_bill: 'Approved' } as const;
const PAYMENT_STATUSES = ['Paid', 'Partially Paid'];
/** Stock movement fields that change stock on hand. */
const STOCK_FIELDS = ['quantity_change', 'inventory_item'];

/**
 * Keeps Operations records consistent when payments and stock movements are edited, moved or deleted. Automations
 * cannot: they only reach the records a record links to now, and roll-up changes do not trigger them.
 */
export class OperationsSync {
  private metadata: MetadataService;
  private records: RecordService;
  private automations: AutomationService;

  constructor(metadata: MetadataService, records: RecordService, automations: AutomationService, events: EventBus) {
    this.metadata = metadata;
    this.records = records;
    this.automations = automations;
    events.on((e) => this.handle(e));
  }

  /** Custom objects can use these names on organizations where the Operations app was not installed. */
  private standard(...objects: string[]): boolean {
    return objects.every((o) => {
      const def = this.metadata.get(o);
      return !!def && !def.isCustom;
    });
  }

  private actor(e: RecordChangeEvent): Principal {
    return systemPrincipal('Operations', 'automation', (e.principal.depth ?? 0) + 1);
  }

  async handle(e: RecordChangeEvent): Promise<void> {
    if (e.type === 'created') return;
    if (e.object === 'payment' && this.standard('payment')) await this.reconcilePayment(e);
    else if (e.object === 'stock_movement' && this.standard('stock_movement', 'inventory_item')) await this.recheckStock(e);
  }

  /** Re-evaluates the invoice or vendor bill a payment was deleted from or moved off; void documents stay void. */
  private async reconcilePayment(e: RecordChangeEvent): Promise<void> {
    for (const [object, unpaid] of Object.entries(UNPAID_STATUS)) {
      const id = e.previous?.fields[object];
      if (typeof id !== 'string' || (e.type === 'updated' && id === e.record.fields[object]) || !this.standard(object)) continue;
      const doc = await this.records.getRaw(id);
      const status = doc?.fields.status;
      if (!doc || doc.object !== object || typeof status !== 'string' || !PAYMENT_STATUSES.includes(status)) continue;
      const next = !(Number(doc.fields.amount_paid) > 0) ? unpaid : Number(doc.fields.balance_due) > 0 ? 'Partially Paid' : 'Paid';
      if (next !== status) await this.records.update(this.actor(e), object, id, { status: next });
    }
  }

  /** Refreshes the last movement of every item a stock movement changed, and checks their stock again. */
  private async recheckStock(e: RecordChangeEvent): Promise<void> {
    const stockChanged = e.type === 'deleted' || STOCK_FIELDS.some((f) => e.changed.includes(f));
    if (!stockChanged && !e.changed.includes('movement_date')) return;
    const items = new Set([e.previous?.fields.inventory_item, e.record.fields.inventory_item].filter((v): v is string => typeof v === 'string'));
    const actor = this.actor(e);
    for (const id of items) {
      const item = await this.records.getRaw(id);
      if (!item || item.object !== 'inventory_item') continue;
      const { records: [latest] } = await this.records.query(actor, 'stock_movement', {
        filters: { match: 'all', rules: [{ field: 'inventory_item', op: 'eq', value: id }] },
        sort: { field: 'movement_date', dir: 'desc' },
        pageSize: 1,
      });
      const next = { last_movement: latest?.id ?? null, last_movement_date: latest?.fields.movement_date ?? null };
      // A new date doesn't move stock, so it doesn't run automations like Low stock alert, even if the last movement changes.
      await this.records.update(actor, 'inventory_item', id, next, { silent: !stockChanged });
      const fresh = await this.records.getRaw(id);
      // A new last movement already ran the automations watching it. Otherwise run them, except those the update ran.
      if (!stockChanged || !fresh || fresh.fields.last_movement !== item.fields.last_movement) continue;
      const changed = Object.keys({ ...item.fields, ...fresh.fields }).filter((f) => !same(item.fields[f], fresh.fields[f]));
      await this.automations.rerunWatching(fresh, 'last_movement', actor, changed);
    }
  }
}
