/* The page of a battle (bug 291): where it is fought under the title, and its state once every warband is marked. */
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

for (const theme of ['ashes', 'codex'] as const) {
  test(`a closed battle that every warband marked, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const others = ['The Grey Penitents', 'Clan Skrittle'].map((name) => ({ player: name, data: { ...SAVE, name } }));
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
    const b = srv.addBattle(c.id);
    b.district = 'marketsquare';
    b.status = 'closed';
    b.playedAt = '2026-12-29';
    for (const e of c.enrolments)
      e.tags = [...(e.tags ?? []), { ...e.tag!, id: `after-${e.id}`, kind: 'after_battle', round: 1, battleId: b.id }];
    await page.goto(`campaign/${c.id}/battles/${b.id}`);
    await expect(page.getByText(/All warbands are marked/)).toBeVisible();
    await expect(page.getByRole('link', { name: /market ?square/i })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-battle-facts`);
  });
}
