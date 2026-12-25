/* The two themes of Mordheim, and what holds in every theme: rows with the same number of parts share their columns
   (Rob, 23.12.2026: no offset between parts of different rows). */
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { noSideScroll, shot, tapTargets, unit, useTheme } from './helpers.ts';

const SAVE = readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8');

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
});

async function roster(page: Page, theme: string) {
  await useTheme(page, theme as Parameters<typeof useTheme>[1]);
  await page.goto('./');
  await page.getByRole('button', { name: 'Import a warband' }).first().click();
  await page.getByRole('textbox').fill(SAVE);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

const edges = (l: Locator) =>
  l.evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { left: Math.round(r.left), right: Math.round(r.right) };
    }),
  );

for (const theme of ['chronicle', 'ashes', 'codex']) {
  test(`tiles, buttons and navigation stand in the same columns in ${theme}`, async ({ page }) => {
    await roster(page, theme);
    const tiles = await edges(
      page
        .locator('dl > div:has(> dt)')
        .filter({ has: page.locator('dd') })
        .filter({ hasText: /^(Gold|Rating|Models|Worth)/ }),
    );
    const buttons = page
      .getByRole('button', { name: /Recruit$/ })
      .first()
      .locator('xpath=..')
      .locator(':scope > *');
    expect(tiles).toHaveLength(4);
    expect(await edges(buttons)).toEqual(tiles);
    // a word that does not fit its button would stick out of it
    expect(
      await buttons.evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent)),
    ).toEqual([]);
    const nav = await edges(page.getByRole('navigation').first().locator('ul').first().locator(':scope > li'));
    // the bar has five places over four tiles: equal ones, from the same left edge to the same right edge
    if (test.info().project.name === 'campaign') {
      expect([nav[0]!.left, nav.at(-1)!.right]).toEqual([tiles[0]!.left, tiles.at(-1)!.right]);
      expect(
        Math.max(...nav.map((n) => n.right - n.left)) - Math.min(...nav.map((n) => n.right - n.left)),
      ).toBeLessThanOrEqual(1);
    }

    // what a warrior is stands at the left edge of his name when it goes under it
    const captain = page.getByRole('button', { name: /^Ulrich the Grey/ });
    const [name] = await edges(captain.getByText('Ulrich the Grey', { exact: true }));
    const [kind] = await edges(captain.getByText('Mercenary Captain', { exact: true }));
    expect([name!.left, name!.right + 6]).toContain(kind!.left);

    // his card: − value + for the experience and for the battles, part under part, and no word wider than its button
    const card = await unit(page, 'Ulrich the Grey');
    const xp = await edges(
      card
        .getByRole('button', { name: /^One experience less/ })
        .locator('xpath=..')
        .locator(':scope > *'),
    );
    const battles = await edges(
      card
        .getByRole('button', { name: /^One battle less/ })
        .locator('xpath=..')
        .locator(':scope > *'),
    );
    expect(xp).toHaveLength(3);
    expect(battles).toEqual(xp);
    expect(
      await card
        .getByRole('button')
        .evaluateAll((els) =>
          els.filter((e) => e.scrollWidth > e.clientWidth && !e.hasAttribute('data-tip')).map((e) => e.textContent),
        ),
    ).toEqual([]);

    // buttons that take more than one line: two columns, not one offset a line
    await page.getByRole('link', { name: 'Home' }).click();
    const imports = page.getByRole('button', { name: 'Import a warband' });
    await expect(imports).toBeVisible();
    const row = await edges(imports.locator('xpath=..').locator(':scope > :not(dialog)'));
    expect(row.length).toBeGreaterThanOrEqual(2);
    expect(new Set(row.map((r) => r.left)).size).toBe(2);
    expect(new Set(row.map((r) => r.right - r.left)).size).toBe(1);

    // the choices of the theme: every circle in one column
    await page.getByRole('link', { name: test.info().project.name === 'quickbuild' ? 'Settings' : 'Account' }).click();
    await expect(page.locator('input[name=theme]')).toHaveCount(4);
    const radios = await edges(page.locator('input[name=theme]'));
    expect(new Set(radios.map((r) => `${r.left}-${r.right}`)).size).toBe(1);
  });
}

for (const theme of ['ashes', 'codex']) {
  test(`home, roster, warrior and settings in ${theme}`, async ({ page }) => {
    await roster(page, theme);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-roster`);
    await page.getByRole('button', { name: 'Compact list' }).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-roster-compact`);
    await page.getByRole('button', { name: 'Show full profiles' }).click();
    await unit(page, 'Ulrich the Grey');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-roster-open`);
    await page.getByRole('link', { name: test.info().project.name === 'quickbuild' ? 'Settings' : 'Account' }).click();
    await expect(page.getByRole('radio', { name: /Burnt codex/ })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-more`);
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Your latest warbands' })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-home`);
  });

  for (const width of [820, 1440, 1920]) {
    test(`roster at ${width} px in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await roster(page, theme);
      await unit(page, 'Ulrich the Grey');
      await noSideScroll(page);
      await shot(page, `${theme}-roster-${width}`);
    });
  }
}
