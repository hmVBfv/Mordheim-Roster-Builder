/* The page of a battle (bug 291): where it is fought under the title, what the records say at a glance (C2), and its state
   once every warband is marked. */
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
    const [first, second] = b.participants as [(typeof b.participants)[number], (typeof b.participants)[number]];
    first.outcome = 'victory';
    second.outcome = 'routed';
    srv.entryElsewhere(b.id, {
      id: '11111111-1111-4111-8111-111111111111',
      turn: 2,
      kind: 'casualty',
      author: 'Anna',
      payload: {
        victim: { warbandId: second.warbandId, uid: null, name: 'Grot' },
        attacker: { warbandId: first.warbandId, uid: 1, name: 'Ulrich the Grey', grade: 'hero' },
        note: '',
      },
    });
    b.status = 'closed';
    b.playedAt = '2026-12-29';
    for (const e of c.enrolments)
      e.tags = [...(e.tags ?? []), { ...e.tag!, id: `after-${e.id}`, kind: 'after_battle', round: 1, battleId: b.id }];
    await page.goto(`campaign/${c.id}/battles/${b.id}`);
    await expect(page.getByText(/All warbands are marked/)).toBeVisible();
    await expect(page.getByRole('link', { name: /market ?square/i })).toBeVisible();
    const glance = page.getByRole('region', { name: 'At a glance' });
    await expect(glance.getByText(/First blood: Ulrich the Grey/)).toBeVisible();
    await expect(glance.getByText(/Market Square: from nobody to The Grey Penitents/)).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-battle-facts`);
  });
}
