/* "Misses next battle" switched on by hand asks why (#296). */
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, tapTargets, unit, useTheme } from './helpers.ts';

const SAVE = readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8');

for (const theme of ['ashes', 'codex', 'chronicle']) {
  test(`switching a warrior to "misses next battle" asks why in ${theme}`, async ({ page }) => {
    await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
    await useTheme(page, theme);
    await page.goto('./');
    await page.getByRole('button', { name: 'Import a warband' }).first().click();
    await page.getByRole('textbox').fill(SAVE);
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    const card = await unit(page, 'Ulrich the Grey', 'Overview');
    const next = card.getByRole('group', { name: 'Next battles' });
    await next.getByRole('button', { name: 'Misses next battle' }).click();

    const sheet = page.getByRole('dialog', { name: 'Why does Ulrich the Grey miss it?' });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('radio', { name: 'Another reason' }).check();
    await sheet.getByRole('textbox', { name: 'Reason' }).fill('guarding the camp');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-away-reason`);
    await sheet.getByRole('button', { name: 'Misses next battle' }).click();
    await expect(sheet).toBeHidden();
    await expect(card.getByText(/“guarding the camp”/).first()).toBeVisible();
  });
}
