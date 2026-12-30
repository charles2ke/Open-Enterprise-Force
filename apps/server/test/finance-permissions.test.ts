import { describe, expect, it, vi } from 'vitest';
import type { CrmRecord, FieldAccess, ObjectDef, RolePermissions } from '@titoforce/shared';
import { FinanceService } from '../src/modules/finance.ts';
import type { MetadataService } from '../src/platform/metadata.ts';
import { FULL_ACCESS, type Principal } from '../src/platform/principal.ts';
import type { RecordService } from '../src/platform/records.ts';
import { operationsObjects } from '../src/seed/objects.ts';

const required = {
  receivables: { invoice: ['status', 'balance_due', 'due_date'] },
  payables: { vendor_bill: ['status', 'balance_due', 'due_date'] },
  cashFlow: { payment: ['payment_date', 'direction', 'amount'] },
  trialBalance: {
    gl_account: ['account_number', 'account_name', 'account_type'],
    journal_entry: ['status'],
    journal_line: ['journal_entry', 'gl_account', 'debit', 'credit'],
  },
} as const;

type Section = keyof typeof required;
const sections = Object.keys(required) as Section[];
const today = new Date('2026-06-15T00:00:00Z');

function fixture() {
  const defs = new Map(operationsObjects().map((def) => [def.apiName, structuredClone(def)]));
  const metadata = { get: (name: string) => defs.get(name) } as MetadataService;
  const data: Record<string, Partial<CrmRecord>[]> = {
    invoice: [{ id: 'i', fields: { balance_due: 30, due_date: '2026-06-01' } }],
    vendor_bill: [{ id: 'b', fields: { balance_due: 20, due_date: '2026-07-01' } }],
    payment: [{ id: 'p', fields: { payment_date: '2026-06-01', direction: 'Incoming', amount: 10 } }],
    journal_entry: [{ id: 'e' }],
    journal_line: [{ id: 'l', fields: { journal_entry: 'e', gl_account: 'a', debit: 12, credit: 2 } }],
    gl_account: [{ id: 'a', fields: { account_number: '100', account_name: 'Cash', account_type: 'Asset' } }],
  };
  const query = vi.fn(async (_principal: Principal, object: string) => ({
    records: data[object] ?? [], total: data[object]?.length ?? 0, page: 1, pageSize: 500, refs: {},
  }));
  const finance = new FinanceService(metadata, { query } as unknown as RecordService);
  const permissions: RolePermissions = {
    setup: false, viewSensitive: false, manageAutomations: false, manageAgents: false,
    objects: { '*': FULL_ACCESS }, fields: {},
  };
  const principal: Principal = { type: 'user', userId: 'u', name: 'User', permissions };
  return { defs, metadata, finance, principal, permissions, query };
}

function expectOnlyOmitted(summary: Awaited<ReturnType<FinanceService['summary']>>, section: Section) {
  for (const key of sections) {
    if (key === section) expect(summary[key], key).toBeNull();
    else expect(summary[key], key).not.toBeNull();
  }
}

describe('finance summary field permissions', () => {
  it('calculates all sections when required fields are readable, including read-only fields', async () => {
    const { finance, principal, permissions } = fixture();
    permissions.fields = { invoice: { balance_due: 'read' }, journal_line: { debit: 'read' } };
    const summary = await finance.summary(principal, today);
    expect(summary.receivables).toMatchObject({ open: 30, overdue: 30 });
    expect(summary.payables).toMatchObject({ open: 20, overdue: 0 });
    expect(summary.cashFlow?.at(-1)).toMatchObject({ incoming: 10, outgoing: 0, net: 10 });
    expect(summary.trialBalance).toMatchObject({ debit: 10, credit: 0, rows: [{ number: '100', name: 'Cash', type: 'Asset', debit: 10 }] });
  });

  for (const [section, objects] of Object.entries(required) as [Section, Record<string, readonly string[]>][]) {
    for (const [object, fields] of Object.entries(objects)) {
      for (const field of fields) {
        it(`omits ${section} without access to ${object}.${field}`, async () => {
          const { finance, principal, permissions, query } = fixture();
          permissions.fields = { [object]: { [field]: 'none' as FieldAccess } };
          expectOnlyOmitted(await finance.summary(principal, today), section);
          for (const name of Object.keys(objects)) expect(query.mock.calls.some((call) => call[1] === name)).toBe(false);
        });

        it(`omits ${section} when ${object}.${field} is absent`, async () => {
          const { finance, principal, defs, query } = fixture();
          const def = defs.get(object)!;
          def.fields = def.fields.filter((f) => f.apiName !== field);
          expectOnlyOmitted(await finance.summary(principal, today), section);
          for (const name of Object.keys(objects)) expect(query.mock.calls.some((call) => call[1] === name)).toBe(false);
        });
      }

      it.each(['missing', 'custom', 'unreadable'] as const)(`omits ${section} when ${object} is %s`, async (condition) => {
        const { finance, principal, defs, permissions, query } = fixture();
        if (condition === 'missing') defs.delete(object);
        else if (condition === 'custom') (defs.get(object) as ObjectDef).isCustom = true;
        else permissions.objects[object] = { ...FULL_ACCESS, read: 'none' };
        expectOnlyOmitted(await finance.summary(principal, today), section);
        for (const name of Object.keys(objects)) expect(query.mock.calls.some((call) => call[1] === name)).toBe(false);
      });
    }
  }

  it('respects sensitive-field defaults and explicit access', async () => {
    const { finance, principal, defs, permissions } = fixture();
    defs.get('payment')!.fields.find((field) => field.apiName === 'amount')!.sensitive = true;
    expectOnlyOmitted(await finance.summary(principal, today), 'cashFlow');
    permissions.fields = { payment: { amount: 'read' } };
    expect((await finance.summary(principal, today)).cashFlow).not.toBeNull();
  });

  it('omits currency-dependent totals when currency metadata is unavailable', async () => {
    const { finance, principal, metadata } = fixture();
    metadata.currencies = { ...metadata.currencies, enabled: true };
    const summary = await finance.summary(principal, today);
    expect(summary.receivables).toBeNull();
    expect(summary.payables).toBeNull();
    expect(summary.cashFlow).toBeNull();
  });
});
