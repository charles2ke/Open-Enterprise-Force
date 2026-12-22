import { type QueryClient, useQuery } from '@tanstack/react-query';
import type { CALL_OUTCOMES, ConnectedAccountDTO, ConnectorKind, ConnectorRef, CrmRecord, IntegrationProvider, IntegrationStatus, ObjectDef } from '@titoforce/shared';
import { api } from '../api.ts';
import { intlLocale, t } from '../i18n/index.ts';

export function useIntegrationStatus() {
  return useQuery({ queryKey: ['integrations', 'status'], queryFn: () => api.get<IntegrationStatus>('/api/integrations/status'), staleTime: 60_000 });
}

/** With `poll`, refetches while an account is syncing or waiting for its first sync. */
export function useConnectedAccounts({ poll = false }: { poll?: boolean } = {}) {
  return useQuery({
    queryKey: ['integrations', 'accounts'],
    queryFn: () => api.get<ConnectedAccountDTO[]>('/api/integrations/accounts'),
    refetchInterval: (q) => (poll && q.state.data?.some((a) => a.syncing || (!a.lastSyncAt && !a.lastError)) ? 3000 : false),
  });
}

export function invalidateIntegrations(qc: QueryClient): Promise<void> {
  return qc.invalidateQueries({ queryKey: ['integrations'] });
}

export const providerLabel = (provider: IntegrationProvider): string => t(`integrations.provider.${provider}`);

export const calendarLabel = (provider: IntegrationProvider): string => t(`integrations.calendar.${provider}`);

const OUTCOME_KEY = {
  Connected: 'connected',
  'Left voicemail': 'leftVoicemail',
  'No answer': 'noAnswer',
  Busy: 'busy',
  'Wrong number': 'wrongNumber',
} as const satisfies Record<(typeof CALL_OUTCOMES)[number], string>;

/** Call outcomes are stored in English; this shows one in the UI language (an unknown value as it is). */
export function callOutcomeLabel(outcome: string): string {
  const key = OUTCOME_KEY[outcome as keyof typeof OUTCOME_KEY];
  return key ? t(`integrations.callOutcome.${key}`) : outcome;
}

export function formatBytes(n: number): string {
  const num = (v: number, digits: number) => v.toLocaleString(intlLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
  if (n < 1024) return t('integrations.size.bytes', { n: num(n, 0) });
  if (n < 1024 * 1024) return t('integrations.size.kb', { n: num(Math.round(n / 1024), 0) });
  return t('integrations.size.mb', { n: num(n / (1024 * 1024), n < 10 * 1024 * 1024 ? 1 : 0) });
}

/** 75 → "1:15", 3725 → "1:02:05". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const p = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
}

/** Reads a file as a data: URL, which the server accepts as the file's base64 content. */
export function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(t('integrations.readError', { name: file.name })));
    reader.readAsDataURL(file);
  });
}

/** Non-empty values of the record's fields of one type (e.g. its email addresses), with the field labels. */
export function contactPoints(def: ObjectDef, record: CrmRecord, type: 'email' | 'phone'): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  for (const f of def.fields) {
    const v = record.fields[f.apiName];
    if (f.type === type && typeof v === 'string' && v.trim() && !out.some((o) => o.value === v.trim())) out.push({ label: f.label, value: v.trim() });
  }
  return out;
}

/** Splits a typed list of addresses ("a@x.com, b@y.com; c@z.com"). */
export const splitAddresses = (text: string): string[] =>
  text
    .split(/[,;\s]+/)
    .map((a) => a.trim())
    .filter(Boolean);

/** Enabled connectors (Slack, Microsoft Teams, TitoDocs) everyone may share to; their names only. */
export function useAvailableConnectors() {
  return useQuery({ queryKey: ['connectors', 'available'], queryFn: () => api.get<ConnectorRef[]>('/api/connectors/available'), staleTime: 60_000 });
}

export const connectorKindLabel = (kind: ConnectorKind): string => t(`connectors.kind.${kind}`);

/** Saves a response as a file (for downloads that need the API's authentication, e.g. in the native app). */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
