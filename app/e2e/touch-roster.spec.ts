/* The roster under a finger (ui/swipe/): right for one more, left for one less, far left to remove, held for all actions – on a warrior's
   row, a man of a group and a lasting effect of his card. */
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { noSideScroll, tapTargets, unit, useTheme } from './helpers.ts';
import { drag, hold, swipe } from './touch.ts';

interface Save {
  campaign: object;
  models: { uid: number; name: string; exp: number; effects?: object[] }[];
}
const SAVE = JSON.parse(readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8')) as Save;
/* after the first battle, with experienced Warriors and no veterans roll yet */
const FOUGHT: Save = {
  ...SAVE,
  campaign: { ...SAVE.campaign, round: 1 },
  models: SAVE.models.map((m) => (m.name === 'Warrior' ? { ...m, exp: 3 } : m)),
};
const ROTTEN: Save = {
  ...SAVE,
  models: SAVE.models.map((m) =>
    m.name === 'Ulrich the Grey'
      ? {
          ...m,
          effects: [
            { id: 901, key: 'nurgles-rot', mod: { T: -1 }, round: 0, history: [] },
            { id: 902, key: 'custom', name: 'Old debt', round: 0, history: [] },
          ],
        }
      : m,
  ),
};

async function load(page: Page, save: Save, theme: string) {
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
  await useTheme(page, theme);
  await page.goto('./');
  await page.getByRole('button', { name: 'Import a warband' }).first().click();
  await page.getByRole('textbox').fill(JSON.stringify(save));
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeVisible();
}

/** The screen as it is. Not `shot` (helpers.ts): a picture of the whole page leaves the CI's Chromium without its touch screen, and the
    finger is still needed afterwards. */
const picture = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/${test.info().project.name}-${name}.png` });

/** A unit's row in the list, by the start of what its button says. */
const row = (page: Page, name: string) =>
  page.locator('li[data-kind]').filter({ has: page.getByRole('button', { name: new RegExp(`^${name}(,|$)`) }) });
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const gold = (page: Page) => page.getByText('Gold', { exact: true }).locator('..');
const notice = (page: Page, text: string | RegExp) => page.getByRole('status').filter({ hasText: text });
const undo = (page: Page) => page.getByRole('status').getByRole('button', { name: 'Undo' }).click();

/** A pull the finger does not end: the strip can be looked at. */
async function halfway(page: Page, at: Locator, dx: number, name: string) {
  const head = at.locator('[data-swipe-head]').first();
  await head.scrollIntoViewIfNeeded();
  const b = (await head.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const x = dx < 0 ? b.x + b.width - 30 : b.x + 30;
  const y = b.y + b.height / 2;
  const touch = (type: 'touchStart' | 'touchMove' | 'touchCancel', px: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchCancel' ? [] : [{ x: px, y }] });
  await touch('touchStart', x);
  for (let i = 1; i <= 8; i++) await touch('touchMove', x + (dx * i) / 8);
  await expect(at.locator('[data-zone]').first()).toBeAttached();
  await picture(page, name);
  await touch('touchCancel', x + dx);
  await cdp.detach();
}

for (const theme of ['ashes', 'codex'] as const) {
  test(`a group takes a man more and less, and leaves with Undo, in ${theme}`, async ({ page }) => {
    await load(page, SAVE, theme);
    const warriors = row(page, 'Warrior');
    await expect(page.getByRole('note').filter({ hasText: 'Swipe a row' })).toBeVisible();
    // the hint takes room, and the first warrior is still on the screen, above the bar at its foot
    expect((await row(page, 'Ulrich the Grey').boundingBox())!.y).toBeLessThan(660);
    await picture(page, `${theme}-swipe-hint`);
    await page.getByRole('button', { name: 'Got it' }).tap();

    await halfway(page, warriors, 90, `${theme}-strip-more`);
    await halfway(page, warriors, -90, `${theme}-strip-less`);
    await halfway(page, warriors, -230, `${theme}-strip-gone`);
    await expect(button(page, /^Warrior, 3 men/)).toBeVisible();

    await swipe(page, warriors, 90);
    await expect(button(page, /^Warrior, 4 men/)).toBeVisible();
    await expect(gold(page)).not.toContainText('35 gc');
    await expect(notice(page, /Warrior 4 joins Warrior \(\d+ gc\)\./)).toBeVisible();
    await undo(page);
    await expect(button(page, /^Warrior, 3 men/)).toBeVisible();
    await expect(gold(page)).toContainText('35 gc');

    await swipe(page, warriors, -90);
    await expect(button(page, /^Warrior, 2 men/)).toBeVisible();
    await expect(notice(page, 'Warrior 3 leaves Warrior.')).toBeVisible();
    await undo(page);

    await swipe(page, warriors, -230);
    await expect(row(page, 'Warrior')).toHaveCount(0);
    await undo(page);
    await expect(button(page, /^Warrior, 3 men/)).toBeVisible();
    await noSideScroll(page);
  });

  test(`a Hero and a Hired Sword take a point of experience more and less, in ${theme}`, async ({ page }) => {
    await load(page, SAVE, theme);
    const ulrich = row(page, 'Ulrich the Grey');
    await swipe(page, ulrich, 90);
    await expect(notice(page, 'Ulrich the Grey: experience 27.')).toBeVisible();
    await swipe(page, ulrich, -90);
    await expect(notice(page, 'Ulrich the Grey: experience 26.')).toBeVisible();

    const ogre = page.locator('li[data-kind="hired"]');
    await swipe(page, ogre, 90);
    await expect(notice(page, /: experience 1\./)).toBeVisible();
    await swipe(page, ogre, -230);
    await expect(ogre).toHaveCount(0);
    await undo(page);
    await expect(ogre).toHaveCount(1);
  });

  test(`holding a row shows every action of the unit, in ${theme}`, async ({ page }) => {
    await load(page, SAVE, theme);
    await hold(page, row(page, 'Warrior'));
    const menu = page.getByRole('dialog', { name: 'Warrior' });
    await expect(menu.getByRole('button')).toHaveText([
      /* the sheet's cross */
      '',
      /^\+ 1 man · \d+ gc$/,
      '− 1 man',
      'Rename',
      'Advance',
      'Injury',
      'More men…',
      'Remove from the roster',
      'Close',
    ]);
    await tapTargets(page);
    await picture(page, `${theme}-row-menu`);
    await menu.getByRole('button', { name: 'More men…' }).tap();
    await expect(page.getByRole('dialog', { name: 'More men · Warrior' })).toBeVisible();
  });
}

test('where the veterans roll is missing, the pull for one more opens the sheet', async ({ page }) => {
  await load(page, FOUGHT, 'ashes');
  await swipe(page, row(page, 'Warrior'), 90);
  const sheet = page.getByRole('dialog', { name: 'More men · Warrior' });
  await expect(sheet.getByText('Enter the veterans roll, 2–12.')).toBeVisible();
  await expect(button(page, /^Warrior, 3 men/)).toHaveCount(1);
});

test('a lone man stays with a short pull to the left', async ({ page }) => {
  await load(page, SAVE, 'ashes');
  await swipe(page, row(page, 'Marksman'), -90);
  await expect(button(page, /^Marksman, 1 man/)).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('a man of the group goes with a long pull, and his menu looks like a menu', async ({ page }) => {
  await load(page, SAVE, 'ashes');
  const card = await unit(page, 'Warrior', 'Overview');
  const second = card.getByRole('list', { name: 'Men of Warrior' }).getByRole('listitem').nth(1);
  await second.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await hold(page, second);
  const menu = page.getByRole('dialog', { name: 'Fritz' });
  await expect(menu.getByRole('button', { name: 'Dismiss Fritz' })).toBeVisible();
  // the menu stands inside the list of chips and is none
  const radius = (name: string) =>
    menu.getByRole('button', { name, exact: true }).evaluate((e) => getComputedStyle(e).borderRadius);
  expect(await radius('Dismiss Fritz')).toBe(await radius('Close'));
  await expect(menu.getByRole('heading', { name: 'Fritz' })).toBeVisible();
  const cross = (await menu.getByRole('button', { name: 'Close sheet' }).boundingBox())!;
  expect(cross.width, 'the cross keeps its size').toBeLessThan(60);
  await picture(page, 'man-menu');
  await menu.getByRole('button', { name: 'Close', exact: true }).tap();
  await halfway(page, second, -100, 'man-strip');
  await swipe(page, second, -230);
  await expect(notice(page, 'Fritz leaves Warrior.')).toBeVisible();
  await expect(button(page, /^Warrior, 2 men/)).toBeVisible();
  await noSideScroll(page);
});

test('a lasting effect goes with a long pull, and the notice names what goes with it', async ({ page }) => {
  await load(page, ROTTEN, 'ashes');
  const card = await unit(page, 'Ulrich the Grey', 'Skills & injuries');
  const effects = card.getByRole('list', { name: 'Lasting effects of Ulrich the Grey' });
  const rot = effects.getByRole('listitem').filter({ hasText: "Nurgle's Rot" }).first();
  await picture(page, 'effects-to-pull');
  // clear of the bars at the top and bottom of the screen
  await rot.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await swipe(page, rot, -230);
  await expect(notice(page, "Nurgle's Rot removed, T −1 with it.")).toBeVisible();
  await undo(page);
  await expect(rot).toBeVisible();
  await rot.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await hold(page, rot);
  const menu = page.getByRole('dialog', { name: "Nurgle's Rot" });
  await expect(menu.getByRole('heading', { name: "Nurgle's Rot" })).toBeVisible();
  await picture(page, 'effect-menu');
  await menu.getByRole('button', { name: 'Close', exact: true }).tap();
  await expect(menu).toBeHidden();
  // the button says the same, and nothing of a change where there is none
  await effects.getByRole('button', { name: 'Remove Old debt from Ulrich the Grey' }).tap();
  await expect(notice(page, 'Old debt removed.')).toBeVisible();
});

test('up and down is the page’s, and with the gestures off a pull changes nothing', async ({ page }) => {
  await load(page, SAVE, 'ashes');
  await row(page, 'Champion').evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const at = (await row(page, 'Champion').boundingBox())!;
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
  const before = await page.evaluate(() => window.scrollY);
  await drag(page, [
    { x, y },
    { x, y: y - 250 },
  ]);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
  await expect(page.getByRole('status')).toHaveCount(0);

  await page.evaluate(() => localStorage.setItem('mordheim-gestures', 'off'));
  await page.reload();
  await swipe(page, row(page, 'Warrior'), -230);
  await expect(button(page, /^Warrior, 3 men/)).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(page.getByRole('note').filter({ hasText: 'Swipe a row' })).toHaveCount(0);
});
