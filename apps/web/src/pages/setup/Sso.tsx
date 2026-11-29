import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type OidcSettings, type RoleDef, type SamlSettings, type SsoProvider, type SsoProviderList, type SsoProviderType, ssoUrls } from '@titoforce/shared';
import { Check, Copy, Info, KeyRound, Pencil, Plus, Trash } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { api, errorMessage } from '../../api.ts';
import { useConfirm, useToast } from '../../components/feedback.tsx';
import { InlineToggle } from '../../components/pickers.tsx';
import { Badge, Button, cx, EmptyState, ErrorBanner, FormField, IconButton, KeyValue, Loading, Modal, PageHeader, Toggle } from '../../components/ui.tsx';
import { type MessageKey, t, tx } from '../../i18n/index.ts';

type TokenAuthMethod = OidcSettings['tokenAuthMethod'];
type UrlRow = { label: string; value: string };

const TYPE_LABELS: Record<SsoProviderType, MessageKey> = { oidc: 'setupSso.types.oidc.label', saml: 'setupSso.types.saml.label' };
const TYPES: { id: SsoProviderType; text: MessageKey }[] = [
  { id: 'oidc', text: 'setupSso.types.oidc.help' },
  { id: 'saml', text: 'setupSso.types.saml.help' },
];
const TOKEN_AUTH: { id: TokenAuthMethod; label: MessageKey }[] = [
  { id: 'client_secret_basic', label: 'setupSso.tokenAuthMethods.basic' },
  { id: 'client_secret_post', label: 'setupSso.tokenAuthMethods.post' },
];
const DEFAULT_SCOPES = 'openid email profile';
const ID_PATTERN = /^[a-z][a-z0-9-]{1,39}$/;

function useProviders() {
  return useQuery({ queryKey: ['sso-providers'], queryFn: () => api.get<SsoProviderList>('/api/sso-providers') });
}

function useRoles() {
  return useQuery({ queryKey: ['roles'], queryFn: () => api.get<RoleDef[]>('/api/roles') });
}

// The sign-in page lists the enabled providers.
const refresh = (qc: QueryClient) => Promise.all([qc.invalidateQueries({ queryKey: ['sso-providers'] }), qc.invalidateQueries({ queryKey: ['public-config'] })]);

/** Suggests an ID from the provider name: "Microsoft Entra ID" → "microsoft-entra-id". */
function idFrom(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^[^a-z]+/, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}

const parseDomains = (text: string) => [...new Set(text.split(/[\s,;]+/).filter(Boolean))];

/** Saves a provider as it is; the stored client secret is kept because it isn't sent. */
function inputOf(p: SsoProvider) {
  return {
    id: p.id,
    type: p.type,
    name: p.name,
    enabled: p.enabled,
    ...(p.type === 'oidc' ? { oidc: p.config } : { saml: p.config }),
    jit: p.jit,
    // Like the form: the default role only matters when users are created on first sign-in.
    defaultRole: p.jit ? p.defaultRole : null,
    allowedDomains: p.allowedDomains,
  };
}

function urlRows(type: SsoProviderType, urls: SsoProvider['urls']): UrlRow[] {
  if (type === 'oidc') return [{ label: t('setupSso.urls.redirect'), value: urls.redirect ?? '' }];
  return [
    { label: t('setupSso.urls.acs'), value: urls.acs ?? '' },
    { label: t('setupSso.urls.entityId'), value: urls.entityId ?? '' },
    { label: t('setupSso.urls.metadata'), value: urls.metadata ?? '' },
  ];
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // The clipboard API needs a secure context and permission; fall back to a selected text area.
    const previous = document.activeElement as HTMLElement | null;
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    previous?.focus();
    if (!ok) throw new Error('Copy failed');
  }
}

function CopyButton({ label, value, disabled }: { label: string; value: string; disabled?: boolean }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <IconButton
      icon={copied ? Check : Copy}
      label={t('setupSso.copy.label', { label })}
      disabled={disabled}
      className="shrink-0 disabled:cursor-not-allowed disabled:opacity-40"
      onClick={async () => {
        try {
          await copyText(value);
          setCopied(true);
          toast.success(t('setupSso.copy.copied', { label }));
        } catch {
          toast.error(t('setupSso.copy.failed'));
        }
      }}
    />
  );
}

function UrlList({ rows, disabled }: { rows: UrlRow[]; disabled?: boolean }) {
  return (
    <dl className="space-y-2.5">
      {rows.map((r) => (
        <div key={r.label}>
          <dt className="text-xs font-medium text-slate-500">{r.label}</dt>
          <dd className="mt-0.5 flex items-center gap-1">
            <code className="min-w-0 flex-1 rounded-md bg-slate-50 px-2 py-1.5 font-mono text-xs break-all text-slate-800 ring-1 ring-slate-200 ring-inset">{r.value}</code>
            <CopyButton label={r.label} value={r.value} disabled={disabled} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ProviderForm({ provider, baseUrl, roles, takenIds, onClose }: { provider: SsoProvider | null; baseUrl: string; roles: RoleDef[]; takenIds: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const isNew = !provider;
  const formId = useId();
  const ids = {
    type: useId(),
    name: useId(),
    id: useId(),
    issuer: useId(),
    clientId: useId(),
    secret: useId(),
    scopes: useId(),
    tokenAuth: useId(),
    entryPoint: useId(),
    idpIssuer: useId(),
    cert: useId(),
    spEntityId: useId(),
    emailAttr: useId(),
    nameAttr: useId(),
    role: useId(),
    domains: useId(),
  };
  const oidc = provider?.type === 'oidc' ? (provider.config as OidcSettings) : null;
  const saml = provider?.type === 'saml' ? (provider.config as SamlSettings) : null;
  const [type, setType] = useState<SsoProviderType>(provider?.type ?? 'oidc');
  const [name, setName] = useState(provider?.name ?? '');
  // Until the ID is typed in, it follows the name.
  const [typedId, setTypedId] = useState<string | null>(provider?.id ?? null);
  const [enabled, setEnabled] = useState(provider?.enabled ?? true);
  const [issuer, setIssuer] = useState(oidc?.issuer ?? '');
  const [clientId, setClientId] = useState(oidc?.clientId ?? '');
  const [clientSecret, setClientSecret] = useState('');
  const [removeSecret, setRemoveSecret] = useState(false);
  const [scopes, setScopes] = useState(oidc?.scopes ?? DEFAULT_SCOPES);
  const [tokenAuthMethod, setTokenAuthMethod] = useState<TokenAuthMethod>(oidc?.tokenAuthMethod ?? 'client_secret_basic');
  const [entryPoint, setEntryPoint] = useState(saml?.entryPoint ?? '');
  const [idpIssuer, setIdpIssuer] = useState(saml?.idpIssuer ?? '');
  const [idpCert, setIdpCert] = useState(saml?.idpCert ?? '');
  const [spEntityId, setSpEntityId] = useState(saml?.spEntityId ?? '');
  const [emailAttribute, setEmailAttribute] = useState(saml?.emailAttribute ?? '');
  const [nameAttribute, setNameAttribute] = useState(saml?.nameAttribute ?? '');
  const [jit, setJit] = useState(provider?.jit ?? false);
  const [defaultRole, setDefaultRole] = useState(provider?.defaultRole ?? '');
  const [domains, setDomains] = useState((provider?.allowedDomains ?? []).join('\n'));
  const errorRef = useRef<HTMLDivElement>(null);

  const id = typedId ?? idFrom(name);
  const idValid = ID_PATTERN.test(id);
  const idError = !isNew || !id ? null : !idValid ? t('setupSso.form.idInvalid') : takenIds.includes(id) ? t('setupSso.form.idTaken') : null;
  const hasStoredSecret = !!provider?.hasSecret;
  // New users must not get Setup access through single sign-on.
  const roleChoices = roles.filter((r) => !r.permissions.setup);
  const roleOk = roleChoices.some((r) => r.id === defaultRole);
  const urls = ssoUrls(baseUrl, id || '<id>', type, type === 'saml' ? spEntityId.trim() || null : null);

  const problem = !name.trim()
    ? t('setupSso.form.problems.name')
    : !id
      ? t('setupSso.form.problems.id')
      : idError
        ? t('setupSso.form.problems.fixId')
        : type === 'oidc' && !issuer.trim()
          ? t('setupSso.form.problems.issuer')
          : type === 'oidc' && !clientId.trim()
            ? t('setupSso.form.problems.clientId')
            : type === 'saml' && !entryPoint.trim()
              ? t('setupSso.form.problems.entryPoint')
              : type === 'saml' && !idpCert.trim()
                ? t('setupSso.form.problems.cert')
                : jit && !roleOk
                  ? t('setupSso.form.problems.defaultRole')
                  : null;

  const save = useMutation({
    mutationFn: () => {
      // Omitting the client secret keeps the stored one; '' removes it.
      const secret = type !== 'oidc' ? undefined : removeSecret ? '' : clientSecret.trim() || undefined;
      const body = {
        id,
        type,
        name: name.trim(),
        enabled,
        ...(type === 'oidc'
          ? { oidc: { issuer: issuer.trim(), clientId: clientId.trim(), scopes: scopes.trim() || DEFAULT_SCOPES, tokenAuthMethod } }
          : {
              saml: {
                entryPoint: entryPoint.trim(),
                idpIssuer: idpIssuer.trim() || null,
                idpCert: idpCert.trim(),
                spEntityId: spEntityId.trim() || null,
                emailAttribute: emailAttribute.trim() || null,
                nameAttribute: nameAttribute.trim() || null,
              },
            }),
        ...(secret === undefined ? {} : { clientSecret: secret }),
        jit,
        defaultRole: jit ? defaultRole : null,
        allowedDomains: parseDomains(domains),
      };
      return provider ? api.put<SsoProvider>(`/api/sso-providers/${provider.id}`, body) : api.post<SsoProvider>('/api/sso-providers', body);
    },
    onSuccess: async (saved) => {
      toast.success(isNew ? t('setupSso.toasts.added', { name: saved.name }) : t('setupSso.toasts.saved', { name: saved.name }));
      onClose();
      await refresh(qc);
    },
  });

  // Server errors name the field ("oidc.issuer: …"); bring the message into view in the long form.
  useEffect(() => {
    if (save.error) errorRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [save.error]);

  return (
    <Modal
      open
      onClose={onClose}
      title={provider ? t('setupSso.edit', { name: provider.name }) : t('setupSso.form.newTitle')}
      size="lg"
      footer={
        <>
          {problem && <span className="mr-auto text-xs text-slate-500">{problem}</span>}
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" type="submit" form={formId} disabled={!!problem} loading={save.isPending}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (!problem) save.mutate();
        }}
      >
        <div ref={errorRef}>
          <ErrorBanner error={save.error} />
        </div>
        {isNew ? (
          <fieldset>
            <legend className="label">{t('common.type')}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {TYPES.map((option) => (
                <label
                  key={option.id}
                  className={cx('flex cursor-pointer items-start gap-2.5 rounded-lg border p-3', type === option.id ? 'border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-500' : 'border-slate-200 hover:bg-slate-50')}
                >
                  <input
                    type="radio"
                    name={ids.type}
                    className="mt-0.5 size-4 accent-indigo-600"
                    checked={type === option.id}
                    aria-labelledby={`${ids.type}-${option.id}`}
                    aria-describedby={`${ids.type}-${option.id}-text`}
                    onChange={() => setType(option.id)}
                  />
                  <span>
                    <span id={`${ids.type}-${option.id}`} className="block text-sm font-medium text-slate-800">
                      {t(TYPE_LABELS[option.id])}
                    </span>
                    <span id={`${ids.type}-${option.id}-text`} className="block text-xs text-slate-500">
                      {t(option.text)}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <Badge color={type === 'oidc' ? 'blue' : 'purple'}>{t(TYPE_LABELS[type])}</Badge>
            {t('setupSso.form.typeLocked')}
          </p>
        )}

        <section className="grid gap-4 sm:grid-cols-2">
          <FormField label={t('common.name')} required htmlFor={ids.name} help={t('setupSso.form.nameHelp', { name: name.trim() || '…' })}>
            <input id={ids.name} className="input" value={name} maxLength={80} placeholder="Okta" onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label={t('setupSso.fields.id')} htmlFor={ids.id} error={idError} help={isNew ? t('setupSso.form.idHelp') : t('setupSso.form.idLocked')}>
            <input
              id={ids.id}
              className="input font-mono"
              value={id}
              disabled={!isNew}
              maxLength={40}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={!!idError}
              onChange={(e) => setTypedId(e.target.value.toLowerCase().replace(/\s+/g, '-'))}
            />
          </FormField>
          <div className="sm:col-span-2">
            <Toggle checked={enabled} onChange={setEnabled} label={t('common.enabled')} />
            <p className="mt-1 text-xs text-slate-500">{t('setupSso.form.enabledHelp')}</p>
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">{t('setupSso.form.addresses.title')}</h3>
            <p className="text-xs text-slate-500">{type === 'oidc' ? t('setupSso.form.addresses.oidc') : t('setupSso.form.addresses.saml')}</p>
          </div>
          <UrlList rows={urlRows(type, urls)} disabled={!idValid} />
        </section>

        {type === 'oidc' ? (
          <section className="space-y-4 rounded-xl border border-slate-200 p-4">
            <h3 className="text-sm font-semibold text-slate-800">{t('setupSso.form.oidc.title')}</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t('setupSso.fields.issuer')} required htmlFor={ids.issuer} help={t('setupSso.form.oidc.issuerHelp')} className="sm:col-span-2">
                <input id={ids.issuer} className="input" inputMode="url" spellCheck={false} placeholder="https://example.okta.com" value={issuer} onChange={(e) => setIssuer(e.target.value)} />
              </FormField>
              <FormField label={t('setupSso.fields.clientId')} required htmlFor={ids.clientId}>
                <input id={ids.clientId} className="input" spellCheck={false} autoComplete="off" value={clientId} onChange={(e) => setClientId(e.target.value)} />
              </FormField>
              <FormField
                label={t('setupSso.fields.clientSecret')}
                htmlFor={ids.secret}
                help={hasStoredSecret ? t('setupSso.form.oidc.secretHelp') : t('setupSso.form.oidc.secretHelpPublic')}
              >
                <input
                  id={ids.secret}
                  type="password"
                  autoComplete="off"
                  className="input"
                  value={clientSecret}
                  disabled={removeSecret}
                  placeholder={hasStoredSecret ? t('setupSso.form.oidc.secretStored') : undefined}
                  onChange={(e) => setClientSecret(e.target.value)}
                />
              </FormField>
              {hasStoredSecret && (
                <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
                  <input
                    type="checkbox"
                    className="size-4 accent-indigo-600"
                    checked={removeSecret}
                    onChange={(e) => {
                      setRemoveSecret(e.target.checked);
                      if (e.target.checked) setClientSecret('');
                    }}
                  />
                  {t('setupSso.form.oidc.removeSecret')}
                </label>
              )}
              <FormField label={t('setupSso.fields.scopes')} htmlFor={ids.scopes} help={t('setupSso.form.oidc.scopesHelp')}>
                <input id={ids.scopes} className="input" spellCheck={false} value={scopes} placeholder={DEFAULT_SCOPES} onChange={(e) => setScopes(e.target.value)} />
              </FormField>
              <FormField label={t('setupSso.fields.tokenAuth')} htmlFor={ids.tokenAuth} help={t('setupSso.form.oidc.tokenAuthHelp')}>
                <select id={ids.tokenAuth} className="input" value={tokenAuthMethod} onChange={(e) => setTokenAuthMethod(e.target.value as TokenAuthMethod)}>
                  {TOKEN_AUTH.map((m) => (
                    <option key={m.id} value={m.id}>
                      {t(m.label)}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
          </section>
        ) : (
          <section className="space-y-4 rounded-xl border border-slate-200 p-4">
            <h3 className="text-sm font-semibold text-slate-800">{t('setupSso.form.saml.title')}</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t('setupSso.fields.entryPoint')} required htmlFor={ids.entryPoint} help={t('setupSso.form.saml.entryPointHelp')} className="sm:col-span-2">
                <input id={ids.entryPoint} className="input" inputMode="url" spellCheck={false} placeholder="https://idp.example.com/saml/sso" value={entryPoint} onChange={(e) => setEntryPoint(e.target.value)} />
              </FormField>
              <FormField label={t('setupSso.fields.idpIssuer')} htmlFor={ids.idpIssuer} help={t('setupSso.form.saml.idpIssuerHelp')} className="sm:col-span-2">
                <input id={ids.idpIssuer} className="input" spellCheck={false} value={idpIssuer} onChange={(e) => setIdpIssuer(e.target.value)} />
              </FormField>
              <FormField label={t('setupSso.fields.cert')} required htmlFor={ids.cert} help={t('setupSso.form.saml.certHelp')} className="sm:col-span-2">
                <textarea
                  id={ids.cert}
                  className="input font-mono text-xs"
                  rows={6}
                  spellCheck={false}
                  placeholder={'-----BEGIN CERTIFICATE-----\n…\n-----END CERTIFICATE-----'}
                  value={idpCert}
                  onChange={(e) => setIdpCert(e.target.value)}
                />
              </FormField>
              <FormField label={t('setupSso.fields.spEntityId')} htmlFor={ids.spEntityId} help={t('setupSso.form.saml.spEntityIdHelp')} className="sm:col-span-2">
                <input
                  id={ids.spEntityId}
                  className="input"
                  spellCheck={false}
                  placeholder={ssoUrls(baseUrl, id || '<id>', 'saml').metadata}
                  value={spEntityId}
                  onChange={(e) => setSpEntityId(e.target.value)}
                />
              </FormField>
              <FormField label={t('setupSso.fields.emailAttribute')} htmlFor={ids.emailAttr} help={t('setupSso.form.saml.emailAttributeHelp')}>
                <input id={ids.emailAttr} className="input" spellCheck={false} value={emailAttribute} onChange={(e) => setEmailAttribute(e.target.value)} />
              </FormField>
              <FormField label={t('setupSso.fields.nameAttribute')} htmlFor={ids.nameAttr} help={t('setupSso.form.saml.nameAttributeHelp')}>
                <input id={ids.nameAttr} className="input" spellCheck={false} value={nameAttribute} onChange={(e) => setNameAttribute(e.target.value)} />
              </FormField>
            </div>
          </section>
        )}

        <section className="space-y-4 rounded-xl border border-slate-200 p-4">
          <h3 className="text-sm font-semibold text-slate-800">{t('setupSso.form.access.title')}</h3>
          <div>
            <Toggle checked={jit} onChange={setJit} label={t('setupSso.form.access.jit')} />
            <p className="mt-1 text-xs text-slate-500">{jit ? t('setupSso.form.access.jitOn') : t('setupSso.form.access.jitOff')}</p>
          </div>
          {jit && (
            <FormField label={t('setupSso.fields.defaultRole')} required htmlFor={ids.role} help={t('setupSso.form.access.defaultRoleHelp')} className="sm:w-80">
              <select id={ids.role} className="input" value={roleOk ? defaultRole : ''} onChange={(e) => setDefaultRole(e.target.value)}>
                {!roleOk && <option value="">{t('setupSso.form.access.chooseRole')}</option>}
                {roleChoices.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </FormField>
          )}
          <FormField label={t('setupSso.fields.allowedDomains')} htmlFor={ids.domains} help={t('setupSso.form.access.allowedDomainsHelp')}>
            <textarea id={ids.domains} className="input font-mono" rows={3} spellCheck={false} placeholder="example.com" value={domains} onChange={(e) => setDomains(e.target.value)} />
          </FormField>
        </section>
      </form>
    </Modal>
  );
}

function ProviderCard({
  provider: p,
  roleName,
  busy,
  onToggle,
  onEdit,
  onDelete,
}: {
  provider: SsoProvider;
  roleName: (id: string | null) => string;
  busy: boolean;
  onToggle: (enabled: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const headingId = useId();
  const oidc = p.type === 'oidc' ? (p.config as OidcSettings) : null;
  const saml = p.type === 'saml' ? (p.config as SamlSettings) : null;
  return (
    <section aria-labelledby={headingId} className="card overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 id={headingId} className="text-sm font-semibold text-slate-900">
            {p.name}
          </h2>
          <Badge color={p.type === 'oidc' ? 'blue' : 'purple'}>{t(TYPE_LABELS[p.type])}</Badge>
          {!p.enabled && <Badge color="gray">{t('common.disabled')}</Badge>}
        </div>
        <div className="flex items-center gap-1">
          <InlineToggle checked={p.enabled} label={t('setupSso.card.enabledLabel', { name: p.name })} disabled={busy} onChange={onToggle} />
          <IconButton icon={Pencil} label={t('setupSso.edit', { name: p.name })} onClick={onEdit} />
          <IconButton icon={Trash} label={t('setupSso.delete', { name: p.name })} className="hover:text-rose-600" disabled={busy} onClick={onDelete} />
        </div>
      </header>
      <div className="grid gap-6 p-4 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">{t('setupSso.card.register')}</h3>
          <UrlList rows={urlRows(p.type, p.urls)} />
        </div>
        <dl className="grid content-start gap-3 sm:grid-cols-2">
          <KeyValue label={t('setupSso.fields.id')}>
            <code className="font-mono text-xs">{p.id}</code>
          </KeyValue>
          {oidc && (
            <>
              <KeyValue label={t('setupSso.fields.issuer')}>
                <span className="break-all">{oidc.issuer}</span>
              </KeyValue>
              <KeyValue label={t('setupSso.fields.clientId')}>
                <span className="break-all">{oidc.clientId}</span>
              </KeyValue>
              <KeyValue label={t('setupSso.fields.clientSecret')}>{p.hasSecret ? t('setupSso.card.secretStored') : t('setupSso.card.secretNone')}</KeyValue>
            </>
          )}
          {saml && (
            <>
              <KeyValue label={t('setupSso.fields.entryPoint')}>
                <span className="break-all">{saml.entryPoint}</span>
              </KeyValue>
              <KeyValue label={t('setupSso.fields.idpIssuer')}>
                <span className="break-all">{saml.idpIssuer ?? t('setupSso.card.issuerNotChecked')}</span>
              </KeyValue>
            </>
          )}
          <KeyValue label={t('setupSso.card.newUsers')}>{p.jit ? t('setupSso.card.createsUsers', { role: roleName(p.defaultRole) }) : t('setupSso.card.existingOnly')}</KeyValue>
          <KeyValue label={t('setupSso.fields.allowedDomains')}>{p.allowedDomains.length ? p.allowedDomains.join(', ') : t('setupSso.card.anyDomain')}</KeyValue>
        </dl>
      </div>
    </section>
  );
}

export default function Sso() {
  const list = useProviders();
  const roles = useRoles();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<SsoProvider | 'new' | null>(null);
  const providers = list.data?.providers ?? [];
  const ready = !!list.data && !!roles.data;
  const roleName = (id: string | null) => roles.data?.find((r) => r.id === id)?.name ?? id ?? t('setupSso.card.noRole');

  const toggle = useMutation({
    mutationFn: ({ p, enabled }: { p: SsoProvider; enabled: boolean }) => api.put<SsoProvider>(`/api/sso-providers/${p.id}`, { ...inputOf(p), enabled }),
    onMutate: ({ p, enabled }) => {
      qc.setQueryData<SsoProviderList>(['sso-providers'], (old) => old && { ...old, providers: old.providers.map((x) => (x.id === p.id ? { ...x, enabled } : x)) });
    },
    onSuccess: (_r, { p, enabled }) => toast.success(t(enabled ? 'setupSso.toasts.enabled' : 'setupSso.toasts.disabled', { name: p.name })),
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => refresh(qc),
  });
  const remove = useMutation({
    mutationFn: (p: SsoProvider) => api.del(`/api/sso-providers/${p.id}`),
    onSuccess: async (_r, p) => {
      toast.success(t('setupSso.toasts.deleted', { name: p.name }));
      await refresh(qc);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const newButton = (label: string) => (
    <Button variant="primary" icon={Plus} disabled={!ready} onClick={() => setEditing('new')}>
      {label}
    </Button>
  );

  return (
    <div className="mx-auto max-w-5xl p-6">
      <PageHeader title={t('setupSso.title')} subtitle={<p className="max-w-3xl">{t('setupSso.subtitle')}</p>} actions={newButton(t('setupSso.newProvider'))} />
      <ErrorBanner error={roles.error} className="mb-4" />
      {list.isLoading ? (
        <div className="card">
          <Loading />
        </div>
      ) : !list.data ? (
        <ErrorBanner error={list.error} />
      ) : (
        <>
          <p className="mb-4 flex items-start gap-1.5 text-xs text-slate-500">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>{tx('setupSso.baseUrlHint', { baseUrl: <code className="font-mono text-slate-700">{list.data.baseUrl}</code> })}</span>
          </p>
          {providers.length === 0 ? (
            <div className="card">
              <EmptyState icon={KeyRound} title={t('setupSso.empty.title')} action={newButton(t('setupSso.empty.action'))}>
                {t('setupSso.empty.text')}
              </EmptyState>
            </div>
          ) : (
            <div className="space-y-4">
              {providers.map((p) => (
                <ProviderCard
                  key={p.id}
                  provider={p}
                  roleName={roleName}
                  busy={toggle.isPending || remove.isPending}
                  onToggle={(enabled) => toggle.mutate({ p, enabled })}
                  onEdit={() => setEditing(p)}
                  onDelete={async () => {
                    const ok = await confirm({
                      title: t('setupSso.deleteDialog.title', { name: p.name }),
                      message: t('setupSso.deleteDialog.message', { name: p.name }),
                      confirmLabel: t('setupSso.deleteDialog.confirm'),
                      danger: true,
                    });
                    if (ok) remove.mutate(p);
                  }}
                />
              ))}
            </div>
          )}
        </>
      )}
      {editing && list.data && roles.data && (
        <ProviderForm
          key={editing === 'new' ? '__new' : editing.id}
          provider={editing === 'new' ? null : editing}
          baseUrl={list.data.baseUrl}
          roles={roles.data}
          takenIds={providers.map((p) => p.id)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
