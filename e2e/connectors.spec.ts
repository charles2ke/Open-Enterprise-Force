// Connectors (Setup › Connectors) and the other app integrations: TitoDocs, Microsoft Teams, Send to Kindle, Apple
// contact cards, the Jarvis knowledge link and the Open-Workflows export. TitoDocs and the mail relay are local
// stand-ins; nothing here reaches Slack, Microsoft or Amazon.
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { expect, type Page, test } from '@playwright/test';
import { startSmtpRelay } from './fakes.ts';
import { email, PASSWORD, signIn, snap } from './helpers.ts';

interface DocsCall {
  method: string;
  path: string;
  cookie: string | undefined;
  body: unknown;
}

/** A TitoDocs stand-in with its sign-in, create-file and sharing endpoints. */
async function startTitoDocs(): Promise<{ url: string; calls: DocsCall[]; close: () => Promise<void> }> {
  const calls: DocsCall[] = [];
  const read = async (req: IncomingMessage) => {
    let raw = '';
    for await (const chunk of req) raw += String(chunk);
    return raw ? (JSON.parse(raw) as unknown) : null;
  };
  const server: Server = createServer((req, res) => {
    void read(req).then((body) => {
      calls.push({ method: req.method ?? '', path: req.url ?? '', cookie: req.headers.cookie, body });
      res.setHeader('content-type', 'application/json');
      if (req.method === 'POST' && req.url === '/api/auth/login') {
        const ok = (body as { username?: string; password?: string }).password === 'docs-e2e-password';
        if (ok) res.setHeader('set-cookie', 'titodocs_session=e2e-session; HttpOnly; Path=/');
        res.statusCode = ok ? 200 : 401;
        return res.end(JSON.stringify(ok ? { user: { username: 'crm-bot' } } : { error: 'Invalid credentials' }));
      }
      if (req.headers.cookie !== 'titodocs_session=e2e-session') {
        res.statusCode = 401;
        return res.end('{"error":"Not signed in"}');
      }
      if (req.method === 'POST' && req.url === '/api/files') return res.end(JSON.stringify({ file: { id: 'doc-e2e-1' } }));
      if (req.method === 'PUT' && req.url === '/api/files/doc-e2e-1/sharing') return res.end('{"ok":true}');
      res.statusCode = 404;
      res.end('{"error":"Not found"}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, calls, close: () => new Promise((resolve) => server.close(() => resolve())) };
}

/** Deletes the connectors with these names, left over from an earlier attempt or this one. */
async function deleteConnectors(page: Page, names: string[]): Promise<void> {
  const list = (await (await page.request.get('/api/connectors')).json()) as { id: string; name: string }[];
  for (const c of list.filter((x) => names.includes(x.name))) expect((await page.request.delete(`/api/connectors/${c.id}`)).ok()).toBe(true);
}

const DOCS = 'Northwind docs';
const TEAMS = 'Sales on Teams';

test('connects TitoDocs and Teams, and uses them, Kindle, vCards, Jarvis and Open-Workflows from titoForce', async ({ page }) => {
  test.setTimeout(120_000);
  const docs = await startTitoDocs();
  const relay = await startSmtpRelay();
  let automationId: string | null = null;
  try {
    await signIn(page, 'admin');
    await deleteConnectors(page, [DOCS, TEAMS]);

    // An administrator adds a TitoDocs server and tests it.
    await page.goto('/setup/connectors');
    await expect(page.getByRole('heading', { name: 'Connectors' })).toBeVisible();
    await page.getByRole('button', { name: 'New connector' }).click();
    const form = page.getByRole('form', { name: 'Connector' });
    await form.getByRole('combobox', { name: 'Type (required)', exact: true }).selectOption({ label: 'TitoDocs' });
    await form.getByRole('textbox', { name: 'Name (required)', exact: true }).fill(DOCS);
    await form.getByRole('textbox', { name: 'Server address (required)', exact: true }).fill(docs.url);
    await form.getByRole('textbox', { name: 'Username (required)', exact: true }).fill('crm-bot');
    await form.getByRole('textbox', { name: 'Password (required)', exact: true }).fill('docs-e2e-password');
    await form.getByRole('combobox', { name: 'Link access', exact: true }).selectOption({ label: 'Comment' });
    await snap(page, 'connectors-new-titodocs');
    await page.getByRole('button', { name: 'Create connector' }).click();
    await expect(page.getByText(`${DOCS} connected`)).toBeVisible();
    const list = page.getByRole('list', { name: 'Connectors' });
    await list.getByRole('button', { name: `Test ${DOCS}` }).click();
    await expect(page.getByText('Signed in to TitoDocs as crm-bot.')).toBeVisible();
    expect(docs.calls.at(-1)).toMatchObject({ method: 'POST', path: '/api/auth/login', body: { username: 'crm-bot', password: 'docs-e2e-password' } });

    // A Teams Workflows webhook; it is not tested, since that would post to Microsoft.
    await page.getByRole('button', { name: 'New connector' }).click();
    await form.getByRole('combobox', { name: 'Type (required)', exact: true }).selectOption({ label: 'Microsoft Teams' });
    await form.getByRole('textbox', { name: 'Name (required)', exact: true }).fill(TEAMS);
    await form.getByRole('textbox', { name: 'Webhook URL (required)', exact: true }).fill('https://prod-00.westus.logic.azure.com/workflows/e2e/triggers/manual/paths/invoke?sig=e2e-not-a-real-signature');
    await page.getByRole('button', { name: 'Create connector' }).click();
    await expect(page.getByText(`${TEAMS} connected`)).toBeVisible();
    await expect(list.getByRole('listitem', { name: TEAMS })).toContainText('prod-00.westus.logic.azure.com');
    // The webhook's secret signature is never shown again.
    await expect(page.getByText('e2e-not-a-real-signature')).toHaveCount(0);
    await page.mouse.move(0, 0);
    await snap(page, 'connectors-setup-list');

    // An automation that posts to Teams, exported for Open-Workflows.
    const teams = ((await (await page.request.get('/api/connectors')).json()) as { id: string; name: string }[]).find((c) => c.name === TEAMS)!;
    const created = await page.request.post('/api/automations', {
      data: {
        name: 'Big deal alert (e2e)',
        description: 'Tells the sales channel about big deals',
        object: 'opportunity',
        trigger: { type: 'created' },
        conditions: { match: 'all', rules: [{ field: 'amount', op: 'gte', value: 100000 }] },
        actions: [{ type: 'post_message', connectorId: teams.id, text: 'New big deal: {{record.name}}' }],
        active: false,
      },
    });
    expect(created.status(), await created.text()).toBe(201);
    automationId = ((await created.json()) as { id: string }).id;
    await page.goto('/setup/automations');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export Big deal alert (e2e) for Open-Workflows' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('big-deal-alert-e2e.open-workflows.json');
    const workflow = JSON.parse(await readFile(await file.path(), 'utf8')) as { name: string; steps: { type: string; name: string }[] };
    expect(workflow.name).toBe('Big deal alert (e2e)');
    expect(workflow.steps.map((s) => s.type)).toEqual(['trigger', 'condition', 'action']);
    expect(workflow.steps[2]!.name).toContain(TEAMS);

    await page.getByRole('button', { name: 'Edit Big deal alert (e2e)' }).click();
    const editor = page.getByRole('dialog');
    const message = editor.getByRole('textbox', { name: 'Message' });
    await message.scrollIntoViewIfNeeded();
    await expect(message).toHaveValue('New big deal: {{record.name}}');
    await expect(editor.getByRole('combobox', { name: 'Channel' })).toHaveValue(teams.id);
    await snap(page, 'connectors-automation-post-message');
    await page.keyboard.press('Escape');

    // Anyone can use them from a record they can see.
    await signIn(page, 'maria');
    await page.goto('/?org=default');
    await expect(page.getByRole('button', { name: 'User menu' })).toBeVisible();
    const res = await page.request.post('/api/records/contact', {
      data: { fields: { first_name: 'Ada', last_name: `Kindle ${Date.now().toString(36)}`, email: `ada.${Date.now().toString(36)}@northwind-e2e.example`, phone: '+14155550123' } },
    });
    expect(res.status()).toBe(201);
    const { record } = (await res.json()) as { record: { id: string; name: string } };
    await page.goto(`/r/${record.id}`);
    await page.getByRole('button', { name: 'More actions' }).click();
    for (const name of ['Share to Slack or Teams', 'Create document in TitoDocs', 'Send to Kindle', 'Download contact card (vCard)', 'Message +14155550123', 'FaceTime +14155550123']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await snap(page, 'connectors-record-menu');

    // A native app uses the device token, not the browser session cookie, to download a contact card.
    const nativeLogin = await page.request.post('/api/auth/login', { data: { email: email('maria'), password: PASSWORD, issueToken: true } });
    expect(nativeLogin.ok()).toBe(true);
    const { token } = (await nativeLogin.json()) as { token: string };
    try {
      await page.evaluate((deviceToken) => {
        Object.assign(window, { Capacitor: { isNativePlatform: () => true } });
        localStorage.setItem('tf.server', location.origin);
        localStorage.setItem('tf.tokens', JSON.stringify({ default: deviceToken }));
      }, token);
      const vcardRequest = page.waitForRequest((request) => request.url().includes(`/api/records/contact/${record.id}/vcard`));
      const vcard = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Download contact card (vCard)' }).click();
      const request = await vcardRequest;
      expect(request.headers()['x-tito-org']).toBe('default');
      expect(request.headers().authorization).toBe('Bearer ' + token);
      const vcardDownload = await vcard;
      expect(vcardDownload.suggestedFilename()).toBe(`${record.name}.vcf`);
      const card = await readFile(await vcardDownload.path(), 'utf8');
      expect(card).toContain('BEGIN:VCARD');
      expect(card).toMatch(/^TEL;TYPE=[A-Z,]+:\+14155550123\r?$/m);
    } finally {
      await page.evaluate(() => {
        delete (window as Window & { Capacitor?: unknown }).Capacitor;
        localStorage.removeItem('tf.server');
        localStorage.removeItem('tf.tokens');
      });
    }

    // A TitoDocs document, shared by link and logged on the timeline.
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('button', { name: 'Create document in TitoDocs' }).click();
    await page.getByRole('button', { name: 'Create document' }).click();
    await expect(page.getByRole('link', { name: 'Open document' })).toHaveAttribute('href', `${docs.url}/d/doc-e2e-1`);
    expect(docs.calls.filter((c) => c.path.startsWith('/api/files'))).toMatchObject([
      { method: 'POST', path: '/api/files', body: { type: 'doc', title: `${record.name} (Contact)` } },
      { method: 'PUT', path: '/api/files/doc-e2e-1/sharing', body: { linkAccess: 'comment' } },
    ]);
    await snap(page, 'connectors-titodocs-document');
    await page.getByRole('button', { name: 'Close' }).last().click();
    await expect(page.getByRole('link', { name: `Document: ${record.name} (Contact)` })).toBeVisible();

    // Send to Kindle, through the organization's mail relay.
    await page.evaluate(() => localStorage.setItem('tf.kindleAddress', 'stale@kindle.com'));
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('button', { name: 'Send to Kindle' }).click();
    const kindleAddress = page.getByRole('textbox', { name: 'Your Send to Kindle address' });
    await expect(kindleAddress).toHaveValue('');
    expect(await page.evaluate(() => localStorage.getItem('tf.kindleAddress'))).toBeNull();
    await kindleAddress.fill('ada_e2e@kindle.com');
    await snap(page, 'connectors-kindle');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('Sent to ada_e2e@kindle.com.')).toBeVisible();
    await expect.poll(() => relay.messages.length).toBe(1);
    expect(await page.evaluate(() => localStorage.getItem('tf.kindleAddress'))).toBeNull();
    expect(relay.messages[0]!.to).toEqual(['ada_e2e@kindle.com']);
    expect(relay.messages[0]!.data).toMatch(/Content-Type: text\/html/i);
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('button', { name: 'Send to Kindle' }).click();
    await expect(page.getByRole('textbox', { name: 'Your Send to Kindle address' })).toHaveValue('');
    await page.getByRole('button', { name: 'Cancel' }).click();

    // A private Jarvis link to a briefing of maria's work.
    await page.goto('/settings');
    const jarvis = page.getByRole('region', { name: 'Jarvis' });
    if (await jarvis.getByRole('button', { name: 'Turn off' }).isVisible()) {
      await jarvis.getByRole('button', { name: 'Turn off' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Turn off' }).click();
    }
    await jarvis.getByRole('button', { name: 'Create link' }).click();
    const link = jarvis.getByRole('textbox', { name: 'Jarvis' });
    await expect(link).toHaveValue(/^http:\/\/127\.0\.0\.1:\d+\/api\/jarvis\/feed\/[\w-]+\.txt$/);
    const feed = await page.request.get(await link.inputValue());
    expect(feed.status()).toBe(200);
    expect(feed.headers()['content-type']).toContain('text/plain');
    await jarvis.scrollIntoViewIfNeeded();
    await snap(page, 'connectors-jarvis-link');
    expect((await page.request.delete('/api/integrations/jarvis-feed')).ok()).toBe(true);
  } finally {
    await relay.close();
    await docs.close();
    await signIn(page, 'admin');
    if (automationId) await page.request.delete(`/api/automations/${automationId}`);
    await deleteConnectors(page, [DOCS, TEAMS]);
  }
});
