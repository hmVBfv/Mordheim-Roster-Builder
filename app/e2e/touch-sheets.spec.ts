/* The handle of a sheet one only reads, pulled with a finger on the built app: it closes the sheet and leaves no step in the history. A
   sheet one writes in, a mouse, a wide screen and a device without gestures have no handle. */
import { expect, test, type Page } from '@playwright/test';
import { boxOf, noSideScroll, tapTargets, useTheme } from './helpers.ts';
import { drag } from './touch.ts';

const quick = () => test.info().project.name === 'quickbuild';
/** What is on the screen; a picture of the whole page would end the emulated touch in the Chromium of the CI. */
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/${test.info().project.name}-${name}.png` });

const news = (page: Page) => page.getByRole('dialog', { name: "What's new" });
const handle = (page: Page) => page.locator('dialog[open] [data-sheet-handle]');
/** From its card on Home: the button in the header is a wide screen's. */
async function openNews(page: Page) {
  const all = page.getByRole('button', { name: 'All changes' });
  if (!(await all.isVisible())) await page.getByRole('region', { name: "What's new" }).locator('summary').click();
  await all.click();
  await expect(news(page)).toBeVisible();
}
const home = (page: Page) => page.goto(quick() ? '#/home' : './');
async function start(page: Page) {
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
  await home(page);
}
/** Pulls the handle `dy` px down and lets go. */
async function pullDown(page: Page, dy: number, ms?: number) {
  const b = (await boxOf(handle(page)))!;
  const from = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await drag(page, [from, { x: from.x, y: from.y + dy }], { ms });
}

for (const theme of ['ashes', 'codex'] as const) {
  test(`a sheet to read closes when it is pulled down by its handle, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await start(page);
    // a screen before this one, so that Back has somewhere to go
    await page.goto(quick() ? '#/warbands' : 'warbands');
    await home(page);
    await openNews(page);
    const url = page.url();
    const sheet = (await boxOf(news(page)))!;
    const grip = (await boxOf(handle(page)))!;
    expect(grip.height).toBe(24);
    expect(Math.abs(grip.y - sheet.y)).toBeLessThan(3);
    expect(Math.abs(grip.width - sheet.width)).toBeLessThan(3);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-sheet-handle`);

    // too short: it slides back to where it was
    await pullDown(page, 40, 600);
    await expect(news(page)).toBeVisible();
    await expect.poll(async () => (await boxOf(news(page)))!.y).toBe(sheet.y);

    await pullDown(page, 150);
    await expect(news(page)).toBeHidden();
    expect(page.url()).toBe(url);
    await page.waitForFunction(() => !(history.state as { mordheimSheet?: boolean } | null)?.mordheimSheet);
    // Back goes to the screen before and does not open it again
    await page.goBack();
    await expect(page).not.toHaveURL(url);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
  });
}

test('a flick closes it, and it opens again in its place', async ({ page }) => {
  await start(page);
  await openNews(page);
  const at = (await boxOf(news(page)))!.y;
  await pullDown(page, 60, 60);
  await expect(news(page)).toBeHidden();
  await openNews(page);
  expect((await boxOf(news(page)))!.y).toBe(at);
});

test('a sheet to write in has no handle', async ({ page }) => {
  await start(page);
  await page.goto(quick() ? '#/warbands/new' : 'warbands/new');
  await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
  await page.getByRole('combobox', { name: 'City' }).selectOption('midd');
  await page.getByLabel('Name').fill('The Fixed Sheet');
  await page.getByRole('button', { name: 'Start the warband' }).click();
  await page.getByRole('button', { name: 'Rename the warband' }).click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await expect(handle(page)).toBeHidden();
});

test('there is no handle where the gestures are off, and none on a wide screen', async ({ page }) => {
  await start(page);
  await page.setViewportSize({ width: 1180, height: 820 });
  await openNews(page);
  await expect(handle(page)).toBeHidden();
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(handle(page)).toBeVisible();
  await page.evaluate(() => localStorage.setItem('mordheim-gestures', 'off'));
  await page.reload();
  await openNews(page);
  await expect(handle(page)).toHaveCount(0);
});

test.describe('with a mouse', () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false });
  test('there is no handle, in a narrow window neither', async ({ page }) => {
    await start(page);
    await openNews(page);
    await expect(handle(page)).toBeHidden();
    await page.setViewportSize({ width: 600, height: 800 });
    await expect(handle(page)).toBeHidden();
  });
});
