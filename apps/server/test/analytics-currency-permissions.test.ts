import { CURRENCY_FIELD, type RolePermissions } from '@titoforce/shared';
import { describe, expect, it, vi } from 'vitest';
import { AnalyticsService } from '../src/analytics/reports.ts';
import type { Db } from '../src/db/database.ts';
import { currencyField } from '../src/platform/currency.ts';
import type { MetadataService } from '../src/platform/metadata.ts';
import { FULL_ACCESS, type Principal } from '../src/platform/principal.ts';
import type { RecordService } from '../src/platform/records.ts';
import { operationsObjects } from '../src/seed/objects.ts';

function fixture() {
  const defs = new Map(operationsObjects().map((def) => [def.apiName, structuredClone(def)]));
  defs.get('invoice')!.fields.push(currencyField(['USD', 'EUR']));
  const metadata = {
    currencies: { enabled: true, corporate: 'USD' },
    get: (object: string) => defs.get(object),
    require: (object: string) => defs.get(object)!,
    field: (object: string, field: string) => defs.get(object)?.fields.find((f) => f.apiName === field),
  } as unknown as MetadataService;
  const db = {
    dialect: 'sqlite',
    get: vi.fn(async (sql: string) => sql.includes('1 = 0') ? { v: 0 } : { v: 42 }),
    all: vi.fn(async () => [{ k: 'inv-2', v: 22 }, { k: 'inv-1', v: 42 }]),
  } as unknown as Db;
  db.transaction = vi.fn(async (fn) => fn(db));
  const records = {
    buildWhere: vi.fn(async () => ({ sql: '1 = 1', params: [] })),
    accessScope: vi.fn(async (principal: Principal) => {
      const level = principal.permissions?.objects.invoice?.read ?? principal.permissions?.objects['*']?.read;
      if (level === 'none') return { read: { sql: '1 = 0', params: [] } };
      if (level === 'own') return { read: { sql: '(records.owner_id = ?)', params: [principal.userId ?? '-'] } };
      return { read: { sql: '1 = 1', params: [] } };
    }),
    resolveIds: vi.fn(async (_principal: Principal, ids: string[]) =>
      Object.fromEntries(ids.map((id) => [id, { name: `Invoice ${id}` }])),
    ),
  } as unknown as RecordService;
  const analytics = new AnalyticsService(db, metadata, records);
  const permissions: RolePermissions = {
    setup: false,
    viewSensitive: false,
    manageAutomations: false,
    manageAgents: false,
    objects: { '*': FULL_ACCESS },
    fields: { invoice: { [CURRENCY_FIELD]: 'none' } },
  };
  const principal: Principal = { type: 'user', userId: 'u', name: 'User', permissions };
  return { analytics, db, principal, permissions, defs };
}

describe('report currency field permissions', () => {
  it.each([
    ['invoice', 'balance_due'],
    ['invoice_line', 'unit_price'],
  ])('does not aggregate %s monetary amounts when its document currency is hidden', async (object, field) => {
    const { analytics, db, principal } = fixture();
    await expect(analytics.aggregate(principal, object, { metric: { fn: 'sum', field } })).rejects.toMatchObject({ status: 403 });
    expect(db.get).not.toHaveBeenCalled();
  });

  it.each([
    ['invoice', 'balance_due'],
    ['invoice_line', 'unit_price'],
  ])('does not aggregate %s monetary amounts when its document date is hidden', async (object, field) => {
    const { analytics, db, principal, permissions } = fixture();
    permissions.fields!.invoice![CURRENCY_FIELD] = 'read';
    permissions.fields!.invoice!.invoice_date = 'none';

    await expect(analytics.aggregate(principal, object, { metric: { fn: 'sum', field } })).rejects.toMatchObject({ status: 403 });
    expect(db.get).not.toHaveBeenCalled();
  });

  it('does not aggregate line amounts when the document lookup is hidden', async () => {
    const { analytics, db, principal, permissions } = fixture();
    permissions.fields!.invoice![CURRENCY_FIELD] = 'read';
    permissions.fields!.invoice_line = { invoice: 'none' };

    await expect(analytics.aggregate(principal, 'invoice_line', { metric: { fn: 'sum', field: 'unit_price' } })).rejects.toMatchObject({ status: 403 });
    expect(db.get).not.toHaveBeenCalled();
  });

  it('fails safely when a currency line has no document lookup field', async () => {
    const { analytics, db, principal, permissions, defs } = fixture();
    permissions.fields!.invoice![CURRENCY_FIELD] = 'read';
    defs.get('invoice_line')!.fields = defs.get('invoice_line')!.fields.filter((field) => field.apiName !== 'invoice');

    await expect(analytics.aggregate(principal, 'invoice_line', { metric: { fn: 'sum', field: 'unit_price' } })).rejects.toMatchObject({ status: 400 });
    expect(db.get).not.toHaveBeenCalled();
  });

  it('allows the converted monetary aggregate when the document currency is readable', async () => {
    const { analytics, db, principal, permissions } = fixture();
    permissions.fields!.invoice![CURRENCY_FIELD] = 'read';
    await expect(analytics.aggregate(principal, 'invoice_line', { metric: { fn: 'sum', field: 'unit_price' } })).resolves.toMatchObject({ total: 42, format: 'currency' });
    expect(db.get).toHaveBeenCalledOnce();
  });

  it('excludes inaccessible parent records instead of applying the conversion fallback rate', async () => {
    const { analytics, db, principal, permissions } = fixture();
    permissions.fields!.invoice![CURRENCY_FIELD] = 'read';
    permissions.objects.invoice = { ...FULL_ACCESS, read: 'none' };

    await expect(analytics.aggregate(principal, 'invoice_line', { metric: { fn: 'sum', field: 'unit_price' } })).resolves.toMatchObject({ total: 0 });
    const sql = vi.mocked(db.get).mock.calls[0]?.[0] as string;
    expect(sql).toContain('EXISTS (SELECT 1 FROM records parent');
    expect(sql).toContain('1 = 0');
  });

  it.each([
    ['ungrouped', null],
    ['grouped', { field: 'invoice' }],
  ])('uses the same parent sharing predicate for %s aggregates', async (_label, groupBy) => {
    const { analytics, db, principal, permissions } = fixture();
    permissions.fields!.invoice![CURRENCY_FIELD] = 'read';
    permissions.objects.invoice = { ...FULL_ACCESS, read: 'own' };

    await analytics.aggregate(principal, 'invoice_line', {
      metric: { fn: 'sum', field: 'unit_price' },
      groupBy,
    });
    const calls = groupBy ? vi.mocked(db.all).mock.calls : vi.mocked(db.get).mock.calls;
    const sql = calls.at(-1)?.[0] as string;
    const params = calls.at(-1)?.[1] as unknown[];
    expect(sql).toContain('EXISTS (SELECT 1 FROM records parent');
    expect(sql).toContain('parent.owner_id');
    expect(params).toContain('u');
  });

  it('resolves lookup labels outside the parent-protected snapshot transaction', async () => {
    const { analytics, principal, permissions, db } = fixture();
    permissions.fields!.invoice![CURRENCY_FIELD] = 'read';
    permissions.objects.invoice = { ...FULL_ACCESS, read: 'own' };

    const result = await analytics.aggregate(principal, 'invoice_line', {
      metric: { fn: 'sum', field: 'unit_price' },
      groupBy: { field: 'invoice' },
    });

    expect(result.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'inv-1', label: 'Invoice inv-1', value: 42 }),
      expect.objectContaining({ key: 'inv-2', label: 'Invoice inv-2', value: 22 }),
    ]));
    expect(vi.mocked(db.all).mock.calls[0]?.[0]).toContain('EXISTS (SELECT 1 FROM records parent');
  });
});
