import type { CrmRecord, FilterGroup } from '@titoforce/shared';
import type { MetadataService } from '../platform/metadata.ts';
import { canSeeField, objectPermission, type Principal } from '../platform/principal.ts';
import type { RecordService } from '../platform/records.ts';
import { isoDate } from '../util.ts';

const PAGE_SIZE = 500;
const MAX_PAGES = 20;
const DAY_MS = 86_400_000;

export const AGING_BUCKETS = ['current', 'days_1_30', 'days_31_60', 'days_61_90', 'days_over_90'] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

export interface OpenBalances {
  open: number;
  overdue: number;
  count: number;
  overdueCount: number;
  /** Open balance by days past the due date. */
  aging: Record<AgingBucket, number>;
}

export interface CashFlowMonth {
  /** `YYYY-MM` */
  key: string;
  incoming: number;
  outgoing: number;
  net: number;
}

export interface TrialBalanceRow {
  id: string;
  number: string;
  name: string;
  type: string;
  /** Net debit balance (0 when the account has a credit balance). */
  debit: number;
  /** Net credit balance (0 when the account has a debit balance). */
  credit: number;
}

export interface FinanceSummary {
  asOf: string;
  /** Sections are null when an underlying object or required field is unavailable or unreadable. */
  receivables: OpenBalances | null;
  payables: OpenBalances | null;
  cashFlow: CashFlowMonth[] | null;
  trialBalance: { rows: TrialBalanceRow[]; debit: number; credit: number } | null;
  /** Some sections only include the first 10,000 matching records. */
  truncated: boolean;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
/** An amount of a document in the corporate currency. */
const corporate = (doc: CrmRecord, field: string, requireRate: boolean): number | null => {
  if (requireRate && (!doc.currency || !Number.isFinite(doc.currency.rate) || doc.currency.rate <= 0)) return null;
  return num(doc.fields[field]) * (doc.currency?.rate ?? 1);
};
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

function bucketFor(daysPastDue: number): AgingBucket {
  if (daysPastDue <= 0) return 'current';
  if (daysPastDue <= 30) return 'days_1_30';
  if (daysPastDue <= 60) return 'days_31_60';
  if (daysPastDue <= 90) return 'days_61_90';
  return 'days_over_90';
}

/** Financial statements for the Operations app, computed from the records the user can read. */
export class FinanceService {
  private metadata: MetadataService;
  private records: RecordService;

  constructor(metadata: MetadataService, records: RecordService) {
    this.metadata = metadata;
    this.records = records;
  }

  async summary(principal: Principal, today = new Date()): Promise<FinanceSummary> {
    const state = { truncated: false };
    const asOf = isoDate(today);
    const receivables = this.readable(principal, 'invoice', ['status', 'balance_due', 'due_date']) ? await this.openBalances(principal, 'invoice', ['Sent', 'Partially Paid'], asOf, state) : null;
    const payables = this.readable(principal, 'vendor_bill', ['status', 'balance_due', 'due_date']) ? await this.openBalances(principal, 'vendor_bill', ['Approved', 'Partially Paid'], asOf, state) : null;
    const cashFlow = this.readable(principal, 'payment', ['payment_date', 'direction', 'amount']) ? await this.cashFlow(principal, today, state) : null;
    const trialBalance = this.readable(principal, 'gl_account', ['account_number', 'account_name', 'account_type'])
      && this.readable(principal, 'journal_entry', ['status'])
      && this.readable(principal, 'journal_line', ['journal_entry', 'gl_account', 'debit', 'credit'])
      ? await this.trialBalance(principal, state) : null;
    return { asOf, receivables, payables, cashFlow, trialBalance, truncated: state.truncated };
  }

  /** Require a readable standard object and every field used by the section, including filters. */
  private readable(principal: Principal, object: string, fields: string[]): boolean {
    const def = this.metadata.get(object);
    return !!def && !def.isCustom && objectPermission(principal, object).read !== 'none' && fields.every((name) => {
      const field = def.fields.find((f) => f.apiName === name);
      return !!field && canSeeField(principal, object, field);
    });
  }

  private async all(principal: Principal, object: string, filters: FilterGroup | null, state: { truncated: boolean }): Promise<CrmRecord[]> {
    const out: CrmRecord[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await this.records.query(principal, object, { filters, page, pageSize: PAGE_SIZE, sort: { field: 'created_at', dir: 'asc' } });
      out.push(...res.records);
      if (!res.records.length || page * PAGE_SIZE >= res.total) return out;
    }
    state.truncated = true;
    return out;
  }

  private async openBalances(principal: Principal, object: string, openStatuses: string[], asOf: string, state: { truncated: boolean }): Promise<OpenBalances | null> {
    const docs = await this.all(principal, object, { match: 'all', rules: [{ field: 'status', op: 'in', value: openStatuses }] }, state);
    const result: OpenBalances = { open: 0, overdue: 0, count: 0, overdueCount: 0, aging: Object.fromEntries(AGING_BUCKETS.map((b) => [b, 0])) as Record<AgingBucket, number> };
    const today = Date.parse(asOf);
    let unavailable = false;
    for (const doc of docs) {
      const balance = corporate(doc, 'balance_due', this.metadata.currencies?.enabled === true);
      if (balance === null) {
        unavailable = true;
        continue;
      }
      if (balance <= 0) continue;
      const due = typeof doc.fields.due_date === 'string' ? Date.parse(doc.fields.due_date) : Number.NaN;
      const daysPastDue = Number.isNaN(due) ? 0 : Math.floor((today - due) / DAY_MS);
      const bucket = bucketFor(daysPastDue);
      result.open += balance;
      result.count++;
      result.aging[bucket] += balance;
      if (bucket !== 'current') {
        result.overdue += balance;
        result.overdueCount++;
      }
    }
    result.open = round2(result.open);
    result.overdue = round2(result.overdue);
    for (const b of AGING_BUCKETS) result.aging[b] = round2(result.aging[b]);
    return unavailable ? null : result;
  }

  /** Incoming and outgoing payments of the last six months (oldest first). */
  private async cashFlow(principal: Principal, today: Date, state: { truncated: boolean }): Promise<CashFlowMonth[] | null> {
    const months: CashFlowMonth[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1));
      months.push({ key: d.toISOString().slice(0, 7), incoming: 0, outgoing: 0, net: 0 });
    }
    const end = isoDate(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)));
    const filters: FilterGroup = {
      match: 'all',
      rules: [
        { field: 'payment_date', op: 'gte', value: `${months[0]!.key}-01` },
        { field: 'payment_date', op: 'lte', value: end },
      ],
    };
    const byKey = new Map(months.map((m) => [m.key, m]));
    let unavailable = false;
    for (const p of await this.all(principal, 'payment', filters, state)) {
      const month = byKey.get(String(p.fields.payment_date ?? '').slice(0, 7));
      if (!month) continue;
      const amount = corporate(p, 'amount', this.metadata.currencies?.enabled === true);
      if (amount === null) {
        unavailable = true;
        continue;
      }
      if (p.fields.direction === 'Incoming') month.incoming += amount;
      else if (p.fields.direction === 'Outgoing') month.outgoing += amount;
    }
    return unavailable ? null : months.map((m) => ({ ...m, incoming: round2(m.incoming), outgoing: round2(m.outgoing), net: round2(m.incoming - m.outgoing) }));
  }

  /** Net balance per GL account from the lines of posted journal entries. */
  private async trialBalance(principal: Principal, state: { truncated: boolean }): Promise<NonNullable<FinanceSummary['trialBalance']>> {
    const posted = new Set((await this.all(principal, 'journal_entry', { match: 'all', rules: [{ field: 'status', op: 'eq', value: 'Posted' }] }, state)).map((e) => e.id));
    const net = new Map<string, number>();
    for (const line of await this.all(principal, 'journal_line', null, state)) {
      const account = line.fields.gl_account;
      if (typeof account !== 'string' || !posted.has(String(line.fields.journal_entry))) continue;
      net.set(account, (net.get(account) ?? 0) + num(line.fields.debit) - num(line.fields.credit));
    }
    const accounts = await this.all(principal, 'gl_account', null, state);
    const rows: TrialBalanceRow[] = [];
    for (const a of accounts) {
      const balance = round2(net.get(a.id) ?? 0);
      if (!net.has(a.id)) continue;
      rows.push({
        id: a.id,
        number: String(a.fields.account_number ?? ''),
        name: String(a.fields.account_name ?? a.name ?? ''),
        type: String(a.fields.account_type ?? ''),
        debit: balance > 0 ? balance : 0,
        credit: balance < 0 ? -balance : 0,
      });
    }
    rows.sort((x, y) => x.number.localeCompare(y.number, 'en', { numeric: true }) || x.name.localeCompare(y.name));
    return { rows, debit: round2(rows.reduce((s, r) => s + r.debit, 0)), credit: round2(rows.reduce((s, r) => s + r.credit, 0)) };
  }
}
