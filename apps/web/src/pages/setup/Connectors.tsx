import type { ConnectorDTO, ConnectorInput, ConnectorKind, ConnectorSecrets, ConnectorSettings, ConnectorTestResult, TitoDocsLinkAccess } from '@titoforce/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Cable, FileText, Hash, type LucideIcon, MessagesSquare, Pencil, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useId, useState } from 'react';
import { api, errorMessage } from '../../api.ts';
import { useConfirm, useToast } from '../../components/feedback.tsx';
import { Badge, Button, Card, EmptyState, ErrorBanner, FormField, IconButton, Loading, Modal, PageHeader, Toggle } from '../../components/ui.tsx';
import { t, tx } from '../../i18n/index.ts';
import { formatDateTime, relativeTime } from '../../lib/format.ts';
import { connectorKindLabel } from '../../lib/integrations.ts';

const KEY = ['connectors'];

const KINDS: ConnectorKind[] = ['slack', 'teams', 'tito_docs'];
const ACCESS: TitoDocsLinkAccess[] = ['view', 'comment', 'edit', 'none'];

const MARK: Record<ConnectorKind, { icon: LucideIcon; className: string }> = {
  slack: { icon: Hash, className: 'bg-fuchsia-50 text-fuchsia-700' },
  teams: { icon: MessagesSquare, className: 'bg-indigo-50 text-indigo-600' },
  tito_docs: { icon: FileText, className: 'bg-sky-50 text-sky-600' },
};

function useConnectorList() {
  return useQuery({ queryKey: [...KEY, 'list'], queryFn: () => api.get<ConnectorDTO[]>('/api/connectors') });
}

function ConnectorEditor({ connector, onClose }: { connector: ConnectorDTO | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const formId = useId();
  const id = useId();
  const s = connector?.settings;
  const [kind, setKind] = useState<ConnectorKind>(connector?.kind ?? 'slack');
  const [name, setName] = useState(connector?.name ?? '');
  const [enabled, setEnabled] = useState(connector?.enabled ?? true);
  const [mode, setMode] = useState<'bot' | 'webhook'>(s?.mode ?? 'webhook');
  const [channel, setChannel] = useState(s?.channel ?? '');
  const [baseUrl, setBaseUrl] = useState(s?.baseUrl ?? '');
  const [username, setUsername] = useState(s?.username ?? '');
  const [linkAccess, setLinkAccess] = useState<TitoDocsLinkAccess>(s?.linkAccess ?? 'view');
  const [secret, setSecret] = useState('');
  const editing = !!connector;
  const usesWebhook = kind === 'teams' || (kind === 'slack' && mode === 'webhook');

  const save = useMutation({
    mutationFn: () => {
      let settings: ConnectorSettings = {};
      const secrets: ConnectorSecrets = {};
      if (kind === 'slack') settings = mode === 'bot' ? { mode, channel: channel.trim() } : { mode };
      if (kind === 'tito_docs') settings = { baseUrl: baseUrl.trim(), username: username.trim(), linkAccess };
      if (secret) {
        if (kind === 'tito_docs') secrets.password = secret;
        else if (kind === 'slack' && mode === 'bot') secrets.botToken = secret.trim();
        else secrets.webhookUrl = secret.trim();
      }
      const input: ConnectorInput = { kind, name: name.trim(), enabled, settings, secrets };
      return connector ? api.patch<ConnectorDTO>(`/api/connectors/${connector.id}`, input) : api.post<ConnectorDTO>('/api/connectors', input);
    },
    onSuccess: async (saved) => {
      await qc.invalidateQueries({ queryKey: KEY });
      toast.success(t(connector ? 'connectors.setup.saved' : 'connectors.setup.created', { name: saved.name }));
      onClose();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  // A changed Slack mode needs the other kind of secret.
  const secretRequired = !editing || (kind === 'slack' && mode !== (s?.mode ?? 'webhook'));
  const keep = secretRequired ? undefined : t('connectors.setup.keepSecret');

  return (
    <Modal
      open
      onClose={onClose}
      title={connector ? t('connectors.setup.editTitle', { name: connector.name }) : t('connectors.setup.newTitle')}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} variant="primary" loading={save.isPending}>
            {t(connector ? 'common.save' : 'connectors.setup.create')}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-3" aria-label={t('connectors.setup.form')}>
        <ErrorBanner error={save.error} />
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label={t('connectors.setup.type')} htmlFor={`${id}-kind`} required>
            <select
              id={`${id}-kind`}
              className="input"
              value={kind}
              disabled={editing}
              onChange={(e) => {
                setKind(e.target.value as ConnectorKind);
                setSecret('');
              }}
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {connectorKindLabel(k)}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label={t('common.name')} htmlFor={`${id}-name`} required>
            <input id={`${id}-name`} className="input" required maxLength={80} placeholder={t('connectors.setup.namePlaceholder')} value={name} onChange={(e) => setName(e.target.value)} />
          </FormField>
        </div>
        {kind === 'slack' && (
          <fieldset className="space-y-1">
            <legend className="label">{t('connectors.setup.slackMode')}</legend>
            {(['webhook', 'bot'] as const).map((m) => (
              <label key={m} className="flex items-center gap-2 text-sm text-slate-700">
                <input type="radio" name={`${id}-mode`} className="size-4 border-slate-300 text-indigo-600" checked={mode === m} onChange={() => setMode(m)} />
                {t(m === 'bot' ? 'connectors.setup.slackBot' : 'connectors.setup.slackWebhook')}
              </label>
            ))}
          </fieldset>
        )}
        {usesWebhook && (
          <FormField label={t('connectors.setup.webhookUrl')} htmlFor={`${id}-secret`} required={secretRequired} help={[t(kind === 'teams' ? 'connectors.setup.teamsWebhookHelp' : 'connectors.setup.slackWebhookHelp'), keep].filter(Boolean).join(' ')}>
            <input id={`${id}-secret`} className="input font-mono" type="url" autoComplete="off" required={secretRequired} placeholder={connector?.target ? `https://${connector.target}/…` : 'https://'} value={secret} onChange={(e) => setSecret(e.target.value)} />
          </FormField>
        )}
        {kind === 'slack' && mode === 'bot' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label={t('connectors.setup.botToken')} htmlFor={`${id}-secret`} required={secretRequired} help={[t('connectors.setup.botTokenHelp'), keep].filter(Boolean).join(' ')}>
              <input id={`${id}-secret`} className="input font-mono" type="password" autoComplete="off" required={secretRequired} placeholder="xoxb-…" value={secret} onChange={(e) => setSecret(e.target.value)} />
            </FormField>
            <FormField label={t('connectors.setup.channel')} htmlFor={`${id}-channel`} required help={t('connectors.setup.channelHelp')}>
              <input id={`${id}-channel`} className="input" required maxLength={80} placeholder="#sales" value={channel} onChange={(e) => setChannel(e.target.value)} />
            </FormField>
          </div>
        )}
        {kind === 'tito_docs' && (
          <>
            <FormField label={t('connectors.setup.baseUrl')} htmlFor={`${id}-base`} required help={t('connectors.setup.baseUrlHelp')}>
              <input id={`${id}-base`} className="input" type="url" required placeholder="https://docs.example.com" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label={t('connectors.setup.username')} htmlFor={`${id}-user`} required help={t('connectors.setup.usernameHelp')}>
                <input id={`${id}-user`} className="input" required autoComplete="off" maxLength={120} value={username} onChange={(e) => setUsername(e.target.value)} />
              </FormField>
              <FormField label={t('common.password')} htmlFor={`${id}-secret`} required={secretRequired} help={keep}>
                <input id={`${id}-secret`} className="input" type="password" autoComplete="off" required={secretRequired} value={secret} onChange={(e) => setSecret(e.target.value)} />
              </FormField>
            </div>
            <FormField label={t('connectors.setup.linkAccess')} htmlFor={`${id}-access`} help={t('connectors.setup.linkAccessHelp')}>
              <select id={`${id}-access`} className="input" value={linkAccess} onChange={(e) => setLinkAccess(e.target.value as TitoDocsLinkAccess)}>
                {ACCESS.map((a) => (
                  <option key={a} value={a}>
                    {t(`connectors.setup.access.${a}`)}
                  </option>
                ))}
              </select>
            </FormField>
          </>
        )}
        <Toggle checked={enabled} onChange={setEnabled} label={t('connectors.setup.enabled')} />
      </form>
    </Modal>
  );
}

function ConnectorRow({ connector, onEdit }: { connector: ConnectorDTO; onEdit: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const mark = MARK[connector.kind];
  const remove = useMutation({
    mutationFn: () => api.del(`/api/connectors/${connector.id}`),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: KEY });
      toast.success(t('connectors.setup.deleted', { name: connector.name }));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const test = useMutation({
    mutationFn: () => api.post<ConnectorTestResult>(`/api/connectors/${connector.id}/test`),
    onSuccess: (r) => (r.ok ? toast.success(r.message) : toast.error(r.message)),
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
  const del = async () => {
    const ok = await confirm({ title: t('connectors.setup.deleteTitle', { name: connector.name }), message: t('connectors.setup.deleteMessage'), confirmLabel: t('common.delete'), danger: true });
    if (ok) remove.mutate();
  };
  const where = connector.kind === 'tito_docs' ? connector.settings.baseUrl : connector.settings.mode === 'bot' ? connector.settings.channel : connector.target;
  return (
    <li className="flex flex-wrap items-start gap-3 py-3" aria-label={connector.name}>
      <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${mark.className}`}>
        <mark.icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-sm font-medium text-slate-900">{connector.name}</span>
          {!connector.enabled && <Badge color="gray">{t('connectors.setup.disabled')}</Badge>}
          {connector.lastError && <Badge color="red">{t('connectors.setup.failing')}</Badge>}
        </div>
        <p className="truncate text-xs text-slate-500">
          {connectorKindLabel(connector.kind)}
          {where ? ` · ${where}` : ''} ·{' '}
          {connector.lastUsedAt ? tx('connectors.setup.lastUsed', { time: <span title={formatDateTime(connector.lastUsedAt)}>{relativeTime(connector.lastUsedAt)}</span> }) : t('connectors.setup.neverUsed')}
        </p>
        {connector.lastError && <p className="text-xs break-words text-rose-700">{connector.lastError}</p>}
      </div>
      <div className="flex items-center gap-1">
        <Button size="sm" loading={test.isPending} aria-label={t('connectors.setup.test', { name: connector.name })} onClick={() => test.mutate()}>
          {t('connectors.setup.testShort')}
        </Button>
        <IconButton icon={Pencil} label={t('connectors.setup.edit', { name: connector.name })} onClick={onEdit} />
        <IconButton icon={Trash2} label={t('connectors.setup.delete', { name: connector.name })} disabled={remove.isPending} onClick={() => void del()} />
      </div>
    </li>
  );
}

export default function SetupConnectors() {
  const q = useConnectorList();
  const [editing, setEditing] = useState<ConnectorDTO | 'new' | null>(null);
  return (
    <div className="mx-auto max-w-5xl p-6">
      <PageHeader
        title={t('connectors.setup.title')}
        subtitle={t('connectors.setup.subtitle')}
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>
            {t('connectors.setup.new')}
          </Button>
        }
      />
      <Card>
        <ErrorBanner error={q.error} />
        {q.isLoading ? (
          <Loading />
        ) : !q.data?.length ? (
          <EmptyState icon={Cable} title={t('connectors.setup.empty')}>
            {t('connectors.setup.emptyHelp')}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100" aria-label={t('connectors.setup.list')}>
            {q.data.map((c) => (
              <ConnectorRow key={c.id} connector={c} onEdit={() => setEditing(c)} />
            ))}
          </ul>
        )}
        <p className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">{t('connectors.setup.howItWorks')}</p>
      </Card>
      {editing && <ConnectorEditor connector={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
