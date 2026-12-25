/* One look for the same thing everywhere (review of 25.12.2026, findings G1–G4 and the four details of the style): six sizes of type,
   a choice that is on looks the same in every row, orange only on the main button, one word for the leader in an opened card. */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, shot, tapTargets, unit, useTheme } from './helpers.ts';

const SAVE = readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8');
const THEMES = ['chronicle', 'ashes', 'codex'] as const;
const SIZES = [12, 14, 16, 18, 20, 25];

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
});

const open = (page: Page, path: string) => page.goto(test.info().project.name === 'quickbuild' ? `#/${path}` : path);

async function roster(page: Page, theme: string) {
  await useTheme(page, theme);
  await page.goto('./');
  await page.getByRole('button', { name: 'Import a warband' }).first().click();
  await page.getByRole('textbox').fill(SAVE);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** Words on the screen in a size that is none of the six: "13.3 px “Leave”". A drawing (svg) has a scale of its own. */
const oddSizes = (page: Page) =>
  page.evaluate((sizes) => {
    const out = new Set<string>();
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement!;
      if (!n.textContent!.trim() || el.closest('svg, script, style') || !el.getClientRects().length) continue;
      const px = Math.round(parseFloat(getComputedStyle(el).fontSize) * 100) / 100;
      if (!sizes.includes(px)) out.add(`${px} px “${n.textContent!.trim().slice(0, 30)}”`);
    }
    return [...out];
  }, SIZES);

/** Every choice that is on, on this screen: how it is drawn. */
const chosen = (page: Page) =>
  page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--accent)';
    document.body.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    return [
      ...document.querySelectorAll<HTMLElement>(
        'main [aria-pressed="true"], main [role="tab"][aria-selected="true"], main nav[aria-label="Rules views"] a[aria-current="page"]',
      ),
    ]
      .filter((e) => e.getClientRects().length)
      .map((e) => {
        const s = getComputedStyle(e);
        return {
          name: e.textContent!.trim().slice(0, 30),
          filled: s.backgroundColor === accent,
          edge: s.boxShadow.includes(accent),
        };
      });
  });

for (const theme of THEMES) {
  test(`six sizes of type on every screen, in ${theme}`, async ({ page }) => {
    await roster(page, theme);
    await page.getByText('Unit choice').first().click();
    expect(await oddSizes(page), 'the roster').toEqual([]);
    for (const tab of ['Overview', 'Gear', 'Skills & injuries', 'Story & more'] as const) {
      await unit(page, 'Ulrich the Grey', tab);
      expect(await oddSizes(page), tab).toEqual([]);
    }
    await page.getByRole('button', { name: 'Recruit' }).first().click();
    await expect(page.locator('dialog[open]')).toBeVisible();
    expect(await oddSizes(page), 'the Recruit sheet').toEqual([]);
    await page.locator('dialog[open]').getByRole('button', { name: 'Close sheet' }).click();
    for (const [link, title] of [
      ['Hire', 'Hire'],
      ['Trade', 'Trading Post'],
    ] as const) {
      await page.getByRole('link', { name: link }).first().click();
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      expect(await oddSizes(page), title).toEqual([]);
      await page.goBack();
    }
    for (const path of [
      'home',
      'warbands',
      'warbands/new',
      'rules',
      test.info().project.name === 'quickbuild' ? 'settings' : 'account',
    ]) {
      await open(page, path);
      await expect(page.getByRole('main').getByRole('heading').first()).toBeVisible();
      expect(await oddSizes(page), path).toEqual([]);
      await noSideScroll(page);
    }
  });

  test(`a choice that is on has an edge in the accent colour and is not filled, in ${theme}`, async ({ page }) => {
    await roster(page, theme);
    await unit(page, 'Ulrich the Grey', 'Gear');
    const tabs = await chosen(page);
    expect(tabs.map((c) => c.name)).toContain('Gear');
    await shot(page, `look-${theme}-tabs`);
    await page.getByRole('link', { name: 'Hire' }).first().click();
    await expect(page.getByRole('group', { name: 'Grade' })).toBeVisible();
    const hire = await chosen(page);
    expect(hire.length).toBeGreaterThanOrEqual(3); // who, and the grades
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `look-${theme}-hire`);
    await open(page, 'rules');
    await expect(page.getByRole('navigation', { name: 'Chapters' }).getByRole('link').first()).toBeVisible();
    const rules = await chosen(page);
    // the Quick Build has the chapters alone, without the choice between them and the index
    expect(rules).toHaveLength(test.info().project.name === 'quickbuild' ? 0 : 1);
    await shot(page, `look-${theme}-rules`);
    for (const c of [...tabs, ...hire, ...rules])
      expect(c, `${theme}: ${c.name}`).toMatchObject({ filled: false, edge: true });
  });

  test(`the roster: a line from the title to its count, a missing save stands back, in ${theme}`, async ({ page }) => {
    await roster(page, theme);
    const head = page.getByRole('heading', { level: 2, name: 'Heroes' }).locator('..');
    const line = await head.evaluate((el) => {
      const [title, count] = [...el.children].map((c) => c.getBoundingClientRect());
      const s = getComputedStyle(el, '::after');
      return { room: count!.left - title!.right, width: parseFloat(s.width), drawn: parseFloat(s.borderTopWidth) };
    });
    expect(line.drawn).toBeGreaterThan(0);
    expect(line.width).toBeGreaterThan(40);
    expect(line.room - line.width).toBeLessThanOrEqual(20); // a step on either side
    const none = await page.locator('li[data-kind] [role=img] > span').evaluateAll((els) => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--text-muted)';
      document.body.append(probe);
      const muted = getComputedStyle(probe).color;
      probe.remove();
      return els.filter((e) => e.firstChild?.textContent === '—').map((e) => getComputedStyle(e).color === muted);
    });
    expect(none.length).toBeGreaterThan(0);
    expect(none).not.toContain(false);
  });
}

test('an opened card says "Leader" once', async ({ page }) => {
  await roster(page, 'ashes');
  await unit(page, 'Ulrich the Grey', 'Overview');
  const said = await page.locator('li[data-open="true"]').evaluate((li) => {
    const walk = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
    let n = 0;
    for (let t = walk.nextNode(); t; t = walk.nextNode())
      if (!t.parentElement!.closest('.visually-hidden')) n += (t.textContent!.match(/\bLeader\b/g) ?? []).length;
    return n;
  });
  expect(said).toBe(1);
});

test('ready to work offline is a seal beside the sync state, and nothing on the page moves', async ({ page }) => {
  for (const theme of THEMES) {
    await useTheme(page, theme);
    await open(page, 'warbands');
    const header = page.getByRole('banner');
    await expect(header.getByText('Ready to work offline')).toBeAttached();
    await expect(page.getByRole('main').getByText('Ready to work offline')).toHaveCount(0);
    await expect(header.locator('[data-seal]')).toBeInViewport({ ratio: 1 });
    // the name of the app is not cut off by it
    const title = header.getByRole('link').first();
    expect(await title.evaluate((e) => e.scrollWidth - e.clientWidth), theme).toBeLessThanOrEqual(0);
    await noSideScroll(page);
  }
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-look-seal.png` });
});
