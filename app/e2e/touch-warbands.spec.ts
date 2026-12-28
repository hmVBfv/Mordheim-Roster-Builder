/* The warbands of the list swiped with a finger (ui/swipe/), in both flavours: a warband that is only on this device is asked
   about before it goes, a tap still opens it, and with the gestures off nothing happens. Favourites and the removal of a
   warband the server has need an account: touch-warbands-account.spec.ts. */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { drag, swipe } from './touch.ts';

const SAVE = readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8');

async function importAndList(page: Page) {
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
  await page.goto('./');
  await page.getByRole('button', { name: 'Import a warband' }).first().click();
  await page.getByRole('textbox').fill(SAVE);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeVisible();
  // the Quick Build keeps the page in the address's hash
  await page.goto(test.info().project.name === 'quickbuild' ? '#/warbands' : 'warbands');
}

async function oneWarband(page: Page) {
  await importAndList(page);
  const row = page.locator('[data-swipe-row]').filter({ hasText: 'The Silver Caravan' });
  await expect(row).toBeVisible();
  return row;
}

for (const theme of ['ashes', 'codex'] as const) {
  test(`far left asks before a warband that is only on this device goes, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const row = await oneWarband(page);
    await expect(page.getByRole('note')).toContainText('Swipe a row');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-warbands-swipe-hint`);

    await swipe(page, row, -230);
    const question = page.getByRole('dialog', { name: 'Remove The Silver Caravan?' });
    await expect(question).toBeVisible();
    await expect(page).toHaveURL(/warbands$/);
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(question).toBeHidden();
    await expect(row).toBeVisible();

    await swipe(page, row, -230);
    await question.getByRole('button', { name: 'Remove the warband' }).click();
    await expect(page.getByText('The Silver Caravan removed.')).toBeVisible();
    await expect(row).toHaveCount(0);
  });
}

test('a tap opens the warband as before, a pull never does', async ({ page }) => {
  const row = await oneWarband(page);
  // nobody signed in: no favourites, so there is nothing to the right
  await swipe(page, row, 90);
  await swipe(page, row, -90);
  await expect(page).toHaveURL(/warbands$/);
  await expect(row).toBeVisible();
  await row.getByRole('link').tap();
  await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeVisible();
});

test('with swipe gestures off a pull does nothing', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mordheim-gestures', 'off'));
  await importAndList(page);
  const link = page.getByRole('link', { name: /The Silver Caravan/ });
  await expect(link).toBeVisible();
  await expect(page.locator('[data-swipe-row]')).toHaveCount(0);
  await expect(page.getByRole('note')).toHaveCount(0);
  const box = (await link.boundingBox())!;
  const y = box.y + box.height / 2;
  await drag(page, [
    { x: box.x + box.width - 30, y },
    { x: box.x + box.width - 260, y },
  ]);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(link).toBeVisible();
});
