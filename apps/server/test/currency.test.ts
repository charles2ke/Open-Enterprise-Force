import { type CrmRecord, type RecordData, renderTemplate } from '@titoforce/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import type { Principal } from '../src/platform/principal.ts';
import type { Services } from '../src/services.ts';
import { upgradeStandardObjects } from '../src/seed/index.ts';
import { isoDate } from '../src/util.ts';
import { createTestServices, principal } from './helpers.ts';

let s: Services;
let admin: Principal;
let maria: Principal;
let benjamin: Principal;
let account: CrmRecord;

beforeAll(async () => {
  s = await createTestServices();
  [admin, maria, benjamin] = await Promise.all(['admin', 'maria', 'benjamin'].map((k) => principal(s, k)));
  account = (await s.records.query(admin, 'account', { pageSize: 1 })).records[0]!;
});
afterAll(() => s?.close());

const sum = async (object: string, field: string, ids: string[], who = admin) =>
  (await s.analytics.aggregate(who, object, { metric: { fn: 'sum', field }, filters: { match: 'any', rules: ids.map((value) => ({ field: 'id', op: 'eq' as const, value })) } })).total;

/** The net balance automatic entries posted for documents, by account key. */
async function ledger(...ids: string[]): Promise<Record<string, number>> {
  const accounts = (await s.posting.status(admin)).accounts;
  const net: Record<string, number> = {};
  for (const id of ids) {
    for (const row of await s.db.all<{ record_id: string }>("SELECT record_id FROM posting_records WHERE source_id = ? AND kind = 'gl'", [id])) {
      const entry = await s.records.get(admin, 'journal_entry', row.record_id);
      expect(entry.fields).toMatchObject({ status: 'Posted', difference: 0 });
      const lines = await s.records.query(admin, 'journal_line', { filters: { match: 'all', rules: [{ field: 'journal_entry', op: 'eq', value: entry.id }] } });
      for (const l of lines.records) {
        const key = Object.entries(accounts).find(([, v]) => v === l.fields.gl_account)?.[0] ?? '?';
        net[key] = Math.round(((net[key] ?? 0) + Number(l.fields.debit ?? 0) - Number(l.fields.credit ?? 0)) * 100) / 100;
        if (!net[key]) delete net[key];
      }
    }
  }
  return net;
}

async function invoice(fields: RecordData, amount: number): Promise<CrmRecord> {
  const inv = await s.records.create(benjamin, 'invoice', { account: account.id, status: 'Draft', invoice_date: '2025-02-01', ...fields });
  await s.records.create(benjamin, 'invoice_line', { name: 'Work', invoice: inv.id, quantity: 1, unit_price: amount });
  return s.records.update(benjamin, 'invoice', inv.id, { status: 'Sent' });
}
const pay = (inv: CrmRecord, amount: number, payment_date: string, fields: RecordData = {}) =>
  s.records.create(benjamin, 'payment', { name: `PAY ${amount}`, direction: 'Incoming', invoice: inv.id, amount, payment_date, ...fields });

describe('several currencies', () => {
  it('updates only managed notifications when the corporate currency changes and several currencies are enabled', async () => {
    const isolated = await createTestServices();
    try {
      const body = async (name: string) => {
        const action = (await isolated.automations.list()).find((a) => a.name === name)!.actions[0]!;
        if (action.type !== 'notify' || !action.body) throw new Error('Expected a notification body');
        return action.body;
      };
      await isolated.currency.configure({ corporate: 'EUR' });
      expect(renderTemplate(await body('Celebrate won deals'), { owner: { name: 'Owner' }, record: { name: 'Deal', amount: 100 } })).toContain('EUR 100');
      const invoice = (await isolated.automations.list()).find((a) => a.name === 'Invoice paid')!;
      const action = invoice.actions[0]!;
      if (action.type !== 'notify') throw new Error('Expected a notification');
      const custom = `${action.body} Custom text`;
      await isolated.automations.update(invoice.id, { actions: [{ ...action, body: custom }] });

      await isolated.currency.configure({ corporate: 'GBP' });
      expect(renderTemplate(await body('Celebrate won deals'), { owner: { name: 'Owner' }, record: { name: 'Deal', amount: 100 } })).toContain('GBP 100');
      expect(await body('Invoice paid')).toBe(custom);

      await isolated.currency.configure({ add: [{ currency: 'EUR', rate: 1.1 }] });
      const managed = await body('Celebrate won deals');
      expect(renderTemplate(managed, { owner: { name: 'Owner' }, record: { name: 'Deal', amount: 100, currency_code: 'EUR' } })).toContain('EUR 100');
      expect(renderTemplate(managed, { owner: { name: 'Owner' }, record: { name: 'Deal', amount: 100 } })).toContain('GBP 100');
      expect(await body('Invoice paid')).toBe(custom);
    } finally {
      await isolated.close();
    }
  });

  it('changes nothing about existing records when turned on', async () => {
    const data = () => s.db.all("SELECT id, name, data, updated_at FROM records ORDER BY id");
    const recalculate = async () => {
      for (const object of ['quote', 'sales_order', 'invoice', 'vendor_bill', 'payment']) await s.records.recalculateObject(object);
    };
    // Some seeded bills have no stored total of payments yet; fill it in first, so that only changes from currencies show.
    await recalculate();
    const before = await data();
    const finance = await s.finance.summary(admin);
    const forecast = await s.sales.forecast(admin);
    const [first] = (await s.records.query(admin, 'invoice', { pageSize: 1 })).records;
    expect(first).not.toHaveProperty('currency');
    expect(s.metadata.field('invoice', 'currency_code')).toBeUndefined();

    await expect(s.currency.configure({ add: [{ currency: 'QQQ', rate: 1 }] })).rejects.toThrow('not a known currency');
    const literalMarker = "{{CONCAT('$', TEXT(record.amount))}}";
    const customMessage = `Custom amount: ${literalMarker}`;
    await s.automations.create({
      name: 'Keep custom currency message',
      description: 'Custom automation',
      object: 'opportunity',
      trigger: { type: 'created' },
      conditions: null,
      actions: [{ type: 'notify', to: 'owner', title: 'Created: {{record.name}}', body: customMessage }],
      active: true,
    }, admin.userId);
    const invoicePaid = (await s.automations.list()).find((a) => a.name === 'Invoice paid')!;
    const invoicePaidAction = invoicePaid.actions[0]!;
    if (invoicePaidAction.type !== 'notify') throw new Error('Expected the seeded Invoice paid notification');
    const modifiedInvoicePaidBody = `${invoicePaidAction.body} Custom text: ${literalMarker}`;
    await s.automations.update(invoicePaid.id, {
      actions: [{ ...invoicePaidAction, body: modifiedInvoicePaidBody }],
    });
    await s.currency.configure({ add: [{ currency: 'EUR', rate: 1.1 }, { currency: 'JPY', rate: 0.007 }] });
    expect(s.currency.settings()).toEqual({ corporate: 'USD', active: ['USD', 'EUR', 'JPY'], enabled: true });

    expect(await data()).toEqual(before);
    await recalculate();
    expect(await data()).toEqual(before);
    expect(await s.finance.summary(admin)).toEqual(finance);
    expect(await s.sales.forecast(admin)).toEqual(forecast);
    expect((await s.records.get(admin, 'invoice', first!.id)).currency).toEqual({ code: 'USD', rate: 1 });
    await expect(s.currency.configure({ corporate: 'EUR' })).rejects.toThrow('cannot change');
    const automations = new Map((await s.automations.list()).map((a) => [a.name, a]));
    for (const name of ['Celebrate won deals', 'Order shipped', 'Ready to invoice']) {
      expect(JSON.stringify(automations.get(name)?.actions)).toContain("BLANKVALUE(record.currency_code, 'USD')");
    }
    const customAction = automations.get('Keep custom currency message')?.actions[0];
    expect(customAction).toMatchObject({ type: 'notify', body: customMessage });
    const invoicePaidAfterUpgrade = automations.get('Invoice paid')?.actions[0];
    expect(invoicePaidAfterUpgrade).toMatchObject({ type: 'notify', body: modifiedInvoicePaidBody });
  });

  it('upgrades an existing enabled organization without replacing a modified quote subtotal roll-up', async () => {
    if (!s.currency.settings().enabled) {
      await s.currency.configure({ add: [{ currency: 'EUR', rate: 1.2 }] });
    }
    expect(s.currency.settings().enabled).toBe(true);

    await s.metadata.updateField('quote', 'subtotal', { formulaType: undefined });
    await s.db.run("DELETE FROM settings WHERE key = 'quote_subtotal_currency_installed'");
    await upgradeStandardObjects(s);
    expect(s.metadata.field('quote', 'subtotal')?.formulaType).toBe('currency');

    await s.metadata.updateField('quote', 'subtotal', {
      formulaType: undefined,
      rollup: { childObject: 'quote_line_item', relationshipField: 'quote', fn: 'max', field: 'line_total' },
    });
    await s.db.run("DELETE FROM settings WHERE key = 'quote_subtotal_currency_installed'");
    await upgradeStandardObjects(s);
    expect(s.metadata.field('quote', 'subtotal')).toMatchObject({
      rollup: { childObject: 'quote_line_item', relationshipField: 'quote', fn: 'max', field: 'line_total' },
    });
    expect(s.metadata.field('quote', 'subtotal')?.formulaType).toBeUndefined();

    await s.metadata.updateField('quote', 'subtotal', {
      formulaType: undefined,
      rollup: {
        childObject: 'quote_line_item',
        relationshipField: 'quote',
        fn: 'sum',
        field: 'line_total',
        filter: { match: 'all', rules: [] },
      },
    });
    await s.db.run("DELETE FROM settings WHERE key = 'quote_subtotal_currency_installed'");
    await upgradeStandardObjects(s);
    expect(s.metadata.field('quote', 'subtotal')?.rollup?.filter).toEqual({ match: 'all', rules: [] });
    expect(s.metadata.field('quote', 'subtotal')?.formulaType).toBeUndefined();

    await s.metadata.updateField('quote', 'subtotal', {
      formulaType: 'number',
      rollup: { childObject: 'quote_line_item', relationshipField: 'quote', fn: 'sum', field: 'line_total' },
    });
    await s.db.run("DELETE FROM settings WHERE key = 'quote_subtotal_currency_installed'");
    await upgradeStandardObjects(s);
    expect(s.metadata.field('quote', 'subtotal')).toMatchObject({
      formulaType: 'number',
      rollup: { childObject: 'quote_line_item', relationshipField: 'quote', fn: 'sum', field: 'line_total' },
    });

    await s.metadata.updateField('quote', 'subtotal', {
      formulaType: 'currency',
      rollup: { childObject: 'quote_line_item', relationshipField: 'quote', fn: 'sum', field: 'line_total' },
    });
  });

  it('keeps dated rates', async () => {
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-02-01', rate: 1.2 });
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-03-01', rate: 1.25 });
    await expect(s.currency.setRate({ currency: 'USD', startDate: '2025-01-01', rate: 2 })).rejects.toThrow('rate 1');
    await expect(s.currency.setRate({ currency: 'GBP', startDate: '2025-01-01', rate: 2 })).rejects.toThrow('not in use');
    await expect(s.currency.setRate({ currency: 'EUR', startDate: '2025-01-01', rate: -1 })).rejects.toThrow('greater than zero');
    await expect(s.currency.deleteRate('EUR', '1900-01-01')).rejects.toThrow('not deleted');
  });

  it('quotes, orders, invoices, reports and posts in euros', async () => {
    const currencyField = s.metadata.field('invoice', 'currency_code')!;
    await expect(s.metadata.updateField('invoice', 'currency_code', {
      options: [...currencyField.options!, { value: 'GBP', label: 'GBP' }],
    })).rejects.toThrow('Managed currency options');
    await expect(s.metadata.updateField('invoice', 'currency_code', { type: 'text' })).rejects.toThrow('Changing a field type');
    await expect(s.metadata.updateField('invoice', 'currency_code', { isCustom: true })).rejects.toThrow('Managed currency field properties');
    await expect(s.metadata.deleteField('invoice', 'currency_code')).rejects.toThrow('Standard fields cannot be deleted');
    await s.metadata.createCustomObject({ apiName: 'currency_custom', label: 'Currency Custom' });
    await s.metadata.addField('currency_custom', {
      apiName: 'currency_code',
      label: 'Custom Currency',
      type: 'picklist',
      options: [{ value: 'GBP', label: 'GBP' }],
    });
    await expect(s.records.create(admin, 'invoice', {
      name: 'INV-INACTIVE', account: account.id, status: 'Draft', invoice_date: '2025-02-01', currency_code: 'GBP',
    })).rejects.toThrow('not a valid value');

    const opp = await s.records.create(maria, 'opportunity', { name: 'Euro deal', account: account.id, stage: 'Prospecting', close_date: '2025-02-10', amount: 1000, currency_code: 'EUR' });
    expect(opp.currency).toEqual({ code: 'EUR', rate: 1.2 });
    const quote = await s.records.create(maria, 'quote', { name: 'Euro quote', opportunity: opp.id, account: account.id });
    const line = await s.records.create(maria, 'quote_line_item', { name: 'Line', quote: quote.id, quantity: 2, unit_price: 500 });
    expect(line.currency?.code).toBe('EUR');
    expect(s.metadata.field('quote', 'subtotal')?.formulaType).toBe('currency');
    expect((await s.records.get(admin, 'quote', quote.id)).fields.subtotal).toBe(1000);
    expect(await sum('quote', 'subtotal', [quote.id])).toBe(1250);
    const order = await s.records.create(admin, 'sales_order', { name: 'SO-EUR', account: account.id, opportunity: opp.id, order_date: '2025-02-15' });
    const orderLine = await s.records.create(admin, 'sales_order_line', { name: 'Line', sales_order: order.id, quantity: 2, unit_price: 500 });
    const inv = await invoice({ name: 'INV-EUR', sales_order: order.id }, 1000);
    await expect(s.records.update(benjamin, 'invoice', inv.id, { currency_code: 'GBP' })).rejects.toThrow('not a valid value');
    const legacy = await s.records.getRaw(inv.id);
    await s.db.run('UPDATE records SET data = ? WHERE id = ?', [JSON.stringify({ ...legacy!.fields, currency_code: 'GBP' }), inv.id]);
    await expect(s.records.update(benjamin, 'invoice', inv.id, { status: 'Sent' })).rejects.toThrow('not an active currency');
    await s.db.run('UPDATE records SET data = ? WHERE id = ?', [JSON.stringify(legacy!.fields), inv.id]);
    expect([quote, order, inv].map((r) => r.fields.currency_code)).toEqual(['EUR', 'EUR', 'EUR']);
    expect((await s.records.get(admin, 'sales_order', order.id)).currency).toEqual({ code: 'EUR', rate: 1.2 });
    expect(inv.fields.total).toBe(1000);

    const usd = await s.records.create(maria, 'opportunity', { name: 'Dollar deal', account: account.id, stage: 'Prospecting', close_date: '2025-02-10', amount: 100 });
    expect(usd.fields.currency_code).toBe('USD');
    expect(await sum('opportunity', 'amount', [opp.id, usd.id])).toBe(1300);
    expect(await sum('invoice', 'total', [inv.id])).toBe(1200);
    expect(await sum('sales_order_line', 'line_total', [orderLine.id])).toBe(1200);
    expect(await s.analytics.aggregate(admin, 'opportunity', { metric: { fn: 'sum', field: 'amount' } })).toMatchObject({ format: 'currency', currency: 'USD' });

    // Booked at 1.20, paid at 1.25 and 1.10: what is left on the receivable is nothing, the rest is exchange difference.
    expect(await ledger(inv.id)).toEqual({ receivable: 1200, revenue: -1200 });
    const first = await pay(inv, 333.33, '2025-03-05');
    expect(first.fields.currency_code).toBe('EUR');
    const second = await pay(inv, 333.33, '2025-03-06');
    const third = await pay(inv, 333.34, '2025-01-15');
    expect((await s.records.get(admin, 'invoice', inv.id)).fields).toMatchObject({ amount_paid: 1000, balance_due: 0 });
    const net = await ledger(inv.id, first.id, second.id, third.id);
    expect(net.receivable).toBeUndefined();
    expect(net).toMatchObject({ cash: 1199.99, revenue: -1200, fx: 0.01 });
    expect((await s.posting.status(admin)).pending).toBe(0);
  });

  it('converts payments in another currency and follows currency changes', async () => {
    const inv = await invoice({ name: 'INV-MIX', currency_code: 'EUR' }, 100);
    const payment = await pay(inv, 60, '2025-02-20', { currency_code: 'USD' });
    expect((await s.records.get(admin, 'invoice', inv.id)).fields).toMatchObject({ amount_paid: 50, balance_due: 50 });
    expect(await ledger(inv.id, payment.id)).toEqual({ receivable: 60, revenue: -120, cash: 60 });

    // The invoice was in dollars after all.
    await s.records.update(benjamin, 'invoice', inv.id, { currency_code: 'USD' });
    expect((await s.records.get(admin, 'invoice', inv.id)).fields).toMatchObject({ amount_paid: 60, balance_due: 40 });
    expect(await ledger(inv.id, payment.id)).toEqual({ receivable: 40, revenue: -100, cash: 60 });
    await s.records.delete(admin, 'payment', payment.id);
    await s.records.update(benjamin, 'invoice', inv.id, { status: 'Void' });
    expect(await ledger(inv.id, payment.id)).toEqual({});
  });

  it('reposts a payment when deleting its invoice clears the lookup', async () => {
    const inv = await invoice({ name: 'INV-DETACHED', currency_code: 'EUR' }, 100);
    const payment = await pay(inv, 100, '2025-03-05');
    expect(await ledger(payment.id)).toEqual({ cash: 125, receivable: -120, fx: -5 });

    await s.records.delete(admin, 'invoice', inv.id);

    expect((await s.records.get(admin, 'payment', payment.id)).fields.invoice).toBeUndefined();
    expect(await ledger(payment.id)).toEqual({ cash: 125, receivable: -125 });
    expect((await s.posting.status(admin)).pending).toBe(0);
  });

  it('keeps posted rates when a rate is edited, and recalculates roll-ups', async () => {
    const inv = await invoice({ name: 'INV-RATE', currency_code: 'EUR' }, 100);
    const payment = await pay(inv, 60, '2025-02-20', { currency_code: 'USD' });
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-02-01', rate: 1.5 });
    expect((await s.records.get(admin, 'invoice', inv.id)).fields.amount_paid).toBe(40);
    await s.records.update(benjamin, 'invoice', inv.id, { payment_terms: 'Net 60' });
    expect((await ledger(inv.id)).receivable).toBe(120);
    expect(await sum('invoice', 'total', [inv.id])).toBe(150);
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-02-01', rate: 1.2 });
    await s.records.delete(admin, 'payment', payment.id);
  });

  it('adds up documents of several currencies on other objects', async () => {
    await s.metadata.addField('account', { apiName: 'invoiced', label: 'Invoiced', type: 'rollup', formulaType: 'currency', rollup: { childObject: 'invoice', relationshipField: 'account', fn: 'sum', field: 'total' } });
    const own = await s.records.create(admin, 'account', { name: 'Two currencies' });
    const total = async () => (await s.records.get(admin, 'account', own.id)).fields.invoiced;
    const inv = await invoice({ name: 'INV-A', account: own.id, currency_code: 'EUR' }, 100);
    await invoice({ name: 'INV-B', account: own.id }, 100);
    expect(await total()).toBe(220);
    await s.records.update(benjamin, 'invoice', inv.id, { invoice_date: '2025-03-10' });
    expect(await total()).toBe(225);
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-03-10', rate: 2 });
    expect(await total()).toBe(300);
    await s.currency.deleteRate('EUR', '2025-03-10');
    expect(await total()).toBe(225);
  });

  it('propagates currency recalculation through transitive roll-ups', async () => {
    await s.metadata.addField('account', { apiName: 'campaign_parent', label: 'Campaign', type: 'lookup', referenceTo: 'campaign' });
    await s.metadata.addField('account', { apiName: 'currency_invoice_total', label: 'Invoice Total', type: 'rollup', formulaType: 'currency', rollup: { childObject: 'invoice', relationshipField: 'account', fn: 'sum', field: 'total' } });
    await s.metadata.addField('campaign', { apiName: 'account_invoice_total', label: 'Account Invoice Total', type: 'rollup', formulaType: 'currency', rollup: { childObject: 'account', relationshipField: 'campaign_parent', fn: 'sum', field: 'currency_invoice_total' } });
    const campaign = await s.records.create(admin, 'campaign', { name: 'Currency roll-up chain' });
    const childAccount = await s.records.create(admin, 'account', { name: 'Currency roll-up account', campaign_parent: campaign.id });
    await invoice({ name: 'Currency roll-up invoice', account: childAccount.id, currency_code: 'EUR' }, 100);

    const total = async () => (await s.records.get(admin, 'campaign', campaign.id)).fields.account_invoice_total;
    expect(await total()).toBe(120);
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-02-01', rate: 1.5 });
    expect((await s.records.get(admin, 'account', childAccount.id)).fields.currency_invoice_total).toBe(150);
    expect(await total()).toBe(150);
    await s.currency.setRate({ currency: 'EUR', startDate: '2025-02-01', rate: 1.2 });
  });

  it('recalculates corporate child amounts rolled up onto foreign-currency documents', async () => {
    await s.metadata.addField('account', { apiName: 'rollup_invoice', label: 'Rollup invoice', type: 'lookup', referenceTo: 'invoice' });
    await s.metadata.addField('account', { apiName: 'corporate_amount', label: 'Corporate amount', type: 'currency' });
    await s.metadata.addField('invoice', { apiName: 'account_amount', label: 'Account amount', type: 'rollup', formulaType: 'currency', rollup: { childObject: 'account', relationshipField: 'rollup_invoice', fn: 'sum', field: 'corporate_amount' } });
    const inv = await s.records.create(admin, 'invoice', { name: 'INV-CORPORATE-CHILD', account: account.id, status: 'Draft', invoice_date: '2025-03-10', currency_code: 'EUR' });
    await s.records.create(admin, 'account', { name: 'Corporate child', rollup_invoice: inv.id, corporate_amount: 100 });
    const total = async () => (await s.records.get(admin, 'invoice', inv.id)).fields.account_amount;
    expect(await total()).toBe(80);
    const date = isoDate(new Date());
    try {
      await s.currency.setRate({ currency: 'EUR', startDate: date, rate: 2 });
      expect(await total()).toBe(50);
    } finally {
      await s.currency.deleteRate('EUR', date);
    }
    expect(await total()).toBe(80);
  });

  it('converts the forecast and open balances', async () => {
    const today = isoDate(new Date());
    const before = [(await s.sales.forecast(admin)).totals!.pipeline, (await s.finance.summary(admin)).receivables!.open];
    await s.records.create(admin, 'opportunity', { name: 'Now', account: account.id, stage: 'Prospecting', close_date: today, amount: 100, currency_code: 'EUR' });
    await invoice({ name: 'INV-NOW', invoice_date: today, currency_code: 'EUR' }, 100);
    expect((await s.sales.forecast(admin)).totals!.pipeline).toBeCloseTo(before[0]! + 125, 2);
    expect((await s.finance.summary(admin)).receivables!.open).toBeCloseTo(before[1]! + 125, 2);
  });

  it('names the right currency in the answers of agents', async () => {
    const ask = async (message: string) => {
      const { runId } = await s.agents.startChat(admin, { agentId: 'agt_copilot', message });
      return expect.poll(async () => (await s.agents.getRun(admin, runId)).status).toBe('completed').then(async () => (await s.agents.getRun(admin, runId)).output);
    };
    expect(await ask('Summarize "Euro deal"')).toContain('€1,000');
    expect(await ask('Summarize "Dollar deal"')).toContain('$100');
    expect(await ask('What is my pipeline?')).toMatch(/Open pipeline: \$[\d,]+/);
  });

  it('hides the currency with its field, and only lets administrators change currencies', async () => {
    const role = (await s.users.listRoles()).find((r) => r.id === benjamin.roleId)!;
    const restricted: Principal = { ...benjamin, permissions: { ...role.permissions, fields: { ...role.permissions.fields, invoice: { currency_code: 'none' } } } };
    const inv = (await s.records.query(admin, 'invoice', { filters: { match: 'all', rules: [{ field: 'currency_code', op: 'eq', value: 'EUR' }] } })).records[0]!;
    const seen = await s.records.get(restricted, 'invoice', inv.id);
    expect(seen.currency).toBeUndefined();
    expect(seen.fields).not.toHaveProperty('currency_code');
    expect((await s.finance.summary(restricted)).receivables).toBeNull();
    const line = (await s.records.query(restricted, 'invoice_line', { filters: { match: 'all', rules: [{ field: 'invoice', op: 'eq', value: inv.id }] } })).records[0]!;
    expect(line.currency).toBeUndefined();

    const restrictedOpportunity: Principal = { ...benjamin, permissions: { ...role.permissions, fields: { ...role.permissions.fields, opportunity: { currency_code: 'none' } } } };
    expect((await s.sales.forecast(restrictedOpportunity)).totals).toBeNull();

    const app = await buildApp(s);
    try {
      const login = async (email: string) => {
        const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password: 'titoforce', issueToken: true } });
        return { authorization: ['Bearer', res.json().token].join(' ') };
      };
      const logins = await s.db.all<{ email: string; role_id: string }>('SELECT email, role_id FROM users WHERE is_agent = 0');
      const as = (role: string) => login(logins.find((u) => u.role_id === role)!.email);
      const [boss, rep] = [await as('admin'), await as(maria.roleId!)];
      expect((await app.inject({ url: '/api/currencies', headers: rep })).statusCode).toBe(403);
      expect((await app.inject({ method: 'PUT', url: '/api/currencies/rates', headers: rep, payload: { currency: 'EUR', startDate: '2025-05-01', rate: 3 } })).statusCode).toBe(403);
      expect((await app.inject({ method: 'PUT', url: '/api/currencies/rates', headers: boss, payload: { currency: 'EUR', startDate: '2025-05-41', rate: 3 } })).statusCode).toBe(400);
      expect((await app.inject({ url: '/api/currencies', headers: boss })).json()).toMatchObject({ corporate: 'USD', enabled: true });
      expect((await app.inject({ url: '/api/auth/session', headers: rep })).json().currency).toMatchObject({ corporate: 'USD', active: ['USD', 'EUR', 'JPY'] });
    } finally {
      await app.close();
    }
  });
});
