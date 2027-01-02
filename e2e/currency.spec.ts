import { expect, test } from '@playwright/test';
import type { ObjectDef } from '@titoforce/shared';
import { inputCurrency, setCurrencies } from '../apps/web/src/lib/format.ts';
import { PASSWORD, snap } from './helpers.ts';

test('form currency overrides only use active document currencies', () => {
  setCurrencies({ corporate: 'USD', active: ['USD', 'EUR'], enabled: true });
  try {
    const def = (apiName: string, isCustom = false, customField = false) => ({
      apiName, isCustom, fields: [{ apiName: 'currency_code', type: 'text', label: 'Currency', isCustom: customField }],
    }) as ObjectDef;
    expect(inputCurrency(def('custom_item', true), { currency_code: 'internal' })).toBe('USD');
    expect(inputCurrency(def('custom_item', true), { currency_code: 'EUR' })).toBe('USD');
    expect(inputCurrency(def('invoice', true), { currency_code: 'EUR' })).toBe('USD');
    expect(inputCurrency(def('invoice', false, true), { currency_code: 'EUR' })).toBe('USD');
    expect(inputCurrency({ ...def('invoice'), fields: [] }, { currency_code: 'EUR' })).toBeNull();
    expect(inputCurrency(def('invoice_line'), { currency_code: 'EUR' })).toBeNull();
    expect(inputCurrency(def('invoice'), { currency_code: 'EUR' })).toBe('EUR');
    expect(inputCurrency(def('invoice'), { currency_code: 'GBP' })).toBeNull();
    expect(inputCurrency(def('invoice'), { currency_code: 'internal' })).toBeNull();
    expect(inputCurrency(def('invoice'), {})).toBeNull();
    setCurrencies({ corporate: 'USD', active: ['USD'], enabled: false });
    expect(inputCurrency(def('invoice'), { currency_code: 'EUR' })).toBe('USD');
  } finally {
    setCurrencies({ corporate: 'USD', active: ['USD'], enabled: false });
  }
});

// Several currencies can't be turned off again, so this runs in an organization of its own.
test('an administrator adds a currency, refreshes rate changes across tabs, and works with documents in it', async ({ page }) => {
  test.setTimeout(90_000);
  const slug = `currency-${Date.now() % 1_000_000}`;
  const headers = { 'x-tito-org': slug };
  const signup = await page.request.post('/api/signup', { data: { organization: slug, organizationName: 'Rhine Supplies', name: 'Lena Novak', email: 'lena@rhine.example', password: PASSWORD, demo: false } });
  expect(signup.ok(), await signup.text()).toBe(true);
  await page.goto(`/?org=${slug}`);
  await expect(page.getByRole('button', { name: 'User menu' })).toBeVisible();

  await page.goto('/setup/currencies');
  await expect(page.getByText('All amounts are in USD.')).toBeVisible();
  await page.getByRole('button', { name: 'Add currency' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a currency' });
  await dialog.getByLabel('Currency', { exact: false }).selectOption('EUR');
  await dialog.getByLabel('Value of 1 EUR in USD').fill('1.1');
  await dialog.getByRole('button', { name: 'Add currency' }).click();
  await expect(dialog).toBeHidden();
  const euro = page.getByRole('region', { name: 'EUR' });
  await euro.getByLabel('Starting on').fill('2025-03-01');
  await euro.getByLabel('Value of 1 EUR in USD').fill('1.25');
  await euro.getByRole('button', { name: 'Set rate' }).click();
  await expect(euro.getByRole('listitem')).toHaveCount(2);
  await expect(euro.getByRole('listitem').first()).toContainText('1.25 USD');
  await expect(page.getByLabel('Corporate currency')).toBeDisabled();
  await snap(page, '26a-currencies');

  const create = async (object: string, fields: Record<string, unknown>) => {
    const res = await page.request.post(`/api/records/${object}`, { headers, data: { fields } });
    expect(res.ok(), await res.text()).toBe(true);
    return ((await res.json()) as { record: { id: string } }).record.id;
  };
  const account = await create('account', { name: 'Kölner Werke' });
  const day = new Date().toISOString().slice(0, 10);
  await create('opportunity', { name: 'Dollar deal', account, stage: 'Prospecting', close_date: day, amount: 100 });

  const customObject = await page.request.post('/api/objects', { headers, data: { label: 'Cost Note', pluralLabel: 'Cost Notes' } });
  expect(customObject.ok(), await customObject.text()).toBe(true);
  const { apiName: object } = (await customObject.json()) as { apiName: string };
  for (const field of [{ label: 'Currency Code', type: 'text' }, { label: 'Cost', type: 'currency' }]) {
    const response = await page.request.post(`/api/objects/${object}/fields`, { headers, data: field });
    expect(response.ok(), await response.text()).toBe(true);
  }
  const custom = await create(object, { name: 'Internal cost', currency_code: 'internal', cost: 12 });
  await page.goto(`/r/${custom}`);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('dialog').getByLabel('Currency Code')).toHaveValue('internal');
  await expect(page.getByRole('dialog').getByText('$', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');

  // The form names the currency chosen in it.
  await page.goto('/o/opportunity');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Currency', { exact: true }).selectOption('EUR');
  await expect(form.getByText('€', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');

  const deal = await create('opportunity', { name: 'Euro deal', account, stage: 'Prospecting', close_date: day, amount: 1000, currency_code: 'EUR' });
  await page.goto(`/r/${deal}`);
  await expect(page.getByText('€1,000').first()).toBeVisible();
  await snap(page, '26b-euro-opportunity');

  // The board shows each deal in its currency and adds them up in the corporate one.
  await page.goto('/o/opportunity');
  await page.getByRole('radio', { name: 'Kanban' }).click();
  await expect(page.getByText('€1,000').first()).toBeVisible();
  await expect(page.getByText('$1.4K')).toBeVisible();
  await snap(page, '26c-kanban-currencies');

  const beforeResponse = await page.request.get('/api/currencies', { headers });
  expect(beforeResponse.ok()).toBe(true);
  const before = (await beforeResponse.json()) as {
    corporate: string;
    active: string[];
    enabled: boolean;
    rates: { currency: string; startDate: string; rate: number }[];
  };
  expect(before.rates.find((r) => r.currency === 'EUR' && r.startDate === '2025-03-01')?.rate).toBe(1.25);

  // A second tab must refresh both its session and converted totals after a rate-only metadata update.
  const other = await page.context().newPage();
  const settingsTab = await page.context().newPage();
  try {
    const realtimeReady = new Promise<void>((resolve) => {
      other.on('websocket', (socket) => {
        if (!socket.url().includes('/api/realtime')) return;
        socket.on('framereceived', ({ payload }) => {
          if (typeof payload === 'string' && payload.includes('"type":"ready"')) resolve();
        });
      });
    });
    await other.goto(`/o/opportunity?org=${slug}`);
    await other.getByRole('radio', { name: 'Kanban' }).click();
    await expect(other.getByText('$1.4K')).toBeVisible();
    await realtimeReady;
    const settingsReady = new Promise<void>((resolve) => {
      settingsTab.on('websocket', (socket) => {
        if (!socket.url().includes('/api/realtime')) return;
        socket.on('framereceived', ({ payload }) => {
          if (typeof payload === 'string' && payload.includes('"type":"ready"')) resolve();
        });
      });
    });
    await settingsTab.goto(`/setup/currencies?org=${slug}`);
    await expect(settingsTab.getByRole('region', { name: 'EUR' }).getByRole('listitem').first()).toContainText('1.25 USD');
    await settingsReady;

    await page.goto('/setup/currencies');
    const euroRates = page.getByRole('region', { name: 'EUR' });
    await euroRates.getByLabel('Starting on').fill('2025-03-01');
    await euroRates.getByLabel('Value of 1 EUR in USD').fill('2');
    const sessionRefresh = other.waitForResponse((response) => response.url().endsWith('/api/auth/session') && response.request().method() === 'GET');
    await euroRates.getByRole('button', { name: 'Set rate' }).click();
    const refreshedSessionResponse = await sessionRefresh;
    expect(refreshedSessionResponse.ok()).toBe(true);
    expect(((await refreshedSessionResponse.json()) as { currency: { corporate: string; active: string[]; enabled: boolean } }).currency).toEqual({
      corporate: before.corporate,
      active: before.active,
      enabled: before.enabled,
    });
    await expect(other.getByText('$2.1K')).toBeVisible();
    await expect(settingsTab.getByRole('region', { name: 'EUR' }).getByRole('listitem').first()).toContainText('2 USD');

    const afterResponse = await page.request.get('/api/currencies', { headers });
    expect(afterResponse.ok()).toBe(true);
    const after = (await afterResponse.json()) as typeof before;
    expect(after).toMatchObject({ corporate: before.corporate, active: before.active, enabled: before.enabled });
    expect(after.rates.find((r) => r.currency === 'EUR' && r.startDate === '2025-03-01')?.rate).toBe(2);
  } finally {
    await other.close();
    await settingsTab.close();
  }

  await page.goto('/forecast');
  await expect(page.getByText('$2,100').first()).toBeVisible();
});
