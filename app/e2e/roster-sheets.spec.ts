/* The roster's sheets on a small desktop window: each step of a sheet starts at its top, the names in the equipment lists have room, Escape
   closes a bubble before the sheet under it, and a Hired Sword's card names what he carries. */
import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, shot, unit, useTheme } from './helpers.ts';

test.use({ viewport: { width: 1024, height: 768 }, hasTouch: false, isMobile: false, deviceScaleFactor: 1 });

async function load(page: Page, save: object, name: string) {
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
  await useTheme(page, 'ashes');
  await page.goto('./');
  await page.getByRole('button', { name: 'Import a warband' }).first().click();
  await page.getByRole('textbox').fill(JSON.stringify(save));
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

test('the second step of Recruit starts at its top', async ({ page }) => {
  await load(page, { wb: 'possessed', name: 'The Cult', models: [], format: 2 }, 'The Cult');
  await page.getByRole('button', { name: '+ Recruit' }).click();
  const sheet = page.getByRole('dialog');
  // as a player who has scrolled down the list to find him
  await sheet.evaluate((d) => (d.scrollTop = d.scrollHeight));
  await sheet.getByRole('button', { name: /^Mutants?\b/ }).click();
  await expect(sheet.getByRole('heading', { name: 'Mutant: his mutation' })).toBeVisible();
  expect(await sheet.evaluate((d) => d.scrollTop)).toBe(0);
});

test('the equipment lists give a name its room, and Escape closes the bubble first', async ({ page }) => {
  await load(
    page,
    { wb: 'possessed', name: 'The Cult', models: [{ uid: 1, uid_def: 'mag', qty: 1 }], format: 2 },
    'The Cult',
  );
  const card = await unit(page, 'Magister', 'Gear');
  await card
    .getByRole('button', { name: /equipment/i })
    .first()
    .click();
  const sheet = page.getByRole('dialog', { name: /^Equipment/ });
  const names = sheet.getByRole('region', { name: 'Buy from the list' }).getByRole('rowheader');
  // a name stands on one line: the column was some 60 px wide and broke "Double-handed weapon" in three
  expect(await names.count()).toBeGreaterThan(5);
  const broken = await names.evaluateAll((cells) =>
    cells
      .filter((c) => {
        const range = document.createRange();
        range.selectNodeContents(c.firstChild!);
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1;
      })
      .map((c) => c.textContent),
  );
  expect(broken).toEqual([]);
  await noSideScroll(page);
  await shot(page, 'ashes-equipment-names');
  const tip = sheet.getByRole('button', { name: 'Double-handed weapon', exact: true });
  await tip.click();
  await expect(sheet.getByRole('tooltip')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet.getByRole('tooltip')).toBeHidden();
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
});

test('a Hired Sword’s card says what he carries, apart from his rules', async ({ page }) => {
  await load(
    page,
    { wb: 'possessed', name: 'The Cult', models: [], hired: [{ key: 'ogre', uid: 'hs1', exp: 0 }], format: 2 },
    'The Cult',
  );
  const card = await unit(page, 'Ogre Bodyguard');
  const section = (name: string) => card.locator('section').filter({ has: page.getByRole('heading', { name }) });
  await expect(section('Equipment')).toContainText('Light Armour');
  await expect(section('Special rules')).toContainText('Large');
  await shot(page, 'ashes-hired-card');
});
