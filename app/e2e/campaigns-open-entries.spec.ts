/* "Open for you" (bug 282): each entry leads to where its thing is done, further down the page or on another tab. */
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

for (const theme of ['ashes', 'codex'] as const) {
  test(`“Move on” leads to the button, in view, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const others = ['The Grey Penitents', 'Clan Skrittle', 'The Ferrymen of the Stir'].map((name) => ({
      player: name,
      data: { ...SAVE, name },
    }));
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
    const b = srv.addBattle(c.id);
    b.status = 'closed';
    for (const e of c.enrolments)
      e.tags = [...(e.tags ?? []), { ...e.tag!, id: `after-${e.id}`, kind: 'after_battle', round: 1, battleId: b.id }];
    await page.goto(`campaign/${c.id}`);
    await page.getByRole('link', { name: /All marked · Move on to After battle 1/ }).click();
    const go = page.getByRole('button', { name: 'Move on to After battle 1' });
    await expect(go).toBeInViewport();
    // the section starts below the header, not under it
    await expect.poll(async () => Math.round((await page.locator('#next-round').boundingBox())!.y)).toBeGreaterThan(40);
    await expect.poll(async () => Math.round((await page.locator('#next-round').boundingBox())!.y)).toBeLessThan(200);
    await page.screenshot({ path: `test-results/screens/campaign-${theme}-move-on-view.png` });
    await noSideScroll(page);
    await shot(page, `${theme}-move-on`);
  });
}
