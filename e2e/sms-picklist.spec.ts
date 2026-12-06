import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test('offers the text composer for a mixed-case SMS activity type', async ({ page }) => {
  await signIn(page, 'maria');
  const response = await page.request.post('/api/records/contact', { data: { fields: { first_name: 'Sms', last_name: 'Picklist', phone: '+14155550123' } } });
  expect(response.status()).toBe(201);
  const { record } = await response.json();

  await page.route('**/api/objects', async (route) => {
    const original = await route.fetch();
    const objects = await original.json();
    const activity = objects.find((o: { apiName: string }) => o.apiName === 'activity');
    const type = activity.fields.find((f: { apiName: string }) => f.apiName === 'type');
    type.options.find((o: { value: string }) => o.value === 'SMS').value = 'Sms';
    await route.fulfill({ response: original, json: objects });
  });
  await page.goto(`/r/${record.id}`);
  await page.getByRole('radio', { name: 'Sms', exact: true }).click();
  const composer = page.getByRole('form', { name: 'Send a text message' });
  await expect(composer.getByLabel('To', { exact: true })).toHaveValue('+14155550123');
  await expect(composer.getByRole('button', { name: 'Send text' })).toBeVisible();
});
