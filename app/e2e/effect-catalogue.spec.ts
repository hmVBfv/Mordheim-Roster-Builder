/* The catalogue of lasting effects: the entries of optional rules behind a line of their own, and one whose value the player picks. */
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, tapTargets, unit, useTheme } from './helpers.ts';

const SAVE = readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8');

for (const theme of ['ashes', 'codex', 'chronicle']) {
  test(`a picked value and the optional rules in ${theme}`, async ({ page }) => {
    await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
    await useTheme(page, theme);
    await page.goto('./');
    await page.getByRole('button', { name: 'Import a warband' }).first().click();
    await page.getByRole('textbox').fill(SAVE);
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    const card = await unit(page, 'Ulrich the Grey', 'Skills & injuries');
    await card.getByRole('button', { name: '+ Add effect' }).click();
    const add = page.getByRole('dialog', { name: 'Lasting effect for Ulrich the Grey' });
    await add.getByRole('button', { name: /^From optional rules/ }).click();
    await add.getByRole('button', { name: /^Weakened by wyrdstone/ }).click();
    const settle = add.getByRole('button', { name: 'Add Weakened by wyrdstone' });
    await expect(settle).toBeDisabled();
    await add.getByRole('combobox', { name: 'Which value' }).selectOption('WS');
    await noSideScroll(page);
    await tapTargets(page);
    await settle.scrollIntoViewIfNeeded();
    await shot(page, `${theme}-effect-pick`);
    await settle.click();
    const list = card.getByRole('list', { name: 'Lasting effects of Ulrich the Grey' });
    await expect(list.getByText('WS −1', { exact: true })).toBeVisible();
  });
}
