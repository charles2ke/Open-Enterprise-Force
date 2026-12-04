import type { CrmRecord, RecordData } from '@titoforce/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.ts';
import type { Principal } from '../src/platform/principal.ts';
import { operationsObjects } from '../src/seed/objects.ts';
import { upgradeStandardObjects } from '../src/seed/index.ts';
import { buildServices, type Services } from '../src/services.ts';
import { AppError, isoDate } from '../src/util.ts';
import { createTestServices, demoUser, principal } from './helpers.ts';

let s: Services;
let admin: Principal;
let benjamin: Principal;
let mateo: Principal;

beforeAll(async () => {
  s = await createTestServices();
  [admin, benjamin, mateo] = await Promise.all(['admin', 'benjamin', 'mateo'].map((k) => principal(s, k)));
});
afterAll(() => s?.close());

const today = () => isoDate(new Date());

async function byName(object: string, name: string): Promise<CrmRecord> {
  const res = await s.records.query(admin, object, { filters: { match: 'all', rules: [{ field: 'name', op: 'eq', value: name }] } });
  if (res.records.length !== 1) throw new Error(`Expected one ${object} named ${name}, found ${res.records.length}`);
  return res.records[0]!;
}

const reload = async (r: CrmRecord) => s.records.get(admin, r.object, r.id);

async function notificationsFor(key: string): Promise<string[]> {
  return (await s.notifications.list((await demoUser(s, key)).id, 100)).items.map((n) => n.title);
}

describe('Operations demo data', () => {
  it('tracks stock on hand from movements and flags items below the reorder point', async () => {
    const low = await s.records.query(admin, 'inventory_item', { filters: { match: 'all', rules: [{ field: 'needs_reorder', op: 'eq', value: true }] } });
    expect(low.records.map((r) => [r.name, r.fields.on_hand]).sort()).toEqual([
      ['Dash Camera Kit · RNO', 30],
      ['Fleet Telematics Gateway · RTM', 15],
    ]);
    expect((await byName('warehouse', 'Rotterdam Hub')).fields.low_stock_items).toBe(1);
    expect((await byName('warehouse', 'Austin Service Depot')).fields.low_stock_items).toBe(0);
    const tablets = await byName('inventory_item', 'Rugged Field Tablet · RNO');
    // 45 opening + 2 returned - 20 shipped on SO-5001
    expect(tablets.fields).toMatchObject({ on_hand: 27, stock_value: 27 * 640, needs_reorder: false });
  });

  it('rolls up orders, invoices, bills and the ledger', async () => {
    expect((await byName('purchase_order', 'PO-3001')).fields).toMatchObject({ status: 'Received', received_percent: 100, total: 200 * 205 + 300 * 82 + 1_200 });
    expect((await byName('purchase_order', 'PO-3002')).fields).toMatchObject({ status: 'Partially Received', received_percent: 50 });
    expect((await byName('sales_order', 'SO-5001')).fields).toMatchObject({ subtotal: 83_800, total: 84_750, invoiced_amount: 84_750 });
    expect((await byName('invoice', 'INV-7001')).fields).toMatchObject({ total: 84_750, amount_paid: 40_000, balance_due: 44_750 });
    expect((await byName('invoice', 'INV-7002')).fields).toMatchObject({ subtotal: 70_300, tax: 5_799.75, total: 76_099.75 });
    expect((await byName('invoice', 'INV-7013')).fields.balance_due).toBe(0);
    expect((await byName('vendor_bill', 'BILL-9001')).fields).toMatchObject({ amount_paid: 30_000, balance_due: 36_800 });
    expect((await byName('journal_entry', 'JE-0007')).fields).toMatchObject({ status: 'Posted', total_debit: 123_850, total_credit: 123_850, difference: 0 });
  });

  it('submits the Rotterdam purchase order to the finance director', async () => {
    const po = await byName('purchase_order', 'PO-3004');
    expect(po.fields.status).toBe('Pending Approval');
    const [request] = await s.approvals.listRequests(benjamin, { scope: 'to_me', status: 'pending', recordId: po.id });
    expect(request?.processName).toBe('Purchase order approval');
  });
});

describe('financial statements', () => {
  // Runs before the automation tests below change the demo data.
  it('summarizes receivables, payables, cash flow and the trial balance', async () => {
    const summary = await s.finance.summary(benjamin);
    expect(summary.receivables).toEqual({
      open: 199_849.75,
      overdue: 79_000,
      count: 6,
      overdueCount: 4,
      aging: { current: 120_849.75, days_1_30: 18_000, days_31_60: 20_000, days_61_90: 27_000, days_over_90: 14_000 },
    });
    expect(summary.payables).toMatchObject({ open: 63_680, overdue: 8_400, count: 4, overdueCount: 1 });
    expect(summary.trialBalance).toMatchObject({ debit: 1_916_750, credit: 1_916_750 });
    expect(summary.trialBalance!.rows.find((r) => r.number === '2000')).toMatchObject({ name: 'Accounts Payable', debit: 0, credit: 70_000 });
    expect(summary.trialBalance!.rows.some((r) => r.number === '2100')).toBe(false); // only on the draft accrual
    expect(summary.cashFlow).toHaveLength(6);
    for (const m of summary.cashFlow!) expect(m.net).toBeCloseTo(m.incoming - m.outgoing, 2);
    expect(summary.cashFlow!.reduce((sum, m) => sum + m.incoming, 0)).toBeGreaterThan(0);
    expect(summary.truncated).toBe(false);
  });

  it('only includes what the user can read', async () => {
    const sections = async (key: string) => {
      const summary = await s.finance.summary(await principal(s, key));
      return Object.fromEntries((['receivables', 'payables', 'cashFlow', 'trialBalance'] as const).map((k) => [k, summary[k] !== null]));
    };
    expect(await sections('admin')).toEqual({ receivables: true, payables: true, cashFlow: true, trialBalance: true });
    expect(await sections('james')).toEqual({ receivables: true, payables: false, cashFlow: false, trialBalance: false });
    expect(await sections('mateo')).toEqual({ receivables: true, payables: true, cashFlow: false, trialBalance: false });
    expect(await sections('liam')).toEqual({ receivables: false, payables: false, cashFlow: false, trialBalance: false });
  });

  it('serves the summary over the API', async () => {
    const app = await buildApp(s);
    try {
      const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'benjamin@titoforce.example', password: 'titoforce' } });
      const cookie = String(login.headers['set-cookie']).split(';')[0]!;
      const res = await app.inject({ url: '/api/finance', headers: { cookie } });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ asOf: today(), truncated: false });
      expect((await app.inject({ url: '/api/finance' })).statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });
});

describe('Operations automations', () => {
  it('approves a purchase order and receives its goods into stock', async () => {
    const po = await byName('purchase_order', 'PO-3004');
    const [request] = await s.approvals.listRequests(benjamin, { scope: 'to_me', status: 'pending', recordId: po.id });
    await s.approvals.decide(benjamin, request!.id, 'approve', 'Approved for Q3');
    expect((await reload(po)).fields).toMatchObject({ status: 'Approved', approved_date: today() });

    const item = await byName('inventory_item', 'Fleet Telematics Gateway · RTM');
    const receipt = await s.records.create(mateo, 'goods_receipt', { name: 'GR-T1', purchase_order: po.id, inventory_item: item.id, quantity: 60, received_date: today() });
    const movements = await s.records.query(admin, 'stock_movement', { filters: { match: 'all', rules: [{ field: 'goods_receipt', op: 'eq', value: receipt.id }] } });
    expect(movements.records.map((m) => [m.fields.type, m.fields.quantity_change])).toEqual([['Receipt', 60]]);
    expect((await reload(item)).fields).toMatchObject({ on_hand: 75, needs_reorder: false, last_movement: movements.records[0]!.id, last_movement_date: today() });
    expect((await reload(po)).fields).toMatchObject({ status: 'Partially Received', received_percent: 60 });
    expect((await byName('warehouse', 'Rotterdam Hub')).fields.low_stock_items).toBe(0);

    await s.records.create(mateo, 'goods_receipt', { name: 'GR-T2', purchase_order: po.id, inventory_item: item.id, quantity: 40, received_date: today() });
    expect((await reload(po)).fields).toMatchObject({ status: 'Received', received_percent: 100 });
  });

  it('alerts the item owner when a movement leaves stock at or below the reorder point', async () => {
    const item = await byName('inventory_item', 'Rugged Field Tablet · AUS');
    expect(item.fields).toMatchObject({ on_hand: 12, reorder_point: 5 });
    await s.records.create(mateo, 'stock_movement', { name: 'Ship to field team', inventory_item: item.id, type: 'Shipment', quantity: 4, movement_date: today() });
    expect(await notificationsFor('mateo')).not.toContain('📦 Low stock: Rugged Field Tablet · AUS');
    await s.records.create(mateo, 'stock_movement', { name: 'Ship to field team', inventory_item: item.id, type: 'Shipment', quantity: 3, movement_date: today() });
    expect((await reload(item)).fields).toMatchObject({ on_hand: 5, needs_reorder: true });
    expect(await notificationsFor('mateo')).toContain('📦 Low stock: Rugged Field Tablet · AUS');
  });

  it('moves sales orders through shipping and delivery and asks finance to invoice', async () => {
    const order = await byName('sales_order', 'SO-5004');
    expect(order.fields.status).toBe('Confirmed');
    const shipment = await s.records.create(mateo, 'shipment', { name: 'SHP-T1', sales_order: order.id, status: 'Shipped', carrier: 'UPS' });
    expect(shipment.fields.ship_date).toBe(today());
    expect((await reload(order)).fields.status).toBe('Shipped');
    expect(await notificationsFor('james')).toContain('🚚 Order shipped: SO-5004');

    await s.records.update(mateo, 'shipment', shipment.id, { status: 'Delivered' });
    expect((await s.records.get(admin, 'shipment', shipment.id)).fields.delivered_date).toBe(today());
    expect((await reload(order)).fields.status).toBe('Delivered');
    expect(await notificationsFor('benjamin')).toContain('🧾 Ready to invoice: SO-5004');
  });

  it('sets invoice due dates from the terms and applies payments', async () => {
    const helix = await byName('account', 'Helix Biotech');
    const invoice = await s.records.create(benjamin, 'invoice', { name: 'INV-T1', account: helix.id, status: 'Sent', invoice_date: '2025-01-10', payment_terms: 'Net 15' });
    expect(invoice.fields.due_date).toBe('2025-01-25');
    await s.records.create(benjamin, 'invoice_line', { name: 'Tablets', invoice: invoice.id, quantity: 2, unit_price: 1_150 });
    expect((await reload(invoice)).fields).toMatchObject({ total: 2_300, balance_due: 2_300 });

    await s.records.create(benjamin, 'payment', { name: 'PAY-T1', direction: 'Incoming', invoice: invoice.id, amount: 1_000, payment_date: today() });
    expect((await reload(invoice)).fields).toMatchObject({ status: 'Partially Paid', balance_due: 1_300 });
    await s.records.create(benjamin, 'payment', { name: 'PAY-T2', direction: 'Incoming', invoice: invoice.id, amount: 1_300, payment_date: today() });
    expect((await reload(invoice)).fields).toMatchObject({ status: 'Paid', balance_due: 0 });
    expect(await notificationsFor('benjamin')).toContain('💰 Invoice paid: INV-T1');

    const bill = await byName('vendor_bill', 'BILL-9004');
    await s.records.create(benjamin, 'payment', { name: 'PAY-T3', direction: 'Outgoing', vendor_bill: bill.id, amount: 8_400, payment_date: today() });
    expect((await reload(bill)).fields).toMatchObject({ status: 'Paid', balance_due: 0 });
  });
});

describe('Operations reconciliation', () => {
  const daysAgo = (n: number) => isoDate(new Date(Date.now() - n * 86_400_000));

  it('reopens invoices and bills when their payments are moved, detached or deleted, keeping Void', async () => {
    const helix = await byName('account', 'Helix Biotech');
    const vendor = await byName('vendor', 'Shenzhen Embedded Co.');
    const invoice = async (name: string) => {
      const doc = await s.records.create(benjamin, 'invoice', { name, account: helix.id, status: 'Sent', invoice_date: today() });
      await s.records.create(benjamin, 'invoice_line', { name: 'Services', invoice: doc.id, quantity: 1, unit_price: 1_000 });
      return doc;
    };
    const bill = (name: string) => s.records.create(benjamin, 'vendor_bill', { name, vendor: vendor.id, status: 'Approved', bill_date: today(), amount: 1_000 });
    const pay = (name: string, fields: RecordData) => s.records.create(benjamin, 'payment', { name, payment_date: today(), ...fields });
    const statuses = (...docs: CrmRecord[]) => Promise.all(docs.map(async (d) => (await reload(d)).fields.status));

    const [a, b, c] = [await invoice('INV-R1'), await invoice('INV-R2'), await invoice('INV-R3')];
    const first = await pay('PAY-R1', { direction: 'Incoming', invoice: a.id, amount: 600 });
    const second = await pay('PAY-R2', { direction: 'Incoming', invoice: a.id, amount: 400 });
    expect(await statuses(a, b)).toEqual(['Paid', 'Sent']);
    await s.records.update(benjamin, 'payment', second.id, { invoice: b.id });
    expect(await statuses(a, b)).toEqual(['Partially Paid', 'Partially Paid']);
    await s.records.delete(benjamin, 'payment', first.id);
    await s.records.update(benjamin, 'payment', second.id, { invoice: null });
    expect(await statuses(a, b)).toEqual(['Sent', 'Sent']);

    // Void documents stay void when their payments leave.
    const full = await pay('PAY-R3', { direction: 'Incoming', invoice: c.id, amount: 1_000 });
    await s.records.update(benjamin, 'invoice', c.id, { status: 'Void' });
    await s.records.update(benjamin, 'payment', full.id, { invoice: a.id });
    expect(await statuses(a, c)).toEqual(['Paid', 'Void']);

    const [x, y] = [await bill('BILL-R1'), await bill('BILL-R2')];
    await s.records.update(benjamin, 'payment', full.id, { direction: 'Outgoing', invoice: null, vendor_bill: x.id });
    expect(await statuses(a, x)).toEqual(['Sent', 'Paid']);
    await s.records.update(benjamin, 'payment', full.id, { vendor_bill: y.id });
    expect(await statuses(x, y)).toEqual(['Approved', 'Paid']);
    const part = await pay('PAY-R4', { direction: 'Outgoing', vendor_bill: x.id, amount: 250 });
    expect(await statuses(x)).toEqual(['Partially Paid']);
    await s.records.delete(benjamin, 'payment', part.id);
    await s.records.update(benjamin, 'vendor_bill', y.id, { status: 'Void' });
    await s.records.delete(benjamin, 'payment', full.id);
    expect(await statuses(x, y)).toEqual(['Approved', 'Void']);
  });

  const stockItem = async (name: string, reorderPoint: number | null) => {
    const { fields } = await byName('inventory_item', 'Rugged Field Tablet · AUS');
    return s.records.create(mateo, 'inventory_item', { name, product: fields.product, warehouse: fields.warehouse, reorder_point: reorderPoint });
  };
  const move = (item: CrmRecord, type: string, quantity: number, date: string) =>
    s.records.create(mateo, 'stock_movement', { name: `${type} ${quantity}`, inventory_item: item.id, type, quantity, movement_date: date });
  const count = async (title: string) => (await notificationsFor('mateo')).filter((t) => t === title).length;

  it('refreshes the last movement and checks the reorder point again when movements change', async () => {
    const spare = await stockItem('Spare Tablets · AUS', 5);
    const alerts = () => count('📦 Low stock: Spare Tablets · AUS');

    const opening = await move(spare, 'Receipt', 10, daysAgo(3));
    const shipment = await move(spare, 'Shipment', 6, daysAgo(2));
    expect(await alerts()).toBe(1);
    const receipt = await move(spare, 'Receipt', 3, daysAgo(1));
    expect((await reload(spare)).fields).toMatchObject({ on_hand: 7, needs_reorder: false, last_movement: receipt.id });

    // Deleting the latest receipt falls back to the shipment before it, leaving stock low again.
    await s.records.delete(mateo, 'stock_movement', receipt.id);
    expect((await reload(spare)).fields).toMatchObject({ on_hand: 4, needs_reorder: true, last_movement: shipment.id, last_movement_date: daysAgo(2) });
    expect(await alerts()).toBe(2);

    // A larger shipment is still the last movement, and alerts again.
    await s.records.update(mateo, 'stock_movement', shipment.id, { quantity: 7 });
    expect((await reload(spare)).fields).toMatchObject({ on_hand: 3, last_movement: shipment.id });
    expect(await alerts()).toBe(3);

    // Edits that don't move stock don't alert, even when another movement becomes the latest.
    await s.records.update(mateo, 'stock_movement', shipment.id, { name: 'Field team order' });
    await s.records.update(mateo, 'stock_movement', opening.id, { movement_date: today() });
    expect((await reload(spare)).fields).toMatchObject({ on_hand: 3, last_movement: opening.id, last_movement_date: today() });
    expect(await alerts()).toBe(3);

    // A movement moved to another item updates both items.
    const demo = await stockItem('Demo Tablets · AUS', null);
    const stray = await move(demo, 'Receipt', 2, daysAgo(4));
    await s.records.update(mateo, 'stock_movement', stray.id, { inventory_item: spare.id });
    const left = (await reload(demo)).fields;
    expect([left.last_movement ?? null, left.last_movement_date ?? null]).toEqual([null, null]);
    expect((await reload(spare)).fields).toMatchObject({ on_hand: 5, last_movement: opening.id });
    expect(await alerts()).toBe(4);
  });

  it('runs each automation watching the last movement once per stock change, and only while active', async () => {
    const loaners = await stockItem('Loaner Tablets · AUS', 5);
    await move(loaners, 'Receipt', 8, daysAgo(2));
    const shipment = await move(loaners, 'Shipment', 2, daysAgo(1));
    const lowStock = (await s.automations.list('inventory_item')).find((a) => a.name === 'Low stock alert')!;
    const check = await s.automations.create({
      name: 'Stock check',
      description: '',
      object: 'inventory_item',
      trigger: { type: 'updated', watchFields: ['last_movement', 'last_movement_date'] },
      conditions: null,
      actions: [{ type: 'notify', to: 'owner', title: 'Stock check: {{record.name}}' }],
      active: true,
    }, admin.userId);
    const runs = async () => [await count('Stock check: Loaner Tablets · AUS'), await count('📦 Low stock: Loaner Tablets · AUS')];
    try {
      // The shipment stays the last movement but gets a new date, which already runs Stock check.
      await s.records.update(mateo, 'stock_movement', shipment.id, { quantity: 4, movement_date: today() });
      expect(await runs()).toEqual([1, 1]);
      await s.automations.update(lowStock.id, { active: false });
      await s.records.update(mateo, 'stock_movement', shipment.id, { quantity: 5 });
      expect((await reload(loaners)).fields.on_hand).toBe(3);
      expect(await runs()).toEqual([2, 1]);
    } finally {
      await s.automations.update(lowStock.id, { active: true });
      await s.automations.delete(check.id);
    }
  });
});

describe('Operations validation', () => {
  const rejects = async (object: string, fields: RecordData, id?: string) => {
    const write = id ? s.records.update(benjamin, object, id, fields) : s.records.create(benjamin, object, fields);
    await expect(write).rejects.toBeInstanceOf(AppError);
  };

  it('only posts balanced journal entries', async () => {
    const cash = await byName('gl_account', '1000 · Cash — Operating');
    const revenue = await byName('gl_account', '4200 · Services Revenue');
    const entry = await s.records.create(benjamin, 'journal_entry', { name: 'JE-T1', entry_date: today() });
    await rejects('journal_entry', { status: 'Posted' }, entry.id);
    await s.records.create(benjamin, 'journal_line', { name: 'Cash', journal_entry: entry.id, gl_account: cash.id, debit: 500 });
    await rejects('journal_line', { name: 'Both', journal_entry: entry.id, gl_account: revenue.id, debit: 10, credit: 10 });
    await rejects('journal_entry', { status: 'Posted' }, entry.id);
    await s.records.create(benjamin, 'journal_line', { name: 'Revenue', journal_entry: entry.id, gl_account: revenue.id, credit: 500 });
    expect((await s.records.update(benjamin, 'journal_entry', entry.id, { status: 'Posted' })).fields).toMatchObject({ total_debit: 500, total_credit: 500 });
  });

  it('only lets adjustments reduce stock with a negative quantity', async () => {
    const item = await byName('inventory_item', 'Tablet Charging Dock · RNO');
    await expect(s.records.create(mateo, 'stock_movement', { name: 'x', inventory_item: item.id, type: 'Receipt', quantity: -1, movement_date: today() })).rejects.toBeInstanceOf(AppError);
    const adjustment = await s.records.create(mateo, 'stock_movement', { name: 'Cycle count', inventory_item: item.id, type: 'Adjustment', quantity: -1, movement_date: today() });
    expect(adjustment.fields.quantity_change).toBe(-1);
  });
});

describe('upgrading an organization seeded before the Operations app', () => {
  it('installs the objects, roles and configuration once, unless custom objects use the same names', async () => {
    const old = await createTestServices({ env: { TITO_SEED_DEMO: 'false' } });
    try {
      const adminPrincipal = await principal(old, 'admin');
      const names = operationsObjects().map((d) => d.apiName);
      // Strip what the Operations app adds to get the database an earlier version would have seeded.
      await old.apps.delete(adminPrincipal, 'operations');
      await old.db.run(`DELETE FROM objects WHERE api_name IN (${names.map(() => '?').join(', ')})`, names);
      await old.db.run(`DELETE FROM automations WHERE object_api_name IN (${names.map(() => '?').join(', ')})`, names);
      old.automations.invalidate();
      await old.db.run("DELETE FROM roles WHERE id IN ('finance', 'operations')");
      await old.db.run("DELETE FROM settings WHERE key = 'operations_installed'");
      for (const role of await old.users.listRoles()) {
        const objects = Object.fromEntries(Object.entries(role.permissions.objects).filter(([o]) => !names.includes(o)));
        await old.users.upsertRole({ ...role, permissions: { ...role.permissions, objects } });
      }
      await old.metadata.load();
      expect(old.metadata.get('invoice')).toBeUndefined();

      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const custom = await old.metadata.createCustomObject({ label: 'Invoice', pluralLabel: 'Invoices' });
      expect(custom.apiName).toBe('invoice');
      await upgradeStandardObjects(old);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('invoice'));
      warn.mockRestore();
      expect(old.metadata.get('vendor')).toBeUndefined();
      expect((await old.apps.list()).some((a) => a.id === 'operations')).toBe(false);

      await old.metadata.deleteObject('invoice');
      const transaction = old.db.transaction.bind(old.db);
      const interrupted = vi.spyOn(old.db, 'transaction').mockImplementationOnce((fn) =>
        transaction(async (tx) => {
          await fn(tx);
          throw new Error('Interrupted upgrade');
        }),
      );
      await expect(upgradeStandardObjects(old)).rejects.toThrow('Interrupted upgrade');
      interrupted.mockRestore();
      expect(old.metadata.get('vendor')).toBeUndefined();
      expect(await old.db.get("SELECT value FROM settings WHERE key = 'operations_installed'")).toBeUndefined();
      expect(await old.db.get("SELECT api_name FROM objects WHERE api_name = 'vendor'")).toBeUndefined();

      const other = await buildServices(old.config, old.db, { tenantId: old.tenantId });
      await other.automations.list();
      await Promise.all([upgradeStandardObjects(old), upgradeStandardObjects(other)]);
      expect(other.metadata.get('vendor')?.isCustom).toBe(false);
      expect((await other.automations.list()).filter((a) => a.name === 'Low stock alert')).toHaveLength(1);
      await upgradeStandardObjects(old);
      for (const name of names) expect(old.metadata.get(name)?.isCustom, name).toBe(false);
      expect((await old.users.getRole('finance'))?.permissions.objects.invoice?.read).toBe('all');
      expect((await old.users.getRole('sales_rep'))?.permissions.objects.vendor_bill?.read).toBe('none');
      expect((await old.apps.list()).filter((a) => a.id === 'operations')).toHaveLength(1);
      expect((await old.automations.list()).filter((a) => a.name === 'Low stock alert')).toHaveLength(1);
      expect((await old.agents.list()).filter((a) => a.id === 'agt_ops_assistant')).toHaveLength(1);
      expect(await old.approvals.listProcesses('purchase_order')).toHaveLength(1);
      expect(old.metadata.field('product', 'family')?.options?.some((o) => o.value === 'Hardware')).toBe(true);
    } finally {
      await old.close();
    }
  });
});
