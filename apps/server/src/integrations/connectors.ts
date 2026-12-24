import type {
  ConnectorDTO,
  ConnectorInput,
  ConnectorKind,
  ConnectorRef,
  ConnectorSecrets,
  ConnectorSettings,
  ConnectorTestResult,
  CreateDocumentResult,
  CrmRecord,
  FieldDef,
  ShareRecordRequest,
  TitoDocsLinkAccess,
} from '@titoforce/shared';
import type { IntegrationsConfig } from '../config.ts';
import { type Db, parseJson } from '../db/database.ts';
import type { MetadataService } from '../platform/metadata.ts';
import { assertCanCreate, fieldAccessOf, type Principal } from '../platform/principal.ts';
import type { RecordService } from '../platform/records.ts';
import { AppError, badRequest, forbidden, newId, notFound, nowIso, RateLimiter, truncate } from '../util.ts';
import type { SecretBox } from './crypto.ts';
import { fetchPublic, resolveHost } from './net.ts';
import { errorMessage, providerFetch, providerJson, ProviderError } from './oauth.ts';

export const CONNECTOR_KINDS: readonly ConnectorKind[] = ['slack', 'teams', 'tito_docs'];
const LINK_ACCESS: readonly TitoDocsLinkAccess[] = ['none', 'view', 'comment', 'edit'];
const MESSAGE_KINDS = new Set<ConnectorKind>(['slack', 'teams']);
const SLACK_API = 'https://slack.com/api';
const SLACK_WEBHOOK_HOSTS = new Set(['hooks.slack.com', 'hooks.slack-gov.com']);
/** Teams incoming webhooks (Office 365 connectors) and Workflows (Power Automate) webhook triggers. */
const TEAMS_WEBHOOK_HOSTS = [/(^|\.)webhook\.office\.com$/, /\.logic\.azure\.com$/, /\.powerplatform\.com$/, /\.powerautomate\.com$/];
/** TitoDocs sessions last 30 days; logging in again a day early keeps clear of the expiry. */
const DOCS_SESSION_MS = 29 * 24 * 60 * 60 * 1000;
const MAX_FACTS = 8;

/** A message for a Slack channel or a Teams chat: a linked title, text and a few name/value facts. */
export interface ChatMessage {
  title: string;
  text?: string | null;
  url?: string | null;
  facts?: { name: string; value: string }[];
}

interface Row {
  id: string;
  kind: ConnectorKind;
  name: string;
  enabled: number;
  settings: unknown;
  secret: string | null;
  last_used_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

interface Connector {
  id: string;
  kind: ConnectorKind;
  name: string;
  enabled: boolean;
  settings: ConnectorSettings;
  sealed: string | null;
  lastUsedAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConnectorDeps {
  db: Db;
  cfg: IntegrationsConfig;
  secrets: SecretBox;
  metadata: MetadataService;
  records: RecordService;
  fetchImpl: typeof fetch;
}

const toConnector = (r: Row): Connector => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  enabled: !!Number(r.enabled),
  settings: parseJson<ConnectorSettings>(r.settings, {}),
  sealed: r.secret,
  lastUsedAt: r.last_used_at,
  lastError: r.last_error,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

function httpsUrl(raw: string, label: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw badRequest(`${label} is not a valid URL`);
  }
  if (url.protocol !== 'https:') throw badRequest(`${label} must start with https://`);
  if (url.username || url.password) throw badRequest(`${label} must not contain a user name or password`);
  return url;
}

/** Slack mrkdwn: &, < and > are control characters. */
const slackEscape = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function slackPayload(m: ChatMessage): Record<string, unknown> {
  const title = slackEscape(truncate(m.title, 200));
  const heading = m.url ? `*<${m.url}|${title}>*` : `*${title}*`;
  const blocks: unknown[] = [{ type: 'section', text: { type: 'mrkdwn', text: heading } }];
  if (m.text?.trim()) blocks.push({ type: 'section', text: { type: 'mrkdwn', text: slackEscape(truncate(m.text.trim(), 2900)) } });
  const facts = (m.facts ?? []).slice(0, MAX_FACTS);
  if (facts.length) {
    blocks.push({ type: 'section', fields: facts.map((f) => ({ type: 'mrkdwn', text: `*${slackEscape(truncate(f.name, 100))}*\n${slackEscape(truncate(f.value, 500))}` })) });
  }
  return { text: slackEscape(truncate(m.text?.trim() ? `${m.title}: ${m.text.trim()}` : m.title, 3000)), blocks, unfurl_links: false, unfurl_media: false };
}

/** A Teams message with an Adaptive Card (accepted by incoming webhooks and by Workflows' "When a Teams webhook request is received"). */
export function teamsPayload(m: ChatMessage): Record<string, unknown> {
  const body: unknown[] = [{ type: 'TextBlock', text: truncate(m.title, 200), weight: 'Bolder', size: 'Medium', wrap: true }];
  if (m.text?.trim()) body.push({ type: 'TextBlock', text: truncate(m.text.trim(), 2900), wrap: true });
  const facts = (m.facts ?? []).slice(0, MAX_FACTS);
  if (facts.length) body.push({ type: 'FactSet', facts: facts.map((f) => ({ title: truncate(f.name, 100), value: truncate(f.value, 500) })) });
  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        contentUrl: null,
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          body,
          ...(m.url ? { actions: [{ type: 'Action.OpenUrl', title: 'Open in titoForce', url: m.url }] } : {}),
        },
      },
    ],
  };
}

/** A field value as plain text for a message, or null for values that don't read well out of context (ids, long text). */
function factValue(field: FieldDef, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  switch (field.type) {
    case 'lookup':
    case 'user':
    case 'longtext':
      return null;
    case 'checkbox':
      return value ? 'Yes' : 'No';
    case 'currency':
    case 'number':
      return typeof value === 'number' ? value.toLocaleString('en-US') : String(value);
    case 'percent':
      return typeof value === 'number' ? `${value}%` : String(value);
    default:
      return Array.isArray(value) ? value.join(', ') : typeof value === 'object' ? null : String(value);
  }
}

/**
 * Organization-wide connectors to other apps: Slack and Microsoft Teams (messages from users and automations) and
 * TitoDocs (documents for records). Administrators manage them; credentials are encrypted and never returned.
 */
export class ConnectorService {
  private d: ConnectorDeps;
  /** TitoDocs session cookies by connector (logging in for every document would hit its login rate limit). */
  private docSessions = new Map<string, { cookie: string; until: number }>();
  private shares = new RateLimiter(60, 60 * 60_000);

  constructor(deps: ConnectorDeps) {
    this.d = deps;
  }

  // ---------- administration ----------

  private async find(id: string): Promise<Connector | undefined> {
    const row = await this.d.db.get<Row>('SELECT * FROM connectors WHERE id = ?', [id]);
    return row ? toConnector(row) : undefined;
  }

  private async require(id: string): Promise<Connector> {
    const c = await this.find(id);
    if (!c) throw notFound('Connector not found');
    return c;
  }

  toDTO(c: Connector, secrets: ConnectorSecrets = {}): ConnectorDTO {
    let target: string | null = null;
    if (secrets.webhookUrl) {
      try {
        target = new URL(secrets.webhookUrl).host;
      } catch {
        target = null;
      }
    } else if (c.kind === 'slack' && c.settings.mode === 'bot') target = c.settings.channel ?? null;
    else if (c.kind === 'tito_docs') target = c.settings.baseUrl ?? null;
    return {
      id: c.id,
      kind: c.kind,
      name: c.name,
      enabled: c.enabled,
      settings: c.settings,
      target,
      lastUsedAt: c.lastUsedAt,
      lastError: c.lastError,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  }

  private async secretsOf(c: Connector): Promise<ConnectorSecrets> {
    return c.sealed ? this.d.secrets.open<ConnectorSecrets>(c.sealed, `connector:${c.id}`) : {};
  }

  private async dto(c: Connector): Promise<ConnectorDTO> {
    // Unreadable credentials (a changed TITO_SECRET_KEY) still list the connector, so it can be fixed or deleted.
    const secrets = await this.secretsOf(c).catch(() => ({}));
    return this.toDTO(c, secrets);
  }

  async list(): Promise<ConnectorDTO[]> {
    const rows = await this.d.db.all<Row>('SELECT * FROM connectors ORDER BY name, id');
    return Promise.all(rows.map((r) => this.dto(toConnector(r))));
  }

  /** Enabled connectors, without settings: what users can pick from. */
  async refs(): Promise<ConnectorRef[]> {
    const rows = await this.d.db.all<Row>('SELECT * FROM connectors WHERE enabled = 1 ORDER BY name, id');
    return rows.map((r) => ({ id: r.id, kind: r.kind, name: r.name }));
  }

  /** Ids of connectors that can post messages (checked when automations are saved). */
  async messageConnectorIds(): Promise<Set<string>> {
    const rows = await this.d.db.all<{ id: string; kind: ConnectorKind }>('SELECT id, kind FROM connectors');
    return new Set(rows.filter((r) => MESSAGE_KINDS.has(r.kind)).map((r) => r.id));
  }

  /** Checks and normalizes settings and secrets for a kind; `current` holds the stored secrets on updates. */
  private async validate(kind: ConnectorKind, settingsIn: ConnectorSettings, secretsIn: ConnectorSecrets, current: ConnectorSecrets): Promise<{ settings: ConnectorSettings; secrets: ConnectorSecrets }> {
    const given = (v: string | undefined) => (v?.trim() ? v.trim() : undefined);
    switch (kind) {
      case 'slack': {
        const mode = settingsIn.mode === 'bot' ? 'bot' : 'webhook';
        if (mode === 'webhook') {
          const webhookUrl = given(secretsIn.webhookUrl) ?? current.webhookUrl;
          if (!webhookUrl) throw badRequest('Enter the Slack incoming webhook URL');
          const url = httpsUrl(webhookUrl, 'The Slack webhook URL');
          if (!SLACK_WEBHOOK_HOSTS.has(url.hostname)) throw badRequest('Slack incoming webhook URLs start with https://hooks.slack.com/');
          return { settings: { mode }, secrets: { webhookUrl: url.toString() } };
        }
        const botToken = given(secretsIn.botToken) ?? current.botToken;
        if (!botToken) throw badRequest('Enter the Slack bot token');
        if (!/^xox[bp]-[\w-]{10,250}$/.test(botToken)) throw badRequest('Slack bot tokens start with xoxb-');
        const channel = settingsIn.channel?.trim() ?? '';
        if (!/^#?[\w.-]{1,80}$/.test(channel)) throw badRequest('Enter the Slack channel, e.g. #sales or C0123456789');
        return { settings: { mode, channel }, secrets: { botToken } };
      }
      case 'teams': {
        const webhookUrl = given(secretsIn.webhookUrl) ?? current.webhookUrl;
        if (!webhookUrl) throw badRequest('Enter the Teams webhook URL');
        const url = httpsUrl(webhookUrl, 'The Teams webhook URL');
        if (!TEAMS_WEBHOOK_HOSTS.some((h) => h.test(url.hostname))) {
          throw badRequest('Use the URL of a Teams Workflows webhook (…logic.azure.com or …powerplatform.com) or incoming webhook (…webhook.office.com)');
        }
        return { settings: {}, secrets: { webhookUrl: url.toString() } };
      }
      case 'tito_docs': {
        const raw = settingsIn.baseUrl?.trim() ?? '';
        let url: URL;
        try {
          url = new URL(raw);
        } catch {
          throw badRequest('Enter the TitoDocs address, e.g. https://docs.example.com');
        }
        if (url.protocol !== 'https:' && !(url.protocol === 'http:' && this.d.cfg.allowPrivateNetwork)) throw badRequest('The TitoDocs address must start with https://');
        if (url.username || url.password || url.search || url.hash) throw badRequest('Enter only the TitoDocs address, e.g. https://docs.example.com');
        await resolveHost(url.hostname, this.d.cfg.allowPrivateNetwork);
        const username = settingsIn.username?.trim() ?? '';
        if (!username || username.length > 100) throw badRequest('Enter the TitoDocs user name that creates documents');
        const password = secretsIn.password === undefined || secretsIn.password === '' ? current.password : secretsIn.password;
        if (!password) throw badRequest('Enter the TitoDocs password');
        const linkAccess = LINK_ACCESS.includes(settingsIn.linkAccess as TitoDocsLinkAccess) ? settingsIn.linkAccess! : 'view';
        return { settings: { baseUrl: `${url.origin}${url.pathname.replace(/\/+$/, '')}`, username, linkAccess }, secrets: { password } };
      }
      default:
        throw badRequest(`Unknown connector type ${String(kind)}`);
    }
  }

  async create(principal: Principal, input: ConnectorInput): Promise<ConnectorDTO> {
    if (!CONNECTOR_KINDS.includes(input.kind)) throw badRequest(`Unknown connector type ${String(input.kind)}`);
    const name = input.name?.trim();
    if (!name) throw badRequest('Name the connector');
    await this.d.secrets.ready();
    const { settings, secrets } = await this.validate(input.kind, input.settings ?? {}, input.secrets ?? {}, {});
    const id = newId('con');
    const now = nowIso();
    const sealed = await this.d.secrets.seal(secrets, `connector:${id}`);
    await this.d.db.run(
      `INSERT INTO connectors (id, kind, name, enabled, settings, secret, last_used_at, last_error, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)`,
      [id, input.kind, truncate(name, 100), input.enabled === false ? 0 : 1, JSON.stringify(settings), sealed, principal.userId, now, now],
    );
    return this.dto((await this.find(id))!);
  }

  async update(id: string, input: Partial<ConnectorInput>): Promise<ConnectorDTO> {
    const c = await this.require(id);
    if (input.kind && input.kind !== c.kind) throw badRequest('The type of a connector cannot be changed');
    const name = input.name === undefined ? c.name : input.name.trim();
    if (!name) throw badRequest('Name the connector');
    let settings = c.settings;
    let sealed = c.sealed;
    if (input.settings || input.secrets) {
      const current = await this.secretsOf(c).catch(() => ({}));
      const next = await this.validate(c.kind, { ...c.settings, ...input.settings }, input.secrets ?? {}, current);
      settings = next.settings;
      sealed = await this.d.secrets.seal(next.secrets, `connector:${id}`);
      this.docSessions.delete(id);
    }
    const enabled = input.enabled === undefined ? c.enabled : input.enabled;
    await this.d.db.run('UPDATE connectors SET name = ?, enabled = ?, settings = ?, secret = ?, last_error = ?, updated_at = ? WHERE id = ?', [
      truncate(name, 100),
      enabled ? 1 : 0,
      JSON.stringify(settings),
      sealed,
      sealed === c.sealed ? c.lastError : null,
      nowIso(),
      id,
    ]);
    return this.dto((await this.find(id))!);
  }

  async remove(id: string): Promise<void> {
    await this.require(id);
    await this.d.db.run('DELETE FROM connectors WHERE id = ?', [id]);
    this.docSessions.delete(id);
  }

  private async recordUse(id: string, error: string | null): Promise<void> {
    await this.d.db.run('UPDATE connectors SET last_used_at = ?, last_error = ? WHERE id = ?', [nowIso(), error ? truncate(error, 500) : null, id]);
  }

  /** Runs `fn` with the connector's secrets and records the outcome on the connector. */
  private async use<T>(c: Connector, fn: (secrets: ConnectorSecrets) => Promise<T>): Promise<T> {
    try {
      const result = await fn(await this.secretsOf(c));
      await this.recordUse(c.id, null);
      return result;
    } catch (err) {
      await this.recordUse(c.id, errorMessage(err));
      throw err;
    }
  }

  /** Checks the credentials: Slack bots with auth.test, TitoDocs by signing in, webhooks with a test message (they have no other check). */
  async test(id: string): Promise<ConnectorTestResult> {
    const c = await this.require(id);
    try {
      const message = await this.use(c, async (secrets) => {
        if (c.kind === 'slack' && c.settings.mode === 'bot') {
          const me = await this.slackCall<{ team?: string; user?: string }>(secrets, 'auth.test', {});
          return `Connected to Slack workspace ${me.team ?? ''} as ${me.user ?? 'the bot'}.`.replace(/ {2}/, ' ');
        }
        if (c.kind === 'tito_docs') {
          this.docSessions.delete(c.id);
          await this.docsSession(c, secrets);
          return `Signed in to TitoDocs as ${c.settings.username}.`;
        }
        await this.deliver(c, secrets, { title: 'titoForce is connected', text: `Messages from titoForce will appear here (connector "${c.name}").` });
        return 'A test message was sent.';
      });
      return { ok: true, message };
    } catch (err) {
      return { ok: false, message: errorMessage(err) };
    }
  }

  // ---------- Slack and Teams ----------

  private async slackCall<T>(secrets: ConnectorSecrets, method: string, body: unknown): Promise<T> {
    if (!secrets.botToken) throw badRequest('The Slack bot token is missing');
    const data = await providerJson<T & { ok?: boolean; error?: string }>(this.d.fetchImpl, 'slack', `${SLACK_API}/${method}`, {
      method: 'POST',
      token: secrets.botToken,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body),
    });
    // Slack answers HTTP 200 with ok: false for errors such as channel_not_found or not_in_channel.
    if (!data.ok) {
      const hint = data.error === 'not_in_channel' ? ' (invite the bot to the channel)' : data.error === 'invalid_auth' || data.error === 'token_revoked' ? ' (check the bot token)' : '';
      throw new ProviderError(`Slack returned ${data.error ?? 'an error'}${hint}`, 200, data.error ?? null);
    }
    return data;
  }

  private async deliver(c: Connector, secrets: ConnectorSecrets, message: ChatMessage): Promise<void> {
    if (c.kind === 'slack') {
      if (c.settings.mode === 'bot') {
        await this.slackCall(secrets, 'chat.postMessage', { channel: c.settings.channel, ...slackPayload(message) });
        return;
      }
      if (!secrets.webhookUrl) throw badRequest('The Slack webhook URL is missing');
      await providerFetch(this.d.fetchImpl, 'slack', secrets.webhookUrl, { method: 'POST', json: slackPayload(message), redirect: 'manual' });
      return;
    }
    if (c.kind === 'teams') {
      if (!secrets.webhookUrl) throw badRequest('The Teams webhook URL is missing');
      await providerFetch(this.d.fetchImpl, 'teams', secrets.webhookUrl, { method: 'POST', json: teamsPayload(message), redirect: 'manual' });
      return;
    }
    throw badRequest(`${c.name} cannot post messages`);
  }

  /** Posts a message with an enabled Slack or Teams connector. */
  async post(id: string, message: ChatMessage): Promise<void> {
    const c = await this.find(id);
    if (!c) throw notFound('The connector no longer exists');
    if (!c.enabled) throw badRequest(`The connector "${c.name}" is turned off`);
    if (!MESSAGE_KINDS.has(c.kind)) throw badRequest(`${c.name} cannot post messages`);
    await this.use(c, (secrets) => this.deliver(c, secrets, message));
  }

  /** The record as a message: its object and name, a link, and its highlight fields (as read by the caller). */
  recordMessage(record: CrmRecord, text?: string | null): ChatMessage {
    const def = this.d.metadata.require(record.object);
    const names = def.highlightFields?.length ? def.highlightFields : def.listFields ?? [];
    const facts: { name: string; value: string }[] = [];
    for (const apiName of names) {
      const field = def.fields.find((f) => f.apiName === apiName);
      const value = field ? factValue(field, record.fields[apiName]) : null;
      if (field && value !== null) facts.push({ name: field.label, value });
    }
    return { title: `${def.label}: ${record.name || record.id}`, text: text ?? null, url: `${this.d.cfg.publicUrl}/r/${record.id}`, facts };
  }

  /** Shares a record the user can read to a Slack channel or a Teams chat. */
  async shareRecord(principal: Principal, object: string, id: string, input: ShareRecordRequest): Promise<{ ok: true }> {
    if (principal.type !== 'user' || !principal.userId) throw forbidden('Only users can share records');
    const record = await this.d.records.get(principal, object, id);
    if (!this.shares.hit(principal.userId)) throw new AppError(429, 'rate_limited', 'You can share at most 60 records per hour');
    const note = input.note?.trim() ? `${input.note.trim()}\n— ${principal.name}` : `Shared by ${principal.name}`;
    await this.post(input.connectorId, this.recordMessage(record, truncate(note, 2000)));
    return { ok: true };
  }

  // ---------- TitoDocs ----------

  private docsUrl(c: Connector, path: string): string {
    return `${c.settings.baseUrl}${path}`;
  }

  private docsFetch: typeof fetch = (input, init) =>
    this.d.fetchImpl === fetch ? fetchPublic(input, init ?? {}, this.d.cfg.allowPrivateNetwork) : this.d.fetchImpl(input, init);

  /** Signs in to TitoDocs (POST /api/auth/login) and returns the session cookie, reusing it while it is valid. */
  private async docsSession(c: Connector, secrets: ConnectorSecrets): Promise<string> {
    const cached = this.docSessions.get(c.id);
    if (cached && cached.until > Date.now()) return cached.cookie;
    if (!c.settings.baseUrl || !c.settings.username || !secrets.password) throw badRequest('The TitoDocs connector is incomplete');
    const res = await providerFetch(this.docsFetch, 'tito_docs', this.docsUrl(c, '/api/auth/login'), {
      method: 'POST',
      json: { username: c.settings.username, password: secrets.password },
      redirect: 'manual',
      timeoutMs: 15_000,
    });
    const cookies = res.headers.getSetCookie?.() ?? [];
    const session = cookies.map((v) => /^titodocs_session=([^;]*)/.exec(v)?.[1]).find((v) => v);
    if (!session) throw new ProviderError('TitoDocs did not return a session (is the address right?)', res.status);
    const cookie = `titodocs_session=${session}`;
    this.docSessions.set(c.id, { cookie, until: Date.now() + DOCS_SESSION_MS });
    return cookie;
  }

  /** A TitoDocs API call with the session, signing in again once when the session has expired. */
  private async docsCall<T>(c: Connector, secrets: ConnectorSecrets, method: string, path: string, json: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const cookie = await this.docsSession(c, secrets);
      try {
        return await providerJson<T>(this.docsFetch, 'tito_docs', this.docsUrl(c, path), { method, json, headers: { cookie }, redirect: 'manual', timeoutMs: 15_000 });
      } catch (err) {
        if (attempt === 0 && err instanceof ProviderError && err.upstream === 401) {
          this.docSessions.delete(c.id);
          continue;
        }
        throw err;
      }
    }
  }

  /**
   * Creates a TitoDocs document for a record the user can read (titled like the record, shared by link as the
   * connector says) and logs it on the record's timeline as a note with the link.
   */
  async createDocument(principal: Principal, object: string, id: string, connectorId: string): Promise<CreateDocumentResult> {
    if (principal.type !== 'user' || !principal.userId) throw forbidden('Only users can create documents');
    const record = await this.d.records.get(principal, object, id);
    assertCanCreate(principal, 'activity');
    const activityDef = this.d.metadata.require('activity');
    for (const name of ['subject', 'type', 'status', 'related_to', 'description']) {
      const field = activityDef.fields.find((f) => f.apiName === name);
      if (!field) throw badRequest(`Unknown field "${name}" on ${activityDef.label}`);
      if (fieldAccessOf(principal, 'activity', field) !== 'edit') throw forbidden(`You cannot set ${field.label}`);
    }
    const c = await this.find(connectorId);
    if (!c || c.kind !== 'tito_docs') throw notFound('TitoDocs connector not found');
    if (!c.enabled) throw badRequest(`The connector "${c.name}" is turned off`);
    if (!this.shares.hit(principal.userId)) throw new AppError(429, 'rate_limited', 'You can create at most 60 documents per hour');
    const def = this.d.metadata.require(record.object);
    const title = truncate(`${record.name || record.id} (${def.label})`, 200);
    const url = await this.use(c, async (secrets) => {
      const created = await this.docsCall<{ file?: { id?: string } }>(c, secrets, 'POST', '/api/files', { type: 'doc', title });
      const docId = created.file?.id;
      if (!docId) throw new ProviderError('TitoDocs did not return the new document');
      const access = c.settings.linkAccess ?? 'view';
      if (access !== 'none') await this.docsCall(c, secrets, 'PUT', `/api/files/${encodeURIComponent(docId)}/sharing`, { linkAccess: access });
      return this.docsUrl(c, `/d/${encodeURIComponent(docId)}`);
    });
    const activity = await this.d.records.create(principal, 'activity', {
      subject: truncate(`Document: ${title}`, 255),
      type: 'Note',
      status: 'Completed',
      related_to: record.id,
      description: `TitoDocs document created by ${principal.name}: ${url}`,
    });
    return { url, activityId: activity.id };
  }
}
