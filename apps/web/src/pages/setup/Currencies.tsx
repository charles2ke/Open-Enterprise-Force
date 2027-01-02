import { BASE_RATE_DATE, type CurrencyInput, type CurrencyRate, type CurrencyStatus } from '@titoforce/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useId, useMemo, useState } from 'react';
import { api, errorMessage } from '../../api.ts';
import { useConfirm, useToast } from '../../components/feedback.tsx';
import { Button, Card, ErrorBanner, FormField, IconButton, Loading, Modal, PageHeader } from '../../components/ui.tsx';
import { intlLocale, t } from '../../i18n/index.ts';
import { formatDate, formatNumber, todayIso } from '../../lib/format.ts';
import { invalidateMetadata } from '../../lib/hooks.ts';

const KEY = ['currencies'];
const RATE_DIGITS = 6;

function useCurrencyNames(): { code: string; name: string }[] {
  const locale = intlLocale();
  return useMemo(() => {
    const names = new Intl.DisplayNames(locale, { type: 'currency' });
    return Intl.supportedValuesOf('currency').map((code) => ({ code, name: names.of(code) ?? code }));
  }, [locale]);
}

/** Rates and settings change amounts everywhere: records, reports, forecasts and the currency they are shown in. */
function useSaved(): (status: CurrencyStatus) => Promise<void> {
  const qc = useQueryClient();
  return async (status) => {
    qc.setQueryData(KEY, status);
    await Promise.all([qc.invalidateQueries({ queryKey: ['session'] }), invalidateMetadata(qc)]);
    await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== KEY[0] && q.queryKey[0] !== 'session' });
  };
}

function AddCurrency({ status, onClose }: { status: CurrencyStatus; onClose: () => void }) {
  const toast = useToast();
  const saved = useSaved();
  const id = useId();
  const names = useCurrencyNames();
  const [currency, setCurrency] = useState('');
  const [rate, setRate] = useState('');
  const add = useMutation({
    mutationFn: () => api.put<CurrencyStatus>('/api/currencies', { add: [{ currency, rate: Number(rate) }] } satisfies CurrencyInput),
    onSuccess: async (next) => {
      await saved(next);
      toast.success(t('setupCurrencies.added', { currency }));
      onClose();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('setupCurrencies.addTitle')}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={id} variant="primary" loading={add.isPending}>
            {t('setupCurrencies.add')}
          </Button>
        </>
      }
    >
      <form id={id} onSubmit={submit} className="space-y-3">
        <ErrorBanner error={add.error} />
        <FormField label={t('setupCurrencies.currency')} htmlFor={`${id}-currency`} required>
          <select id={`${id}-currency`} className="input" required value={currency} onChange={(e) => setCurrency(e.target.value)}>
            <option value="">{t('setupCurrencies.choose')}</option>
            {names
              .filter((c) => !status.active.includes(c.code))
              .map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} – {c.name}
                </option>
              ))}
          </select>
        </FormField>
        <FormField label={currency ? t('setupCurrencies.rate', { currency, corporate: status.corporate }) : t('setupCurrencies.rateGeneric')} htmlFor={`${id}-rate`} required help={t('setupCurrencies.firstRateHelp')}>
          <input id={`${id}-rate`} className="input" type="number" inputMode="decimal" min={0} step="any" required value={rate} onChange={(e) => setRate(e.target.value)} />
        </FormField>
        <p className="text-xs text-slate-500">{t('setupCurrencies.cannotRemove', { corporate: status.corporate })}</p>
      </form>
    </Modal>
  );
}

function CurrencyRates({ status, currency }: { status: CurrencyStatus; currency: { code: string; name: string } }) {
  const toast = useToast();
  const confirm = useConfirm();
  const saved = useSaved();
  const id = useId();
  const [startDate, setStartDate] = useState(todayIso);
  const [rate, setRate] = useState('');
  const { code } = currency;
  const rates = status.rates.filter((r) => r.currency === code).sort((a, b) => b.startDate.localeCompare(a.startDate));
  const save = useMutation({
    mutationFn: (input: CurrencyRate) => api.put<CurrencyStatus>('/api/currencies/rates', input),
    onSuccess: async (next) => {
      await saved(next);
      setRate('');
      toast.success(t('setupCurrencies.rateSaved'));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (r: CurrencyRate) => api.del<CurrencyStatus>(`/api/currencies/rates/${r.currency}/${r.startDate}`),
    onSuccess: async (next) => {
      await saved(next);
      toast.success(t('setupCurrencies.rateDeleted'));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const del = async (r: CurrencyRate) => {
    const ok = await confirm({ title: t('setupCurrencies.deleteTitle'), message: t('setupCurrencies.deleteMessage', { date: formatDate(r.startDate) }), confirmLabel: t('common.delete'), danger: true });
    if (ok) remove.mutate(r);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ currency: code, startDate, rate: Number(rate) });
  };
  return (
    <section aria-label={code} className="border-t border-slate-100 py-4 first:border-t-0">
      <h3 className="text-sm font-semibold text-slate-900">
        {code} <span className="font-normal text-slate-500">{currency.name}</span>
      </h3>
      <ul className="mt-2 divide-y divide-slate-100 text-sm">
        {rates.map((r) => {
          const date = r.startDate === BASE_RATE_DATE ? null : formatDate(r.startDate);
          return (
            <li key={r.startDate} className="flex min-h-9 items-center gap-3 py-1">
              <span className="w-44 text-slate-600">{date ?? t('setupCurrencies.allEarlier')}</span>
              <span className="flex-1 tabular-nums">
                {t('setupCurrencies.value', { currency: code })} {formatNumber(r.rate, 'number', RATE_DIGITS)} {status.corporate}
              </span>
              {date && <IconButton icon={Trash2} label={t('setupCurrencies.deleteRate', { currency: code, date })} disabled={remove.isPending} onClick={() => void del(r)} />}
            </li>
          );
        })}
      </ul>
      <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-3">
        <FormField label={t('setupCurrencies.startDate')} htmlFor={`${id}-date`}>
          <input id={`${id}-date`} className="input w-44" type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </FormField>
        <FormField label={t('setupCurrencies.rate', { currency: code, corporate: status.corporate })} htmlFor={`${id}-rate`}>
          <input id={`${id}-rate`} className="input w-52" type="number" inputMode="decimal" min={0} step="any" required value={rate} onChange={(e) => setRate(e.target.value)} />
        </FormField>
        <Button type="submit" loading={save.isPending}>
          {t('setupCurrencies.addRate')}
        </Button>
      </form>
    </section>
  );
}

/** Setup → Currencies: the corporate currency, the other currencies documents can be in, and their dated rates. */
export default function Currencies() {
  const toast = useToast();
  const saved = useSaved();
  const id = useId();
  const names = useCurrencyNames();
  const [adding, setAdding] = useState(false);
  const query = useQuery({ queryKey: KEY, queryFn: () => api.get<CurrencyStatus>('/api/currencies') });
  const corporate = useMutation({
    mutationFn: (code: string) => api.put<CurrencyStatus>('/api/currencies', { corporate: code } satisfies CurrencyInput),
    onSuccess: async (next) => {
      await saved(next);
      toast.success(t('setupCurrencies.saved'));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const status = query.data;
  const nameOf = (code: string) => names.find((c) => c.code === code) ?? { code, name: code };
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader
        title={t('setupCurrencies.title')}
        subtitle={t('setupCurrencies.subtitle')}
        actions={
          status && (
            <Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>
              {t('setupCurrencies.add')}
            </Button>
          )
        }
      />
      <ErrorBanner error={query.error} />
      {query.isLoading && <Loading />}
      {status && (
        <>
          <Card>
            <FormField label={t('setupCurrencies.corporate')} htmlFor={`${id}-corporate`} help={t(status.enabled ? 'setupCurrencies.corporateFixed' : 'setupCurrencies.corporateHelp')}>
              <select id={`${id}-corporate`} className="input sm:w-80" value={status.corporate} disabled={status.enabled || corporate.isPending} onChange={(e) => corporate.mutate(e.target.value)}>
                {names.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} – {c.name}
                  </option>
                ))}
              </select>
            </FormField>
            {!status.enabled && <p className="mt-3 text-sm text-slate-600">{t('setupCurrencies.single', { currency: status.corporate })}</p>}
          </Card>
          {status.enabled && (
            <Card title={t('setupCurrencies.rates')}>
              <p className="mb-2 text-sm text-slate-500">{t('setupCurrencies.ratesHelp')}</p>
              {status.active
                .filter((code) => code !== status.corporate)
                .map((code) => (
                  <CurrencyRates key={code} status={status} currency={nameOf(code)} />
                ))}
            </Card>
          )}
          {adding && <AddCurrency status={status} onClose={() => setAdding(false)} />}
        </>
      )}
    </div>
  );
}
