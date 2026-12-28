/* What a finger hits, by the pointer and not by the width: at a desktop width with a touch screen every target is finger-sized, a word
   that opens its rules is hit a little around it, and a mouse alone keeps the smaller controls (docs/ui.md §5). */
import { chromium, expect, test, type Page } from '@playwright/test';
import { shot, tapTargets, useTheme } from './helpers.ts';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
});

const open = (page: Page, path: string) => page.goto(test.info().project.name === 'quickbuild' ? `#/${path}` : path);

const tap = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--tap').trim());

async function warband(page: Page, name: string, planner: boolean) {
  await open(page, 'warbands/new');
  await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
  await page.getByRole('combobox', { name: 'City' }).selectOption('midd');
  await page.getByLabel('Name').fill(name);
  if (planner) await page.getByRole('checkbox', { name: /A planner/ }).check();
  await page.getByRole('button', { name: 'Start the warband' }).click();
  await page.getByRole('button', { name: '+ Recruit' }).click();
  await page
    .locator('dialog[open]')
    .getByRole('button', { name: /^Mercenary Captain/ })
    .click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  // the sheet takes its history entry away with a step back; a navigation before that has landed would be undone by it
  await expect.poll(() => page.evaluate(() => !!history.state?.mordheimSheet)).toBe(false);
}

test.describe('a tablet held sideways', () => {
  test.use({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 });

  // a picture at the end of each test only: in the CI's Chromium a full-page picture takes the touch screen with it
  test('nothing on the roster is smaller than a finger', async ({ page }) => {
    await warband(page, 'The Free', false);
    await tapTargets(page);
    await shot(page, 'touch-t7-roster');
  });

  test('nothing in Warbands is smaller than a finger, the headings in the side bar included', async ({ page }) => {
    // one planner and one warband of one's own: the side bar gives each kind a heading
    await warband(page, 'The Planned', true);
    await warband(page, 'The Free', false);
    const bar = page.getByRole('navigation', { name: 'Main' });
    await bar.getByRole('link', { name: 'Warbands', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Warbands', level: 1 })).toBeVisible();
    await expect(bar.getByRole('link', { name: 'Planners' })).toBeVisible();
    await tapTargets(page);
    await shot(page, 'touch-t7-warbands');
  });

  test('a word that opens its rules is hit twelve pixels above its middle', async ({ page }) => {
    await warband(page, 'The Free', false);
    const word = page.locator('button[data-tip]:visible').first();
    await word.scrollIntoViewIfNeeded();
    // the middle of the word's first line, so a word that wraps is measured on one line
    const hit = await word.evaluate((el) => {
      const line = el.getClientRects()[0]!;
      const found = document.elementFromPoint(line.x + line.width / 2, line.y + line.height / 2 - 12);
      return found === el;
    });
    expect(hit).toBe(true);
    // …and every such word, small print too, has a place to tap of at least 40 px
    const heights = await page
      .locator('button[data-tip]:visible')
      .evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e, '::after').height)));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(40);
  });
});

test('without hover a button answers while the finger is down', async ({ page }) => {
  // Chronicle: the two Mordheim themes press their buttons their own way
  await useTheme(page, 'chronicle');
  await open(page, 'warbands/new');
  const button = page.getByRole('button', { name: 'Start the warband' });
  await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
  await page.getByRole('combobox', { name: 'City' }).selectOption('midd');
  await button.scrollIntoViewIfNeeded();
  const colours = () =>
    button.evaluate((el) => {
      const probe = document.createElement('span');
      probe.style.cssText = 'background: var(--surface-2); color: var(--text)';
      document.body.append(probe);
      const want = getComputedStyle(probe);
      const has = getComputedStyle(el);
      const out = { ground: has.backgroundColor === want.backgroundColor, ink: has.color === want.color };
      probe.remove();
      return out;
    });
  expect(await colours()).toEqual({ ground: false, ink: false });
  await button.hover();
  await page.mouse.down();
  // the colour fades in (a transition of 0.12 s)
  await expect.poll(colours).toEqual({ ground: true, ink: true });
});

/* The device's pointers, which Playwright's `hasTouch` cannot mix: 2 is a finger, 4 a mouse (Chromium's own settings). */
const POINTERS = {
  'a mouse alone': {
    settings: 'primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2',
    tap: '36px',
  },
  'a touch screen with a mouse': {
    settings: 'primaryPointerType=4,availablePointerTypes=6,primaryHoverType=2,availableHoverTypes=3',
    tap: '44px',
  },
} as const;

for (const [name, { settings, tap: size }] of Object.entries(POINTERS)) {
  test(`${name} on a desktop: controls are ${size}`, async ({ baseURL }) => {
    const browser = await chromium.launch({
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
      args: [`--blink-settings=${settings}`],
    });
    try {
      // not the phone's touch of this file's other tests: the settings above say what the device has
      const page = await browser.newPage({
        viewport: { width: 1280, height: 800 },
        baseURL,
        hasTouch: false,
        isMobile: false,
      });
      expect(await page.evaluate(() => matchMedia('(pointer: fine)').matches)).toBe(true);
      await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
      await open(page, 'warbands');
      await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
      expect(await tap(page)).toBe(size);
    } finally {
      await browser.close();
    }
  });
}
