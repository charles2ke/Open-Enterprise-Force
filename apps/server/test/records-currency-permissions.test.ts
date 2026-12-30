import type { CrmRecord } from '@titoforce/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Principal } from '../src/platform/principal.ts';
import { FULL_ACCESS } from '../src/platform/principal.ts';
import type { Services } from '../src/services.ts';
import { createTestServices, principal } from './helpers.ts';

let s: Services;
let admin: Principal;
let invoice: CrmRecord;
let line: CrmRecord;

beforeAll(async () => {
  s = await createTestServices();
  admin = await principal(s, 'admin');
  await s.currency.configure({ add: [{ currency: 'EUR', rate: 1 }] });
  await s.currency.setRate({ currency: 'EUR', startDate: '2025-02-01', rate: 1.2 });
  await s.currency.setRate({ currency: 'EUR', startDate: '2025-03-01', rate: 1.5 });
  const account = (await s.records.query(admin, 'account', { pageSize: 1 })).records[0]!;
  invoice = await s.records.create(admin, 'invoice', {
    name: 'Restricted-date invoice',
    account: account.id,
    status: 'Draft',
    invoice_date: '2025-02-10',
    currency_code: 'EUR',
  });
  line = await s.records.create(admin, 'invoice_line', { name: 'Line', invoice: invoice.id, quantity: 1, unit_price: 10 });
});

afterAll(() => s?.close());

describe('record currency enrichment permissions', () => {
  it('uses the document date before field redaction for document and line rates', async () => {
    const dateRestricted: Principal = {
      ...admin,
      permissions: {
        ...admin.permissions!,
        setup: false,
        fields: { ...admin.permissions!.fields, invoice: { ...admin.permissions!.fields?.invoice, invoice_date: 'none' } },
      },
    };

    const document = await s.records.get(dateRestricted, 'invoice', invoice.id);
    const invoiceLine = await s.records.get(dateRestricted, 'invoice_line', line.id);
    const listed = await s.records.query(dateRestricted, 'invoice', {
      filters: { match: 'all', rules: [{ field: 'id', op: 'eq', value: invoice.id }] },
    });

    expect(document.fields).not.toHaveProperty('invoice_date');
    expect(document.currency).toEqual({ code: 'EUR', rate: 1.2 });
    expect(listed.records[0]!.currency).toEqual({ code: 'EUR', rate: 1.2 });
    expect(invoiceLine.currency).toEqual({ code: 'EUR', rate: 1.2 });
  });

  it('does not enrich a line from a parent the principal cannot read', async () => {
    const restrictedByObject: Principal = {
      ...admin,
      permissions: { ...admin.permissions!, objects: { ...admin.permissions!.objects, invoice: { ...FULL_ACCESS, read: 'none' } } },
    };
    const restrictedBySharing: Principal = {
      ...admin,
      userId: 'not-the-owner',
      permissions: { ...admin.permissions!, objects: { ...admin.permissions!.objects, invoice: { ...FULL_ACCESS, read: 'own' } } },
    };

    for (const principal of [restrictedByObject, restrictedBySharing]) {
      expect((await s.records.get(principal, 'invoice_line', line.id)).currency).toBeUndefined();
    }
  });

  it.each(['object access', 'sharing access', 'field access'])('does not inherit currency from a parent hidden by %s', async (restriction) => {
    const order = await s.records.create(admin, 'sales_order', {
      name: `Restricted currency source ${restriction}`,
      account: invoice.fields.account,
      status: 'Confirmed',
      order_date: '2025-02-10',
      currency_code: 'EUR',
    });
    const permissions = structuredClone(admin.permissions!);
    permissions.setup = false;
    if (restriction === 'object access') {
      permissions.objects.sales_order = { ...FULL_ACCESS, read: 'none' };
    } else if (restriction === 'sharing access') {
      permissions.objects.sales_order = { ...FULL_ACCESS, read: 'own' };
    } else {
      permissions.fields = {
        ...permissions.fields,
        sales_order: { ...permissions.fields?.sales_order, currency_code: 'none' },
      };
    }

    const restrictedUser = restriction === 'sharing access' ? await principal(s, 'maria') : admin;
    const restricted: Principal = { ...restrictedUser, permissions };
    const created = await s.records.create(restricted, 'invoice', {
      name: 'Invoice with hidden currency source',
      account: invoice.fields.account,
      status: 'Draft',
      invoice_date: '2025-02-10',
      sales_order: order.id,
    });

    expect((await s.records.getRaw(created.id))!.fields.currency_code).toBe('USD');
    expect(created.currency?.code).not.toBe('EUR');
  });

  it('inherits currency from a readable parent', async () => {
    const order = await s.records.create(admin, 'sales_order', {
      name: 'Readable currency source',
      account: invoice.fields.account,
      status: 'Confirmed',
      order_date: '2025-02-10',
      currency_code: 'EUR',
    });
    const permissions = structuredClone(admin.permissions!);
    permissions.setup = false;
    permissions.objects.sales_order = { ...FULL_ACCESS, read: 'own' };

    const created = await s.records.create({ ...admin, permissions }, 'invoice', {
      name: 'Invoice with readable currency source',
      account: invoice.fields.account,
      status: 'Draft',
      invoice_date: '2025-02-10',
      sales_order: order.id,
    });

    expect((await s.records.getRaw(created.id))!.fields.currency_code).toBe('EUR');
  });
});
