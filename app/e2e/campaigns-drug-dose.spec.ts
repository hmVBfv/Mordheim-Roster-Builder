/* The roll after a drug in the post-battle sequence: the box says that the dose is used up, and it is gone from the warrior's card. */
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, tapTargets, unit, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

const DRUGGED = {
  ...SAVE,
  name: 'The Silver Caravan',
  models: (SAVE.models as { uid: number; rare?: object }[]).map((m) =>
    m.uid === 2 ? { ...m, rare: { ...m.rare, Alraunenwurzel: { q: 1, paid: 28 } } } : m,
  ),
};

for (const theme of ['ashes', 'codex', 'chronicle'] as const) {
  test(`the roll after a drug uses up the dose, in ${theme}`, async ({ page }) => {
    const srv = await playServer(page, true, { totp: true });
    await useTheme(page, theme);
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: [] });
    const mine = crypto.randomUUID();
    srv.handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), { warbandId: mine, data: DRUGGED });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry', warbandIds: [mine] });
    b.participants[0]!.outcome = 'victory';

    await page.goto(`campaign/${c.id}/battles/${b.id}`);
    await page.getByRole('button', { name: 'Close the battle…' }).click();
    await page
      .getByRole('dialog', { name: 'Close Battle 1 · Hel Fenn ferry?' })
      .getByRole('button', { name: 'Close the battle' })
      .click();
    await page.getByRole('link', { name: 'Your aftermath' }).click();
    await page.getByRole('button', { name: 'Start the aftermath' }).click();

    const roll = page.getByRole('group', { name: 'Mandrake Root: Ulrich the Grey' });
    const next = page.getByRole('button', { name: /^(Done|Skip) – next step$/ });
    // the rolls stand with the upkeep, a few steps on
    for (let i = 0; i < 6 && !(await roll.isVisible()); i++) {
      await next.click();
      await expect(next.or(roll).first()).toBeVisible();
    }
    await roll.getByRole('textbox', { name: '2D6, die 1' }).fill('3');
    await roll.getByRole('textbox', { name: '2D6, die 2' }).fill('4');
    const box = roll.getByRole('checkbox', { name: 'The dose is used up' });
    await expect(box).toBeChecked();
    await roll.scrollIntoViewIfNeeded();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-drug-dose`);
    await roll.getByRole('button', { name: 'Settle it' }).click();
    const takeBack = page.getByRole('button', { name: 'Take it back' });
    await expect(takeBack).toBeVisible();
    const aftermath = page.url();

    await page.goto(`warbands/${mine}`);
    const card = await unit(page, 'Ulrich the Grey', 'Gear');
    await expect(card.getByText(/mandrake root/i)).toHaveCount(0);

    // taken back, it is on his card again
    await page.goto(aftermath);
    await takeBack.click();
    await expect(roll).toBeVisible();
    await page.goto(`warbands/${mine}`);
    await expect((await unit(page, 'Ulrich the Grey', 'Gear')).getByText(/mandrake root/i).first()).toBeVisible();
  });
}
