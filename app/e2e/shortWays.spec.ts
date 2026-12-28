/* Shorter ways on a phone, measured on the built app (review of 25.12.2026, findings B9, B11 and K4):
   the bar stays readable with the Rules in it, the first warrior comes up the screen, and the buttons of
   the game night take two rows with the notice above them. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { boxOf, noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

const THEMES = ['ashes', 'codex'] as const;
// no notice of a new version between two measurements
test.use({ serviceWorkers: 'block' });
const open = (page: Page, path: string) => page.goto(test.info().project.name === 'quickbuild' ? `#/${path}` : path);
const box = async (l: Locator) => (await boxOf(l))!;

/** The labels of the bar's entries, left to right: none closer than a few pixels to the next, all on the screen. */
async function readableBar(page: Page, names: string[]) {
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText(names);
  const words = await Promise.all((await nav.locator('a > span').all()).map((l) => box(l)));
  for (let i = 1; i < words.length; i++)
    expect(
      words[i]!.x - (words[i - 1]!.x + words[i - 1]!.width),
      `${names[i - 1]} | ${names[i]}`,
    ).toBeGreaterThanOrEqual(5);
  expect(words[0]!.x).toBeGreaterThanOrEqual(0);
  expect(words.at(-1)!.x + words.at(-1)!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
}

for (const theme of THEMES) {
  test(`the Rules have their own place in the bar, without an account too, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
    await open(page, 'home');
    await readableBar(
      page,
      test.info().project.name === 'quickbuild'
        ? ['Home', 'Warbands', 'Rules', 'Settings']
        : ['Home', 'Warbands', 'Campaign', 'Rules', 'Account'],
    );
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Rules' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Rules' })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-rules-place`);
  });

  test(`the admin's seven places fit the bar of a phone, in ${theme}`, async ({ page }) => {
    test.skip(test.info().project.name === 'quickbuild', 'accounts are the campaign app’s');
    await useTheme(page, theme);
    await playServer(page, true, { admin: true });
    await page.goto('home');
    await readableBar(page, ['Home', 'Warbands', 'Campaign', 'Library', 'Rules', 'Admin', 'Account']);
    await tapTargets(page);
    await shot(page, `${theme}-admin-bar`);
  });

  test(`the roster's head on a phone: a low picture, the switches in one line, a warrior in view, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    // the head as it stays: the hint of the swipes over the list is read once (touch-roster.spec.ts has it)
    await page.addInitScript(() => localStorage.setItem('mordheim-swipe-hint', 'seen'));
    await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
    await open(page, 'warbands/new');
    await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
    await page.getByRole('combobox', { name: 'City' }).selectOption('midd');
    await page.getByLabel('Name').fill('The Silver Caravan');
    await page.getByRole('button', { name: 'Start the warband' }).click();
    for (const name of [/^Mercenary Captain/, /^Champion/, /^Warrior/, /^Marksman/]) {
      await page.getByRole('button', { name: '+ Recruit' }).click();
      await page.locator('dialog[open]').getByRole('button', { name }).click();
      await expect(page.locator('dialog[open]')).toHaveCount(0);
    }
    // away and back: no card open, the page at its top
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Warbands' }).click();
    await page
      .getByRole('main')
      .getByRole('link', { name: /The Silver Caravan/ })
      .click();
    const first = page.getByRole('button', { name: /^Mercenary Captain/ });
    await expect(first).toBeVisible();
    // the picture over the roster is half as high as elsewhere
    const scene = await box(page.locator('[data-scene]'));
    expect(scene.height).toBeLessThanOrEqual(34);
    const choice = await box(page.locator('details[aria-label="Unit choice"] summary'));
    const compact = await box(page.getByRole('button', { name: 'Compact list' }));
    expect(Math.abs(choice.y - compact.y), 'one line').toBeLessThan(4);
    expect((await box(first)).y).toBeLessThan(560);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-roster-head`);
    // in the founding the card opens on the gear, where the way to buy is
    await first.click();
    await expect(page.getByRole('tab', { name: 'Gear' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: 'Equipment & rare items' })).toBeVisible();
    await shot(page, `${theme}-founding-gear`);
  });

  test(`the game night's buttons: two rows, and the notice above them, in ${theme}`, async ({ page }) => {
    test.skip(test.info().project.name === 'quickbuild', 'campaigns are the campaign app’s');
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [
        { player: 'Anna', data: { ...SAVE, name: 'The Grey Penitents' }, role: 'leader' },
        { player: 'Ben', data: { ...SAVE, name: 'Clan Skrittle' } },
      ],
    });
    await page.goto(`campaign/${c.id}`);
    await page.getByRole('button', { name: 'New battle' }).click();
    await page.getByRole('dialog', { name: 'Battle 1' }).getByRole('button', { name: 'Start the game night' }).click();
    await page.getByRole('button', { name: '+ Event' }).click();
    const sheet = page.getByRole('dialog', { name: /^Event/ });
    await sheet.getByLabel('What happened', { exact: true }).fill('The ferry drifts towards the Stir.');
    await sheet.getByRole('button', { name: 'Add to the protocol' }).click();
    const notice = page.getByRole('status').filter({ hasText: 'In the protocol.' });
    await expect(notice).toBeVisible();
    const bar = page.getByRole('group', { name: 'More for the protocol' }).locator('..');
    const main = await box(page.getByRole('group', { name: 'Protocol entry' }));
    const more = await box(page.getByRole('group', { name: 'More for the protocol' }));
    const all = await box(page.getByRole('group', { name: 'Protocol entry' }).locator('..'));
    expect(more.y).toBeGreaterThan(main.y + main.height);
    // two rows and the notice over them: the notice's box does not count into the bar
    const n = await box(notice);
    expect(n.y + n.height).toBeLessThanOrEqual(all.y);
    expect(all.height).toBeLessThanOrEqual(150);
    await expect(bar).toBeInViewport();
    await noSideScroll(page);
    await tapTargets(page);
    await page.screenshot({ path: `test-results/screens/${test.info().project.name}-${theme}-game-night-buttons.png` });
  });
}
