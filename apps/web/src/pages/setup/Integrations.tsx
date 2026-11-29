import type { AdminIntegrationStatus, IntegrationProvider } from '@titoforce/shared';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, KeyRound, Mail, Paperclip, Phone, Send } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { api } from '../../api.ts';
import { Badge, Card, CopyField, ErrorBanner, Loading, PageHeader } from '../../components/ui.tsx';
import { intlLocale, t, tx } from '../../i18n/index.ts';
import { formatBytes, providerLabel } from '../../lib/integrations.ts';

function Status({ on, onLabel = t('setupIntegrations.configured'), offLabel = t('setupIntegrations.notConfigured') }: { on: boolean; onLabel?: string; offLabel?: string }) {
  return <Badge color={on ? 'green' : 'gray'}>{on ? onLabel : offLabel}</Badge>;
}

function Env({ names }: { names: string[] }) {
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
      {t('setupIntegrations.setWith')}
      {names.map((n) => (
        <code key={n} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
          {n}
        </code>
      ))}
    </p>
  );
}

function Section({ icon: IconCmp, title, status, children }: { icon: typeof Mail; title: string; status?: ReactNode; children: ReactNode }) {
  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <IconCmp className="size-4 text-slate-400" aria-hidden />
          {title}
        </span>
      }
      actions={status}
    >
      <div className="space-y-3 text-sm text-slate-600">{children}</div>
    </Card>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      {children}
    </div>
  );
}

const ORDER: IntegrationProvider[] = ['google', 'microsoft', 'imap', 'ics'];

export default function SetupIntegrations() {
  const q = useQuery({ queryKey: ['integrations', 'admin'], queryFn: () => api.get<AdminIntegrationStatus>('/api/integrations/admin') });
  const s = q.data;
  return (
    <div className="mx-auto max-w-5xl p-6">
      <PageHeader title={t('setupIntegrations.title')} subtitle={t('setupIntegrations.subtitle')} />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorBanner error={q.error} />
      ) : s ? (
        <div className="space-y-5">
          <p className="text-sm text-slate-600">
            {tx('setupIntegrations.intro', {
              link: (
                <Link to="/settings" className="text-indigo-600 hover:underline">
                  {t('setupIntegrations.settingsLink')}
                </Link>
              ),
            })}
          </p>

          <Section
            icon={KeyRound}
            title={t('setupIntegrations.server.title')}
            status={<Status on={s.secretKey} onLabel={t('setupIntegrations.server.secretKeySet')} offLabel={t('setupIntegrations.server.noSecretKey')} />}
          >
            <Field label={t('setupIntegrations.server.publicAddress')}>
              <CopyField value={s.publicUrl} label={t('setupIntegrations.server.publicAddress')} />
            </Field>
            <p>{t('setupIntegrations.server.publicAddressHelp')}</p>
            {!s.secretKey && <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">{t('setupIntegrations.server.noSecretKeyWarning')}</p>}
            <Env names={['TITO_PUBLIC_URL', 'TITO_SECRET_KEY']} />
          </Section>

          <div className="grid gap-5 @3xl:grid-cols-2">
            <Section icon={Send} title={t('setupIntegrations.relay.title')} status={<Status on={s.smtpRelay.configured} />}>
              <p>
                {s.smtpRelay.configured
                  ? tx('setupIntegrations.relay.on', { from: <span className="font-medium text-slate-900">{s.smtpRelay.from}</span> })
                  : t('setupIntegrations.relay.off')}
              </p>
              <Env names={['TITO_SMTP_URL', 'TITO_EMAIL_FROM']} />
            </Section>

            <Section icon={Paperclip} title={t('setupIntegrations.sync.title')}>
              <p>
                {s.syncIntervalMinutes > 0
                  ? t('setupIntegrations.sync.interval', { count: s.syncIntervalMinutes, size: formatBytes(s.attachmentMaxBytes) })
                  : t('setupIntegrations.sync.manual', { size: formatBytes(s.attachmentMaxBytes) })}
              </p>
              <Env names={['TITO_SYNC_INTERVAL_MINUTES', 'TITO_ATTACHMENT_MAX_MB']} />
            </Section>

            <Section icon={Mail} title={providerLabel('google')} status={<Status on={s.google} />}>
              <p>{t('setupIntegrations.google.help')}</p>
              <CopyField value={s.oauthRedirects.google} label={t('setupIntegrations.google.redirect')} />
              <p className="text-xs text-slate-500">{t('setupIntegrations.google.verification')}</p>
              <Env names={['TITO_GOOGLE_CLIENT_ID', 'TITO_GOOGLE_CLIENT_SECRET']} />
            </Section>

            <Section icon={Mail} title={providerLabel('microsoft')} status={<Status on={s.microsoft} />}>
              <p>{t('setupIntegrations.microsoft.help')}</p>
              <CopyField value={s.oauthRedirects.microsoft} label={t('setupIntegrations.microsoft.redirect')} />
              <p className="text-xs text-slate-500">{t('setupIntegrations.microsoft.permissions')}</p>
              <Env names={['TITO_MICROSOFT_CLIENT_ID', 'TITO_MICROSOFT_CLIENT_SECRET', 'TITO_MICROSOFT_TENANT']} />
            </Section>
          </div>

          <Section icon={Phone} title={t('setupIntegrations.twilio.title')} status={<Status on={s.twilio.configured} />}>
            {s.twilio.configured ? (
              <p>{tx('setupIntegrations.twilio.on', { number: <span className="font-medium text-slate-900">{s.twilio.number}</span> })}</p>
            ) : (
              <p>{t('setupIntegrations.twilio.off')}</p>
            )}
            <Field label={t('setupIntegrations.twilio.webhook')}>
              <CopyField value={s.twilio.inboundWebhook} label={t('setupIntegrations.twilio.webhookLabel')} />
            </Field>
            <p className="text-xs text-slate-500">{t('setupIntegrations.twilio.signature')}</p>
            <Env names={['TITO_TWILIO_ACCOUNT_SID', 'TITO_TWILIO_AUTH_TOKEN', 'TITO_TWILIO_NUMBER', 'TITO_DEFAULT_CALLING_CODE']} />
          </Section>

          <Section icon={CalendarDays} title={t('setupIntegrations.accounts.title')}>
            {s.accounts.length === 0 ? (
              <p>{t('setupIntegrations.accounts.empty')}</p>
            ) : (
              <table className="w-full text-sm" aria-label={t('setupIntegrations.accounts.table')}>
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th className="py-1.5 font-medium">{t('setupIntegrations.accounts.provider')}</th>
                    <th className="py-1.5 text-right font-medium">{t('setupIntegrations.accounts.accounts')}</th>
                    <th className="py-1.5 text-right font-medium">{t('setupIntegrations.accounts.failing')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...s.accounts]
                    .sort((a, b) => ORDER.indexOf(a.provider) - ORDER.indexOf(b.provider))
                    .map((a) => (
                      <tr key={a.provider}>
                        <td className="py-2 text-slate-900">{providerLabel(a.provider)}</td>
                        <td className="py-2 text-right tabular-nums">{a.total.toLocaleString(intlLocale())}</td>
                        <td className="py-2 text-right tabular-nums">{a.failing ? <Badge color="red">{a.failing.toLocaleString(intlLocale())}</Badge> : '0'}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </Section>
        </div>
      ) : null}
    </div>
  );
}
