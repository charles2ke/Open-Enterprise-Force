import { useQuery } from '@tanstack/react-query';
import { AlarmClock, CircleAlert, CircleCheck, HandCoins, Info, Landmark, Receipt, Wallet } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Link } from 'react-router';
import { api } from '../api.ts';
import { Kpi } from '../components/Kpi.tsx';
import { Badge, Card, cx, EmptyState, ErrorBanner, Loading } from '../components/ui.tsx';
import { type MessageKey, t } from '../i18n/index.ts';
import { formatCompact, formatDate, formatNumber, monthLabel, optionLabel } from '../lib/format.ts';
import { useObjectDef } from '../lib/hooks.ts';

type AgingBucket = 'current' | 'days_1_30' | 'days_31_60' | 'days_61_90' | 'days_over_90';

interface OpenBalances {
  open: number;
  overdue: number;
  count: number;
  overdueCount: number;
  aging: Record<AgingBucket, number>;
}

interface FinanceSummary {
  asOf: string;
  receivables: OpenBalances | null;
  payables: OpenBalances | null;
  cashFlow: { key: string; incoming: number; outgoing: number; net: number }[] | null;
  trialBalance: { rows: { id: string; number: string; name: string; type: string; debit: number; credit: number }[]; debit: number; credit: number } | null;
  truncated: boolean;
}

const BUCKETS: { key: AgingBucket; label: MessageKey }[] = [
  { key: 'current', label: 'finance.aging.current' },
  { key: 'days_1_30', label: 'finance.aging.days1to30' },
  { key: 'days_31_60', label: 'finance.aging.days31to60' },
  { key: 'days_61_90', label: 'finance.aging.days61to90' },
  { key: 'days_over_90', label: 'finance.aging.over90' },
];

const money = (n: number) => formatNumber(n, 'currency', 0);
const cents = (n: number) => formatNumber(n, 'currency', 2);
const axis = { tick: { fontSize: 11, fill: '#64748b' }, axisLine: false, tickLine: false } as const;
const tooltip = { contentStyle: { borderRadius: 8, borderColor: '#e2e8f0', fontSize: 12 }, cursor: { fill: 'rgba(99,102,241,0.06)' } } as const;
// Legend items keep the order of the series (Recharts sorts them alphabetically by default).
const legend = { wrapperStyle: { fontSize: 12 }, iconType: 'circle', itemSorter: null, formatter: (value: string) => <span className="text-slate-600">{value}</span> } as const;

const KPI_COLUMNS: Record<number, string> = { 4: '@5xl:grid-cols-4', 5: '@5xl:grid-cols-5' };

function ListLink({ object }: { object: string }) {
  const { def } = useObjectDef(object);
  if (!def) return null;
  return (
    <Link to={`/o/${object}`} className="text-xs font-medium text-indigo-600 hover:underline">
      {def.pluralLabel}
    </Link>
  );
}

export default function Finance() {
  const q = useQuery({ queryKey: ['finance'], queryFn: () => api.get<FinanceSummary>('/api/finance') });
  const { def: glAccount } = useObjectDef('gl_account');
  const data = q.data;
  const ar = data?.receivables ?? null;
  const ap = data?.payables ?? null;
  const cash = data?.cashFlow ?? null;
  const tb = data?.trialBalance ?? null;
  const accountType = glAccount?.fields.find((f) => f.apiName === 'account_type');
  const kpiCount = (ar ? 2 : 0) + (ap ? 2 : 0) + (cash ? 1 : 0);
  // A chart alone in its row takes the full width.
  const chartSpan = (ar || ap) && cash ? '' : '@5xl:col-span-2';

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">{t('finance.title')}</h1>
        {data && <p className="text-sm text-slate-500">{t('finance.subtitle', { date: formatDate(data.asOf) })}</p>}
      </div>

      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorBanner error={q.error} />
      ) : data && !ar && !ap && !cash && !tb ? (
        <Card>
          <EmptyState icon={Landmark} title={t('finance.noAccess.title')}>
            {t('finance.noAccess.body')}
          </EmptyState>
        </Card>
      ) : data ? (
        <>
          {data.truncated && (
            <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              {t('finance.truncated')}
            </p>
          )}
          <div className={cx('grid grid-cols-2 gap-3 @xl:grid-cols-3', KPI_COLUMNS[kpiCount] ?? '@5xl:grid-cols-3')}>
            {ar && (
              <>
                <Kpi label={t('finance.kpis.receivables')} value={money(ar.open)} hint={t('finance.kpis.openInvoices', { count: ar.count })} icon={Receipt} tone="bg-indigo-100 text-indigo-700" />
                <Kpi label={t('finance.kpis.overdueReceivables')} value={money(ar.overdue)} hint={t('finance.kpis.pastDue', { count: ar.overdueCount })} icon={AlarmClock} tone="bg-rose-100 text-rose-700" />
              </>
            )}
            {ap && (
              <>
                <Kpi label={t('finance.kpis.payables')} value={money(ap.open)} hint={t('finance.kpis.openBills', { count: ap.count })} icon={HandCoins} tone="bg-amber-100 text-amber-700" />
                <Kpi label={t('finance.kpis.overduePayables')} value={money(ap.overdue)} hint={t('finance.kpis.pastDue', { count: ap.overdueCount })} icon={AlarmClock} tone="bg-orange-100 text-orange-700" />
              </>
            )}
            {cash && (
              <Kpi
                label={t('finance.kpis.netCashFlow')}
                value={money(cash.reduce((sum, m) => sum + m.net, 0))}
                hint={t('finance.kpis.lastMonths', { count: cash.length })}
                icon={Wallet}
                tone="bg-emerald-100 text-emerald-700"
              />
            )}
          </div>

          <div className="grid gap-5 @5xl:grid-cols-2">
            {(ar || ap) && (
              <Card
                title={t('finance.aging.title')}
                className={chartSpan}
                actions={
                  <>
                    {ar && <ListLink object="invoice" />}
                    {ap && <ListLink object="vendor_bill" />}
                  </>
                }
              >
                <div style={{ height: 280 }} role="img" aria-label={t('finance.aging.chart')}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={BUCKETS.map((b) => ({ label: t(b.label), receivables: ar?.aging[b.key], payables: ap?.aging[b.key] }))} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
                      <CartesianGrid vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="label" {...axis} interval={0} />
                      <YAxis tickFormatter={(v: number) => formatCompact(v, 'currency')} {...axis} width={60} />
                      <Tooltip formatter={(v, name) => [money(Number(v)), String(name)]} {...tooltip} />
                      <Legend {...legend} />
                      {ar && <Bar dataKey="receivables" name={t('finance.aging.receivables')} fill="#6366f1" radius={[3, 3, 0, 0]} maxBarSize={28} />}
                      {ap && <Bar dataKey="payables" name={t('finance.aging.payables')} fill="#f59e0b" radius={[3, 3, 0, 0]} maxBarSize={28} />}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            )}

            {cash && (
              <Card title={t('finance.cashFlow.title')} className={chartSpan} actions={<ListLink object="payment" />}>
                {cash.every((m) => !m.incoming && !m.outgoing) ? (
                  <p className="py-10 text-center text-sm text-slate-400">{t('finance.cashFlow.empty')}</p>
                ) : (
                  <div style={{ height: 280 }} role="img" aria-label={t('finance.cashFlow.chart')}>
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={cash.map((m) => ({ ...m, label: monthLabel(m.key) ?? m.key }))} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
                        <CartesianGrid vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="label" {...axis} interval="preserveStartEnd" />
                        <YAxis tickFormatter={(v: number) => formatCompact(v, 'currency')} {...axis} width={60} />
                        <Tooltip formatter={(v, name) => [money(Number(v)), String(name)]} {...tooltip} />
                        <Legend {...legend} />
                        <Bar dataKey="incoming" name={t('finance.cashFlow.incoming')} fill="#10b981" radius={[3, 3, 0, 0]} maxBarSize={28} />
                        <Bar dataKey="outgoing" name={t('finance.cashFlow.outgoing')} fill="#f43f5e" radius={[3, 3, 0, 0]} maxBarSize={28} />
                        <Line dataKey="net" name={t('finance.cashFlow.net')} stroke="#334155" strokeWidth={2} dot={{ r: 3 }} type="linear" />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            )}
          </div>

          {tb && (
            <Card
              title={t('finance.trialBalance.title')}
              bodyClassName="p-0"
              actions={
                <>
                  {tb.rows.length > 0 &&
                    (Math.abs(tb.debit - tb.credit) < 0.005 ? (
                      <Badge color="green">
                        <CircleCheck className="size-3" aria-hidden />
                        {t('finance.trialBalance.balanced')}
                      </Badge>
                    ) : (
                      <Badge color="red">
                        <CircleAlert className="size-3" aria-hidden />
                        {t('finance.trialBalance.outOfBalance', { amount: cents(Math.abs(tb.debit - tb.credit)) })}
                      </Badge>
                    ))}
                  <ListLink object="journal_entry" />
                </>
              }
            >
              {tb.rows.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-400">{t('finance.trialBalance.empty')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                        <th className="px-4 py-2 font-medium">{t('finance.trialBalance.account')}</th>
                        <th className="px-3 py-2 font-medium">{t('finance.trialBalance.name')}</th>
                        <th className="px-3 py-2 font-medium">{t('finance.trialBalance.type')}</th>
                        <th className="px-3 py-2 text-right font-medium">{t('finance.trialBalance.debit')}</th>
                        <th className="px-4 py-2 text-right font-medium">{t('finance.trialBalance.credit')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {tb.rows.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2 text-slate-500">{r.number}</td>
                          <td className="px-3 py-2">
                            <Link to={`/r/${r.id}`} className="font-medium text-slate-800 hover:text-indigo-600 hover:underline">
                              {r.name}
                            </Link>
                          </td>
                          <td className="px-3 py-2 text-slate-600">{optionLabel(accountType, r.type)}</td>
                          <td className="px-3 py-2 text-right">{r.debit ? cents(r.debit) : ''}</td>
                          <td className="px-4 py-2 text-right">{r.credit ? cents(r.credit) : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-slate-200 bg-slate-50 font-semibold tabular-nums">
                        <td className="px-4 py-2" colSpan={3}>
                          {t('common.total')}
                        </td>
                        <td className="px-3 py-2 text-right">{cents(tb.debit)}</td>
                        <td className="px-4 py-2 text-right">{cents(tb.credit)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </Card>
          )}

          <p className="flex items-start gap-1.5 text-xs text-slate-500">
            <Info className="mt-px size-3.5 shrink-0" aria-hidden />
            <span>{t('finance.footnote')}</span>
          </p>
        </>
      ) : null}
    </div>
  );
}
