import { randomBytes } from 'node:crypto';
import type { AutomationAction, AutomationDef, CrmRecord, FieldDef, ObjectDef, RefMap, SaveToCloudResult } from '@titoforce/shared';
import type { IntegrationsConfig } from '../config.ts';
import type { Db } from '../db/database.ts';
import type { MetadataService } from '../platform/metadata.ts';
import { canSeeField, objectPermission, type Principal } from '../platform/principal.ts';
import type { RecordService } from '../platform/records.ts';
import type { UserService } from '../platform/users.ts';
import { AppError, badRequest, forbidden, nowIso, RateLimiter, truncate } from '../util.ts';
import type { AccountService } from './accounts.ts';
import type { AttachmentService } from './attachments.ts';
import { sha256 } from './crypto.ts';
import type { MailService } from './mail.ts';
import { providerJson, ProviderError } from './oauth.ts';

// ---------- Apple Contacts (vCard) ----------

/** RFC 6350 text value escaping. */
const vEscape = (s: string): string => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** Folds a content line at 75 octets (RFC 6350 §3.2), without splitting UTF-8 characters. */
export function foldLine(line: string): string {
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = Buffer.byteLength(ch);
    const limit = out.length ? 74 : 75;
    if (bytes + size > limit) {
      out.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join('\r\n ');
}

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/**
 * The record as a vCard 3.0 (the version Apple Contacts, iOS and macOS read best): the name, organization and title,
 * and every email, phone and website field. Works for any object; people (first and last name) get a structured name.
 */
export function buildVCard(def: ObjectDef, record: CrmRecord, refs: RefMap, publicUrl: string): string {
  const f = record.fields;
  const lines = ['BEGIN:VCARD', 'VERSION:3.0'];
  const first = text(f.first_name);
  const last = text(f.last_name);
  const person = !!(first || last);
  const fullName = record.name || [first, last].filter(Boolean).join(' ') || record.id;
  lines.push(`FN:${vEscape(fullName)}`);
  lines.push(person ? `N:${vEscape(last ?? '')};${vEscape(first ?? '')};;;` : `N:${vEscape(fullName)};;;;`);
  const accountId = text(f.account);
  const accountName = accountId ? refs[accountId]?.name : undefined;
  const org = text(f.company) || accountName || (person ? null : fullName);
  if (org) lines.push(`ORG:${vEscape(org)}`);
  if (!person) lines.push('X-ABShowAs:COMPANY');
  const title = text(f.title);
  if (title) lines.push(`TITLE:${vEscape(title)}`);
  for (const field of def.fields) {
    const value = text(f[field.apiName]);
    if (!value) continue;
    if (field.type === 'email') lines.push(`EMAIL;TYPE=INTERNET:${vEscape(value)}`);
    else if (field.type === 'phone') lines.push(`TEL;TYPE=${/mobile|cell/i.test(field.apiName) ? 'CELL' : 'WORK,VOICE'}:${vEscape(value)}`);
    else if (field.type === 'url') lines.push(`URL:${vEscape(/^https?:\/\//i.test(value) ? value : `https://${value}`)}`);
  }
  const notes = text(f.description);
  if (notes) lines.push(`NOTE:${vEscape(truncate(notes, 2000))}`);
  lines.push(`URL;TYPE=titoForce:${vEscape(`${publicUrl}/r/${record.id}`)}`);
  lines.push(`REV:${record.updatedAt.replace(/[-:]/g, '').replace(/\.\d+/, '')}`);
  lines.push(`UID:urn:titoforce:${record.id}`);
  lines.push('END:VCARD');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

/** A file name for a download from a record name. */
export const safeFileName = (name: string, ext: string): string => `${truncate(name.replace(/[\\/:*?"<>|#%\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim() || 'record', 80)}.${ext}`;

// ---------- Kindle ----------

const KINDLE_ADDRESS = /^[A-Za-z0-9._+-]{1,64}@(?:free\.)?kindle\.(?:com|cn)$/i;

const htmlEscape = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function displayValue(field: FieldDef, value: unknown, refs: RefMap): string | null {
  if (value === null || value === undefined || value === '') return null;
  if ((field.type === 'lookup' || field.type === 'user') && typeof value === 'string') return refs[value]?.name ?? null;
  if (field.type === 'checkbox') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'object') return null;
  if (typeof value === 'number') return field.type === 'percent' ? `${value}%` : value.toLocaleString('en-US');
  return String(value);
}

/** The record as a small HTML book for a Kindle: its fields (grouped by section) and its long text. */
export function buildKindleDocument(def: ObjectDef, record: CrmRecord, refs: RefMap, publicUrl: string): string {
  const rows: string[] = [];
  const long: string[] = [];
  for (const field of def.fields) {
    const value = displayValue(field, record.fields[field.apiName], refs);
    if (value === null) continue;
    if (field.type === 'longtext') long.push(`<h2>${htmlEscape(field.label)}</h2>\n${value.split(/\r?\n/).map((p) => `<p>${htmlEscape(p)}</p>`).join('\n')}`);
    else rows.push(`<tr><th>${htmlEscape(field.label)}</th><td>${htmlEscape(value)}</td></tr>`);
  }
  const title = `${record.name || record.id}`;
  return [
    '<!DOCTYPE html>',
    '<html><head><meta charset="utf-8">',
    `<title>${htmlEscape(title)}</title>`,
    '<style>th{text-align:left;padding-right:1em;vertical-align:top}td{vertical-align:top}</style>',
    '</head><body>',
    `<h1>${htmlEscape(title)}</h1>`,
    `<p><em>${htmlEscape(def.label)} · sent from titoForce on ${new Date().toISOString().slice(0, 10)}</em></p>`,
    rows.length ? `<table>\n${rows.join('\n')}\n</table>` : '',
    ...long,
    `<p><a href="${htmlEscape(`${publicUrl}/r/${record.id}`)}">Open in titoForce</a></p>`,
    '</body></html>',
  ]
    .filter(Boolean)
    .join('\n');
}

// ---------- Open-Workflows ----------

/** A step of an Open-Workflows workflow (its "open-workflows-v1" browser storage format). */
export interface OpenWorkflowStep {
  id: string;
  type: 'trigger' | 'agent' | 'condition' | 'action';
  name: string;
  description: string;
  config: string;
}

export interface OpenWorkflowsState {
  name: string;
  steps: OpenWorkflowStep[];
  versions: unknown[];
  runs: unknown[];
}

const TRIGGER_WORDS: Record<AutomationDef['trigger']['type'], string> = { created: 'created', updated: 'updated', saved: 'created or updated', deleted: 'deleted' };

function actionStep(a: AutomationAction, i: number, agentName: (id: string) => string | undefined, connectorName: (id: string) => string | undefined): OpenWorkflowStep {
  const id = `step-${i + 3}`;
  const config = JSON.stringify(a, null, 2);
  switch (a.type) {
    case 'run_agent':
      return { id, type: 'agent', name: `Run agent ${agentName(a.agentId) ?? a.agentId}`, description: truncate(a.prompt, 500), config };
    case 'update_record':
      return { id, type: 'action', name: 'Update the record', description: `Set ${Object.keys(a.fields).join(', ')}`, config };
    case 'update_related':
      return { id, type: 'action', name: `Update the related ${a.lookupField}`, description: `Set ${Object.keys(a.fields).join(', ')}`, config };
    case 'create_record':
      return { id, type: 'action', name: `Create a ${a.object}`, description: `With ${Object.keys(a.fields).join(', ')}`, config };
    case 'notify':
      return { id, type: 'action', name: `Notify ${a.to}`, description: truncate(a.title, 500), config };
    case 'webhook':
      return { id, type: 'action', name: 'Call a webhook', description: `${a.method ?? 'POST'} ${(() => { try { return new URL(a.url).host; } catch { return 'webhook'; } })()}`, config: JSON.stringify({ ...a, url: '(hidden)' }, null, 2) };
    case 'submit_approval':
      return { id, type: 'action', name: 'Submit for approval', description: a.comment ?? '', config };
    case 'post_message':
      return { id, type: 'action', name: `Post to ${connectorName(a.connectorId) ?? 'a connector'}`, description: truncate(a.text, 500), config };
    default:
      return { id, type: 'action', name: (a as { type: string }).type, description: '', config };
  }
}

/**
 * An automation as an Open-Workflows workflow: the trigger first (Open-Workflows requires it), the conditions, then
 * one step per action. Webhook addresses are left out, since they often carry secrets.
 */
export function toOpenWorkflows(
  automation: AutomationDef,
  objectLabel: string,
  names: { agent: (id: string) => string | undefined; connector: (id: string) => string | undefined },
): OpenWorkflowsState {
  const steps: OpenWorkflowStep[] = [
    {
      id: 'step-1',
      type: 'trigger',
      name: `When a ${objectLabel} is ${TRIGGER_WORDS[automation.trigger.type]}`,
      description: automation.trigger.watchFields?.length ? `Only when ${automation.trigger.watchFields.join(', ')} change` : automation.description,
      config: JSON.stringify({ source: 'titoForce', automationId: automation.id, object: automation.object, trigger: automation.trigger }, null, 2),
    },
  ];
  if (automation.conditions?.rules.length) {
    const join = automation.conditions.match === 'all' ? ' and ' : ' or ';
    steps.push({
      id: 'step-2',
      type: 'condition',
      name: 'Only when the conditions match',
      description: truncate(automation.conditions.rules.map((r) => `${r.field} ${r.op}${r.value === undefined ? '' : ` ${JSON.stringify(r.value)}`}`).join(join), 500),
      config: JSON.stringify(automation.conditions, null, 2),
    });
  }
  steps.push(...automation.actions.map((a, i) => actionStep(a, i, names.agent, names.connector)));
  return { name: automation.name, steps, versions: [], runs: [] };
}

// ---------- the service ----------

export interface AppIntegrationDeps {
  db: Db;
  cfg: IntegrationsConfig;
  metadata: MetadataService;
  records: RecordService;
  users: UserService;
  accounts: AccountService;
  attachments: AttachmentService;
  mail: MailService;
  fetchImpl: typeof fetch;
}

/** Most Jarvis keeps of a knowledge source is 20,000 characters; the briefing stays under it. */
const JARVIS_MAX_CHARS = 19_000;
const JARVIS_ITEMS = 40;
/** Google Drive's multipart upload is for files up to 5 MB; OneDrive's simple upload for up to 250 MB. */
const DRIVE_MULTIPART_MAX = 5 * 1024 * 1024;

/**
 * Integrations with apps that have no CRM connector of their own: Jarvis (a knowledge-source link), Kindle (Send to
 * Kindle email), Apple Contacts (vCards) and Google Drive and OneDrive (saving files).
 */
export class AppIntegrations {
  private d: AppIntegrationDeps;
  private kindle = new RateLimiter(20, 60 * 60_000);
  private uploads = new RateLimiter(60, 60 * 60_000);

  constructor(deps: AppIntegrationDeps) {
    this.d = deps;
  }

  // ---------- Jarvis ----------

  async jarvisFeedEnabled(userId: string): Promise<boolean> {
    return !!(await this.d.db.get('SELECT 1 FROM jarvis_feeds WHERE user_id = ?', [userId]));
  }

  /** Creates the user's Jarvis knowledge link, replacing an earlier one. */
  async createJarvisFeed(userId: string): Promise<{ url: string }> {
    const token = randomBytes(24).toString('base64url');
    await this.d.db.transaction(async (tx) => {
      await tx.run('DELETE FROM jarvis_feeds WHERE user_id = ?', [userId]);
      await tx.run('INSERT INTO jarvis_feeds (user_id, token_hash, created_at) VALUES (?, ?, ?)', [userId, sha256(token), nowIso()]);
    });
    return { url: `${this.d.cfg.publicUrl}/api/jarvis/feed/${token}.txt` };
  }

  async deleteJarvisFeed(userId: string): Promise<void> {
    await this.d.db.run('DELETE FROM jarvis_feeds WHERE user_id = ?', [userId]);
  }

  /**
   * The plain-text briefing behind a Jarvis knowledge link: the owner's open tasks and meetings, open opportunities
   * and open cases, as their role lets them see. Undefined when the link is unknown or its owner is deactivated.
   */
  async jarvisFeed(token: string): Promise<string | undefined> {
    if (!/^[\w-]{20,100}$/.test(token)) return undefined;
    const row = await this.d.db.get<{ user_id: string }>('SELECT user_id FROM jarvis_feeds WHERE token_hash = ?', [sha256(token)]);
    if (!row) return undefined;
    const user = await this.d.users.getUser(row.user_id);
    if (!user?.active) return undefined;
    const principal = await this.d.users.principalForUser(row.user_id);
    const now = new Date();
    const out: string[] = [
      `titoForce briefing for ${user.name}`,
      `Generated ${now.toISOString().replace('T', ' ').slice(0, 16)} UTC. Ask Jarvis to add this link again to refresh it.`,
      '',
    ];
    const mine = { field: 'owner_id', op: 'eq' as const, value: row.user_id };
    const section = async (object: string, heading: string, rules: { field: string; op: 'eq' | 'neq' | 'in' | 'not_in'; value: unknown }[], sort: string, line: (r: CrmRecord, refs: RefMap) => string) => {
      const def = this.d.metadata.get(object);
      if (!def || objectPermission(principal, object).read === 'none') return;
      const requiredFields = [mine.field, ...rules.map((rule) => rule.field)];
      const fieldsVisible = requiredFields.every((name) => {
        const field = def.fields.find((candidate) => candidate.apiName === name);
        return field ? canSeeField(principal, object, field) : name === 'owner_id';
      });
      if (!fieldsVisible) return;
      const sortVisible = def.fields.find((field) => field.apiName === sort);
      const sortField = sort === 'created_at' || (sortVisible && canSeeField(principal, object, sortVisible)) ? sort : 'created_at';
      const res = await this.d.records.query(principal, object, { filters: { match: 'all', rules: [mine, ...rules] }, sort: { field: sortField, dir: 'asc' }, pageSize: JARVIS_ITEMS });
      out.push(`${heading} (${res.total})`);
      if (!res.records.length) out.push('- none');
      for (const r of res.records) out.push(`- ${line(r, res.refs)}`);
      if (res.total > res.records.length) out.push(`- … and ${res.total - res.records.length} more`);
      out.push('');
    };
    const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
    const ref = (refs: RefMap, v: unknown) => (typeof v === 'string' ? refs[v]?.name : undefined);
    await section('activity', 'Open tasks, calls and meetings', [{ field: 'status', op: 'eq', value: 'Open' }], 'due_date', (r, refs) => {
      const f = r.fields;
      const when = str(f.start_time)?.replace('T', ' ').slice(0, 16) ?? str(f.due_date);
      const related = ref(refs, f.related_to);
      return [`${str(f.type) ?? 'Task'}: ${r.name}`, when ? `due ${when}` : null, related ? `for ${related}` : null].filter(Boolean).join(', ');
    });
    await section('opportunity', 'Open opportunities', [{ field: 'stage', op: 'not_in', value: ['Closed Won', 'Closed Lost'] }], 'close_date', (r, refs) => {
      const f = r.fields;
      const account = ref(refs, f.account);
      const amount = typeof f.amount === 'number' ? f.amount.toLocaleString('en-US') : null;
      return [r.name, account ? `account ${account}` : null, str(f.stage) ? `stage ${f.stage as string}` : null, amount ? `amount ${amount}` : null, str(f.close_date) ? `closes ${f.close_date as string}` : null, str(f.next_step) ? `next step: ${f.next_step as string}` : null]
        .filter(Boolean)
        .join(', ');
    });
    await section('case', 'Open cases', [{ field: 'status', op: 'neq', value: 'Closed' }], 'created_at', (r, refs) => {
      const f = r.fields;
      const account = ref(refs, f.account);
      return [r.name, account ? `account ${account}` : null, str(f.priority) ? `priority ${f.priority as string}` : null, str(f.status) ? `status ${f.status as string}` : null].filter(Boolean).join(', ');
    });
    let body = out.join('\n');
    if (body.length > JARVIS_MAX_CHARS) body = `${body.slice(0, JARVIS_MAX_CHARS - 40)}\n… (shortened for Jarvis)\n`;
    return body;
  }

  // ---------- Apple Contacts ----------

  async vcard(principal: Principal, object: string, id: string): Promise<{ fileName: string; body: string }> {
    const record = await this.d.records.get(principal, object, id);
    const def = this.d.metadata.require(record.object);
    const refs = await this.d.records.resolveRefs(principal, [record]);
    return { fileName: safeFileName(record.name || record.id, 'vcf'), body: buildVCard(def, record, refs, this.d.cfg.publicUrl) };
  }

  // ---------- Kindle ----------

  /** Emails the record as an HTML document to the user's Send to Kindle address, from their mailbox or the organization's. */
  async sendToKindle(principal: Principal, object: string, id: string, to: string): Promise<{ ok: true }> {
    if (principal.type !== 'user' || !principal.userId) throw forbidden('Only users can send to Kindle');
    const address = to.trim();
    if (address.length > 254 || !KINDLE_ADDRESS.test(address)) throw badRequest('Enter your Send to Kindle address, which ends in @kindle.com');
    const record = await this.d.records.get(principal, object, id);
    const channel = await this.d.mail.channel(principal.userId);
    if (channel.mode === 'log') throw badRequest('Connect a mailbox (or ask an administrator to set up outgoing email) to send to Kindle');
    if (!this.kindle.hit(principal.userId)) throw new AppError(429, 'rate_limited', 'You can send at most 20 documents to Kindle per hour');
    const def = this.d.metadata.require(record.object);
    const refs = await this.d.records.resolveRefs(principal, [record]);
    const html = buildKindleDocument(def, record, refs, this.d.cfg.publicUrl);
    await this.d.mail.send(principal, {
      recordId: record.id,
      to: [address],
      subject: truncate(`${record.name || record.id} (${def.label})`, 200),
      body: `${def.label} "${record.name || record.id}" sent to Kindle from titoForce.`,
      files: [{ fileName: safeFileName(record.name || record.id, 'html'), contentType: 'text/html', data: Buffer.from(html, 'utf8').toString('base64') }],
      track: false,
    });
    return { ok: true };
  }

  // ---------- Google Drive and OneDrive ----------

  /** Saves a file the user can read to their Google Drive or OneDrive ("titoForce" folder on OneDrive). */
  async saveToCloud(principal: Principal, attachmentId: string, accountId: string): Promise<SaveToCloudResult> {
    if (principal.type !== 'user' || !principal.userId) throw forbidden('Only users can save files');
    const account = await this.d.accounts.own(principal.userId, accountId);
    if ((account.provider !== 'google' && account.provider !== 'microsoft') || !this.d.accounts.capabilities(account).files) {
      throw badRequest(`${account.label} cannot store files: reconnect it to allow ${account.provider === 'microsoft' ? 'OneDrive' : 'Google Drive'}`);
    }
    const file = await this.d.attachments.read(principal, attachmentId);
    if (!this.uploads.hit(principal.userId)) throw new AppError(429, 'rate_limited', 'You can save at most 60 files per hour');
    const token = await this.d.accounts.accessToken(account);
    const name = safeFileName(file.fileName.replace(/\.[^.]{1,10}$/, ''), /\.([^.]{1,10})$/.exec(file.fileName)?.[1] ?? 'bin');
    const contentType = file.contentType || 'application/octet-stream';
    try {
      if (account.provider === 'google') {
        if (file.data.length > DRIVE_MULTIPART_MAX) throw badRequest('Files larger than 5 MB cannot be saved to Google Drive from titoForce yet');
        const boundary = `titoforce-${randomBytes(12).toString('hex')}`;
        const body = Buffer.concat([
          Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name })}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`),
          file.data,
          Buffer.from(`\r\n--${boundary}--\r\n`),
        ]);
        const res = await providerJson<{ id?: string; name?: string; webViewLink?: string }>(
          this.d.fetchImpl,
          'google',
          'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
          { method: 'POST', token, body, headers: { 'content-type': `multipart/related; boundary=${boundary}` }, timeoutMs: 120_000 },
        );
        if (!res.id) throw new ProviderError('Google Drive did not return the saved file');
        return { provider: 'google', name: res.name ?? name, url: res.webViewLink ?? `https://drive.google.com/file/d/${encodeURIComponent(res.id)}/view` };
      }
      const res = await providerJson<{ name?: string; webUrl?: string }>(
        this.d.fetchImpl,
        'microsoft',
        `https://graph.microsoft.com/v1.0/me/drive/root:/titoForce/${encodeURIComponent(name)}:/content?@microsoft.graph.conflictBehavior=rename`,
        { method: 'PUT', token, body: file.data, headers: { 'content-type': contentType }, timeoutMs: 120_000 },
      );
      if (!res.webUrl) throw new ProviderError('OneDrive did not return the saved file');
      return { provider: 'microsoft', name: res.name ?? name, url: res.webUrl };
    } catch (err) {
      if (err instanceof ProviderError && err.upstream === 403) {
        throw new ProviderError(`${account.label} did not allow saving files: reconnect it and allow ${account.provider === 'microsoft' ? 'OneDrive' : 'Google Drive'} access`, 403, err.upstreamCode);
      }
      throw err;
    }
  }
}
