import { expect, test } from '@playwright/test';
import { startSmtpRelay } from './fakes.ts';
import { signIn } from './helpers.ts';

test('only preselects a shared inbox sender for its members', async ({ page }) => {
  const relay = await startSmtpRelay();
  try {
    await signIn(page, 'maria');
    const contact = await page.request.post('/api/records/contact', { data: { fields: { first_name: 'Reply', last_name: 'Test', email: 'reply@example.com' } } });
    expect(contact.status()).toBe(201);
    const { record } = await contact.json();
    const sent = await page.request.post('/api/email/send', { data: { recordId: record.id, to: ['reply@example.com'], subject: 'Inbox reply test', body: 'Hello' } });
    expect(sent.status()).toBe(201);

    const inbox = { id: 'test-inbox', name: 'Support', address: 'support@example.com', accountId: 'test-inbox-account' };
    let member = false;
    await page.route('**/api/integrations/status', async (route) => {
      const response = await route.fetch();
      const status = await response.json();
      await route.fulfill({ response, json: { ...status, inboxes: member ? [inbox] : [] } });
    });
    await page.route(`**/api/records/contact/${record.id}/timeline`, async (route) => {
      const response = await route.fetch();
      const timeline = await response.json();
      for (const item of timeline.items) if (item.email?.subject === 'Inbox reply test') item.email.inbox = inbox;
      await route.fulfill({ response, json: timeline });
    });

    await page.goto(`/r/${record.id}`);
    await page.getByRole('button', { name: 'Reply to “Inbox reply test”' }).click();
    const form = page.getByRole('form', { name: 'Email', exact: true });
    await form.getByLabel('Message', { exact: true }).fill('Reply from my sender');
    const request = page.waitForRequest((req) => req.url().endsWith('/api/email/send') && req.method() === 'POST');
    await form.getByRole('button', { name: 'Send', exact: true }).click();
    expect((await request).postDataJSON().accountId).toBeNull();
    await expect(page.getByText('Email sent', { exact: true })).toBeVisible();

    member = true;
    await page.reload();
    await page.getByRole('button', { name: 'Reply to “Inbox reply test”' }).click();
    const sender = form.getByRole('combobox');
    await expect(sender).toHaveValue(inbox.accountId);
    await sender.selectOption('');
    await expect(sender).toHaveValue('');
  } finally {
    await relay.close();
  }
});
