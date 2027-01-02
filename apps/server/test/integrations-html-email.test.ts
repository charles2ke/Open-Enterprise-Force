import type { SendEmailResult } from '@titoforce/shared';
import type { FastifyInstance } from 'fastify';
import PostalMime from 'postal-mime';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { cleanEmailHtml, htmlText, renderHtml } from '../src/integrations/html-email.ts';
import type { Services } from '../src/services.ts';
import { createTestServices, principal } from './helpers.ts';
import { type ApiClient, FakeMailServer, INTEGRATION_ENV, signIn } from './integration-fakes.ts';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

let s: Services;
let app: FastifyInstance;
const mail = new FakeMailServer();
const as: Record<string, ApiClient> = {};
let ann: string;

beforeAll(async () => {
  s = await createTestServices({ env: INTEGRATION_ENV, mailTransport: mail.transport, imapFactory: mail.imap });
  app = await buildApp(s);
  for (const key of ['admin', 'james']) as[key] = await signIn(app, key);
  ann = (await s.records.create(await principal(s, 'james'), 'contact', { first_name: 'Ann <b>', last_name: 'Customer', title: 'CFO', email: 'ann@customer.example' })).id;
});
afterAll(async () => {
  await app?.close();
  await s?.close();
});

async function send(html: string, extra: Record<string, unknown> = {}): Promise<SendEmailResult> {
  const res = await as.james!('POST', '/api/email/send', { recordId: ann, to: ['ann@customer.example'], subject: 'Hello', body: 'ignored', html, ...extra });
  expect(res.statusCode).toBe(201);
  return res.json();
}
const lastSent = () => PostalMime.parse(mail.sent.at(-1)!.raw);
const text = (value: string | undefined) => (value ?? '').replace(/\r\n/g, '\n').trim();

describe('formatted emails', () => {
  it('removes everything but formatting, links and images', () => {
    expect(cleanEmailHtml('<p onclick="x()" style="color: red; position: fixed">Hi <script>alert(1)</script><b>Ann</b></p>')).toBe('<p style="color:red">Hi <b>Ann</b></p>');
    expect(cleanEmailHtml('<a href="javascript:alert(1)">x</a><iframe src="https://a.example"></iframe>')).toBe('<a>x</a>');
    expect(cleanEmailHtml('<a href="java&#10;script:alert(1)">x</a>')).toBe('<a>x</a>');
    expect(cleanEmailHtml('a<img src="data:image/svg+xml;base64,AAAA"><img src="data:text/html;base64,AAAA"><img src="//a.example/x.png">')).toBe('a');
    expect(cleanEmailHtml('<style>p{}</style><div><br></div>')).toBeNull();
    expect(cleanEmailHtml(null)).toBeNull();
  });

  it('writes links out in the plain-text version', () => {
    expect(htmlText('<p>See <a href="https://a.example/?x=1&amp;y=2"><b>prices</b></a> or <a href="https://a.example">https://a.example</a></p>')).toBe(
      'See prices (https://a.example/?x=1&y=2) or https://a.example',
    );
    expect(htmlText(cleanEmailHtml('<a title="Guide" href="https://example.com/guide">guide</a>')!)).toBe('guide (https://example.com/guide)');
    expect(htmlText(cleanEmailHtml('<a style="color:red" href="https://example.com/guide"><b>guide</b></a>')!)).toBe('guide (https://example.com/guide)');
    expect(htmlText('<a title="href=&quot;https://wrong.example&quot;" href="https://example.com/guide">guide</a>')).toBe('guide (https://example.com/guide)');
  });

  it('fills placeholders in as text, also in links', () => {
    const ctx = { record: { name: '<img src=x onerror=alert(1)>\nLine 2', site: 'javascript:alert(1)', amount: 7, q: '"><script>x</script>' } };
    expect(renderHtml('<p>{{ record.name }}</p>', ctx)).toBe('<p>&lt;img src=x onerror=alert(1)&gt;<br />Line 2</p>');
    expect(renderHtml('<a href="{{ record.site }}">site</a>', ctx)).toBe('<a>site</a>');
    expect(renderHtml('<a href="https://a.example/{{ record.q }}">site</a>', ctx)).not.toContain('<script');
    expect(renderHtml("{{ IF(record.amount &gt; 5, 'big', 'small') }}", ctx)).toBe('big');
  });

  it('sends the formatted message with a plain-text version and its images attached inline', async () => {
    const result = await send(`<p>Hi <b>Ann</b>, <a href="https://a.example/p">prices</a></p><img src="data:image/png;base64,${PNG}" alt="Logo">`);
    expect(result.tracked).toBe(false);
    const parsed = await lastSent();
    expect(text(parsed.text)).toBe('Hi Ann, prices (https://a.example/p)');
    expect(parsed.html).toContain('<p>Hi <b>Ann</b>, <a href="https://a.example/p">prices</a></p>');
    expect(parsed.html).not.toContain('data:');
    expect(parsed.attachments).toHaveLength(1);
    const [image] = parsed.attachments;
    expect([image!.mimeType, image!.disposition]).toEqual(['image/png', 'inline']);
    expect(parsed.html).toContain(`src="cid:${image!.contentId!.replace(/[<>\"]/g, '')}"`);
    expect(Buffer.from(image!.content as ArrayBuffer).toString('base64')).toBe(PNG);
    // The record keeps the readable text.
    const activity = await s.records.get(await principal(s, 'james'), 'activity', result.activityId);
    expect(JSON.stringify(activity)).toContain('Hi Ann, prices (https://a.example/p)');
  });

  it('counts clicks on the links of formatted emails when tracking is on', async () => {
    await as.admin!('PUT', '/api/integrations/settings', { emailTracking: true });
    try {
      const tracked = await send('<p><a href="https://a.example/p?x=1&amp;y=2">prices</a> <a href="mailto:x@a.example">mail</a></p>');
      expect(tracked.tracked).toBe(true);
      const parsed = await lastSent();
      const links = await s.db.all<{ id: string; url: string }>(
        'SELECT l.id, l.url FROM email_links l JOIN email_messages m ON m.id = l.message_id WHERE m.activity_id = ?',
        [tracked.activityId],
      );
      expect(links.map((l) => l.url)).toEqual(['https://a.example/p?x=1&y=2']);
      expect(parsed.html).toContain(`href="https://crm.example.com/api/t/c/${links[0]!.id}"`);
      expect(parsed.html).toContain('href="mailto:x@a.example"');
      expect(parsed.html).toContain('/api/t/o/');
      expect(text(parsed.text)).toContain('prices (https://a.example/p?x=1&y=2)');
      expect((await send('<p><a href="https://a.example/">x</a></p>', { track: false })).tracked).toBe(false);
      expect((await lastSent()).html).not.toContain('/api/t/');
    } finally {
      await as.admin!('PUT', '/api/integrations/settings', { emailTracking: false });
    }
  });

  it('keeps and renders formatted templates, leaving hidden fields empty', async () => {
    const input = { name: 'Rich', object: 'contact', subject: 'Hi', body: '', html: '<p>Dear <b>{{ record.first_name }}</b> ({{ record.title }})</p><script>x</script>' };
    const created = await as.james!('POST', '/api/email-templates', input);
    expect(created.statusCode).toBe(201);
    const template = created.json();
    expect(template).toMatchObject({ html: '<p>Dear <b>{{ record.first_name }}</b> ({{ record.title }})</p>', body: 'Dear {{ record.first_name }} ({{ record.title }})' });
    const render = async () => (await as.james!('POST', `/api/email-templates/${template.id}/render`, { recordId: ann })).json();
    expect(await render()).toEqual({ subject: 'Hi', html: '<p>Dear <b>Ann &lt;b&gt;</b> (CFO)</p>', body: 'Dear Ann <b> (CFO)' });

    const rep = (await s.users.getRole('sales_rep'))!;
    await s.users.upsertRole({ ...rep, permissions: { ...rep.permissions, fields: { contact: { title: 'none' } } } });
    try {
      expect((await render()).html).toBe('<p>Dear <b>Ann &lt;b&gt;</b> ()</p>');
    } finally {
      await s.users.upsertRole(rep);
    }

    const bad = await as.james!('POST', '/api/email-templates', { ...input, name: 'Bad', html: '<p>{{ contact.name }}</p>' });
    expect([bad.statusCode, bad.json().error.code]).toEqual([400, 'invalid_template']);
    // Without html the template is plain text again.
    const plain = await as.james!('PUT', `/api/email-templates/${template.id}`, { name: 'Rich', subject: 'Hi', body: 'Plain' });
    expect(plain.json()).toMatchObject({ html: null, body: 'Plain' });
  });
});
