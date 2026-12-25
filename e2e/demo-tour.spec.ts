import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

let tourUrl: string;
let output: string;

test.beforeAll(() => {
  output = mkdtempSync(join(tmpdir(), 'demo-tour-'));
  execFileSync(process.execPath, ['scripts/build-pages.ts', output]);
  tourUrl = pathToFileURL(join(output, 'demo', 'index.html')).href;
});

test.afterAll(() => {
  if (output) rmSync(output, { recursive: true, force: true });
});

test('header links have sufficient contrast throughout the gradient', async ({ page }) => {
  await page.goto(tourUrl);
  const minimum = await page.locator('header').evaluate((header) => {
    const colors = [...getComputedStyle(header).backgroundImage.matchAll(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/g)]
      .map((match) => match.slice(1).map(Number));
    if (colors.length !== 2) throw new Error('Expected two gradient colors');
    let min = Infinity;
    for (let i = 0; i <= 100; i++) {
      const linear = colors[0]!.map((value, channel) => {
        const c = (value + (colors[1]![channel]! - value) * i / 100) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      const luminance = 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
      min = Math.min(min, 1.05 / (luminance + 0.05));
    }
    return min;
  });
  await expect(page.locator('header nav a').first()).toHaveCSS('color', 'rgb(255, 255, 255)');
  expect(minimum).toBeGreaterThanOrEqual(4.5);
});

for (const viewport of [{ width: 390, height: 600 }, { width: 1440, height: 900 }]) {
  test(`navigation keeps the page in place and the selected sidebar item visible at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(tourUrl);
    const next = page.locator('#next');
    await next.scrollIntoViewIfNeeded();
    if (viewport.width === 390) {
      await page.evaluate(() => window.scrollTo(0, document.querySelector('#next')!.getBoundingClientRect().top + window.scrollY - 30));
    }
    const initialScroll = await page.evaluate(() => window.scrollY);
    if (viewport.width === 390) expect(initialScroll).toBeGreaterThan(0);
    const aside = page.locator('aside');
    const count = await aside.locator('button').count();
    for (let i = 1; i < count; i++) await next.click();
    expect(await page.evaluate(() => window.scrollY)).toBe(initialScroll);
    expect(await aside.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await aside.evaluate((el) => {
      const selected = el.querySelector('button[aria-current="step"]')!.getBoundingClientRect();
      const top = el.getBoundingClientRect().top + el.clientTop;
      return selected.top >= top && selected.bottom <= top + el.clientHeight;
    })).toBe(true);

    await page.keyboard.press('ArrowLeft');
    expect(await page.evaluate(() => window.scrollY)).toBe(initialScroll);
    await expect(page.locator('#position')).toHaveText(`${count - 1} of ${count}`);
    await page.locator('#prev').click();
    await page.keyboard.press('ArrowRight');
    expect(await page.evaluate(() => window.scrollY)).toBe(initialScroll);
    await expect(page.locator('#position')).toHaveText(`${count - 1} of ${count}`);
  });
}
