/* A lasting effect on the card is one short line, and the roll says what it will do before it is settled – at phone size, in all three themes. */
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { dice } from './dice.ts';
import { noSideScroll, shot, tapTargets, unit, useTheme } from './helpers.ts';

const SAVE = JSON.parse(readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8')) as {
  campaign: object;
};
/* after its first battle */
const FOUGHT = JSON.stringify({ ...SAVE, campaign: { ...SAVE.campaign, round: 1 } });

for (const theme of ['ashes', 'codex', 'chronicle']) {
  test(`an effect on the card stays short in ${theme}`, async ({ page }) => {
    await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
    await useTheme(page, theme);
    await page.goto('./');
    await page.getByRole('button', { name: 'Import a warband' }).first().click();
    await page.getByRole('textbox').fill(FOUGHT);
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    const card = await unit(page, 'Ulrich the Grey', 'Skills & injuries');
    const add = page.getByRole('dialog', { name: 'Lasting effect for Ulrich the Grey' });
    for (const name of ["Nurgle's Rot", 'Crimson Shade side effect', 'Crimson Shade side effect']) {
      await card.getByRole('button', { name: '+ Add effect' }).click();
      // a tap opens the entry with its rule; its own button adds it
      await add.getByRole('button', { name: new RegExp(`^${name}`) }).click();
      await add.getByRole('button', { name: `Add ${name}` }).click();
      await expect(add).toBeHidden();
    }
    const list = card.getByRole('list', { name: 'Lasting effects of Ulrich the Grey' });
    await expect(list.getByText('Test due before the next battle')).toBeVisible();
    await expect(list.getByText('×2')).toBeVisible();
    await expect(list.getByText(/deadly contagion/)).toBeHidden();

    await list.getByRole('button', { name: "Roll for Nurgle's Rot" }).click();
    const roll = page.getByRole('dialog', { name: "Nurgle's Rot" });
    await expect(roll.getByText(/deadly contagion/)).toBeHidden();
    await dice(roll, 'D6', [5]);
    await expect(roll.getByText('Toughness test failed (rolled 5): T −1.')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-effect-outcome`);
    await roll.getByRole('button', { name: 'Settle it' }).click();

    await expect(list.getByText('Rolled after battle 1 · next roll after battle 2')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-effect-card`);

    await list.getByRole('button', { name: "Nurgle's Rot", exact: true }).click();
    await expect(page.getByRole('tooltip')).toContainText('deadly contagion');
    await noSideScroll(page);
  });
}
