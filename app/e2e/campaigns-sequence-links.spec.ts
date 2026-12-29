/* From the game night and from the aftermath to the sequence of play, and back (app/src/rules/SequenceLink.tsx), on a phone. */
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

async function table(page: Parameters<typeof playServer>[0]) {
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    others: [{ player: 'Ben', data: { ...SAVE, name: 'Clan Skrittle' } }],
  });
  const mine = crypto.randomUUID();
  srv.handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), {
    warbandId: mine,
    data: { ...SAVE, name: 'The Silver Caravan' },
  });
  const skrittle = c.enrolments.find((e) => e.name === 'Clan Skrittle')!.warbandId;
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry', warbandIds: [mine, skrittle] });
  return { srv, c, b, mine };
}

for (const theme of ['ashes', 'codex'] as const) {
  test(`the game night and the aftermath lead to their part of the sequence of play, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const { c, b, mine } = await table(page);
    const night = page.getByRole('heading', { level: 1, name: 'Battle 1 · Hel Fenn ferry' });
    const sequence = page.getByRole('heading', { level: 1, name: 'Sequence of play' });
    const link = page.getByRole('link', { name: 'Sequence of play' });
    const rows = page.locator('details[id^="seq-"]');

    await page.goto(`campaign/${c.id}/battles/${b.id}`);
    await expect(night).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-battle-sequence-link`);
    // nothing has happened yet: before the battle
    await link.click();
    await expect(page).toHaveURL(/\/rules\/sequence\?p=a$/);
    await expect(rows).toHaveCount(9);
    await shot(page, `${theme}-sequence-from-battle`);
    await page.goBack();
    await expect(night).toBeVisible();

    // the second turn: the battle, and the page's own way back
    await page.getByRole('button', { name: 'Next turn' }).click();
    await link.click();
    await expect(page).toHaveURL(/\/rules\/sequence\?p=b$/);
    await expect(rows).toHaveCount(7);
    await page.getByRole('link', { name: 'Back to the battle' }).click();
    await expect(night).toBeVisible();
    await expect(page.getByText('Turn 2', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Close the battle…' }).click();
    await page
      .getByRole('dialog', { name: 'Close Battle 1 · Hel Fenn ferry?' })
      .getByRole('button', { name: /^Close (the battle|it anyway)$/ })
      .click();
    await page.getByRole('link', { name: 'Your aftermath' }).click();
    const aftermath = page.getByRole('heading', { level: 1, name: 'After battle 1' });
    await expect(aftermath).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/warbands/${mine}/aftermath/${b.id}$`));
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-aftermath-sequence-link`);
    await link.click();
    await expect(sequence).toBeVisible();
    await expect(page).toHaveURL(/\/rules\/sequence\?p=c$/);
    await expect(page.getByRole('link', { name: 'Back to the aftermath' })).toBeVisible();
    await noSideScroll(page);
    await page.goBack();
    await expect(aftermath).toBeVisible();
  });
}
