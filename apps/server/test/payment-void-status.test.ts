import type { CrmRecord } from '@titoforce/shared';
import { describe, expect, it, vi } from 'vitest';
import { OperationsSync } from '../src/modules/operations.ts';
import { paymentAutomation, upgradePaymentAutomations } from '../src/seed/payment-status.ts';
import { createServices, type Services } from '../src/services.ts';
import { createTestServices, principal } from './helpers.ts';

async function exercisePayments(s: Services): Promise<void> {
  const admin = await principal(s, 'admin');
  const account = (await s.records.query(admin, 'account', { pageSize: 1 })).records[0]!;
  const vendor = (await s.records.query(admin, 'vendor', { pageSize: 1 })).records[0]!;
  const makeInvoice = async (name: string, status: 'Void' | 'Sent') => {
    const invoice = await s.records.create(admin, 'invoice', { name, account: account.id, invoice_date: '2025-01-01', status });
    await s.records.create(admin, 'invoice_line', { name: 'Line', invoice: invoice.id, quantity: 1, unit_price: 100 });
    return invoice;
  };
  const voidInvoice = await makeInvoice('INV-VOID-TEST', 'Void');
  const invoice = await makeInvoice('INV-OPEN-TEST', 'Sent');
  const voidBill = await s.records.create(admin, 'vendor_bill', { name: 'BILL-VOID-TEST', vendor: vendor.id, bill_date: '2025-01-01', amount: 100, status: 'Void' });
  const bill = await s.records.create(admin, 'vendor_bill', { name: 'BILL-OPEN-TEST', vendor: vendor.id, bill_date: '2025-01-01', amount: 100, status: 'Approved' });
  const before = (await s.notifications.list(admin.userId!, 100)).items.filter((n) => n.title === '💰 Invoice paid: INV-VOID-TEST').length;
  const pay = (target: 'invoice' | 'vendor_bill', id: string, amount: number) => s.records.create(admin, 'payment', {
    name: `PAY-${id}`, direction: target === 'invoice' ? 'Incoming' : 'Outgoing', [target]: id, amount, payment_date: '2025-01-02',
  });
  const voidPayment = await pay('invoice', voidInvoice.id, 100);
  await pay('vendor_bill', voidBill.id, 100);
  await s.records.update(admin, 'payment', voidPayment.id, { amount: 50 });
  expect((await s.records.get(admin, 'invoice', voidInvoice.id)).fields.status).toBe('Void');
  expect((await s.records.get(admin, 'vendor_bill', voidBill.id)).fields.status).toBe('Void');
  expect((await s.notifications.list(admin.userId!, 100)).items.filter((n) => n.title === '💰 Invoice paid: INV-VOID-TEST')).toHaveLength(before);

  const payment = await pay('invoice', invoice.id, 50);
  const billPayment = await pay('vendor_bill', bill.id, 50);
  expect((await s.records.get(admin, 'invoice', invoice.id)).fields.status).toBe('Partially Paid');
  expect((await s.records.get(admin, 'vendor_bill', bill.id)).fields.status).toBe('Partially Paid');
  await s.records.update(admin, 'payment', payment.id, { amount: 100 });
  await s.records.update(admin, 'payment', billPayment.id, { amount: 100 });
  expect((await s.records.get(admin, 'invoice', invoice.id)).fields.status).toBe('Paid');
  expect((await s.records.get(admin, 'vendor_bill', bill.id)).fields.status).toBe('Paid');
}

describe('payment status for void documents', () => {
  it('uses status-filtered keyset pages when an eligible status changes between pages', async () => {
    const s = await createTestServices();
    try {
      const ids = Array.from({ length: 501 }, (_, i) => `inv_000000000${i.toString(36).padStart(11, '0')}`);
      const eligible = new Set(ids);
      const statuses = new Map(ids.map((id) => [id, 'Sent']));
      const invoicePages: { cursor: unknown; page: number | undefined }[] = [];
      const reconciledIds: string[] = [];

      vi.spyOn(s.records, 'query').mockImplementation(async (_actor, object, query = {}) => {
        const rules = query.filters?.rules ?? [];
        const statusRule = rules.find((rule) => rule.field === 'status');
        expect(statusRule?.op).toBe('in');
        expect(statusRule?.value).toEqual(['Sent', 'Approved', 'Paid', 'Partially Paid']);
        const idRule = rules.find((rule) => rule.field === 'id');
        if (object === 'invoice') invoicePages.push({ cursor: idRule?.value, page: query.page });

        const candidates = (object === 'invoice' ? [...eligible] : [])
          .filter((id) => !idRule || id > String(idRule.value))
          .sort();
        const pageSize = query.pageSize ?? 50;
        const offset = ((query.page ?? 1) - 1) * pageSize;
        const records = candidates.slice(offset, offset + pageSize).map((id) => ({
          id,
          object,
          name: id,
          ownerId: null,
          createdAt: '',
          updatedAt: '',
          createdBy: null,
          updatedBy: null,
          fields: { status: statuses.get(id) ?? 'Sent' },
        }));

        if (object === 'invoice' && !idRule) {
          eligible.delete(ids[0]!);
          statuses.set(ids[0]!, 'Draft');
        }

        return { records, total: candidates.length, page: query.page ?? 1, pageSize, refs: {} };
      });
      vi.spyOn(s.records, 'getRaw').mockImplementation(async (id) => {
        reconciledIds.push(id);
        return {
          id,
          object: 'invoice',
          name: id,
          ownerId: null,
          createdAt: '',
          updatedAt: '',
          createdBy: null,
          updatedBy: null,
          fields: { status: statuses.get(id) ?? 'Sent', amount_paid: 0, balance_due: 100 },
        };
      });

      const operations = new OperationsSync(s.metadata, s.records, s.automations, s.events);
      await operations.reconcilePaymentStatuses();

      expect(invoicePages).toEqual([
        { cursor: undefined, page: undefined },
        { cursor: ids[499], page: undefined },
      ]);
      expect(reconciledIds).toEqual(ids);
    } finally {
      await s.close();
    }
  });

  it('preserves a concurrent void when a deleted payment triggers reconciliation', async () => {
    const s = await createTestServices();
    try {
      const admin = await principal(s, 'admin');
      const account = (await s.records.query(admin, 'account', { pageSize: 1 })).records[0]!;
      const invoice = await s.records.create(admin, 'invoice', {
        name: 'INV-DELETE-RACE', account: account.id, invoice_date: '2025-01-01', status: 'Sent',
      });
      await s.records.create(admin, 'invoice_line', { name: 'Line', invoice: invoice.id, quantity: 1, unit_price: 100 });
      const payment = await s.records.create(admin, 'payment', {
        name: 'PAY-DELETE-RACE', direction: 'Incoming', invoice: invoice.id, amount: 100, payment_date: '2025-01-02',
      });
      expect((await s.records.get(admin, 'invoice', invoice.id)).fields.status).toBe('Paid');

      const update = s.records.update.bind(s.records);
      let raced = false;
      vi.spyOn(s.records, 'update').mockImplementation(async (actor, object, id, fields, opts) => {
        if (!raced && object === 'invoice' && id === invoice.id && fields.status === 'Sent') {
          raced = true;
          await update(admin, 'invoice', id, { status: 'Void' });
        }
        return update(actor, object, id, fields, opts);
      });
      await s.records.delete(admin, 'payment', payment.id);
      expect(raced).toBe(true);
      expect((await s.records.get(admin, 'invoice', invoice.id)).fields.status).toBe('Void');
    } finally {
      await s.close();
    }
  });

  it('rechecks concurrent status and roll-up changes before applying a rate-driven status', async () => {
    const s = await createTestServices();
    try {
      const admin = await principal(s, 'admin');
      const account = (await s.records.query(admin, 'account', { pageSize: 1 })).records[0]!;
      await s.currency.configure({ add: [{ currency: 'EUR', rate: 1.2 }] });
      const invoices: CrmRecord[] = [];
      const payments: CrmRecord[] = [];
      for (const suffix of ['DRAFT', 'VOID', 'AMOUNT']) {
        const invoice = await s.records.create(admin, 'invoice', {
          name: `INV-RACE-${suffix}`, account: account.id, invoice_date: '2025-01-01', currency_code: 'EUR', status: 'Sent',
        });
        await s.records.create(admin, 'invoice_line', { name: 'Line', invoice: invoice.id, quantity: 1, unit_price: 100 });
        const payment = await s.records.create(admin, 'payment', {
          name: `PAY-RACE-${suffix}`, direction: 'Incoming', invoice: invoice.id, amount: 120,
          currency_code: 'USD', payment_date: '2025-01-02',
        });
        invoices.push(invoice);
        payments.push(payment);
      }

      const update = s.records.update.bind(s.records);
      const raced = new Set<string>();
      vi.spyOn(s.records, 'update').mockImplementation(async (actor, object, id, fields, opts) => {
        const index = invoices.findIndex((invoice) => invoice.id === id);
        if (object === 'invoice' && fields.status === 'Partially Paid' && index !== -1 && !raced.has(id)) {
          raced.add(id);
          if (index < 2) await update(admin, 'invoice', id, { status: index === 0 ? 'Draft' : 'Void' });
          else {
            const before = await s.records.getRaw(id);
            await update(admin, 'payment', payments[index]!.id, { amount: 180 }, { silent: true });
            expect((await s.records.getRaw(id))!.updatedAt).toBe(before!.updatedAt);
          }
        }
        return update(actor, object, id, fields, opts);
      });

      await s.currency.setRate({ currency: 'EUR', startDate: '2025-01-02', rate: 1.5 });

      expect(raced.size).toBe(3);
      expect((await s.records.get(admin, 'invoice', invoices[0]!.id)).fields.status).toBe('Draft');
      expect((await s.records.get(admin, 'invoice', invoices[1]!.id)).fields.status).toBe('Void');
      const corrected = await s.records.get(admin, 'invoice', invoices[2]!.id);
      expect(corrected.fields.amount_paid).toBe(120);
      expect(corrected.fields.balance_due).toBe(-20);
      expect(corrected.fields.status).toBe('Paid');
    } finally {
      await s.close();
    }
  });

  it('reconciles paid invoice and bill statuses after a rate change but preserves Draft and Void', async () => {
    const s = await createTestServices();
    try {
      const admin = await principal(s, 'admin');
      const account = (await s.records.query(admin, 'account', { pageSize: 1 })).records[0]!;
      const vendor = (await s.records.query(admin, 'vendor', { pageSize: 1 })).records[0]!;
      await s.currency.configure({ add: [{ currency: 'EUR', rate: 1.2 }] });

      const invoice = await s.records.create(admin, 'invoice', {
        name: 'INV-RATE-TEST', account: account.id, invoice_date: '2025-01-01', currency_code: 'EUR', status: 'Sent',
      });
      await s.records.create(admin, 'invoice_line', { name: 'Line', invoice: invoice.id, quantity: 1, unit_price: 100 });
      const bill = await s.records.create(admin, 'vendor_bill', {
        name: 'BILL-RATE-TEST', vendor: vendor.id, bill_date: '2025-01-01', currency_code: 'EUR', amount: 100, status: 'Approved',
      });
      const draftInvoice = await s.records.create(admin, 'invoice', {
        name: 'INV-RATE-DRAFT-TEST', account: account.id, invoice_date: '2025-01-01', currency_code: 'EUR', status: 'Draft',
      });
      await s.records.create(admin, 'invoice_line', { name: 'Line', invoice: draftInvoice.id, quantity: 1, unit_price: 100 });
      const voidInvoice = await s.records.create(admin, 'invoice', {
        name: 'INV-RATE-VOID-TEST', account: account.id, invoice_date: '2025-01-01', currency_code: 'EUR', status: 'Void',
      });
      await s.records.create(admin, 'invoice_line', { name: 'Line', invoice: voidInvoice.id, quantity: 1, unit_price: 100 });
      const voidBill = await s.records.create(admin, 'vendor_bill', {
        name: 'BILL-RATE-VOID-TEST', vendor: vendor.id, bill_date: '2025-01-01', currency_code: 'EUR', amount: 100, status: 'Void',
      });
      const pay = (target: 'invoice' | 'vendor_bill', id: string, name: string) => s.records.create(admin, 'payment', {
        name, direction: target === 'invoice' ? 'Incoming' : 'Outgoing', [target]: id, amount: 120,
        currency_code: 'USD', payment_date: '2025-01-02',
      });
      await pay('invoice', invoice.id, 'PAY-RATE-INV');
      await pay('vendor_bill', bill.id, 'PAY-RATE-BILL');
      await pay('invoice', voidInvoice.id, 'PAY-RATE-VOID-INV');
      await pay('vendor_bill', voidBill.id, 'PAY-RATE-VOID-BILL');
      expect((await s.records.get(admin, 'invoice', invoice.id)).fields.status).toBe('Paid');
      expect((await s.records.get(admin, 'vendor_bill', bill.id)).fields.status).toBe('Paid');

      await s.currency.setRate({ currency: 'EUR', startDate: '2025-01-02', rate: 1.5 });

      expect((await s.records.get(admin, 'invoice', invoice.id)).fields.status).toBe('Partially Paid');
      expect((await s.records.get(admin, 'vendor_bill', bill.id)).fields.status).toBe('Partially Paid');
      expect((await s.records.get(admin, 'invoice', draftInvoice.id)).fields.status).toBe('Draft');
      expect((await s.records.get(admin, 'invoice', voidInvoice.id)).fields.status).toBe('Void');
      expect((await s.records.get(admin, 'vendor_bill', voidBill.id)).fields.status).toBe('Void');
    } finally {
      await s.close();
    }
  });

  it('preserves Void for new configurations while still applying ordinary payments', async () => {
    const s = await createTestServices();
    try {
      await exercisePayments(s);
    } finally {
      await s.close();
    }
  });

  it('upgrades exact legacy defaults on startup without changing customized or disabled automations', async () => {
    const s = await createTestServices();
    try {
      const admin = await principal(s, 'admin');
      const defaults = await s.automations.list('payment');
      for (const lookup of ['invoice', 'vendor_bill'] as const) {
        const old = paymentAutomation(lookup, true);
        const current = defaults.find((a) => a.name === old.name)!;
        await s.automations.update(current.id, old);
      }
      const disabled = await s.automations.create({ ...paymentAutomation('vendor_bill', true), active: false }, admin.userId);
      const custom = await s.automations.create({ ...paymentAutomation('invoice', true), description: 'Customized' }, admin.userId);
      const restarted = await createServices(s.config, { db: s.db });
      try {
        const updated = await restarted.automations.list('payment');
        for (const lookup of ['invoice', 'vendor_bill'] as const) {
          const original = defaults.find((a) => a.name === paymentAutomation(lookup).name)!;
          expect(updated.find((a) => a.id === original.id)?.actions).toEqual(paymentAutomation(lookup).actions);
        }
        expect(await restarted.automations.get(custom.id)).toEqual(custom);
        expect((await restarted.automations.get(disabled.id)).active).toBe(false);
        expect((await restarted.automations.get(disabled.id)).actions).toEqual(paymentAutomation('vendor_bill').actions);
        const before = await s.db.all('SELECT id, definition, updated_at FROM automations ORDER BY id');
        await upgradePaymentAutomations(s.db);
        expect(await s.db.all('SELECT id, definition, updated_at FROM automations ORDER BY id')).toEqual(before);
        // The customized copy is disabled to isolate the upgraded defaults' behavior.
        await restarted.automations.update(custom.id, { active: false });
        await exercisePayments(restarted);
      } finally {
        restarted.integrations.stop();
        await restarted.jobs.drain();
        await restarted.realtime.close();
      }
    } finally {
      await s.close();
    }
  });
});
