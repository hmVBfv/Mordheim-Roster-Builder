/* A hint the mouse reads by resting on it, a finger reads by holding it: here the rules text of an item in the Trading Post. A tap
   buys as before. */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { boxOf, noSideScroll, tapTargets, useTheme } from './helpers.ts';
import { hold } from './touch.ts';

const SAVE = JSON.parse(readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8')) as {
  campaign: object;
};
// a warband that has fought, so the Trading Post sells
const FOUGHT = JSON.stringify({ ...SAVE, campaign: { ...SAVE.campaign, round: 1 } });

/** What is on the screen; a picture of the whole page would end the emulated touch in the Chromium of the CI. */
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/${test.info().project.name}-${name}.png` });

async function toTradingPost(page: Page) {
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
  await page.goto(test.info().project.name === 'quickbuild' ? '#/warbands' : './');
  await page.getByRole('button', { name: 'Import a warband' }).first().click();
  await page.getByRole('textbox').fill(FOUGHT);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeVisible();
  await page.getByRole('link', { name: 'Trade' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Trading Post' })).toBeVisible();
}

for (const theme of ['ashes', 'codex'] as const) {
  test(`holding an item of the Trading Post shows its rules, a tap still buys, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await toTradingPost(page);
    const item = page.getByRole('list', { name: 'Common items' }).locator('button[title]').first();
    const text = (await item.getAttribute('title'))!;
    const bubble = page.getByRole('tooltip');

    await hold(page, item);
    await expect(bubble).toHaveText(text);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    // above the item, inside the screen
    const [b, i] = [(await boxOf(bubble))!, (await boxOf(item))!];
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(360);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.y + b.height <= i.y || b.y >= i.y + i.height).toBe(true);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-held-hint`);

    // the next touch closes it and counts as usual
    await item.tap();
    await expect(bubble).toHaveCount(0);
    await expect(page.locator('dialog[open]')).toBeVisible();
  });
}

test('the hint goes by itself, and when the page is scrolled', async ({ page }) => {
  await toTradingPost(page);
  const item = page.getByRole('list', { name: 'Common items' }).locator('button[title]').first();
  const bubble = page.getByRole('tooltip');
  await hold(page, item);
  await expect(bubble).toBeVisible();
  await expect(bubble).toHaveCount(0, { timeout: 6000 });
  await hold(page, item);
  await expect(bubble).toBeVisible();
  await page.evaluate(() => window.scrollBy(0, 100));
  await expect(bubble).toHaveCount(0);
});
