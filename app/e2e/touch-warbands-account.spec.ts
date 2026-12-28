/* The warbands of an account swiped with a finger: right favours, left takes that away, far left removes with Undo
   (ui/swipe/); held, a row offers the same. Campaign app only: the Quick Build has no accounts. */
import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, serverWarband } from './play.ts';
import { hold, swipe } from './touch.ts';

async function account(page: Page) {
  const srv = await playServer(page);
  serverWarband(srv, 'The Ardent Caravan');
  await page.goto('warbands');
  const all = page.locator('[data-swipe-row]').filter({ hasText: 'The Ardent Caravan' });
  await expect(all).toHaveCount(1);
  // the choices under the warband have arrived: only then can a favourite be set
  await expect(page.getByRole('button', { name: 'Favourite The Ardent Caravan' })).toBeEnabled();
  return all;
}

/* A pull that is not let go yet, for a picture of its strip. */
async function pullAndHold(page: Page, row: ReturnType<Page['locator']>, dx: number, name: string) {
  const box = (await row.locator('[data-swipe-head]').boundingBox())!;
  const x = dx < 0 ? box.x + box.width - 30 : box.x + 30;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const at = (type: 'touchStart' | 'touchMove' | 'touchCancel', px?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: px === undefined ? [] : [{ x: px, y }] });
  await at('touchStart', x);
  for (let i = 1; i <= 10; i++) await at('touchMove', x + (dx * i) / 10);
  await expect(row.locator('[data-swipe-head] > [aria-hidden="true"]')).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-${name}.png` });
  await at('touchCancel');
  await cdp.detach();
}

for (const theme of ['ashes', 'codex'] as const) {
  test(`right favours a warband, left takes it out again, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const rows = await account(page);
    await pullAndHold(page, rows.first(), 100, `${theme}-warbands-pull-right`);
    await pullAndHold(page, rows.first(), -230, `${theme}-warbands-pull-far`);

    await swipe(page, rows.first(), 90);
    const favourites = page.getByRole('region', { name: 'Favourites' });
    await expect(favourites.getByRole('link', { name: /The Ardent Caravan/ })).toBeVisible();
    await expect(page).toHaveURL(/warbands$/);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-warbands-swiped-favourite`);

    await swipe(page, favourites.locator('[data-swipe-row]'), -90);
    await expect(favourites).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Favourite The Ardent Caravan' })).toBeVisible();
  });
}

test('far left removes a warband the server has, and Undo brings it back', async ({ page }) => {
  const row = await account(page);
  await swipe(page, row, -230);
  await expect(page.getByText('The Ardent Caravan removed.')).toBeVisible();
  await expect(row).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(row).toHaveCount(1);
});

test('held, a warband offers its actions', async ({ page }) => {
  const row = await account(page);
  await hold(page, row);
  const menu = page.getByRole('dialog', { name: 'The Ardent Caravan' });
  await expect(menu.getByRole('button', { name: 'Remove the warband' })).toBeVisible();
  await tapTargets(page);
  await shot(page, 'warbands-row-menu');
  await menu.getByRole('button', { name: 'Favourite The Ardent Caravan' }).click();
  await expect(page.getByRole('region', { name: 'Favourites' })).toBeVisible();
});
