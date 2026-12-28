/* The long pages of a campaign (Timeline, Statistics) draw only what is in
   view (`content-visibility: auto`). The sections outside the window are
   skipped, so this checks what that could break at 360 px: the width, the
   height of the page, a jump to a heading, and anything that sticks out over
   the edge of a section (paint containment cuts it off). "campaigns" in the
   name keeps the spec out of the Quick Build (playwright.config.ts). */
import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

const WARBANDS = ['The Grey Penitents', 'Clan Skrittle', 'The Ferrymen of the Stir', 'Sisters of the Ashen Rose'];

async function longCampaign(page: Page) {
  const srv = await playServer(page);
  const c = srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    role: 'player',
    others: WARBANDS.map((name, i) => ({
      player: `P${i}`,
      data: { ...SAVE, name },
      ...(i === 0 ? { role: 'leader' as const } : {}),
    })),
  });
  for (let n = 0; n < 6; n++) {
    const b = srv.addBattle(c.id, { title: `Ferry ${n + 1}` });
    for (let turn = 1; turn <= 4; turn++)
      srv.noteFrom(c.id, {
        author: 'Anna',
        text: `Turn ${turn}: the ferry burns and drifts towards the Stir while the rats wait in the cellar.`,
        battleId: b.id,
        turn,
        kind: 'scene',
      });
    b.status = 'closed';
    b.closedAt = `2026-10-04T1${n}:00:00.000Z`;
  }
  c.enrolments.forEach((e, k) => {
    const start = e.tags![0]!;
    const marks = [1, 2, 3].map((n) => ({
      ...start,
      id: `tag-${k}-${n}`,
      kind: 'after_battle' as const,
      round: n,
      createdAt: `2026-10-0${n + 4}T12:00:00.000Z`,
      metrics: { rating: 100 + k * 10 + n * 12 },
      warriors: {
        warriors: [{ uid: 1, label: 'Brother Anselm', unit: 'Captain', hero: true, exp: 20 + 6 * n }],
        fallen: [],
      },
    }));
    e.tags = [
      { ...start, metrics: { rating: 100 + k * 10 }, warriors: { warriors: [], fallen: [] } },
      ...marks,
    ] as typeof e.tags;
    e.tag = e.tags!.at(-1)!;
  });
  return c;
}

/** The sections the browser may skip, and how tall the page is. */
const measure = (page: Page) =>
  page.evaluate(() => ({
    skippable: [...document.querySelectorAll('*')].filter((e) => getComputedStyle(e).contentVisibility === 'auto')
      .length,
    height: document.documentElement.scrollHeight,
  }));

/** Every section once into the window, so the browser has drawn each and remembers its size. */
async function scrollThrough(page: Page) {
  await page.evaluate(async () => {
    const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 2) {
      scrollTo(0, y);
      await frame();
    }
    scrollTo(0, 0);
    await frame();
  });
}

/** Anything that takes focus draws a ring of 3 px, 2 px outside itself (theme/base.css): each needs that room inside its section. */
const cutRings = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    for (const section of document.querySelectorAll<HTMLElement>('*')) {
      if (getComputedStyle(section).contentVisibility !== 'auto') continue;
      const s = section.getBoundingClientRect();
      for (const el of section.querySelectorAll<HTMLElement>('a, button, select, input, summary, [tabindex]')) {
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        // a scrolling box cuts its own content; what matters is the box
        if (el.parentElement?.closest('[role=region]')) continue;
        if (r.left - s.left < 5 || s.right - r.right < 5 || r.top - s.top < 5 || s.bottom - r.bottom < 5)
          out.push(`${el.tagName} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`);
      }
    }
    return out;
  });

/** The height with every section drawn, as the page was before. (Set on the elements: the app's CSP allows no added style sheet.) */
const fullHeight = (page: Page) =>
  page.evaluate(() => {
    const skippable = [...document.querySelectorAll<HTMLElement>('*')].filter(
      (e) => getComputedStyle(e).contentVisibility === 'auto',
    );
    for (const e of skippable) e.style.contentVisibility = 'visible';
    const height = document.documentElement.scrollHeight;
    for (const e of skippable) e.style.contentVisibility = '';
    return height;
  });

for (const theme of ['ashes', 'codex'] as const) {
  test(`the long timeline skips what is out of view and keeps its place, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const c = await longCampaign(page);
    await page.goto(`campaign/${c.id}/timeline`);
    const segments = page.getByRole('list', { name: 'Timeline' }).locator(':scope > li');
    await expect(segments.last()).toBeAttached();
    await expect(page.getByText('Turn 4:').first()).toBeAttached();
    expect((await measure(page)).skippable, 'sections the browser may skip').toBe(await segments.count());
    await noSideScroll(page);

    // a jump to a heading far down lands on it
    const heading = page.getByRole('heading', { level: 2, name: /Ferry 4 · course/ });
    await heading.evaluate((h) => h.scrollIntoView({ block: 'start' }));
    // within a pixel: the scroll position snaps to device pixels, the heading may then start a fraction above the window
    await expect
      .poll(
        async () => Math.abs((await heading.boundingBox())?.y ?? Infinity),
        'the heading is at the top of the window',
      )
      .toBeLessThan(1);

    await scrollThrough(page);
    const { height } = await measure(page);
    const full = await fullHeight(page);
    expect(Math.abs(height - full) / full, `page height ${height} against ${full}`).toBeLessThan(0.02);
    await noSideScroll(page);
    expect(await cutRings(page), 'focus rings cut off by their section').toEqual([]);
  });

  test(`the long statistics skip what is out of view and keep their height, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const c = await longCampaign(page);
    await page.goto(`campaign/${c.id}/statistics`);
    await expect(page.getByRole('heading', { level: 2, name: 'Warriors' })).toBeAttached();
    await expect(page.getByRole('heading', { level: 2, name: 'Compare two warbands' })).toBeAttached();
    // the chart of all warbands, one small line for each, the comparison, the warriors and their chart
    expect((await measure(page)).skippable, 'sections the browser may skip').toBeGreaterThanOrEqual(
      WARBANDS.length + 4,
    );
    await noSideScroll(page);
    await scrollThrough(page);
    const { height } = await measure(page);
    const full = await fullHeight(page);
    expect(Math.abs(height - full) / full, `page height ${height} against ${full}`).toBeLessThan(0.02);
    await noSideScroll(page);
    expect(await cutRings(page), 'focus rings cut off by their section').toEqual([]);
  });
}

/* The tooltip of a chart may reach past the card: while it shows, the card draws everything. */
test('the tooltip of the chart is not cut off by its section', async ({ page }) => {
  const c = await longCampaign(page);
  await page.goto(`campaign/${c.id}/statistics`);
  const chart = page.getByRole('figure', { name: /Warband rating/ });
  await chart.getByRole('img').focus();
  await page.keyboard.press('ArrowRight');
  await expect(chart.getByRole('status')).toBeVisible();
  await expect(chart).toHaveCSS('content-visibility', 'visible');
});
