/* A returning test outside a campaign (Rob, 28.12.2026): no round moves on there, so the card offers the roll again as soon as it is settled, and the
   history counts the rolls. */
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { dice } from './dice.ts';
import { noSideScroll, shot, tapTargets, unit, useTheme } from './helpers.ts';

const SAVE = readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8');

for (const theme of ['ashes', 'codex', 'chronicle']) {
  test(`a warband in no campaign rolls a returning test twice in a row in ${theme}`, async ({ page }) => {
    await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
    await useTheme(page, theme);
    await page.goto('./');
    await page.getByRole('button', { name: 'Import a warband' }).first().click();
    await page.getByRole('textbox').fill(SAVE);
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    const card = await unit(page, 'Ulrich the Grey', 'Skills & injuries');
    await card.getByRole('button', { name: '+ Add effect' }).click();
    const add = page.getByRole('dialog', { name: 'Lasting effect for Ulrich the Grey' });
    await add.getByRole('button', { name: /^Nurgle's Rot/ }).click();
    await add.getByRole('button', { name: "Add Nurgle's Rot" }).click();
    await expect(add).toBeHidden();

    const list = card.getByRole('list', { name: 'Lasting effects of Ulrich the Grey' });
    const roll = page.getByRole('dialog', { name: "Nurgle's Rot" });
    await list.getByRole('button', { name: "Roll for Nurgle's Rot" }).click();
    await dice(roll, 'D6', [5]);
    await roll.getByRole('button', { name: 'Settle it' }).click();
    await expect(list.getByText('Rolled once · roll again before the next battle')).toBeVisible();
    await expect(list.getByText('Roll 1: Test failed (rolled 5): T −1.')).toBeVisible();

    await list.getByRole('button', { name: "Roll again for Nurgle's Rot" }).click();
    await dice(roll, 'D6', [1]);
    await roll.getByRole('button', { name: 'Settle it' }).click();
    await expect(list.getByText('Rolled 2 times · roll again before the next battle')).toBeVisible();
    await expect(list.getByText('Roll 2: Test passed (rolled 1).')).toBeVisible();
    await list.getByText('History (1)').click();
    await expect(list.getByText('Roll 1: Test failed (rolled 5): T −1.')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-effect-again`);

    // Undo takes back the last roll alone
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(list.getByText('Rolled once · roll again before the next battle')).toBeVisible();
    await expect(list.getByText('Roll 2: Test passed (rolled 1).')).toHaveCount(0);
  });
}
