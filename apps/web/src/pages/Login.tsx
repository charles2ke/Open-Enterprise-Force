import type { LoginResponse, MfaEnrollment, PublicSsoProvider, SsoErrorReason } from '@titoforce/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { ApiError, api, currentOrganization, isNativeApp, normalizeServerUrl, serverUrl, setServerUrl } from '../api.ts';
import { AuthLayout } from '../components/AuthLayout.tsx';
import { AuthenticatorSetup, CodeField, RecoveryCodes } from '../components/mfa.tsx';
import { Avatar, Badge, Button, ErrorBanner, FormField, Spinner } from '../components/ui.tsx';
import { type MessageKey, t, tx } from '../i18n/index.ts';
import { useDebounced, useSession } from '../lib/hooks.ts';
import { type SignInResult, useCompleteSignIn, usePublicConfig } from '../lib/session.ts';

/** Only same-origin, in-app paths are allowed as post-login redirects. */
export function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/login') && !next.startsWith('/signup') ? next : '/';
}

const normalizeSlug = (s: string) => s.trim().toLowerCase();

/** A session from the second sign-in step; it includes recovery codes when the user just set up two-factor authentication. */
type Verified = SignInResult & { recoveryCodes?: string[] };

/** The second-factor steps name the organization (null: the server's default) that the password step signed in to. */
type Step =
  | { name: 'password' }
  | { name: 'code'; challenge: string; org: string | null }
  | { name: 'enroll'; challenge: string; org: string | null }
  | { name: 'recovery'; session: SignInResult; codes: string[] };

const STEP_TEXT: Record<Exclude<Step['name'], 'password'>, { title: MessageKey; intro: MessageKey }> = {
  code: { title: 'login.mfa.code.title', intro: 'login.mfa.code.intro' },
  enroll: { title: 'login.mfa.enroll.title', intro: 'login.mfa.enroll.intro' },
  recovery: { title: 'login.mfa.recovery.title', intro: 'login.mfa.recovery.intro' },
};

const SSO_ERRORS: Record<SsoErrorReason, MessageKey> = {
  expired: 'login.sso.errors.expired',
  denied: 'login.sso.errors.denied',
  failed: 'login.sso.errors.failed',
  disabled: 'login.sso.errors.disabled',
  no_email: 'login.sso.errors.no_email',
  unverified_email: 'login.sso.errors.unverified_email',
  domain_not_allowed: 'login.sso.errors.domain_not_allowed',
  not_provisioned: 'login.sso.errors.not_provisioned',
  inactive: 'login.sso.errors.inactive',
  rate_limited: 'login.sso.errors.rate_limited',
};

const ssoErrorMessage = (reason: string): string => t(Object.hasOwn(SSO_ERRORS, reason) ? SSO_ERRORS[reason as SsoErrorReason] : SSO_ERRORS.failed);

const hasCode = (err: unknown, code: string) => err instanceof ApiError && err.code === code;

/** First step of the mobile app: which titoForce server to use. */
function ConnectServer({ onConnected }: { onConnected: (url: string) => void }) {
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const url = normalizeServerUrl(input);
    if (!url) {
      setError(t('orgs.native.invalid'));
      return;
    }
    setBusy(true);
    setError(null);
    setServerUrl(url);
    try {
      await api.get('/api/config', { org: null });
      onConnected(url);
    } catch {
      setServerUrl(null);
      setError(t('orgs.native.unreachable', { url }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className="text-2xl font-semibold tracking-tight text-slate-900">{t('orgs.native.title')}</h2>
      <p className="mt-1 text-sm text-slate-500">{t('orgs.native.subtitle')}</p>
      <form className="mt-6 space-y-4" onSubmit={(e) => void submit(e)}>
        <FormField label={t('orgs.native.server')} htmlFor="login-server" error={error}>
          <input
            id="login-server"
            type="url"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            className="input"
            placeholder={t('orgs.native.serverPlaceholder')}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </FormField>
        <Button type="submit" variant="primary" className="w-full" loading={busy}>
          {t('orgs.native.connect')}
        </Button>
      </form>
    </>
  );
}

function SignInForm({ next, onRecoveryCodes }: { next: string; onRecoveryCodes: () => void }) {
  const complete = useCompleteSignIn();
  const native = isNativeApp();
  const [params, setParams] = useSearchParams();
  const ssoError = params.get('sso_error');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgInput, setOrgInput] = useState(() => currentOrganization() ?? '');
  const org = useDebounced(normalizeSlug(orgInput), 400);
  const config = usePublicConfig(org || null);
  const cfg = config.data;
  const orgError = config.error instanceof ApiError && config.error.code.startsWith('organization_') ? config.error : null;
  // Once shown (several organizations, or an unknown one was asked for), the field stays while the ID is retyped.
  const [showOrg, setShowOrg] = useState(false);
  useEffect(() => {
    if ((cfg?.multiOrg && !cfg.baseDomain) || orgError) setShowOrg(true);
  }, [cfg?.multiOrg, cfg?.baseDomain, orgError]);
  const typing = normalizeSlug(orgInput) !== org;
  const [step, setStep] = useState<Step>({ name: 'password' });
  /** Why the user is back at the password step, such as an expired second step. */
  const [stepError, setStepError] = useState<unknown>(null);
  /** The single sign-on provider the browser is leaving for. */
  const [redirecting, setRedirecting] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const shownStep = useRef(step.name);

  const login = useMutation({
    mutationFn: ({ org: target, ...creds }: { email: string; password: string; org: string | null }) =>
      api.post<LoginResponse>('/api/auth/login', { ...creds, ...(native ? { issueToken: true } : {}) }, { org: target }),
    onSuccess: (res, { org: target }) => {
      if ('mfaRequired' in res || 'mfaSetupRequired' in res) {
        // Going back starts a new sign-in attempt, which needs the password again.
        setPassword('');
        setStep('mfaRequired' in res ? { name: 'code', challenge: res.challenge, org: target } : { name: 'enroll', challenge: res.challenge, org: target });
      } else complete(res, next);
    },
  });

  useEffect(() => {
    if (shownStep.current === step.name) return;
    shownStep.current = step.name;
    // The code step focuses its input itself.
    if (step.name === 'password') passwordInput.current?.focus();
    else if (step.name !== 'code') heading.current?.focus();
  }, [step.name]);

  useEffect(() => {
    // The back button can restore this page from the browser's cache with a provider button still busy.
    const reset = (e: PageTransitionEvent) => {
      if (e.persisted) setRedirecting(null);
    };
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  const ready = !!cfg && !orgError && !typing;
  // The mobile app signs in with device tokens, which the browser-based single sign-on flow does not issue.
  const providers = ready && !native ? cfg.sso : [];
  const busy = login.isPending || redirecting !== null;

  const signIn = (creds: { email: string; password: string }) => {
    setStepError(null);
    if (ssoError) {
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          p.delete('sso_error');
          return p;
        },
        { replace: true },
      );
    }
    login.mutate({ ...creds, org: normalizeSlug(orgInput) || null });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    signIn({ email, password });
  };

  const startSso = (provider: PublicSsoProvider) => {
    setRedirecting(provider.id);
    const query = new URLSearchParams({ next });
    if (cfg?.multiOrg) query.set('org', cfg.organization.slug);
    // A full page load: the server redirects the browser to the identity provider.
    window.location.assign(`/api/auth/sso/${encodeURIComponent(provider.id)}/start?${query}`);
  };

  const backToSignIn = (err: unknown = null) => {
    setStepError(err);
    setStep({ name: 'password' });
  };

  const verified = ({ recoveryCodes, ...s }: Verified) => {
    if (recoveryCodes?.length) {
      onRecoveryCodes();
      setStep({ name: 'recovery', session: s, codes: recoveryCodes });
    } else complete(s, next);
  };

  if (step.name !== 'password') {
    const text = STEP_TEXT[step.name];
    return (
      <>
        <h2 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-slate-900 focus:outline-none">
          {t(text.title)}
        </h2>
        <p className="mt-1 text-sm text-slate-500">{t(text.intro)}</p>

        {step.name === 'code' && (
          <div className="mt-6 space-y-3">
            <VerifyForm key={step.challenge} challenge={step.challenge} org={step.org} submitLabel={t('login.mfa.verify')} autoFocus onVerified={verified} onExpired={backToSignIn} />
            <Button icon={ArrowLeft} className="w-full" onClick={() => backToSignIn()}>
              {t('login.mfa.back')}
            </Button>
          </div>
        )}

        {step.name === 'enroll' && <EnrollStep key={step.challenge} challenge={step.challenge} org={step.org} onVerified={verified} onExpired={backToSignIn} onBack={() => backToSignIn()} />}

        {step.name === 'recovery' && (
          <div className="mt-6 space-y-6">
            <RecoveryCodes codes={step.codes} account={step.session.user.email} />
            <Button variant="primary" className="w-full" onClick={() => complete(step.session, next)}>
              {t('common.continue')}
            </Button>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <h2 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-slate-900 focus:outline-none">
        {t('login.title')}
      </h2>
      {ready && cfg.multiOrg ? (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
          {t('orgs.signIn.to', { name: cfg.organization.name })}
          {cfg.organization.kind === 'sandbox' && <Badge color="yellow">{t('orgs.sandbox.badge')}</Badge>}
        </p>
      ) : (
        <p className="mt-1 text-sm text-slate-500">{t('login.subtitle')}</p>
      )}
      <form className="mt-6 space-y-4" onSubmit={submit}>
        <ErrorBanner error={login.error ?? stepError ?? (ssoError ? ssoErrorMessage(ssoError) : null)} />
        {config.error && !orgError && <ErrorBanner error={config.error} />}
        {showOrg && (
          <FormField
            label={t('orgs.signIn.organization')}
            htmlFor="login-org"
            help={orgError ? undefined : t('orgs.signIn.organizationHelp')}
            error={orgError && !typing ? (orgError.code === 'organization_not_found' ? t('orgs.signIn.notFound', { slug: org }) : orgError.message) : null}
          >
            <input
              id="login-org"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="organization"
              className="input"
              value={orgInput}
              onChange={(e) => setOrgInput(e.target.value)}
            />
          </FormField>
        )}
        <FormField label={t('common.email')} htmlFor="login-email">
          <input id="login-email" type="email" autoComplete="username" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
        </FormField>
        <FormField label={t('common.password')} htmlFor="login-password">
          <input ref={passwordInput} id="login-password" type="password" autoComplete="current-password" required className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
        </FormField>
        <Button type="submit" variant="primary" className="w-full" loading={login.isPending} disabled={(!!orgError && !typing) || redirecting !== null}>
          {t('login.submit')}
        </Button>
      </form>

      {providers.length > 0 && (
        <div className="mt-6">
          <Divider>{t('login.sso.or')}</Divider>
          <ul className="mt-4 space-y-2">
            {providers.map((p) => (
              <li key={p.id}>
                <Button icon={KeyRound} className="w-full" loading={redirecting === p.id} disabled={busy} onClick={() => startSso(p)}>
                  <span className="min-w-0 truncate">{t('login.sso.signInWith', { name: p.name })}</span>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {cfg?.signup && (
        <p className="mt-4 text-center text-sm text-slate-500">
          {t('orgs.signIn.noAccount')}{' '}
          <Link to="/signup" className="font-medium text-indigo-600 hover:text-indigo-500">
            {t('orgs.signIn.createOrganization')}
          </Link>
        </p>
      )}

      {config.isLoading && (
        <div className="mt-8 flex justify-center">
          <Spinner className="size-4 text-slate-400" />
        </div>
      )}
      {ready && cfg.demo && (
        <div className="mt-8">
          <Divider>{t('login.demo.signInAs')}</Divider>
          <ul className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {cfg.demoLogins.map((d) => (
              <li key={d.email}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setEmail(d.email);
                    setPassword(cfg.demoPassword ?? '');
                    signIn({ email: d.email, password: cfg.demoPassword ?? '' });
                  }}
                  className="flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-left shadow-xs hover:border-indigo-300 hover:bg-indigo-50/40 disabled:opacity-60"
                >
                  <Avatar name={d.name} size="xs" />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-medium text-slate-800">{d.name}</span>
                    <span className="block truncate text-[11px] text-slate-500">{d.title}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-center text-[11px] text-slate-400">
            {tx('login.demo.password', { password: <code className="rounded bg-slate-100 px-1">{cfg.demoPassword}</code> })}
          </p>
        </div>
      )}
    </>
  );
}

function Divider({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-xs text-slate-400">
      <span className="h-px flex-1 bg-slate-200" />
      {children}
      <span className="h-px flex-1 bg-slate-200" />
    </div>
  );
}

/** Checks an authenticator or recovery code for the challenge that the password step returned. */
function VerifyForm({
  challenge,
  org,
  submitLabel,
  autoFocus,
  onVerified,
  onExpired,
}: {
  challenge: string;
  org: string | null;
  submitLabel: string;
  autoFocus?: boolean;
  onVerified: (v: Verified) => void;
  onExpired: (err: unknown) => void;
}) {
  const [code, setCode] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const verify = useMutation({
    mutationFn: (value: string) => api.post<Verified>('/api/auth/mfa/verify', { challenge, code: value, ...(isNativeApp() ? { issueToken: true } : {}) }, { org }),
    onSuccess: (v) => onVerified(v),
    onError: (err) => {
      if (hasCode(err, 'challenge_expired')) onExpired(err);
      else if (hasCode(err, 'invalid_code')) {
        setCode('');
        input.current?.focus();
      }
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    verify.mutate(code.trim());
  };

  return (
    <form className="space-y-4" onSubmit={submit}>
      <ErrorBanner error={verify.error} />
      <CodeField id="login-code" value={code} onChange={setCode} autoFocus={autoFocus} inputRef={input} />
      <Button type="submit" variant="primary" className="w-full" loading={verify.isPending}>
        {submitLabel}
      </Button>
    </form>
  );
}

/** For users whose role requires two-factor authentication but who have not set it up yet. */
function EnrollStep({
  challenge,
  org,
  onVerified,
  onExpired,
  onBack,
}: {
  challenge: string;
  org: string | null;
  onVerified: (v: Verified) => void;
  onExpired: (err: unknown) => void;
  onBack: () => void;
}) {
  // Every request issues a new secret, so ask once per challenge; the code must come from the secret shown.
  const enrollment = useQuery({
    queryKey: ['mfa-enroll', challenge],
    queryFn: () => api.post<MfaEnrollment>('/api/auth/mfa/enroll', { challenge }, { org }),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
  });
  const { error } = enrollment;
  const expired = hasCode(error, 'challenge_expired');
  useEffect(() => {
    if (expired) onExpired(error);
  }, [expired, error, onExpired]);

  return (
    <div className="mt-6 space-y-5">
      {enrollment.isPending && (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      )}
      {!expired && <ErrorBanner error={error} />}
      {enrollment.data && <AuthenticatorSetup enrollment={enrollment.data} />}
      <div className="space-y-3">
        {enrollment.data && <VerifyForm challenge={challenge} org={org} submitLabel={t('login.mfa.verifyAndSignIn')} onVerified={onVerified} onExpired={onExpired} />}
        <Button icon={ArrowLeft} className="w-full" onClick={onBack}>
          {t('login.mfa.back')}
        </Button>
      </div>
    </div>
  );
}

export default function Login() {
  const session = useSession();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const native = isNativeApp();
  const [server, setServer] = useState(serverUrl);
  // The user is signed in while their new recovery codes are on screen; Continue takes them into the app.
  const [showingCodes, setShowingCodes] = useState(false);

  if (session.data && !showingCodes) return <Navigate to={next} replace />;
  if (native && !server) {
    return (
      <AuthLayout>
        <ConnectServer onConnected={setServer} />
      </AuthLayout>
    );
  }
  return (
    <AuthLayout
      footer={
        native && (
          <span className="flex items-center gap-1.5">
            <span className="max-w-56 truncate">{t('orgs.native.connectedTo', { url: server.replace(/^https?:\/\//, '') })}</span>
            <button
              type="button"
              className="font-medium text-indigo-600 hover:text-indigo-500"
              onClick={() => {
                setServerUrl(null);
                setServer('');
              }}
            >
              {t('orgs.native.change')}
            </button>
          </span>
        )
      }
    >
      <SignInForm key={server} next={next} onRecoveryCodes={() => setShowingCodes(true)} />
    </AuthLayout>
  );
}
