import type { FastifyInstance } from 'fastify';
import PostalMime from 'postal-mime';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { resolveAiConfig } from '../src/config.ts';
import { buildVCard, foldLine } from '../src/integrations/apps.ts';
import { slackPayload, teamsPayload } from '../src/integrations/connectors.ts';
import type { Services } from '../src/services.ts';
import { createTestServices, principal } from './helpers.ts';
import { type ApiClient, b64, FakeHttp, FakeMailServer, INTEGRATION_ENV, signIn } from './integration-fakes.ts';

const SLACK_HOOK = /^https:\/\/hooks\.slack\.com\/services\/T000\/B000\/XXXX$/;
const SLACK_POST = /^https:\/\/slack\.com\/api\/chat\.postMessage$/;
const SLACK_AUTH = /^https:\/\/slack\.com\/api\/auth\.test$/;
const TEAMS_HOOK = /^https:\/\/prod-01\.westus\.logic\.azure\.com\/workflows\/abc\/triggers\/manual\/paths\/invoke$/;
const DOCS = 'https://127.0.0.1:9443';
/** A fake Slack bot token (the format Slack uses). */
const BOT_TOKEN = ['xoxb', 'test', 'not-a-real-token'].join('-');
const DOCS_LOGIN = /^https:\/\/127\.0\.0\.1:9443\/api\/auth\/login$/;
const DOCS_FILES = /^https:\/\/127\.0\.0\.1:9443\/api\/files$/;
const DOCS_SHARING = /^https:\/\/127\.0\.0\.1:9443\/api\/files\/doc_1\/sharing$/;
const DRIVE_UPLOAD = /^https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files$/;
const ONEDRIVE_UPLOAD = /^https:\/\/graph\.microsoft\.com\/v1\.0\/me\/drive\/root:\/titoForce\/.+:\/content$/;

const errorOf = (res: { statusCode: number; json(): { error?: { message?: string } } }) => [res.statusCode, res.json().error?.message];

let s: Services;
let app: FastifyInstance;
const http = new FakeHttp();
const mail = new FakeMailServer();
let admin: ApiClient;
let james: ApiClient;
let priya: ApiClient;
let noah: ApiClient;
let ann: string;
let docsLogins = 0;
let docsPassword = 'docs-pass';

beforeAll(async () => {
  http.on('POST', SLACK_HOOK, () => new Response('ok'));
  http.on('POST', SLACK_POST, () => ({ ok: true, ts: '1.2' }));
  http.on('POST', SLACK_AUTH, () => ({ ok: true, team: 'Acme', user: 'titoforce' }));
  http.on('POST', TEAMS_HOOK, () => new Response(null, { status: 202 }));
  http.on('POST', DOCS_LOGIN, (req) => {
    const { username, password } = JSON.parse(req.body);
    if (username !== 'crm' || password !== docsPassword) return Response.json({ error: 'invalid credentials' }, { status: 401 });
    docsLogins++;
    return Response.json({ user: { username } }, { headers: { 'set-cookie': `titodocs_session=sess-${docsLogins}; Path=/; HttpOnly; Max-Age=2592000` } });
  });
  http.on('POST', DOCS_FILES, (req) => {
    if (req.headers.get('cookie') !== `titodocs_session=sess-${docsLogins}`) return Response.json({ error: 'unauthorized' }, { status: 401 });
    return Response.json({ file: { id: 'doc_1', title: JSON.parse(req.body).title, type: 'doc' } }, { status: 201 });
  });
  http.on('PUT', DOCS_SHARING, () => ({ file: { id: 'doc_1', linkAccess: 'comment' } }));
  s = await createTestServices({ env: INTEGRATION_ENV, fetchImpl: http.fetch, mailTransport: mail.transport, imapFactory: mail.imap });
  app = await buildApp(s);
  admin = await signIn(app, 'admin');
  james = await signIn(app, 'james');
  priya = await signIn(app, 'priya');
  noah = await signIn(app, 'noah');
  ann = (
    await s.records.create(await principal(s, 'james'), 'contact', {
      first_name: 'Ann',
      last_name: 'Lee, Jr.',
      title: 'VP Operations',
      email: 'ann@customer.example',
      phone: '+1 415 555 0123',
      mobile: '+1 415 555 0199',
    })
  ).id;
});

afterAll(async () => {
  await app?.close();
  await s?.close();
});

describe('connectors', () => {
  let slack: string;
  let slackBot: string;
  let teams: string;
  let docs: string;

  it('only administrators manage connectors, and secrets are never returned', async () => {
    expect(errorOf(await james('POST', '/api/connectors', { kind: 'slack', name: 'Sales', secrets: { webhookUrl: 'https://hooks.slack.com/services/T000/B000/XXXX' } }))).toEqual([403, 'Administrator access is required']);
    expect(errorOf(await admin('POST', '/api/connectors', { kind: 'slack', name: 'Sales', secrets: { webhookUrl: 'https://evil.example/hook' } }))).toEqual([
      400,
      'Slack incoming webhook URLs start with https://hooks.slack.com/',
    ]);
    expect(errorOf(await admin('POST', '/api/connectors', { kind: 'teams', name: 'Team', secrets: { webhookUrl: 'https://example.com/x' } }))[0]).toBe(400);

    const created = await admin('POST', '/api/connectors', { kind: 'slack', name: '#sales', settings: { mode: 'webhook' }, secrets: { webhookUrl: 'https://hooks.slack.com/services/T000/B000/XXXX' } });
    expect(created.statusCode).toBe(201);
    slack = created.json().id;
    expect(created.json()).toMatchObject({ kind: 'slack', name: '#sales', enabled: true, target: 'hooks.slack.com', settings: { mode: 'webhook' } });
    expect(created.body).not.toContain('XXXX');

    slackBot = (await admin('POST', '/api/connectors', { kind: 'slack', name: 'Bot', settings: { mode: 'bot', channel: '#deals' }, secrets: { botToken: BOT_TOKEN } })).json().id;
    teams = (await admin('POST', '/api/connectors', { kind: 'teams', name: 'Account team', secrets: { webhookUrl: 'https://prod-01.westus.logic.azure.com/workflows/abc/triggers/manual/paths/invoke?sig=secret' } })).json().id;
    const docsRes = await admin('POST', '/api/connectors', { kind: 'tito_docs', name: 'TitoDocs', settings: { baseUrl: `${DOCS}/`, username: 'crm', linkAccess: 'comment' }, secrets: { password: 'docs-pass' } });
    expect(docsRes.statusCode).toBe(201);
    docs = docsRes.json().id;
    expect(docsRes.json().settings).toEqual({ baseUrl: DOCS, username: 'crm', linkAccess: 'comment' });

    const list = await admin('GET', '/api/connectors');
    expect(list.json()).toHaveLength(4);
    for (const secret of ['XXXX', 'xoxb-', 'sig=secret', 'docs-pass']) expect(list.body).not.toContain(secret);
    const stored = await s.db.all<{ secret: string }>('SELECT secret FROM connectors');
    for (const row of stored) expect(row.secret).not.toMatch(/xoxb-|docs-pass|hooks\.slack/);

    // Users see enabled connectors by name only.
    expect((await priya('GET', '/api/connectors/available')).json()).toEqual(
      expect.arrayContaining([{ id: slack, kind: 'slack', name: '#sales' }, { id: docs, kind: 'tito_docs', name: 'TitoDocs' }]),
    );
    expect((await priya('GET', '/api/connectors')).statusCode).toBe(403);
  });

  it('keeps stored secrets when an update leaves them out', async () => {
    const res = await admin('PATCH', `/api/connectors/${slackBot}`, { name: 'Deals bot', settings: { mode: 'bot', channel: 'C0123456789' } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ name: 'Deals bot', settings: { mode: 'bot', channel: 'C0123456789' } });
    const test = await admin('POST', `/api/connectors/${slackBot}/test`);
    expect(test.json()).toEqual({ ok: true, message: 'Connected to Slack workspace Acme as titoforce.' });
    expect(http.find('POST', SLACK_AUTH).at(-1)!.headers.get('authorization')).toBe(['Bearer', BOT_TOKEN].join(' '));
  });

  it('tests webhooks with a message, and reports errors on the connector', async () => {
    expect((await admin('POST', `/api/connectors/${teams}/test`)).json()).toEqual({ ok: true, message: 'A test message was sent.' });
    const card = JSON.parse(http.find('POST', TEAMS_HOOK).at(-1)!.body);
    expect(card.attachments[0].contentType).toBe('application/vnd.microsoft.card.adaptive');
    expect(http.find('POST', TEAMS_HOOK).at(-1)!.url.searchParams.get('sig')).toBe('secret');

    http.on('POST', SLACK_AUTH, () => ({ ok: false, error: 'invalid_auth' }));
    const failed = await admin('POST', `/api/connectors/${slackBot}/test`);
    expect(failed.json()).toEqual({ ok: false, message: 'Slack returned invalid_auth (check the bot token)' });
    expect((await admin('GET', '/api/connectors')).json().find((c: { id: string }) => c.id === slackBot).lastError).toBe('Slack returned invalid_auth (check the bot token)');
    http.on('POST', SLACK_AUTH, () => ({ ok: true, team: 'Acme', user: 'titoforce' }));

    expect((await admin('POST', `/api/connectors/${docs}/test`)).json()).toEqual({ ok: true, message: 'Signed in to TitoDocs as crm.' });
  });

  it('shares a record the user can read to Slack and Teams', async () => {
    const shared = await james('POST', `/api/records/contact/${ann}/share`, { connectorId: slack, note: 'Can someone <help>?' });
    expect(shared.json()).toEqual({ ok: true });
    const body = JSON.parse(http.find('POST', SLACK_HOOK).at(-1)!.body);
    expect(body.blocks[0].text.text).toBe(`*<https://crm.example.com/r/${ann}|Contact: Ann Lee, Jr.>*`);
    expect(body.blocks[1].text.text).toContain('Can someone &lt;help&gt;?');
    expect(body.blocks[1].text.text).toContain('James');
    expect(body.unfurl_links).toBe(false);

    await james('POST', `/api/records/contact/${ann}/share`, { connectorId: slackBot });
    expect(JSON.parse(http.find('POST', SLACK_POST).at(-1)!.body)).toMatchObject({ channel: 'C0123456789' });

    expect((await james('POST', `/api/records/contact/${ann}/share`, { connectorId: teams })).statusCode).toBe(200);
    const card = JSON.parse(http.find('POST', TEAMS_HOOK).at(-1)!.body).attachments[0].content;
    expect(card.actions).toEqual([{ type: 'Action.OpenUrl', title: 'Open in titoForce', url: `https://crm.example.com/r/${ann}` }]);
    expect(card.body.find((b: { type: string }) => b.type === 'FactSet').facts).toEqual(expect.arrayContaining([{ title: 'Email', value: 'ann@customer.example' }]));

    // Noah cannot read James's contact, and TitoDocs cannot post messages.
    expect((await noah('POST', `/api/records/contact/${ann}/share`, { connectorId: slack })).statusCode).toBe(404);
    expect(errorOf(await james('POST', `/api/records/contact/${ann}/share`, { connectorId: docs }))).toEqual([400, 'TitoDocs cannot post messages']);

    await admin('PATCH', `/api/connectors/${slack}`, { enabled: false });
    expect(errorOf(await james('POST', `/api/records/contact/${ann}/share`, { connectorId: slack }))).toEqual([400, 'The connector "#sales" is turned off']);
    await admin('PATCH', `/api/connectors/${slack}`, { enabled: true });
  });

  it('creates a TitoDocs document for a record and logs it on the timeline', async () => {
    const res = await james('POST', `/api/records/contact/${ann}/documents`, { connectorId: docs });
    expect(res.statusCode).toBe(201);
    expect(res.json().url).toBe(`${DOCS}/d/doc_1`);
    expect(JSON.parse(http.find('POST', DOCS_FILES).at(-1)!.body)).toEqual({ type: 'doc', title: 'Ann Lee, Jr. (Contact)' });
    expect(JSON.parse(http.find('PUT', DOCS_SHARING).at(-1)!.body)).toEqual({ linkAccess: 'comment' });
    const activity = await s.records.getRaw(res.json().activityId);
    expect(activity?.fields).toMatchObject({ type: 'Note', related_to: ann, description: expect.stringContaining(`${DOCS}/d/doc_1`) });

    // The session is reused, and renewed once when TitoDocs no longer accepts it.
    const logins = docsLogins;
    await james('POST', `/api/records/contact/${ann}/documents`, { connectorId: docs });
    expect(docsLogins).toBe(logins);
    docsLogins += 100; // the cached cookie is now stale
    const again = await james('POST', `/api/records/contact/${ann}/documents`, { connectorId: docs });
    expect(again.statusCode).toBe(201);
    expect(http.find('POST', DOCS_LOGIN).length).toBeGreaterThan(1);
  });

  it('preserves TitoDocs passwords verbatim, keeping the saved value only for omitted or empty input', async () => {
    const password = ' docs-pass ';
    const created = await admin('POST', '/api/connectors', {
      kind: 'tito_docs', name: 'Whitespace password', settings: { baseUrl: DOCS, username: 'crm' }, secrets: { password },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id;
    const check = async () => {
      expect((await admin('POST', `/api/connectors/${id}/test`)).json().ok).toBe(true);
      expect(JSON.parse(http.find('POST', DOCS_LOGIN).at(-1)!.body).password).toBe(password);
    };
    try {
      docsPassword = password;
      await check();
      expect((await admin('PATCH', `/api/connectors/${id}`, { settings: { username: 'crm' } })).statusCode).toBe(200);
      await check();
      expect((await admin('PATCH', `/api/connectors/${id}`, { secrets: { password: '' } })).statusCode).toBe(200);
      await check();
      expect((await admin('PATCH', `/api/connectors/${id}`, { secrets: { password: '  ' } })).statusCode).toBe(200);
      docsPassword = '  ';
      expect((await admin('POST', `/api/connectors/${id}/test`)).json().ok).toBe(true);
      expect(JSON.parse(http.find('POST', DOCS_LOGIN).at(-1)!.body).password).toBe('  ');
    } finally {
      docsPassword = 'docs-pass';
      await admin('DELETE', `/api/connectors/${id}`);
    }
  });

  it('checks activity creation and every written field before making TitoDocs requests', async () => {
    const caller = await principal(s, 'james');
    const permissions = caller.permissions!;
    const before = http.requests.length;
    const noCreate = {
      ...caller, permissions: { ...permissions, objects: { ...permissions.objects, activity: { read: 'all' as const, create: false, edit: 'none' as const, delete: 'none' as const } } },
    };
    await expect(s.integrations.connectors.createDocument(noCreate, 'contact', ann, docs)).rejects.toMatchObject({ status: 403 });
    for (const field of ['subject', 'type', 'status', 'related_to', 'description']) {
      for (const access of ['read', 'none'] as const) {
        const restricted = { ...caller, permissions: { ...permissions, fields: { ...permissions.fields, activity: { [field]: access } } } };
        await expect(s.integrations.connectors.createDocument(restricted, 'contact', ann, docs)).rejects.toMatchObject({ status: 403 });
      }
    }
    expect(http.requests).toHaveLength(before);
  });

  it('posts messages from automations', async () => {
    const bad = await admin('POST', '/api/automations', { name: 'Bad', object: 'contact', trigger: { type: 'created' }, actions: [{ type: 'post_message', connectorId: docs, text: 'x' }] });
    expect(errorOf(bad)).toEqual([400, 'Choose a Slack or Microsoft Teams connector']);
    const created = await admin('POST', '/api/automations', {
      name: 'Tell the team',
      object: 'contact',
      trigger: { type: 'created' },
      conditions: { match: 'all', rules: [{ field: 'last_name', op: 'eq', value: 'Automated' }] },
      actions: [{ type: 'post_message', connectorId: teams, text: 'New contact {{record.first_name}}' }],
    });
    expect(created.statusCode).toBe(201);
    const before = http.find('POST', TEAMS_HOOK).length;
    await s.records.create(await principal(s, 'james'), 'contact', { first_name: 'Zed', last_name: 'Automated' });
    await s.jobs.drain();
    const posts = http.find('POST', TEAMS_HOOK);
    expect(posts).toHaveLength(before + 1);
    expect(JSON.stringify(JSON.parse(posts.at(-1)!.body))).toContain('New contact Zed');

    // Exported for Open-Workflows: trigger first, then the condition and the action.
    const exported = await admin('GET', `/api/automations/${created.json().id}/open-workflows`);
    expect(exported.statusCode).toBe(200);
    const wf = exported.json();
    expect(wf).toMatchObject({ name: 'Tell the team', versions: [], runs: [] });
    expect(wf.steps.map((st: { type: string; name: string }) => [st.type, st.name])).toEqual([
      ['trigger', 'When a Contact is created'],
      ['condition', 'Only when the conditions match'],
      ['action', 'Post to Account team'],
    ]);
    expect(wf.steps.every((st: { config: unknown }) => typeof st.config === 'string')).toBe(true);
    expect((await priya('GET', `/api/automations/${created.json().id}/open-workflows`)).statusCode).toBe(403);
  });

  it('deletes connectors', async () => {
    expect((await admin('DELETE', `/api/connectors/${slackBot}`)).statusCode).toBe(200);
    expect((await admin('GET', '/api/connectors')).json().map((c: { id: string }) => c.id)).not.toContain(slackBot);
  });
});

describe('apps', () => {
  it('downloads a contact as a vCard for Apple Contacts', async () => {
    const res = await james('GET', `/api/records/contact/${ann}/vcard`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/vcard; charset=utf-8');
    expect(res.headers['content-disposition']).toContain('Ann Lee, Jr..vcf');
    const lines = res.body.split('\r\n');
    expect(lines).toEqual(
      expect.arrayContaining(['BEGIN:VCARD', 'VERSION:3.0', 'FN:Ann Lee\\, Jr.', 'N:Lee\\, Jr.;Ann;;;', 'TITLE:VP Operations', 'EMAIL;TYPE=INTERNET:ann@customer.example', 'TEL;TYPE=WORK,VOICE:+1 415 555 0123', 'TEL;TYPE=CELL:+1 415 555 0199', 'END:VCARD']),
    );
    expect((await noah('GET', `/api/records/contact/${ann}/vcard`)).statusCode).toBe(404);
  });

  it('folds long vCard lines without splitting characters', () => {
    const folded = foldLine(`NOTE:${'é'.repeat(60)}`);
    for (const line of folded.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(folded.split('\r\n').map((l, i) => (i ? l.slice(1) : l)).join('')).toBe(`NOTE:${'é'.repeat(60)}`);
    const def = s.metadata.require('account');
    const card = buildVCard(def, { id: 'acc_1', object: 'account', name: 'Acme', ownerId: null, createdAt: '', updatedAt: '2026-01-02T03:04:05.000Z', createdBy: null, updatedBy: null, fields: { name: 'Acme', website: 'acme.example' } }, {}, 'https://crm');
    expect(card).toContain('ORG:Acme\r\n');
    expect(card).toContain('URL:https://acme.example\r\n');
    expect(card).toContain('X-ABShowAs:COMPANY');
  });

  it('sends a record to Kindle as an HTML document', async () => {
    expect(errorOf(await james('POST', `/api/records/contact/${ann}/kindle`, { to: 'james@gmail.example' }))).toEqual([400, 'Enter your Send to Kindle address, which ends in @kindle.com']);
    const res = await james('POST', `/api/records/contact/${ann}/kindle`, { to: 'james_42@kindle.com' });
    expect(res.statusCode).toBe(200);
    const sent = mail.sent.at(-1)!;
    expect(sent.to).toEqual(['james_42@kindle.com']);
    const parsed = await PostalMime.parse(sent.raw);
    expect(parsed.attachments).toHaveLength(1);
    expect(parsed.attachments[0]!.mimeType).toBe('text/html');
    const html = Buffer.from(parsed.attachments[0]!.content as ArrayBuffer).toString('utf8');
    expect(html).toContain('<h1>Ann Lee, Jr.</h1>');
    expect(html).toContain('<tr><th>Title</th><td>VP Operations</td></tr>');
  });

  it('gives each user a secret Jarvis knowledge link', async () => {
    const jamesId = (await principal(s, 'james')).userId!;
    await s.records.create(await principal(s, 'james'), 'activity', { subject: 'Call Ann about renewal', type: 'Call', status: 'Open', due_date: '2026-12-24', related_to: ann });
    const created = await james('POST', '/api/integrations/jarvis-feed');
    const url = new URL(created.json().url);
    expect(url.origin).toBe('https://crm.example.com');
    expect((await james('GET', '/api/integrations/status')).json().jarvisFeed).toEqual({ enabled: true });

    const feed = await app.inject({ method: 'GET', url: url.pathname });
    expect(feed.statusCode).toBe(200);
    expect(feed.headers['content-type']).toBe('text/plain; charset=utf-8');
    expect(feed.body).toContain('titoForce briefing for James');
    expect(feed.body).toContain('- Call: Call Ann about renewal, due 2026-12-24, for Ann Lee, Jr.');
    expect(feed.body).toContain('Open opportunities');
    expect(feed.body.length).toBeLessThan(20_000);
    const row = await s.db.get<{ token_hash: string }>('SELECT token_hash FROM jarvis_feeds WHERE user_id = ?', [jamesId]);
    expect(url.pathname).not.toContain(row!.token_hash);

    // A new link replaces the old one; turning it off removes it.
    const replaced = new URL((await james('POST', '/api/integrations/jarvis-feed')).json().url);
    expect((await app.inject({ method: 'GET', url: url.pathname })).statusCode).toBe(404);
    await james('DELETE', '/api/integrations/jarvis-feed');
    expect((await app.inject({ method: 'GET', url: replaced.pathname })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/jarvis/feed/short.txt' })).statusCode).toBe(404);
  });

  it('saves files to Google Drive and OneDrive', async () => {
    const jamesId = (await principal(s, 'james')).userId!;
    const file = await james('POST', `/api/records/contact/${ann}/attachments`, { fileName: 'Proposal: v2.pdf', contentType: 'application/pdf', data: b64('%PDF-1.4 proposal') });
    expect(file.statusCode).toBe(201);
    const fileId = file.json().id;
    const account = (scope: string, provider: 'google' | 'microsoft') =>
      s.integrations.accounts.insert({
        userId: jamesId,
        provider,
        label: `${provider}@example`,
        address: `james@${provider}.example`,
        settings: { syncEmail: false, syncCalendar: false, unmatched: 'ignore', scope },
        credentials: { kind: 'oauth', accessToken: `${provider}-token`, refreshToken: null, expiresAt: Date.now() + 3_600_000, scope },
      });
    const old = await account('openid email https://www.googleapis.com/auth/gmail.send', 'google');
    expect(errorOf(await james('POST', `/api/attachments/${fileId}/save-to-cloud`, { accountId: old.id }))).toEqual([400, 'google@example cannot store files: reconnect it to allow Google Drive']);
    expect((await james('GET', '/api/integrations/accounts')).json().find((a: { id: string }) => a.id === old.id).capabilities.files).toBe(false);

    http.on('POST', DRIVE_UPLOAD, () => ({ id: 'g1', name: 'Proposal v2.pdf', webViewLink: 'https://drive.google.com/file/d/g1/view' }));
    const google = await account('openid https://www.googleapis.com/auth/drive.file', 'google');
    const saved = await james('POST', `/api/attachments/${fileId}/save-to-cloud`, { accountId: google.id });
    expect(saved.json()).toEqual({ provider: 'google', name: 'Proposal v2.pdf', url: 'https://drive.google.com/file/d/g1/view' });
    const upload = http.find('POST', DRIVE_UPLOAD).at(-1)!;
    expect(upload.url.searchParams.get('uploadType')).toBe('multipart');
    expect(upload.headers.get('authorization')).toBe(['Bearer', 'google-token'].join(' '));
    expect(upload.headers.get('content-type')).toMatch(/^multipart\/related; boundary=/);
    expect(upload.body).toContain('{"name":"Proposal v2.pdf"}');
    expect(upload.body).toContain('%PDF-1.4 proposal');

    http.on('PUT', ONEDRIVE_UPLOAD, () => ({ name: 'Proposal v2.pdf', webUrl: 'https://onedrive.example/p' }));
    const microsoft = await account('Files.ReadWrite Mail.Send', 'microsoft');
    const onedrive = await james('POST', `/api/attachments/${fileId}/save-to-cloud`, { accountId: microsoft.id });
    expect(onedrive.json()).toEqual({ provider: 'microsoft', name: 'Proposal v2.pdf', url: 'https://onedrive.example/p' });
    const put = http.find('PUT', ONEDRIVE_UPLOAD).at(-1)!;
    expect(put.url.pathname).toBe('/v1.0/me/drive/root:/titoForce/Proposal%20v2.pdf:/content');
    expect(put.url.searchParams.get('@microsoft.graph.conflictBehavior')).toBe('rename');
    expect(put.body).toBe('%PDF-1.4 proposal');

    // Other people's accounts are not usable.
    expect((await priya('POST', `/api/attachments/${fileId}/save-to-cloud`, { accountId: google.id })).statusCode).toBe(404);
  });
});

describe('payloads and configuration', () => {
  it('escapes Slack text and limits facts', () => {
    const p = slackPayload({ title: 'A & B', text: '<b>', url: 'https://x', facts: Array.from({ length: 12 }, (_, i) => ({ name: `F${i}`, value: 'v' })) });
    expect(JSON.stringify(p)).toContain('A &amp; B');
    expect(JSON.stringify(p)).toContain('&lt;b&gt;');
    expect(p.text).toBe('A &amp; B: &lt;b&gt;');
    expect(slackPayload({ title: '<!channel>', text: '<@U123> & <https://evil.example|link>' }).text).toBe('&lt;!channel&gt;: &lt;@U123&gt; &amp; &lt;https://evil.example|link&gt;');
    expect(slackPayload({ title: '<!here>' }).text).toBe('&lt;!here&gt;');
    expect((p.blocks as { fields?: unknown[] }[])[2]!.fields).toHaveLength(8);
    const t = teamsPayload({ title: 'Hello' });
    expect(JSON.stringify(t)).not.toContain('actions');
  });

  it('uses SI as an OpenAI-compatible provider', () => {
    expect(resolveAiConfig({ TITO_AI_PROVIDER: 'si', TITO_SI_URL: 'https://si.example.com/', TITO_SI_API_KEY: 'si-key', TITO_AI_MODEL: 'si-large' })).toMatchObject({
      provider: 'openai',
      apiKey: 'si-key',
      baseUrl: 'https://si.example.com/v1',
      model: 'si-large',
    });
    expect(resolveAiConfig({ TITO_AI_PROVIDER: 'si', TITO_SI_URL: 'http://localhost:8080/v1', TITO_AI_MODEL: 'm' })).toMatchObject({ baseUrl: 'http://localhost:8080/v1', apiKey: null });
    expect(() => resolveAiConfig({ TITO_AI_PROVIDER: 'si', TITO_AI_MODEL: 'm' })).toThrow(/TITO_SI_URL/);
    expect(() => resolveAiConfig({ TITO_AI_PROVIDER: 'si', TITO_SI_URL: 'https://si.example.com' })).toThrow(/TITO_AI_MODEL/);
  });
});
