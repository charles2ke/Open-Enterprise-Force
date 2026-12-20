import { expect, test } from '@playwright/test';
import { signIn, snap } from './helpers.ts';

test('solid backgrounds can be toggled by keyboard and persist in this browser', async ({ page }) => {
  await signIn(page, 'maria');
  await page.goto('/settings');
  const solid = page.getByRole('checkbox', { name: 'Use solid backgrounds' });
  const card = page.locator('.card').filter({ has: solid });
  await expect(solid).not.toBeChecked();
  await expect(card).toHaveCSS('background-color', /^rgba\(.+, 0\.\d+\)$/);
  await snap(page, 'settings-glass');

  await solid.focus();
  await page.keyboard.press('Space');
  await expect(solid).toBeChecked();
  await expect(solid).toHaveCSS('outline-style', 'solid');
  await expect(card).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.reload();
  await expect(solid).toBeChecked();
  await expect(page.getByRole('banner')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await snap(page, 'settings-solid');
  await solid.uncheck();
  await expect(card).toHaveCSS('background-image', /linear-gradient/);
});

test('system accessibility preferences override glass without changing the saved choice', async ({ page }) => {
  await signIn(page, 'maria');
  await page.goto('/settings');
  const banner = page.getByRole('banner');
  await expect(banner).toHaveCSS('background-image', /linear-gradient/);
  await page.emulateMedia({ contrast: 'more' });
  await expect(banner).toHaveCSS('background-image', 'none');
  await page.emulateMedia({ contrast: 'no-preference', forcedColors: 'active' });
  await expect(banner).toHaveCSS('background-image', 'none');
  await page.emulateMedia({ forcedColors: 'none' });
  await expect(banner).toHaveCSS('background-image', /linear-gradient/);
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  await expect(banner).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.getByRole('checkbox', { name: 'Use solid backgrounds' })).not.toBeChecked();
});

test('glass remains enabled when reduced-transparency is unrecognized', async ({ page }) => {
  await signIn(page, 'maria');
  await page.goto('/settings');
  const updated = await page.evaluate(() => {
    let count = 0;
    const visit = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if (rule instanceof CSSMediaRule && rule.media.mediaText.includes('prefers-reduced-transparency')) {
          rule.media.mediaText = rule.media.mediaText.replaceAll('prefers-reduced-transparency', 'unrecognized-transparency');
          count++;
        }
        if (rule instanceof CSSGroupingRule) visit(rule.cssRules);
      }
    };
    for (const sheet of document.styleSheets) visit(sheet.cssRules);
    return count;
  });
  expect(updated).toBeGreaterThan(0);
  await expect(page.getByRole('banner')).toHaveCSS('background-image', /linear-gradient/);
});

test('focus outlines and overlay blur follow the active layout', async ({ page }) => {
  await signIn(page, 'maria');
  await page.goto('/app/sales');
  await page.keyboard.press('Tab');
  const search = page.getByRole('combobox', { name: 'Search' });
  await search.focus();
  await expect(search).toHaveCSS('outline-style', 'solid');
  await search.fill('account');
  await expect(page.locator('#global-search-results')).toHaveCSS('backdrop-filter', /blur/);
  await page.keyboard.press('Escape');

  await page.getByRole('banner').getByRole('button', { name: 'Ask AI' }).click();
  const panel = page.getByRole('complementary', { name: 'AI assistant' });
  const message = panel.locator('textarea');
  await message.focus();
  await expect(message).toHaveCSS('outline-style', 'solid');
  await expect(panel).toHaveCSS('backdrop-filter', 'none');
  await page.setViewportSize({ width: 1000, height: 900 });
  await expect(panel).toHaveCSS('backdrop-filter', /blur/);
  await snap(page, 'floating-ai-glass');

  await signIn(page, 'admin');
  await page.goto('/setup/users');
  await expect(page.getByRole('switch').first().locator('span')).toHaveCSS('backdrop-filter', 'none');
});

test('answers a pipeline question with the offline agent engine', async ({ page }) => {
  await signIn(page, 'maria');
  await page.goto('/app/sales');
  await page.getByRole('banner').getByRole('button', { name: 'Ask AI' }).click();

  const panel = page.getByRole('complementary', { name: 'AI assistant' });
  await expect(panel.getByText('Offline mode')).toBeVisible();
  await panel.getByRole('button', { name: "What's our pipeline?" }).click();
  await expect(panel.getByText(/Open pipeline: \$[\d,]+/)).toBeVisible();
  await expect(panel.getByText(/tool calls? · offline/)).toBeVisible();
  await snap(page, '07-agent-chat');
});

test('lists agents and their recent runs', async ({ page }) => {
  await signIn(page, 'maria');
  await page.goto('/agents');
  await expect(page.getByRole('heading', { name: 'titoForce Copilot' }).first()).toBeVisible();
  await expect(page.getByText('Deal Coach').first()).toBeVisible();
  await snap(page, '08-agents');
});

test('shows the org chart and finds people by name', async ({ page }) => {
  await signIn(page, 'hannah');
  await page.goto('/org-chart');
  await expect(page.getByRole('heading', { name: 'Org chart' })).toBeVisible();
  await expect(page.getByRole('tree').getByText('Olivia Bennett')).toBeVisible();
  await snap(page, '09-org-chart');

  await page.getByPlaceholder('Search people…').fill('Priya');
  await expect(page.getByText('Priya Patel')).toBeVisible();
  await expect(page.getByText('Olivia Bennett')).toBeVisible(); // manager chain breadcrumb
});
