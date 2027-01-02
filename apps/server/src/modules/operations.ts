import type { FilterRule } from '@titoforce/shared';
import type { AutomationService } from '../automation/engine.ts';
import type { EventBus, RecordChangeEvent } from '../platform/events.ts';
import type { MetadataService } from '../platform/metadata.ts';
import { type Principal, systemPrincipal } from '../platform/principal.ts';
import { type RecordService, same } from '../platform/records.ts';
import { AppError } from '../util.ts';

/** The status a document returns to once no payment is applied to it. */
const UNPAID_STATUS = { invoice: 'Sent', vendor_bill: 'Approved' } as const;
const PAYMENT_STATUSES = ['Paid', 'Partially Paid'];
const RECONCILABLE_STATUSES = ['Sent', 'Approved', ...PAYMENT_STATUSES];
const PAYMENT_SNAPSHOT_FIELDS = ['status', 'amount_paid', 'balance_due'] as const;
class PaymentSnapshotChanged extends Error {}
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
    for (const object of Object.keys(UNPAID_STATUS) as (keyof typeof UNPAID_STATUS)[]) {
      const id = e.previous?.fields[object];
      if (typeof id !== 'string' || (e.type === 'updated' && id === e.record.fields[object]) || !this.standard(object)) continue;
      await this.reconcileDocument(this.actor(e), object, id, PAYMENT_STATUSES);
    }
  }

  /** Reconciles payment-derived statuses after currency-rate roll-ups are refreshed without record events. */
  async reconcilePaymentStatuses(): Promise<void> {
    const actor = systemPrincipal('Operations', 'automation');
    for (const object of Object.keys(UNPAID_STATUS) as (keyof typeof UNPAID_STATUS)[]) {
      if (!this.standard(object)) continue;
      const ids: string[] = [];
      let afterId: string | null = null;
      for (;;) {
        // Record IDs use newId's lowercase ASCII alphabet, so raw id comparisons match the query's LOWER(id) ordering.
        const rules: FilterRule[] = [{ field: 'status', op: 'in', value: RECONCILABLE_STATUSES }];
        if (afterId !== null) rules.push({ field: 'id', op: 'gt', value: afterId });
        const result = await this.records.query(actor, object, {
          filters: { match: 'all', rules },
          pageSize: 500,
          sort: { field: 'id', dir: 'asc' },
        });
        ids.push(...result.records.map((doc) => doc.id));
        if (result.records.length < result.pageSize) break;
        afterId = result.records[result.records.length - 1]!.id;
      }
      for (const id of ids) await this.reconcileDocument(actor, object, id, RECONCILABLE_STATUSES);
    }
  }

  private async reconcileDocument(
    actor: Principal,
    object: keyof typeof UNPAID_STATUS,
    id: string,
    eligibleStatuses: string[],
  ): Promise<void> {
    for (;;) {
      const doc = await this.records.getRaw(id);
      const status = doc?.fields.status;
      if (!doc || doc.object !== object || typeof status !== 'string' || !eligibleStatuses.includes(status)) return;
      const next = !(Number(doc.fields.amount_paid) > 0)
        ? UNPAID_STATUS[object]
        : Number(doc.fields.balance_due) > 0 ? 'Partially Paid' : 'Paid';
      if (next === status) return;
      try {
        await this.records.update(actor, object, id, { status: next }, {
          expectedUpdatedAt: doc.updatedAt,
          beforeUpdate: async (tx) => {
            const current = await this.records.getRaw(id, tx);
            if (!current || current.object !== object ||
              PAYMENT_SNAPSHOT_FIELDS.some((field) => !same(current.fields[field], doc.fields[field]))) {
              throw new PaymentSnapshotChanged();
            }
          },
        });
        return;
      } catch (err) {
        if (err instanceof AppError && err.code === 'not_found') {
          const current = await this.records.getRaw(id);
          if (!current || current.object !== object) return;
        }
        if (!(err instanceof PaymentSnapshotChanged || (err instanceof AppError && err.code === 'edit_conflict'))) throw err;
      }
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
