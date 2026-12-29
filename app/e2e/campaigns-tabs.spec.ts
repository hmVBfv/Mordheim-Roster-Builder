/* The campaign's tabs (bug 293): the list of battles at 1024 px, the standing, and a button that cannot be pressed. */
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

const NAMES = ['The Grey Penitents', 'Test 29.12 Cult of the Pit', 'Clan Skrittle'];

for (const theme of ['ashes', 'codex'] as const) {
  test(`the battles keep their words whole on a narrow desktop, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const others = NAMES.map((name) => ({ player: name, data: { ...SAVE, name } }));
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
    const b = srv.addBattle(c.id);
    b.status = 'closed';
    b.district = 'marketsquare';
    b.playedAt = '2026-12-29';
    for (const [i, p] of b.participants.entries()) {
      p.outcome = i === 0 ? 'victory' : 'routed';
      p.confirm = { rev: 1, by: 'Anna', at: b.createdAt, totals: { rating: 1176 + i } as never };
    }
    for (const viewport of [
      { width: 1024, height: 768 },
      { width: 360, height: 800 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto(`campaign/${c.id}/battles`);
      const list = page.getByRole('list', { name: 'Battles' });
      await expect(list).toBeVisible();
      await expect(page.getByRole('button', { name: 'New battle' })).toBeVisible();
      if (viewport.width > 360) {
        // one line each: a cell that wrapped is taller than a single line of its own text
        const wrapped = await list
          .locator('td')
          .evaluateAll((cells) =>
            cells
              .filter((td) => td.getBoundingClientRect().height > parseFloat(getComputedStyle(td).lineHeight) * 1.5)
              .map((td) => td.textContent),
          );
        expect(wrapped).toEqual([]);
        const over = await list
          .locator('tr')
          .evaluateAll((rows) => rows.filter((r) => r.scrollWidth > r.clientWidth).length);
        expect(over).toBe(0);
      }
      await noSideScroll(page);
      await shot(page, `${theme}-battles-${viewport.width}`);
    }
  });

  test(`a button that cannot be pressed looks it, and says why, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign' });
    await page.goto(`campaign/${c.id}/questions`);
    await expect(page.getByRole('button', { name: 'Ask a question' })).toBeDisabled();
    await expect(page.getByText(/No player to ask yet/)).toBeVisible();
    await noSideScroll(page);
    await shot(page, `${theme}-questions-alone`);
  });
}

test('the big chart has room for the names at the ends of its lines', async ({ page }) => {
  await useTheme(page, 'ashes');
  const srv = await playServer(page);
  const others = NAMES.map((name) => ({ player: name, data: { ...SAVE, name } }));
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
  for (const [k, e] of c.enrolments.entries()) {
    const start = e.tags![0]!;
    e.tags = [0, 1, 2].map((n) => ({
      ...start,
      id: `tag-${k}-${n}`,
      kind: n ? ('after_battle' as const) : ('start' as const),
      round: n,
      metrics: { rating: 100 + k * 10 + n * 12 },
    }));
  }
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`campaign/${c.id}/statistics`);
  const chart = page.getByRole('figure', { name: /Warband rating/ });
  await expect(chart.getByRole('img')).toBeVisible();
  const cut = await chart.getByRole('img').evaluate((svg: SVGSVGElement) => {
    const width = svg.viewBox.baseVal.width;
    return [...svg.querySelectorAll('text')]
      .filter((t) => t.getBBox().x + t.getBBox().width > width)
      .map((t) => t.textContent);
  });
  expect(cut).toEqual([]);
  await shot(page, 'ashes-statistics-names');
});
