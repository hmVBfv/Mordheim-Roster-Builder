/* A phone held sideways (740 × 360): the header scrolls away, the bar below is lower and shows only its icons, and nothing hides
   behind the notch (docs/ui.md §5). */
import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, shot } from './helpers.ts';
import { playServer } from './play.ts';

const SIDEWAYS = { width: 740, height: 360 };

const quick = () => test.info().project.name === 'quickbuild';
const open = (page: Page, path: string) => page.goto(quick() ? `#/${path}` : path);
/* What the bar holds, signed in (the Quick Build has no account). */
const entries = () =>
  quick() ? ['Home', 'Warbands', 'Rules', 'Settings'] : ['Home', 'Warbands', 'Campaign', 'Library', 'Rules', 'Account'];

const bar = (page: Page) => page.getByRole('navigation', { name: 'Main' });

/** A warband with a captain, so the roster has its toolbar and something under it. */
async function warband(page: Page) {
  await open(page, 'warbands/new');
  await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
  await page.getByRole('combobox', { name: 'City' }).selectOption('midd');
  await page.getByLabel('Name').fill('The Sideways');
  await page.getByRole('button', { name: 'Start the warband' }).click();
  await page.getByRole('button', { name: '+ Recruit' }).click();
  await page
    .locator('dialog[open]')
    .getByRole('button', { name: /^Mercenary Captain/ })
    .click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => !!history.state?.mordheimSheet)).toBe(false);
}

const scrollDown = (page: Page) => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

test.beforeEach(async ({ page }) => {
  await playServer(page);
});

test.describe('a phone held sideways', () => {
  test.use({ viewport: SIDEWAYS, deviceScaleFactor: 1 });

  test('leaves at least 300 px for the page once the header has scrolled away', async ({ page }) => {
    await open(page, 'warbands/new');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // before the warbands are there the page is too short to scroll
    await expect(page.getByRole('radio', { name: 'Mercenaries', exact: true })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 200));
    const room = await page.evaluate(() => {
      const head = document.querySelector('header')!.getBoundingClientRect();
      const nav = document.querySelector('nav[aria-label="Main"]')!.getBoundingClientRect();
      return { headerBottom: head.bottom, visible: nav.top - Math.max(0, head.bottom) };
    });
    expect(room.headerBottom).toBeLessThanOrEqual(0);
    expect(room.visible).toBeGreaterThanOrEqual(300);
    await noSideScroll(page);
    await shot(page, 'touch-landscape-new');
  });

  test('every place of the bar is a finger wide and high, top to bottom', async ({ page }) => {
    await open(page, 'warbands');
    const links = bar(page).getByRole('link');
    await expect(links).toHaveCount(entries().length);
    for (const link of await links.all()) {
      const hit = await link.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const at = (y: number) => el.contains(document.elementFromPoint(r.x + r.width / 2, y));
        return { width: r.width, height: r.height, top: at(r.top + 0.5), bottom: at(r.bottom - 1) };
      });
      expect(hit.width).toBeGreaterThanOrEqual(44);
      expect(hit.height).toBeGreaterThanOrEqual(44);
      expect(hit).toMatchObject({ top: true, bottom: true });
    }
    await noSideScroll(page);
    await shot(page, 'touch-landscape-bar');
  });

  test('shows icons only, and still names each place to a screen reader', async ({ page }) => {
    await open(page, 'warbands');
    const links = bar(page).getByRole('link');
    await expect(links).toHaveCount(entries().length);
    for (const [i, name] of entries().entries()) {
      await expect(links.nth(i)).toHaveAccessibleName(name);
      await expect(links.nth(i).locator('svg')).toBeVisible();
      const label = await links.nth(i).locator('span').boundingBox();
      expect(label!.width, name).toBeLessThanOrEqual(1);
      expect(label!.height, name).toBeLessThanOrEqual(1);
    }
  });

  test('keeps what sticks under the header at the very top once the header is gone', async ({ page }) => {
    await warband(page);
    const recruit = page.getByRole('button', { name: '+ Recruit' });
    await scrollDown(page);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    // the toolbar around the button: its padding (8 px) stands above the button
    await expect.poll(async () => (await recruit.boundingBox())!.y).toBeLessThanOrEqual(12);
    await shot(page, 'touch-landscape-roster');
  });
});

test.describe('beside a notch', () => {
  const inset = 47;
  const insets = async (page: Page) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: inset, right: inset } });
  };

  for (const viewport of [SIDEWAYS, { width: 932, height: 430 }]) {
    test.describe(`${viewport.width} × ${viewport.height}`, () => {
      test.use({ viewport, deviceScaleFactor: 1 });

      test('nothing of the header, the page or the bar lies under it', async ({ page }) => {
        await insets(page);
        await open(page, 'warbands/new');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const boxes = [
          page.getByRole('banner').getByRole('link', { name: /^Mordheim/ }),
          page.getByRole('banner').getByRole('button').last(),
          page.getByRole('heading', { level: 1 }),
          page.getByRole('button', { name: 'Start the warband' }),
          ...(await bar(page).getByRole('link').all()),
        ];
        for (const box of boxes) {
          const b = (await box.boundingBox())!;
          expect(b.x).toBeGreaterThanOrEqual(inset);
          expect(b.x + b.width).toBeLessThanOrEqual(viewport.width - inset);
        }
        await noSideScroll(page);
      });
    });
  }
});

test('upright the header stays, and the bar is 60 px high with its words', async ({ page }) => {
  await open(page, 'warbands/new');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 200));
  expect((await page.getByRole('banner').boundingBox())!.y).toBe(0);
  expect((await bar(page).boundingBox())!.height).toBe(60);
  await expect(bar(page).getByText('Warbands')).toBeVisible();
  expect((await bar(page).getByText('Warbands').boundingBox())!.width).toBeGreaterThan(20);
});
