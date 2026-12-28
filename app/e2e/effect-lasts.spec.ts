/* A player's own effect with a time and a special rule, at phone size in all three themes: entered in the form, on the row, on the card. */
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, tapTargets, unit, useTheme } from './helpers.ts';

const SAVE = readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8');

for (const theme of ['ashes', 'codex', 'chronicle']) {
  test(`an effect for the next battle only is entered and ended in ${theme}`, async ({ page }) => {
    await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
    await useTheme(page, theme);
    await page.goto('./');
    await page.getByRole('button', { name: 'Import a warband' }).first().click();
    await page.getByRole('textbox').fill(SAVE);
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    const card = await unit(page, 'Ulrich the Grey', 'Skills & injuries');
    await card.getByRole('button', { name: '+ Add effect' }).click();
    const add = page.getByRole('dialog', { name: 'Lasting effect for Ulrich the Grey' });
    await add.getByRole('button', { name: /^Own effect/ }).click();
    await add.getByRole('textbox', { name: 'Name' }).fill('Drugged');
    // the widest state of the form: a number of battles to set
    await add.getByRole('combobox', { name: 'Lasts' }).selectOption('A number of battles');
    await expect(add.getByRole('group', { name: 'Battles' })).toBeVisible();
    await add.getByRole('checkbox', { name: 'Stupidity' }).check();
    await add.getByRole('button', { name: 'T: one less' }).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-effect-lasts-form`);
    await add.getByRole('combobox', { name: 'Lasts' }).selectOption('Next battle only');
    await expect(add.getByRole('group', { name: 'Battles' })).toBeHidden();
    await add.getByRole('button', { name: 'Add it' }).click();
    await expect(add).toBeHidden();

    const list = card.getByRole('list', { name: 'Lasting effects of Ulrich the Grey' });
    await expect(list.getByText('T −1, Stupidity')).toBeVisible();
    await expect(list.getByText('For the next battle only')).toBeVisible();
    await expect(page.getByText('Drugged (T −1, Stupidity)').first()).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-effect-lasts-card`);
    await list.getByRole('button', { name: 'Drugged', exact: true }).click();
    await expect(page.getByRole('tooltip')).toContainText('Leadership test');
    await page.keyboard.press('Escape');
    // no battle is counted outside a campaign: the player says that it is over
    await list.getByRole('button', { name: 'Ended: Drugged of Ulrich the Grey' }).click();
    await expect(list).toHaveCount(0);
  });
}
