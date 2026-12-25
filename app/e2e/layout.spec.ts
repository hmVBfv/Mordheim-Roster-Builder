/* Alignment and spacing, measured on the built app (review of 25.12.2026, findings A1–A3, A9, A11–A14, A16): what stands in a line
   stands on the same pixel, and a separator has its space. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { boxOf, noSideScroll, shot, unit, unfoldGrades, useTheme } from './helpers.ts';

const THEMES = ['ashes', 'codex'] as const;

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
});

const open = (page: Page, path: string) => page.goto(test.info().project.name === 'quickbuild' ? `#/${path}` : path);
const box = async (l: Locator) => (await boxOf(l))!;

/** A new planner with the Trading Post open and one Mercenary Captain: enough for the Equipment sheet, Hire and the Trading Post. */
async function planner(page: Page) {
  await open(page, 'warbands/new');
  await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
  await page.getByRole('combobox', { name: 'City' }).selectOption('midd');
  await page.getByLabel('Name').fill('The Straight Line');
  await page.getByRole('checkbox', { name: /A planner/ }).check();
  await page.getByRole('checkbox', { name: /Open the Trading Post/ }).check();
  await page.getByRole('button', { name: 'Start the warband' }).click();
  await page.getByRole('button', { name: '+ Recruit' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: /^Mercenary Captain/ }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
}

test('New warband on a phone: the filter stands in two equal columns, nothing cut off', async ({ page }) => {
  for (const theme of THEMES) {
    await useTheme(page, theme);
    await open(page, 'warbands/new');
    await page.evaluate(() => document.fonts.ready);
    const look = await box(page.getByRole('searchbox', { name: 'Look for' }));
    const fields = page.getByRole('region', { name: 'Find a warband' }).locator('select, input[type=number]');
    const boxes = await fields.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), w: Math.round(r.width) }; }));
    expect(boxes.length).toBeGreaterThan(5);
    const half = boxes[0]!.w;
    expect(new Set(boxes.map((b) => b.w)), `${theme}: one width for every field`).toEqual(new Set([half]));
    expect(new Set(boxes.map((b) => b.x)).size, `${theme}: two left edges`).toBe(2);
    expect(Math.round(look.width)).toBe(2 * half + 12);
    // the chosen order fits its field: a copy of the select with only that option is not wider than the select
    const cut = await page.getByRole('combobox', { name: 'Sort by' }).evaluate((el: HTMLSelectElement) => {
      const free = el.cloneNode() as HTMLSelectElement;
      free.add(new Option(el.selectedOptions[0]!.text));
      free.style.width = 'auto';
      el.after(free);
      const need = free.getBoundingClientRect().width;
      free.remove();
      return need - el.getBoundingClientRect().width;
    });
    expect(cut, `${theme}: "Sort by" is cut off`).toBeLessThanOrEqual(0.5);
    await noSideScroll(page);
  }
  await shot(page, 'layout-finder');
});

test('the Equipment sheet on a phone: an item name takes the room there is', async ({ page }) => {
  await planner(page);
  await (await unit(page, 'Mercenary Captain', 'Gear')).getByRole('button', { name: /Equipment/ }).first().click();
  const sheet = page.locator('dialog[open]');
  const name = sheet.getByRole('rowheader').filter({ hasText: 'Double-handed' }).first();
  await name.scrollIntoViewIfNeeded();
  const lines = await name.evaluate((el) => {
    const word = [...el.querySelectorAll('*'), el].flatMap((e) => [...e.childNodes]).find((n) => n.nodeType === 3 && n.textContent!.includes('Double-handed'))!;
    const range = document.createRange();
    range.selectNodeContents(word);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  });
  expect(lines, '"Double-handed weapon" in one line').toBe(1);
  await shot(page, 'layout-equipment');
});

test('Hire on a phone: "Characteristic" stands over its fields like every other label', async ({ page }) => {
  await planner(page);
  await page.getByRole('link', { name: 'Hire', exact: true }).click();
  const group = page.getByRole('group', { name: 'Characteristic' });
  const label = await box(group.getByText('Characteristic', { exact: true }));
  const field = await box(group.getByRole('combobox', { name: 'Which characteristic' }));
  expect(label.y + label.height).toBeLessThanOrEqual(field.y);
  expect(Math.round(label.x)).toBe(Math.round(field.x));
  await shot(page, 'layout-hire');
});

test('checkboxes and radios are in the accent colour', async ({ page }) => {
  await open(page, 'warbands/new');
  const boxes = page.locator('input[type=checkbox], input[type=radio]');
  await boxes.first().waitFor({ state: 'attached' });
  const colours = await boxes.evaluateAll((els) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--accent)';
    document.body.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    return { accent, used: [...new Set(els.map((e) => getComputedStyle(e).accentColor))] };
  });
  expect(colours.used).toEqual([colours.accent]);
});

/** The room before the first "·" in the element: from the end of the text before it to the dot, on the same line. */
const roomBeforeDot = (l: Locator) => l.evaluate((el) => {
  const chars: { c: string; r: DOMRect }[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    for (let i = 0; i < n.textContent!.length; i++) {
      const range = document.createRange();
      range.setStart(n, i);
      range.setEnd(n, i + 1);
      chars.push({ c: n.textContent![i]!, r: range.getBoundingClientRect() });
    }
  }
  const dot = chars.findIndex((x) => x.c === '·');
  const before = chars.slice(0, dot).reverse().find((x) => x.c.trim() !== '')!;
  return chars[dot]!.r.left - before.r.right;
});

test('the Trading Post: a space before the dot after an item name', async ({ page }) => {
  await planner(page);
  await page.getByRole('link', { name: 'Trade' }).click();
  await page.getByRole('button', { name: 'Search rare' }).click();
  // every kind of rare item in turn until one says where it was released ("Banner · Border Town Burning")
  const kinds = page.getByRole('group', { name: 'Kind of rare item' }).getByRole('button');
  const note = page.getByText(/^\s*· Border Town Burning/).first();
  for (let i = 0; i < (await kinds.count()) && !(await note.count()); i++) await kinds.nth(i).click();
  const name = note.locator('xpath=..');
  await name.scrollIntoViewIfNeeded();
  expect(await roomBeforeDot(name)).toBeGreaterThan(2);
  await shot(page, 'layout-trade');
});

test('"Ready to work offline": the OK at the right end of its line', async ({ page }) => {
  await open(page, 'warbands');
  const banner = page.getByRole('status').filter({ hasText: 'Ready to work offline.' });
  await expect(banner).toBeVisible();
  const [b, ok] = [await box(banner), await box(banner.getByRole('button', { name: 'OK' }))];
  expect(Math.round(b.x + b.width - (ok.x + ok.width))).toBeLessThanOrEqual(13); // the banner's padding and border
});

for (const pointer of ['mouse', 'finger'] as const) {
  test.describe(`on a wide screen with a ${pointer}`, () => {
    test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, hasTouch: pointer === 'finger', isMobile: pointer === 'finger' });

    test('header and side bar meet, title and icons stand in one column', async ({ page }) => {
      await open(page, 'warbands');
      const header = await box(page.getByRole('banner'));
      const nav = page.getByRole('navigation', { name: 'Main' });
      expect((await box(nav)).y).toBe(header.y + header.height);
      const title = await box(page.getByRole('banner').getByRole('link').first());
      const icon = await box(nav.locator('a svg').first());
      expect(Math.round(title.x)).toBe(Math.round(icon.x));
      await shot(page, `layout-shell-${pointer}`);
    });

    test('New warband: the fields of a pair stand in the columns of the grid', async ({ page }) => {
      await open(page, 'warbands/new');
      await unfoldGrades(page);
      const gold = await box(page.getByLabel('Gold to'));
      const sort = await box(page.getByRole('combobox', { name: 'Sort by' }));
      const columns = await page.getByRole('combobox', { name: 'Sort by' }).evaluate((el) => {
        const grid = el.closest('label')!.parentElement!;
        return [...grid.querySelectorAll('select, input[type=number]')].map((e) => Math.round(e.getBoundingClientRect().x));
      });
      expect(columns).toContain(Math.round(sort.x));
      expect(Math.round(gold.x)).toBe(Math.round(sort.x));
      await shot(page, 'layout-finder-wide');
    });
  });
}

/* Small hurdles on the roster (review of 25.12.2026, findings A4, A7, B3 and B16). */
const edges = (l: Locator) => l.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }));

async function recruit(page: Page, unitName: RegExp) {
  await page.getByRole('button', { name: '+ Recruit' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: unitName }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
}

test('a new recruit is in view, with his card open', async ({ page }) => {
  await planner(page);
  for (const name of [/^Champion/, /^Youngblood/, /^Warrior/, /^Marksman/, /^Swordsman/]) await recruit(page, name);
  // from the top of a long list, where the last of them is far below
  await page.evaluate(() => window.scrollTo(0, 0));
  await recruit(page, /^Swordsman/);
  const row = page.locator('li[data-new]');
  await expect(row).toHaveCount(1);
  await expect(row.getByRole('button', { name: /^Swordsman,/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(row.getByRole('tablist', { name: 'Sections' })).toBeInViewport();
  const top = (await box(row)).y;
  const header = await box(page.getByRole('banner'));
  expect(top).toBeGreaterThanOrEqual(header.y + header.height);
  expect(top).toBeLessThan(page.viewportSize()!.height / 2);
  await shot(page, 'layout-new-recruit');
});

test('a warrior’s card: one grid for the profile, the counters and the buttons', async ({ page }) => {
  await planner(page);
  await page.getByRole('link', { name: 'Hire', exact: true }).click();
  await page.getByRole('button', { name: /^Halfling Scout/ }).click();
  await page.locator('dialog[open]').getByRole('button', { name: /^Hire/ }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.getByRole('link', { name: /The Straight Line/ }).first().click();
  const strip = (name: RegExp) => page.locator('li[data-kind]').filter({ has: page.getByRole('button', { name }) }).getByRole('img', { name: /^M / }).locator(':scope > *');
  // measuring does not wait: the roster must be on the screen first
  await expect(strip(/^Mercenary Captain/)).toHaveCount(10);
  await expect(strip(/^Halfling Scout/)).toHaveCount(10);
  const hero = await edges(strip(/^Mercenary Captain/));
  expect(hero).toHaveLength(10);
  expect(await edges(strip(/^Halfling Scout/))).toEqual(hero);

  const card = await unit(page, 'Mercenary Captain', 'Overview');
  const advance = await box(card.getByRole('button', { name: 'Advance', exact: true }));
  const injury = await box(card.getByRole('button', { name: /^Injury for/ }));
  const grid = [Math.round(advance.x), Math.round(injury.x + injury.width)];
  const counter = await box(card.getByRole('button', { name: /^One experience less/ }).locator('xpath=..'));
  expect([Math.round(counter.x), Math.round(counter.x + counter.width)]).toEqual(grid);
  await shot(page, 'layout-card');
});

test.describe('on a desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, hasTouch: false, isMobile: false });

  test('New warband: City and Name are no wider than they need', async ({ page }) => {
    await open(page, 'warbands/new');
    await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
    for (const field of [page.getByRole('combobox', { name: 'City' }), page.getByLabel('Name')]) {
      expect((await box(field)).width).toBeLessThanOrEqual(360);
    }
    await shot(page, 'layout-new-warband-wide');
  });

  test('the pane: the buttons stand a row below the counter, on its columns', async ({ page }) => {
    await planner(page);
    const card = page.getByRole('article', { name: 'Mercenary Captain' });
    const counter = await box(card.getByRole('button', { name: /^One experience less/ }).locator('xpath=..'));
    const advance = await box(card.getByRole('button', { name: 'Advance', exact: true }));
    const injury = await box(card.getByRole('button', { name: /^Injury for/ }));
    expect(advance.y - (counter.y + counter.height)).toBeGreaterThanOrEqual(5);
    expect([Math.round(counter.x), Math.round(counter.x + counter.width)]).toEqual([Math.round(advance.x), Math.round(injury.x + injury.width)]);
    await shot(page, 'layout-card-pane');
  });
});
