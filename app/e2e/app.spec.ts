/* The built app on a phone-sized screen. */
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { d66 } from './d66.ts';
import { dice } from './dice.ts';
import { noSideScroll, boxOf, shot, tapTargets, unfoldGrades, unit, useTheme } from './helpers.ts';
// @ts-expect-error – a plain Node script without types
import { afterStart, firstLoad } from '../scripts/size.mjs';

const SAVE = readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8');
/* the same warband after its first battle: trading has begun (V4–V7) */
const FOUGHT = JSON.stringify({
  ...(JSON.parse(SAVE) as Record<string, unknown>),
  campaign: { ...(JSON.parse(SAVE) as { campaign: object }).campaign, round: 1 },
});
const THEMES = ['ashes', 'codex'] as const;

/* No errors in the console, Content Security Policy violations included. */
let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|net::ERR_/.test(m.text())) errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  // the preview has no campaign server: nobody is signed in (account.spec.ts plays the server)
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
});
test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

async function importText(page: Page, text: string, heading = 'The Silver Caravan') {
  await page.getByRole('button', { name: 'Import a warband' }).first().click();
  await page.getByRole('textbox').fill(text);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
}

async function importSample(page: Page) {
  await page.getByRole('button', { name: 'Import a warband' }).first().click();
  await page.getByRole('textbox').fill(SAVE);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeVisible();
}

/* The warband is only on this device: it is asked about by its name first. */
async function removeFromDevice(page: Page) {
  await page.getByRole('button', { name: 'Remove from this device…' }).click();
  await page
    .getByRole('dialog', { name: 'Remove The Silver Caravan?' })
    .getByRole('button', { name: 'Remove the warband' })
    .click();
}

for (const theme of THEMES) {
  test(`home, roster and settings in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.getByRole('heading', { name: 'Your latest warbands' })).toBeVisible();
    await expect(page.getByTitle('Saved on this device')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-home`);

    await importSample(page);
    // a row each, the whole profile in a line, nothing open until asked (Rob, 18.10.2026)
    await expect(page.getByRole('img', { name: /^M \S+, WS \S+, BS \S+/ })).toHaveCount(7);
    await expect(page.getByRole('button', { name: /^Ulrich the Grey/ })).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(0);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-roster`);
    // opened under his row: experience as the framed steps of the track, not a bare number (Rob, 29.09.2026)
    const ulrich = await unit(page, 'Ulrich the Grey');
    await expect(ulrich.getByRole('list', { name: 'Experience steps' }).getByRole('listitem')).toHaveCount(21);
    await expect(page.getByRole('article')).toHaveCount(1);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-roster-open`);

    await page.getByRole('link', { name: test.info().project.name === 'quickbuild' ? 'Settings' : 'Account' }).click();
    await expect(page.getByRole('radio', { name: /^Burnt codex/ })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-more`);
    // wish #154: what the updates changed, newest first, in a sheet
    await page.getByRole('button', { name: "What's new" }).click();
    const news = page.getByRole('dialog', { name: "What's new" });
    await expect(news.getByRole('heading', { level: 3 }).first()).toBeVisible();
    await expect(news.locator('li').first()).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-whats-new`);
    await news.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(news).toBeHidden();
  });
}

/* #134: "Look for" has a row of its own above the other filter fields, as wide as the filter. */
test('the Look for field of the new-warband filter has a row of its own', async ({ page }) => {
  await page.goto(test.info().project.name === 'quickbuild' ? '#/warbands/new' : 'warbands/new');
  await page.setViewportSize({ width: 1440, height: 900 });
  const look = (await boxOf(page.getByLabel('Look for')))!;
  const race = (await boxOf(page.getByLabel('Race')))!;
  expect(look.y + look.height, 'above the other fields').toBeLessThanOrEqual(race.y);
  expect(look.width, 'wider than a single field').toBeGreaterThan(race.width * 2);
});

/* #259: the bubble of a school with many spells is taller than a phone screen; it stays inside the screen and scrolls in itself, a swipe on it
   does not close it, and a tap beside it does. */
test('the tooltip of a long school of magic scrolls inside itself on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 420 });
  await page.goto(test.info().project.name === 'quickbuild' ? '#/warbands/new' : 'warbands/new');
  const tip = page.getByRole('tooltip');
  // the school is shown on the card of the chosen warband (the others are two lines, P6); the first of the list is a caster
  await page.getByRole('table').getByRole('radio').first().check();
  const school = page.locator('tr[data-picked="true"] td[data-label="School of magic"] button[data-tip]').first();
  await school.scrollIntoViewIfNeeded();
  await school.click();
  const found = await tip.evaluate((e) => e.scrollHeight > e.clientHeight + 1);
  expect(found, 'a school with so many spells that it does not fit').toBe(true);
  const box = (await boxOf(tip))!;
  expect(box.y, 'inside the screen, top').toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, 'inside the screen, bottom').toBeLessThanOrEqual(420);
  await tip.evaluate((e) => {
    e.scrollTop = 0;
  });
  // a swipe on the bubble scrolls it, and it stays
  await tip.dispatchEvent('pointerdown');
  await tip.evaluate((e) => {
    e.scrollTop = 200;
  });
  await expect(tip).toBeVisible();
  expect(await tip.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  await shot(page, 'tip-scrolling');
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
});

/* Plan P6: 67 warbands are a long page on a phone. The grades fold, Core open to begin with; a card that is not the chosen one is two lines;
   the chosen one shows all the list knows of it. */
test('the new-warband list is short on a phone: grades fold, cards are small, the chosen one shows everything', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await page.goto(test.info().project.name === 'quickbuild' ? '#/warbands/new' : 'warbands/new');
  const table = page.getByRole('table');
  await expect(table.getByRole('radio').first()).toBeVisible();
  const closed = page.locator('table th[scope="colgroup"] button[aria-expanded="false"]');
  await expect(closed).toHaveCount(4);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height, 'the page with only Core open').toBeLessThan(3200);
  // a card that is not chosen: no heroes, no school, no big creature
  const first = table.locator('tr:has(input[type="radio"])').first();
  // (the cells carry their column's name in data-label; the name on screen is drawn by CSS)
  await expect(first.locator('td[data-label="Race"]')).toBeVisible();
  await expect(first.locator('td[data-label="Heroes"]')).toBeHidden();
  await expect(first.locator('td[data-label="School of magic"]')).toBeHidden();
  await expect(first.locator('td[data-label="Big creature"]')).toBeHidden();
  await shot(page, 'new-warband-folded');
  await closed.first().click();
  await expect(closed).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(height);
  // the chosen warband shows all of it
  await table.getByRole('radio').first().check();
  const picked = table.locator('tr[data-picked="true"]');
  await expect(picked.locator('td[data-label="Heroes"]')).toBeVisible();
  await expect(picked.locator('td[data-label="School of magic"]')).toBeVisible();
  await expect(picked.locator('td[data-label="Big creature"]')).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'new-warband-picked');
});

/* Rob, 13.11.2026: an item of a list with a dice price (the Masters of Horror's Chainsaw Sword, 15 + D6 gc) takes the total paid, only within the range
   the dice allow, or a roll; the gold follows what is entered. */
test('a list item with a dice price takes the total paid, within its range, or a roll', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(test.info().project.name === 'quickbuild' ? '#/warbands/new' : 'warbands/new');
  await unfoldGrades(page);
  await page.getByRole('radio', { name: 'Masters of Horror', exact: true }).check();
  await page.getByRole('button', { name: 'Start the warband' }).click();
  await page.getByRole('button', { name: /^\+ Recruit/ }).click();
  await page
    .getByRole('dialog', { name: /Recruit/ })
    .getByRole('button', { name: /Mad Scientist/ })
    .click();
  await page.keyboard.press('Escape');
  await (await unit(page, 'Mad Scientist', 'Gear')).getByRole('button', { name: /Equipment & rare items/ }).click();
  const sheet = page.getByRole('dialog', { name: /Equipment/ });
  await sheet.getByRole('button', { name: 'One Chainsaw Sword more' }).click();
  const field = sheet.getByLabel('Paid for Chainsaw Sword, 16 to 21 gc');
  await expect(sheet.getByText('not rolled yet: counted at 15 gc')).toBeVisible();
  await field.fill('99');
  await field.blur();
  await expect(field).toHaveValue('21');
  await expect(sheet.getByText('not rolled yet')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Roll D6 for Chainsaw Sword' }).click();
  const rolled = Number(await field.inputValue());
  expect(rolled).toBeGreaterThanOrEqual(16);
  expect(rolled).toBeLessThanOrEqual(21);
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'dice-price-sheet');
});

/* Wish of 6.11.2026: a warband picked from the long list is confirmed without scrolling down to the end of the form: the button stays in view
   above the navigation, on a phone. */
test('the new-warband form keeps its Start button in view once a warband is picked', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(test.info().project.name === 'quickbuild' ? '#/warbands/new' : 'warbands/new');
  await unfoldGrades(page);
  await page.getByRole('radio', { name: 'Merchant Caravans', exact: true }).check();
  const start = page.getByRole('button', { name: 'Start the warband' });
  await expect(start).toBeInViewport({ ratio: 1 });
  const nav = (await boxOf(page.locator('nav').first()))!;
  const box = (await boxOf(start))!;
  expect(box.y + box.height, 'above the navigation').toBeLessThanOrEqual(nav.y + 0.5);
});

/* #132: a long warband name stays inside the navigation on a desktop and wraps there, it does not widen the bar and push the arrows. */
test('a long warband name wraps inside the side navigation', async ({ page }) => {
  await page.goto(test.info().project.name === 'quickbuild' ? '#/warbands/new' : 'warbands/new');
  await page.setViewportSize({ width: 1440, height: 900 });
  await unfoldGrades(page);
  await page.getByRole('radio', { name: 'Merchant Caravans', exact: true }).check();
  await page
    .getByRole('textbox', { name: 'Name' })
    .fill('The Ever So Very Long Named Merchants of the Stirwood Road and All Their Friends');
  await page.getByRole('button', { name: 'Start the warband' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const outside = await page.evaluate(() => {
    const nav = document.querySelector('nav')!.getBoundingClientRect();
    return [...document.querySelectorAll('nav *')]
      .map((e) => ({ tag: e.tagName, right: e.getBoundingClientRect().right, w: e.getBoundingClientRect().width }))
      .filter((r) => r.w > 0 && r.right > nav.right + 0.5);
  });
  expect(outside, 'nothing in the navigation reaches past its right edge').toEqual([]);
});

/* #139: on the Export page every heading sits closer to its own text than to the block above it. */
test('the headings of the export page sit closer to their text than to the block above', async ({ page }) => {
  await page.goto(test.info().project.name === 'quickbuild' ? '#/warbands/new' : 'warbands/new');
  await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
  await page.getByRole('button', { name: 'Start the warband' }).click();
  await page.getByRole('link', { name: 'Export' }).click();
  await expect(page.getByRole('heading', { name: 'Readable text' })).toBeVisible();
  const gaps = await page.evaluate(() =>
    [...document.querySelectorAll('main h2')].map((h) => {
      const r = h.getBoundingClientRect();
      const above = (h.closest('section')?.previousElementSibling ?? h.previousElementSibling)!.getBoundingClientRect();
      const below = h.nextElementSibling!.getBoundingClientRect();
      return { title: h.textContent, up: Math.round(r.top - above.bottom), down: Math.round(below.top - r.bottom) };
    }),
  );
  expect(gaps.length).toBeGreaterThan(3);
  for (const g of gaps) expect(g.up, `${g.title}: room above ${g.up}, room below ${g.down}`).toBeGreaterThan(g.down);
});

/* #68: a caster's card shows the spell list of his school, with casting values and effects. */
test('a Wizard shows the spells of his school on his card', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: 'Warbands' }).click();
  await page.getByRole('link', { name: 'New warband' }).click();
  await unfoldGrades(page);
  await page.getByRole('radio', { name: 'Merchant Caravans', exact: true }).check();
  await page.getByRole('textbox', { name: 'Name' }).fill('The Silver Caravan');
  await page.getByRole('button', { name: 'Start the warband' }).click();
  await page.getByRole('button', { name: '+ Recruit' }).click();
  const sheet = page.locator('dialog[open]');
  await sheet.getByRole('button', { name: /^Merchant/ }).click();
  await page.getByRole('button', { name: '+ Recruit' }).click();
  await sheet.getByRole('button', { name: /^Magician/ }).click();
  const wizard = await unit(page, 'Magician', 'Skills & injuries');
  const list = wizard.getByRole('list', { name: /^Spell list: / });
  await expect(list).toBeVisible();
  expect(await list.getByRole('listitem').count()).toBeGreaterThan(3);
  await expect(list.getByRole('listitem').first()).toContainText(/cast on \d/);
  // #81: the wizard's starting spell is chosen from the list; once he has it, the choice is closed
  await list
    .getByRole('button', { name: /^Choose / })
    .first()
    .click();
  await expect(list.getByRole('listitem').filter({ hasText: 'known' })).toHaveCount(1);
  await expect(list.getByRole('button', { name: /^Choose / })).toHaveCount(0);
  await noSideScroll(page);
  await list.scrollIntoViewIfNeeded();
  // #255: in the known row the casting value chip sits on the line of the name, after it – not pushed off it by a dot
  const known = list.getByRole('listitem').filter({ hasText: 'known' });
  const nameBox = (await known.locator('b').first().boundingBox())!;
  const chipBox = (await known.locator('[data-cast]').boundingBox())!;
  expect(Math.abs(chipBox.y + chipBox.height / 2 - (nameBox.y + nameBox.height / 2))).toBeLessThan(6);
  expect(chipBox.x).toBeGreaterThanOrEqual(nameBox.x + nameBox.width);
  await shot(page, 'wizard-spell-list');
});

/* Phase 3a: a warband built from nothing, in both themes. Every sheet is
   checked open (width, touch targets) and photographed. */
for (const theme of THEMES) {
  test(`a new warband, recruited and named, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto('./');
    await page.getByRole('link', { name: 'Warbands' }).click();
    await page.getByRole('link', { name: 'New warband' }).click();
    await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
    await page.getByRole('combobox', { name: 'City' }).selectOption('midd');
    await page.getByRole('textbox', { name: 'Name' }).fill('The Grey Company');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-new-warband`);
    await page.getByRole('button', { name: 'Start the warband' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'The Grey Company' })).toBeVisible();
    await expect(page.getByText('No warriors yet')).toBeVisible();

    // recruit: the list, grouped, with prices; the leader only once
    await page.getByRole('button', { name: '+ Recruit' }).click();
    const sheet = page.locator('dialog[open]');
    await expect(sheet.getByRole('heading', { name: 'Recruit' })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-recruit`);
    await sheet.getByRole('button', { name: /^Mercenary Captain/ }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Mercenary Captain/ })).toBeVisible();
    await expect(page.getByText('Recruited Mercenary Captain')).toBeVisible();
    await page.getByRole('button', { name: '+ Recruit' }).click();
    await expect(sheet.getByRole('button', { name: /^Mercenary Captain/ })).toBeDisabled();
    await sheet.getByRole('button', { name: /^Warrior/ }).click();
    // the recruit stands open already, on his gear while the warband is founded
    const group = await unit(page, 'Warrior', 'Overview');
    await group.getByRole('button', { name: /\+ Man/ }).click();
    await sheet.getByRole('button', { name: 'One man more' }).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-more-men`);
    await sheet.getByRole('button', { name: 'Recruit' }).click();
    await expect(group.getByRole('list', { name: 'Men of Warrior' }).getByRole('listitem')).toHaveCount(3);

    // name one man, then let another go
    await group.getByRole('button', { name: 'Warrior 2: name or dismiss' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Suggest' }).click(); // C7
    await expect(page.locator('dialog[open]').getByRole('textbox')).not.toHaveValue('');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-name-a-man`);
    await page.locator('dialog[open]').getByRole('textbox').fill('Bruno');
    await page.locator('dialog[open]').getByRole('button', { name: 'Save' }).click();
    await expect(group.getByRole('button', { name: 'Bruno: name or dismiss' })).toBeVisible();
    await group.getByRole('button', { name: 'Warrior 3: name or dismiss' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Dismiss him' }).click();
    await expect(group.getByRole('list', { name: 'Men of Warrior' }).getByRole('listitem')).toHaveCount(2);
    await expect(group.getByRole('button', { name: 'Bruno: name or dismiss' })).toBeVisible();

    // experience one step at a time
    const captain = await unit(page, 'Mercenary Captain');
    await captain.getByRole('button', { name: /One experience more/ }).click();
    await expect(captain.getByText('Exp 21')).toBeVisible();

    // the last tab: story and the way out; his name is no field down here any more
    await unit(page, 'Mercenary Captain', 'Story & more');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-warrior-story`);
    await expect(captain.getByRole('textbox', { name: 'Name of this Mercenary Captain' })).toHaveCount(0);
    // #152, #153, #156: a pencil beside his name in his row opens the sheet to name him (no line of its own)
    await unit(page, 'Mercenary Captain', 'Overview');
    await expect(captain.getByRole('button', { name: 'Rename Mercenary Captain' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Rename Mercenary Captain' }).click();
    const naming = page.locator('dialog[open]');
    await naming.getByRole('textbox').fill('Ulrich the Grey');
    await naming.getByRole('textbox').press('Enter');
    await expect(page.getByRole('article', { name: 'Ulrich the Grey' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Ulrich the Grey, Mercenary Captain/ })).toBeVisible();

    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-roster-edited`);

    // everything is on the device: a reload shows the same
    await page.reload();
    await expect(await unit(page, 'Ulrich the Grey')).toContainText('Exp 21');
    await expect((await unit(page, 'Warrior')).getByRole('button', { name: 'Bruno: name or dismiss' })).toBeVisible();
  });
}

/* Phase 3b: equipment while the warband is founded, from the warrior's list. */
for (const theme of THEMES) {
  test(`equipment from the list before the first battle, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto('./');
    await importSample(page);
    const gold = async () => Number((await page.locator('dt:text-is("Gold") + dd').textContent())!.replace(/\D/g, ''));
    const before = await gold();
    await (await unit(page, 'Magda', 'Gear')).getByRole('button', { name: /Equipment & rare items/ }).click();
    const sheet = page.locator('dialog[open]');
    await expect(sheet.getByRole('heading', { name: 'Equipment · Magda' })).toBeVisible();
    await sheet.getByRole('button', { name: 'One Sword more' }).click();
    await expect(sheet.getByRole('button', { name: 'One Sword less' })).toBeEnabled();
    // no Trading Post before his first battle: no rare item to pick (#47)
    await expect(sheet.getByRole('combobox', { name: 'Rare item to add' })).toHaveCount(0);
    await expect(
      sheet.getByText('Rare items are searched for at the Trading Post, after his first battle.'),
    ).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-equipment`);
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page.getByRole('article', { name: 'Magda' })).toContainText('Sword');
    await expect.poll(gold).toBeLessThan(before - 9);
    // the Trading Post says what applies before the first battle
    await page.getByRole('link', { name: 'Trade' }).click();
    await expect(page.getByText('Until its first battle the warband buys from its lists')).toBeVisible();
    // and shows what it will offer, rare items with their rarity, nothing to buy yet (wish of 6.11.2026)
    const look = page.getByRole('region', { name: 'Look at the Trading Post' });
    await expect(
      look
        .getByRole('list', { name: 'Rare items' })
        .getByText(/^Rare \d+/)
        .first(),
    ).toBeVisible();
    await expect(look.getByRole('button', { name: /^(Buy|Search|Sell|Give)/ })).toHaveCount(0);
    await look.getByRole('button', { name: 'Common items' }).click();
    await expect(look.getByRole('list', { name: 'Common items' }).getByRole('listitem').first()).toBeVisible();
  });
}

/* Reports of 7.11.2026 on the page to look at the Trading Post before the first battle: its heading sat close to the box above and far from its own
   text (a titled group: room above, little between title and text), and the rows of the rare items ran criss-cross on a phone (name, then rarity,
   chance and price in a line under it). */
test('the Trading Post to look at has a titled group and tidy rows on a phone', async ({ page }) => {
  test.skip(test.info().project.name === 'quickbuild', 'the same screen; one run is enough');
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('./');
  await importSample(page);
  await page.getByRole('link', { name: 'Trade' }).click();
  const look = page.getByRole('region', { name: 'Look at the Trading Post' });
  const above = (await boxOf(
    page.getByText('Until its first battle the warband buys from its lists').locator('xpath=ancestor::div[1]'),
  ))!;
  const heading = (await boxOf(look.getByRole('heading', { name: 'Look at the Trading Post' })))!;
  const text = (await boxOf(look.getByText('What it offers from the first battle on')))!;
  expect(heading.y - (above.y + above.height), 'room above the heading').toBeGreaterThan(
    text.y - (heading.y + heading.height),
  );
  // the row is the box in the list item; under it can stand the way to the rest of a cut text (#272)
  const row = look.getByRole('list', { name: 'Rare items' }).getByRole('listitem').first().locator(':scope > div');
  const cells = await row.evaluate((li) =>
    [...li.children].map((c) => {
      // the price and its spread have no box of their own on a phone: measure the price
      const r = (getComputedStyle(c).display === 'contents' ? c.firstElementChild! : c).getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );
  const li = (await boxOf(row))!;
  const [name, rarity, chance, price] = cells as { x: number; y: number; w: number; h: number }[];
  expect(rarity!.y, 'the rarity under the name').toBeGreaterThanOrEqual(name!.y + name!.h - 1);
  expect(chance!.y, 'chance under the rarity (#273)').toBeGreaterThanOrEqual(rarity!.y + rarity!.h - 1);
  expect(price!.y, 'price on the line of the rarity').toBeLessThanOrEqual(rarity!.y + rarity!.h);
  expect(price!.x, 'price beside the rarity').toBeGreaterThanOrEqual(rarity!.x + rarity!.w - 1);
  expect(rarity!.x, 'starts at the left of the row').toBeLessThan(li.x + 40);
  expect(name!.x + name!.w, 'the name inside the row').toBeLessThanOrEqual(li.x + li.width + 1);
});

/* #42: the Gold tile carried a gold frame as well as gold figures; the figures are enough. */
test('the Gold tile has the frame of the other tiles, only its figures are gold', async ({ page }) => {
  test.skip(test.info().project.name === 'quickbuild', 'the same screen; one run is enough');
  await page.goto('./');
  await importText(page, FOUGHT);
  const border = (label: string) =>
    page
      .locator(`dt:text-is("${label}")`)
      .locator('..')
      .evaluate((el) => getComputedStyle(el).borderTopColor);
  await expect(page.locator('dt:text-is("Gold")')).toBeVisible();
  expect(await border('Gold')).toBe(await border('Rating'));
  const figure = (label: string) =>
    page.locator(`dt:text-is("${label}") + dd`).evaluate((el) => getComputedStyle(el).color);
  expect(await figure('Gold')).not.toBe(await figure('Rating'));
});

/* Give on a wide screen (Rob, 20.10.2026; report #32): a card for every warrior and the stash, side by side in several columns,
   with his profile; pick an item, then give it where the card allows. */
test('the Trading Post on a wide screen: Give is a grid of small cards, pick an item, then give it', async ({
  page,
}) => {
  test.skip(test.info().project.name === 'quickbuild', 'the same screen; one run is enough');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await importText(page, FOUGHT);
  await page.getByRole('link', { name: 'Trade' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Trading Post' })).toBeVisible();
  const gold = async () =>
    Number((await page.locator('dt:text-is("Gold in hand") + dd').textContent())!.replace(/\D/g, ''));
  const start = await gold();
  await page.getByRole('button', { name: 'Give', exact: true }).click();
  const board = page.getByLabel('Warriors and the stash');
  await expect(board.getByText('Pick an item, or drag it onto a warrior.')).toBeVisible();
  // several columns, and a card is small
  const cards = board.getByRole('article');
  await expect(cards.nth(2)).toBeVisible();
  await expect(cards.nth(0)).toBeVisible();
  await expect(cards.nth(1)).toBeVisible();
  // the board lays itself out again once the window width is known, and a card measured in between is gone (CI of 7.11.2026: the box was null); measure until it holds
  await expect
    .poll(
      async () => {
        const [a, b] = await Promise.all([boxOf(cards.nth(0)), boxOf(cards.nth(1))]);
        return !!a && !!b && Math.round(a.y) === Math.round(b.y) && b.x > a.x + a.width - 1 && a.width < 480;
      },
      { message: 'two cards side by side, each small' },
    )
    .toBe(true);
  await expect(cards.nth(0).getByLabel('Profile')).toBeVisible();
  await shot(page, 'trade-give-wide');
  await board.getByRole('button', { name: 'Sword' }).first().click();
  await expect(board.getByRole('status')).toContainText('Sword from');
  // the window only: a full-page screenshot resizes it for a moment, the layout chooses again, and the pick is gone
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-trade-give-wide-picked.png` });
  await board.getByRole('button', { name: 'Give to Stash' }).click();
  await expect(page.getByRole('region', { name: 'Stash' }).getByText('Sword')).toBeVisible();
  await expect.poll(gold).toBe(start);
  // #63: the stash also stands under the roster, with what each item does, and gives on from there
  await page.getByRole('main').getByRole('link', { name: 'The Silver Caravan', exact: true }).click();
  const stash = page.getByRole('region', { name: 'Stash' });
  await expect(stash.getByText('Sword')).toBeVisible();
  // the roster settles for a moment after the sync; a screenshot of the window needs no stable element (scrollIntoViewIfNeeded did, and failed on a slow runner)
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-roster-stash.png` });
  await stash.getByRole('button', { name: 'Give Sword' }).click();
  await stash
    .getByRole('group', { name: 'Give Sword to' })
    .getByRole('button')
    .filter({ hasNot: page.locator('[disabled]') })
    .first()
    .click();
  await expect(stash).toHaveCount(0);
});

/* #54: Buy and Sell follow the Give board on a wide screen. */
test('the Trading Post on a wide screen: Buy and Sell use the cards of Give', async ({ page }) => {
  test.skip(test.info().project.name === 'quickbuild', 'the same screen; one run is enough');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await importText(page, FOUGHT);
  await page.getByRole('link', { name: 'Trade' }).click();
  const gold = async () =>
    Number((await page.locator('dt:text-is("Gold in hand") + dd').textContent())!.replace(/\D/g, ''));
  const board = page.getByLabel('Warriors and the stash');
  await page.getByRole('button', { name: 'Sell', exact: true }).click();
  expect(await board.getByRole('article').count()).toBeGreaterThan(2);
  await expect(board.getByLabel('Profile').first()).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-trade-sell-wide.png` });
  await page.getByRole('button', { name: 'Buy', exact: true }).click();
  const sale = board.getByRole('group', { name: 'For sale' });
  await sale.getByRole('button').first().click();
  await expect(board.getByRole('status')).toContainText('each');
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-trade-buy-wide.png` });
  const start = await gold();
  await board.getByRole('button', { name: 'Buy for Stash' }).click();
  await expect.poll(gold).toBeLessThan(start);
});

/* #24, #26: the rare items on a narrow phone (468 px): every price says what it is, nothing breaks in a bad place, nothing
   overlaps – in the list and in the sheet a Hero's Search opens. */
test('the rare items are readable on a narrow phone: a price says gc, the texts do not overlap', async ({ page }) => {
  test.skip(test.info().project.name === 'quickbuild', 'the same screen; one run is enough');
  await page.setViewportSize({ width: 468, height: 911 });
  await page.goto('./');
  await importText(page, FOUGHT);
  await page.getByRole('link', { name: 'Trade' }).click();
  await page.getByRole('button', { name: 'Search rare' }).click();
  // the fonts decide where lines break: measure after they are in
  const inspect = async (selector: string) => {
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator(selector).first()).toBeVisible();
    return page.evaluate((sel) => {
      const rows = Array.from(document.querySelectorAll<HTMLElement>(sel)).filter((r) => /Rare \d+/.test(r.innerText));
      const problems: string[] = [];
      for (const row of rows.slice(0, 40)) {
        const text = (row.innerText || '').replace(/\s+/g, ' ').trim();
        if (!/\b(gc|price)\b/i.test(text)) problems.push(`no unit: ${text.slice(0, 60)}`);
        // a cell that holds nothing but the sign, or a figure and its sign on two lines, is a bad break
        for (const cell of Array.from(row.querySelectorAll<HTMLElement>('*')).filter(
          (e) => e.children.length === 0 && /%/.test(e.textContent || ''),
        )) {
          const range = document.createRange();
          range.selectNodeContents(cell);
          const lines = new Set(Array.from(range.getClientRects()).map((q) => Math.round(q.top)));
          if (lines.size > 1 || (cell.textContent || '').trim().startsWith('%'))
            problems.push(`orphan %: ${text.slice(0, 60)}`);
        }
        const leaves = Array.from(row.querySelectorAll<HTMLElement>('*')).filter(
          (e) => e.children.length === 0 && (e.textContent || '').trim(),
        );
        const boxes = leaves.map((e) => ({
          t: (e.textContent || '').trim().slice(0, 20),
          r: e.getBoundingClientRect(),
        }));
        for (let i = 0; i < boxes.length; i++)
          for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i]!.r,
              b = boxes[j]!.r;
            const w = Math.min(a.right, b.right) - Math.max(a.left, b.left),
              h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (w > 1 && h > 1) problems.push(`overlap: "${boxes[i]!.t}" and "${boxes[j]!.t}"`);
          }
        // on a phone the chance stands in the second line, under the rarity and beside what a dice price can come to,
        // and that stands under the price (#273)
        const leaf = (re: RegExp) => boxes.find((b) => re.test(b.t))?.r;
        const rarity = leaf(/^Rare \d/),
          chance = leaf(/^\d+ %$/),
          spread = leaf(/^min\./);
        // the price is the cell after the chance ("30 gc", "3 × price", "30 gc (pair)")
        const price = boxes[boxes.findIndex((b) => /^\d+ %$/.test(b.t)) + 1]?.r;
        if (!rarity || !chance || !price) problems.push(`a cell is missing: ${text.slice(0, 40)}`);
        else {
          if (chance.top < rarity.bottom - 2 || Math.abs(chance.left - rarity.left) > 1)
            problems.push(`chance not under the rarity: ${text.slice(0, 40)}`);
          if (spread && (Math.abs(spread.bottom - chance.bottom) > 4 || Math.abs(spread.left - price.left) > 1))
            problems.push(`spread not beside the chance, under the price: ${text.slice(0, 40)}`);
        }
        const box = row.getBoundingClientRect();
        if (box.right > window.innerWidth + 1) problems.push(`wider than the screen: ${text.slice(0, 40)}`);
        // what the row holds must lie inside the row, or it runs over the next one
        for (const b of boxes)
          if (b.r.bottom > box.bottom + 1 || b.r.top < box.top - 1)
            problems.push(`runs out of its row: "${b.t}" in ${text.slice(0, 30)}`);
        // and the rows lie one under the other
        const next = row.closest('li')?.nextElementSibling?.querySelector('button') ?? row.nextElementSibling;
        if (next && next.getBoundingClientRect().top < box.bottom - 1)
          problems.push(`row overlaps the next: ${text.slice(0, 30)}`);
      }
      return { count: rows.length, problems };
    }, selector);
  };
  const list = await inspect('section[aria-label="Search for rare items"] ul li button[title]');
  expect(list.count).toBeGreaterThan(5);
  expect(list.problems).toEqual([]);
  // by the campaign it was released with: the list shrinks, says where the items come from, and still reads well
  const all = await page
    .getByText(/\d+ of \d+ shown/)
    .first()
    .textContent();
  await page.getByLabel('Released with').first().selectOption('border-town-burning');
  const bt = await inspect('section[aria-label="Search for rare items"] ul li button[title]');
  expect(bt.count).toBeGreaterThan(0);
  expect(bt.problems).toEqual([]);
  expect(
    await page
      .getByText(/\d+ of \d+ shown/)
      .first()
      .textContent(),
  ).not.toBe(all);
  await page.getByLabel('Released with').first().selectOption('');
  // a text the line cuts short opens in full (#272), and the rows still lie one under the other
  const more = page.getByRole('button', { name: /^Show more about / }).first();
  await more.click();
  await expect(page.getByRole('button', { name: /^Show less about / }).first()).toBeVisible();
  await page
    .getByRole('button', { name: /^Show less about / })
    .first()
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-trade-rare-open-468.png` });
  expect((await inspect('section[aria-label="Search for rare items"] ul li button[title]')).problems).toEqual([]);
  await page.getByRole('heading', { name: 'What can be found' }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 560));
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-trade-rare-468.png` });
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.getByRole('heading', { name: 'What can be found' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-trade-rare-wide.png` });
  await page.setViewportSize({ width: 468, height: 911 });
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Ulrich the Grey' })
    .getByRole('button', { name: 'Search' })
    .click();
  const sheet = await inspect('dialog[open] [role=group][aria-label="Rare items"] button');
  expect(sheet.count).toBeGreaterThan(5);
  expect(sheet.problems).toEqual([]);
  // a phone of 390 px, where it was reported
  await page.setViewportSize({ width: 390, height: 844 });
  const narrow = await inspect('dialog[open] [role=group][aria-label="Rare items"] button');
  expect(narrow.problems).toEqual([]);
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-trade-rare-sheet-390.png` });
  await noSideScroll(page);
});

/* Phase 3b: the Trading Post after the first battle, every tab and sheet. */
for (const theme of THEMES) {
  test(`the Trading Post after the first battle, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto('./');
    await importText(page, FOUGHT);
    await page.getByRole('link', { name: 'Trade' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Trading Post' })).toBeVisible();
    const gold = async () =>
      Number((await page.locator('dt:text-is("Gold in hand") + dd').textContent())!.replace(/\D/g, ''));
    const start = await gold();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-trade-buy`);

    // buy a helmet for Magda
    await page.getByRole('button', { name: /^Helmet/ }).click();
    const sheet = page.locator('dialog[open]');
    await sheet.getByRole('button', { name: /^Magda/ }).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-trade-buy-sheet`);
    await sheet.getByRole('button', { name: /^Buy · 10 gc/ }).click();
    await expect(page.locator('[role=status]', { hasText: 'Bought Helmet' })).toBeVisible();
    await expect.poll(gold).toBe(start - 10);

    // give Ulrich's sword to the stash: no gold moves
    await page.getByRole('button', { name: 'Give', exact: true }).click();
    await page.getByRole('button', { name: 'Give Sword of Ulrich the Grey' }).click();
    await sheet.getByRole('button', { name: /^Stash/ }).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-trade-give`);
    await sheet.getByRole('button', { name: 'Give', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Stash' }).getByText('Sword')).toBeVisible();
    await expect.poll(gold).toBe(start - 10);

    // sell it from the stash at half price
    await page.getByRole('button', { name: 'Sell', exact: true }).click();
    await page.getByRole('button', { name: 'Sell Sword of Stash' }).click();
    await expect(sheet.getByRole('textbox', { name: 'Gold received' })).toHaveValue('5');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-trade-sell`);
    await sheet.getByRole('button', { name: 'Sell · 5 gc' }).click();
    await expect.poll(gold).toBe(start - 5);

    // Ulrich searches; a 12 finds anything
    await page.getByRole('button', { name: 'Search rare' }).click();
    await noSideScroll(page);
    await tapTargets(page);
    // the search mask: by name or effect, by the characteristic an item touches (wish #22)
    const find = page.getByRole('searchbox', { name: 'Find by name or effect' });
    await expect(page.getByText(/^\d+ of \d+ shown$/)).toBeVisible();
    await find.fill('zzzz-nothing');
    await expect(page.getByText(/^0 of \d+ shown$/)).toBeVisible();
    await find.fill('');
    await page.getByLabel('Characteristic it touches').selectOption('Ld');
    await expect(page.getByText(/^\d+ of \d+ shown$/)).toBeVisible();
    await page.getByLabel('Characteristic it touches').selectOption('');
    // sorted by rarity, the hardest to find first (wish #25)
    await page.getByLabel('Sort by').first().selectOption('rarity-desc');
    const firstRarity = async () =>
      Number(
        /Rare (\d+)/.exec(
          await page
            .locator('section[aria-label="Search for rare items"] ul li button[title]', { hasText: /Rare \d+/ })
            .first()
            .innerText(),
        )![1],
      );
    const hardest = await firstRarity();
    await page.getByLabel('Sort by').first().selectOption('rarity-asc');
    expect(await firstRarity()).toBeLessThan(hardest);
    await page.getByLabel('Sort by').first().selectOption('name');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-trade-search`);
    await page
      .getByRole('listitem')
      .filter({ hasText: 'Ulrich the Grey' })
      .getByRole('button', { name: 'Search' })
      .click();
    await sheet.getByRole('group', { name: 'Rare items' }).getByRole('button').first().click();
    await sheet.getByRole('textbox', { name: '2D6 as rolled' }).fill('12');
    await expect(sheet.getByText('12 — found.')).toBeVisible();
    await sheet.getByRole('textbox', { name: /^Price/ }).fill('20');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-trade-search-sheet`);
    await sheet.getByRole('button', { name: 'Buy · 20 gc' }).click();
    await expect(page.locator('[role=status]', { hasText: /^Found / })).toBeVisible();
    await expect.poll(gold).toBe(start - 25);
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Ulrich the Grey' }).getByRole('button', { name: 'Search' }),
    ).toBeDisabled();

    // the ledger says why, each time
    const ledger = page.getByRole('list', { name: 'Ledger' });
    await expect(ledger.getByRole('listitem')).toHaveCount(4);
    await expect(ledger).toContainText('Bought Helmet');
    await expect(ledger).toContainText('Sold Sword');
    await expect(ledger).toContainText('Ulrich the Grey found');
    await shot(page, `${theme}-trade-ledger`);

    // after a reload, the same
    await page.reload();
    await expect.poll(gold).toBe(start - 25);
  });
}

/* Phase 3c: mutations (and Blessings of Nurgle) and the Mark of Chaos. */
for (const theme of THEMES) {
  test(`mutations, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto('./');
    const sheet = page.locator('dialog[open]');
    await importText(
      page,
      JSON.stringify({
        wb: 'possessed',
        name: 'The Fallen Choir',
        models: [
          { uid: 1, uid_def: 'mag' },
          { uid: 2, uid_def: 'mut', name: 'Grell' },
        ],
      }),
      'The Fallen Choir',
    );
    await expect(page.getByRole('list', { name: 'Warnings' })).toContainText('Mutant needs at least 1 mutation');
    await (await unit(page, 'Grell', 'Skills & injuries')).getByRole('button', { name: 'Mutations' }).click();
    await sheet.getByRole('button', { name: 'One Great Claw more' }).click();
    await sheet.getByRole('button', { name: 'One Cloven Hooves more' }).click();
    await expect(sheet).toContainText('Together: 130 gc');
    // the UFAQ allows the same mutation again: a second claw, and both arms are taken
    await sheet.getByRole('button', { name: 'One Great Claw more' }).click();
    await expect(sheet).toContainText('Together: 230 gc');
    await expect(sheet.getByRole('button', { name: 'One Tentacles more' })).toBeDisabled();
    await sheet.getByRole('button', { name: 'One Great Claw less' }).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-mutations`);
    await sheet.getByRole('button', { name: 'Close', exact: true }).click();
    const grell = page.getByRole('article', { name: 'Grell' });
    await expect(grell).toContainText('Great Claw');
    await expect(grell).toContainText('Cloven Hooves');
    await expect(page.getByRole('list', { name: 'Warnings' })).not.toContainText('Mutant needs');
    // the Overview names them and counts what they give into the profile (#279, #280)
    const overview = await unit(page, 'Grell', 'Overview');
    await expect(overview.getByRole('heading', { name: 'Mutations' })).toBeVisible();
    await expect(overview.getByRole('cell', { name: '1+1' })).toBeVisible();
    await expect(overview.getByRole('cell', { name: '5', exact: true })).toBeVisible();
    await noSideScroll(page);
    await shot(page, `${theme}-mutations-overview`);
  });

  test(`the Mark of Chaos, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto('./');
    const sheet = page.locator('dialog[open]');
    await importText(
      page,
      JSON.stringify({
        wb: 'maraudersofchaos',
        name: 'Sons of the Crow',
        models: [
          { uid: 1, uid_def: 'chieftain', name: 'Skarr' },
          { uid: 2, uid_def: 'seer', name: 'Vala' },
        ],
      }),
      'Sons of the Crow',
    );
    await (await unit(page, 'Vala', 'Skills & injuries')).getByRole('button', { name: /Mark of Chaos/ }).click();
    await sheet.getByRole('button', { name: /^Mark of Tchar/ }).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-mark`);
    await sheet.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByRole('article', { name: 'Vala' })).toContainText('Sorcerer of Tchar');
    await (
      await unit(page, 'Skarr', 'Skills & injuries')
    )
      .getByRole('button', { name: /^Take the Mark of Tchar/ })
      .click();
    await expect(page.getByRole('article', { name: 'Skarr' })).toContainText('Touched by Tchar');
  });
}

/* After the first battle more men for a group with experience draw on the
   veterans roll (rulebook, new recruits and existing Henchmen groups). */
test('more men after the first battle: the veterans roll', async ({ page }) => {
  await page.goto('./');
  await importText(page, FOUGHT);
  const sheet = page.locator('dialog[open]');
  const gold = async () => parseInt((await page.locator('dt:text-is("Gold") + dd').textContent())!, 10);
  const group = await unit(page, 'Warrior');
  for (let i = 0; i < 3; i++)
    await group.getByRole('button', { name: 'One experience more for Warrior', exact: true }).click();
  await expect(group).toContainText('Exp 3');
  const before = await gold();
  await group.getByRole('button', { name: /\+ Man/ }).click();
  const roll = sheet.getByRole('textbox', { name: /2D6 as rolled for the veterans/ });
  await expect(sheet.getByRole('button', { name: 'Recruit' })).toBeDisabled();
  await roll.fill('5');
  await sheet.getByRole('button', { name: 'One man more' }).click();
  await expect(sheet).toContainText('2 men bring 6 experience; 5 of the roll are left.');
  await expect(sheet.getByRole('button', { name: 'Recruit' })).toBeDisabled();
  await sheet.getByRole('button', { name: 'One man less' }).click();
  await sheet.getByRole('textbox', { name: 'Name of new man 1' }).fill('Kaspar');
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'more-men-veterans');
  await sheet.getByRole('button', { name: 'Recruit' }).click();
  await expect(group.getByRole('button', { name: 'Kaspar: name or dismiss' })).toBeVisible();
  await expect.poll(gold).toBeLessThan(before);
  // the rest of the roll stays for this round: 2 left, one more man would bring 3
  await group.getByRole('button', { name: /\+ Man/ }).click();
  await expect(roll).toHaveValue('5');
  await expect(sheet).toContainText('1 man brings 3 experience; 2 of the roll are left.');
});

/* A warrior hired after the first battle buys from his own list until his
   own first battle (Rob, 02.10.2026, on the Ultimate FAQ); rare items only
   by searching. */
test('a recruit after the first battle buys from his list', async ({ page }) => {
  await page.goto('./');
  await importText(page, FOUGHT);
  const sheet = page.locator('dialog[open]');
  const gold = async () => parseInt((await page.locator('dt:text-is("Gold") + dd').textContent())!, 10);
  await page.getByRole('button', { name: '+ Recruit' }).click();
  await sheet.getByRole('button', { name: /^Youngblood/ }).click();
  await expect(sheet).toHaveCount(0);
  const rows = page.getByRole('button', { name: /^Youngblood(,|$)/ });
  await expect(rows).toHaveCount(2);
  const before = await gold();
  // the new one is open already
  await expect(rows.last()).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('tab', { name: 'Gear' }).click();
  await page
    .getByRole('article', { name: 'Youngblood' })
    .getByRole('button', { name: 'Equipment & rare items' })
    .click();
  await expect(sheet).toContainText('until his own he buys from his list');
  await sheet.getByRole('button', { name: 'One Sword more' }).click();
  await expect.poll(gold).toBe(before - 10);
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'recruit-list');
  await sheet.getByRole('button', { name: 'Done' }).click();
  // a warrior who has fought goes to the Trading Post
  await expect(
    (await unit(page, 'Magda', 'Gear')).getByRole('link', { name: /Equipment – at the Trading Post/ }),
  ).toBeVisible();
});

/* After the first battle a dismissed warrior refunds nothing; his
   equipment goes to the stash. */
test('a warrior dismissed after the first battle leaves his equipment', async ({ page }) => {
  await page.goto('./');
  await importText(page, FOUGHT);
  const gold = async () => (await page.locator('dt:text-is("Gold") + dd').textContent())!;
  const before = await gold();
  await (
    await unit(page, 'Ulrich the Grey', 'Story & more')
  )
    .getByRole('button', { name: /Dismiss – his equipment goes to the stash/ })
    .click();
  await expect(page.getByRole('button', { name: /^Ulrich the Grey/ })).toHaveCount(0);
  await expect(page.getByRole('article')).toHaveCount(0);
  await expect.poll(gold).toBe(before);
  await expect(page.getByRole('link', { name: /^Trade, stash/ })).toBeVisible();
  // his Gear leads to the Trading Post
  await (await unit(page, 'Magda', 'Gear')).getByRole('link', { name: /Equipment – at the Trading Post/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Trading Post' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Give items' })).toBeVisible();
});

/* Phase 3c: advances as rolled, and "The lad's got talent". */
for (const theme of THEMES) {
  test(`advances as rolled, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto('./');
    await importSample(page);
    const sheet = page.locator('dialog[open]');
    const ulrich = await unit(page, 'Ulrich the Grey');

    // 7: +1 WS or +1 BS
    await ulrich.getByRole('button', { name: 'Advance' }).click();
    // #83: the table folds out, and its title looks like something to tap (a bar with a border), not like the text around it
    const fold = sheet.getByText('The table', { exact: true });
    expect(await fold.evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth))).toBeGreaterThan(0);
    await fold.click();
    await expect(sheet.locator('details li').first()).toBeVisible();
    // #84: a result that needs a second roll says so in the table: 6 is a D6 for Strength or Attack
    await expect(sheet.locator('details li', { hasText: '+1 Strength or +1 Attack' })).toContainText(
      'Roll a D6: 1–3 Strength, 4–6 Attack.',
    );
    await fold.click();
    await sheet.getByRole('textbox', { name: '2D6 as rolled' }).fill('7');
    await sheet.getByRole('button', { name: '+1 Weapon Skill' }).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-advance-stat`);
    await sheet.getByRole('button', { name: 'Apply' }).click();
    await expect(page.locator('[role=status]', { hasText: '+1 Weapon Skill' })).toBeVisible();

    // 3: a new skill from his lists
    await ulrich.getByRole('button', { name: 'Advance' }).click();
    await sheet.getByRole('textbox', { name: '2D6 as rolled' }).fill('3');
    const combat = sheet.getByRole('group', { name: 'Combat' });
    const skill = combat.getByRole('button', { disabled: false }).first();
    const name = (await skill.textContent())!;
    await skill.click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-advance-skill`);
    await sheet.getByRole('button', { name: 'Apply' }).click();
    await unit(page, 'Ulrich the Grey', 'Skills & injuries');
    await expect(ulrich).toContainText(name);

    // 11 for a group: one man becomes a Hero, with two skill lists
    let group = await unit(page, 'Warrior');
    await group.getByRole('button', { name: 'Advance' }).click();
    await sheet.getByRole('textbox', { name: '2D6 as rolled' }).fill('11');
    await sheet.getByRole('group', { name: 'Who' }).getByRole('button', { name: 'Fritz' }).click();
    await sheet.getByRole('group', { name: 'Skill lists' }).getByRole('button').nth(0).click();
    await sheet.getByRole('group', { name: 'Skill lists' }).getByRole('button').nth(1).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-advance-talent`);
    await sheet.getByRole('button', { name: 'Apply' }).click();
    await expect(await unit(page, 'Fritz')).toContainText('Promoted');
    group = await unit(page, 'Warrior');
    await expect(group.getByRole('list', { name: 'Men of Warrior' }).getByRole('listitem')).toHaveCount(2);

    // a mistake taken back, from his skills
    await (
      await unit(page, 'Ulrich the Grey', 'Skills & injuries')
    )
      .getByRole('button', { name: /Advances taken – correct/ })
      .click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-advances-taken`);
    await sheet.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: 'Remove' }).click();
    await expect(ulrich).not.toContainText(name);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(ulrich).toContainText(name);
  });
}

/* Wish 257 (Rob, 12.11.2026): the three choices of "Next battles" were as big as buttons that do something, and wrapped over several lines.
   They are one calm row of small choices now, set apart from the buttons of the card. */
test('Next battles is one small row of choices, not three big buttons', async ({ page }) => {
  await page.goto('./');
  await importSample(page);
  const ulrich = await unit(page, 'Ulrich the Grey', 'Overview');
  const group = ulrich.getByRole('group', { name: 'Next battles' });
  await group.scrollIntoViewIfNeeded();
  const boxes = await Promise.all((await group.getByRole('button').all()).map((b) => boxOf(b)));
  expect(boxes).toHaveLength(3);
  const ys = boxes.map((b) => b!.y);
  expect(Math.max(...ys) - Math.min(...ys), 'the three choices share one line').toBeLessThan(3);
  const font = async (l: Locator) => l.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const choice = await font(group.getByRole('button').first());
  const action = await font(ulrich.getByRole('button', { name: 'Advance' }));
  expect(choice, 'smaller type than a button that does something').toBeLessThan(action);
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'next-battles-choices');
});

/* Phase 3c: injuries as rolled, with the follow-ups the chart asks for (V1). */
for (const theme of THEMES) {
  test(`injuries as rolled, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto('./');
    await importSample(page);
    const sheet = page.locator('dialog[open]');

    // 23 Arm Wound asks a D6: 2–6, he misses the next game
    const magda = await unit(page, 'Magda');
    await magda.getByRole('button', { name: 'Injury for Magda' }).click();
    await d66(sheet, 'D66 as rolled', '23');
    await sheet.getByRole('button', { name: /^2–6 — misses the next game/ }).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-injury-arm`);
    await sheet.getByRole('button', { name: 'Apply' }).click();
    await expect(magda).toContainText('Misses next battle');

    // Multiple Injuries: two more, one of them a lost pit fight with its own roll
    const ulrich = await unit(page, 'Ulrich the Grey');
    await ulrich.getByRole('button', { name: 'Injury for Ulrich the Grey' }).click();
    await d66(sheet, 'D66 as rolled', '21');
    await dice(sheet, 'D6: how many more', [2]);
    await d66(sheet, 'Further result 1, D66', '22');
    await expect(sheet.getByRole('button', { name: 'Apply' })).toBeDisabled();
    await d66(sheet, 'Further result 2, D66', '65');
    await sheet.getByRole('button', { name: /^Lost — loses his weapons and armour/ }).click();
    await d66(sheet, 'Then D66, 11–35', '34');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-injury-multiple`);
    await sheet.getByRole('button', { name: 'Apply' }).click();
    await expect(ulrich).toContainText('Leg Wound');
    await expect(ulrich).toContainText('Hand Injury');
    await unit(page, 'Ulrich the Grey', 'Gear');
    await expect(ulrich).not.toContainText('Sword');

    // a Henchman rolls a D6 for the man who went down
    const group = await unit(page, 'Warrior');
    await group.getByRole('button', { name: 'Injury for Warrior' }).click();
    await sheet.getByRole('group', { name: 'Who' }).getByRole('button', { name: 'Otto' }).click();
    await dice(sheet, 'D6 as rolled', [2]);
    await expect(sheet).toContainText('Otto is dead');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-injury-hench`);
    await sheet.getByRole('button', { name: 'Apply' }).click();
    await expect(group.getByRole('list', { name: 'Men of Warrior' }).getByRole('listitem')).toHaveCount(2);
    await expect(group).not.toContainText('Otto');

    // 61 Captured, held for now (Rob, 02.10.2026): on the roster but not fighting, until ransomed
    const young = await unit(page, 'Youngblood');
    await young.getByRole('button', { name: 'Injury for Youngblood' }).click();
    await d66(sheet, 'D66 as rolled', '61');
    await sheet.getByRole('button', { name: /^Held for now/ }).click();
    await sheet.getByRole('button', { name: 'Apply' }).click();
    await expect(young).toContainText('Captive');
    await expect(young.getByRole('button', { name: 'Injury for Youngblood' })).toHaveCount(0);
    const goldBefore = await page
      .locator('dl dt', { hasText: 'Gold' })
      .locator('xpath=following-sibling::dd')
      .textContent();
    await young.getByRole('button', { name: /Captivity of Youngblood/ }).click();
    await sheet.getByRole('button', { name: 'Ransomed' }).click();
    await sheet.getByRole('textbox', { name: 'Ransom paid, in gc' }).fill('20');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-captivity`);
    await sheet.getByRole('button', { name: 'Apply' }).click();
    await expect(young).not.toContainText('Captive');
    await expect(page.locator('dl dt', { hasText: 'Gold' }).locator('xpath=following-sibling::dd')).toHaveText(
      `${parseInt(goldBefore!, 10) - 20} gc`,
    );

    // an injury entered by mistake is taken back from his injuries
    await (
      await unit(page, 'Ulrich the Grey', 'Skills & injuries')
    )
      .getByRole('button', { name: /Injuries – correct/ })
      .click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-injuries-correct`);
    await sheet.getByRole('listitem').filter({ hasText: 'Leg Wound' }).getByRole('button', { name: 'Remove' }).click();
    await expect(ulrich).not.toContainText('Leg Wound');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(ulrich).toContainText('Leg Wound');

    // out of action for good: the Champion joins the Fallen
    await (
      await unit(page, 'Champion', 'Story & more')
    )
      .getByRole('button', { name: /Out of action for good/ })
      .click();
    await dice(sheet, 'D66 as rolled', []); // taps nothing: only says again that there is a finger, after the picture
    for (const die of ['Tens', 'Units'])
      await expect(sheet.getByRole('radiogroup', { name: die }).getByRole('radio', { name: '1' })).toBeChecked();
    await sheet.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByRole('button', { name: /^Champion(,|$)/ })).toHaveCount(0);
    await expect(page.getByText(/^Fallen \(\d+\)$/)).toBeVisible();
    // the Fallen say what was lost with him: experience, equipment, gold
    await page.getByText(/^Fallen \(\d+\)$/).click();
    const champion = page.getByRole('region', { name: '1× Champion' });
    await expect(champion).toContainText(/\d+ Exp/);
    await expect(champion).toContainText(/\d+ gc lost/);
    await expect(champion).toContainText('Dagger');
    await expect(champion.getByText('Hero unit')).toBeVisible();
    await expect(champion.getByRole('list', { name: 'Fallen models of Champion' })).toBeVisible();
    await expect(page.getByText(/^\d+ gc lost/).first()).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-fallen`);

    // a Hired Sword rolls a D6 too: on a 1 he is gone
    await (await unit(page, 'Ogre Bodyguard')).getByRole('button', { name: 'Injury for Ogre Bodyguard' }).click();
    await dice(sheet, 'D6 as rolled', [1]);
    await sheet.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByRole('button', { name: /^Ogre Bodyguard/ })).toHaveCount(0);
  });
}

/* Removing a warrior is a click and an Undo, not a question. */
test('a warrior removed from the roster comes back with Undo', async ({ page }) => {
  await page.goto('./');
  await importSample(page);
  await (
    await unit(page, 'Ulrich the Grey', 'Story & more')
  )
    .getByRole('button', { name: /Remove from the roster/ })
    .click();
  await expect(page.getByRole('button', { name: /^Ulrich the Grey/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /^Ulrich the Grey/ })).toBeVisible();
});

/* Back closes the sheets of the roster too, also one opened from a card. */
test('Back closes the sheets of the roster', async ({ page }) => {
  await page.goto('./');
  await importSample(page);
  const roster = page.url();
  await page.getByRole('button', { name: '+ Recruit' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await page.goBack();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(page.url()).toBe(roster);
  await (await unit(page, 'Ulrich the Grey')).getByRole('button', { name: 'Advance' }).click();
  await expect(page.locator('dialog[open]').getByRole('textbox', { name: '2D6 as rolled' })).toBeVisible();
  await page.goBack();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(page.url()).toBe(roster);
  await page.getByRole('button', { name: 'Rename the warband' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Cancel' }).click();
  await page.waitForFunction(() => !(history.state as { mordheimSheet?: boolean } | null)?.mordheimSheet);
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toHaveCount(0);
});

/* Back closes a sheet instead of leaving the app (Rob, 28.09.2026). */
test('Back closes the import sheet and stays on the screen', async ({ page }) => {
  await page.goto('./');
  // the bare address leads on to Home (#70); that is the address Back returns to
  await expect(page).toHaveURL(/\/home$/);
  const home = page.url();
  await page.getByRole('link', { name: 'Warbands' }).click();
  const here = page.url();
  await page.getByRole('button', { name: 'Import a warband' }).first().click();
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await tapTargets(page); // the file picker too (button audit, 29.09.2026)
  await page.goBack();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(page.url()).toBe(here);
  // Cancel leaves no step behind: one Back returns to Home
  await page.getByRole('button', { name: 'Import a warband' }).first().click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.waitForFunction(() => !(history.state as { mordheimSheet?: boolean } | null)?.mordheimSheet);
  await page.goBack();
  await expect(page).toHaveURL(home);
  await expect(page.getByRole('heading', { name: 'Your latest warbands' })).toBeVisible();
});

test('after an import, Back returns to where the import began, not to the sheet', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: 'Warbands' }).click();
  const list = page.url();
  await importSample(page);
  await page.goBack();
  expect(page.url()).toBe(list);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

for (const theme of THEMES) {
  test(`nothing is lost unseen: a failed save, the storage, removing a warband, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const quick = test.info().project.name === 'quickbuild';
    await page.goto(quick ? '#/settings' : 'account');
    const storage = page.getByRole('region', { name: 'Storage on this device' });
    await expect(storage.getByText(/protected|does not say/i)).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-storage`);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Warbands' }).click();
    await importSample(page);

    // only on this device: asked first, and Cancel keeps it
    await page.getByRole('button', { name: 'Remove from this device…' }).click();
    const sheet = page.getByRole('dialog', { name: 'Remove The Silver Caravan?' });
    await expect(sheet).toBeVisible();
    await tapTargets(page);
    await page.screenshot({ path: `test-results/screens/${test.info().project.name}-${theme}-remove-sheet.png` });
    await sheet.getByRole('button', { name: 'Cancel' }).click();
    await expect(sheet).toBeHidden();

    // the store takes nothing any more, as on a full device
    await page.evaluate(() => {
      IDBObjectStore.prototype.put = () => {
        throw new DOMException('full', 'QuotaExceededError');
      };
    });
    await page.getByRole('button', { name: 'Rename the warband' }).click();
    await page.getByRole('textbox', { name: 'Name' }).fill('The Lost Caravan');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const way = page.getByRole('link', { name: 'Not saved' });
    await expect(way).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('The Lost Caravan could not be saved on this device');
    // the notice of the change does not claim the opposite
    await expect(page.getByText('Changed, but not saved on this device.')).toBeVisible();
    await expect(page.getByText('Name saved.')).toHaveCount(0);
    await noSideScroll(page);
    await tapTargets(page);
    await page.screenshot({ path: `test-results/screens/${test.info().project.name}-${theme}-not-saved.png` });
    // the export has the change the store does not have
    await way.click();
    await page.getByRole('button', { name: 'Show the text' }).click();
    await expect(page.getByRole('textbox', { name: 'Readable text' })).toHaveValue(/"name":"The Lost Caravan"/);
    // the app logs the failure for a problem report: expected here
    errors = errors.filter((e) => !/saving the warband failed/.test(e));
  });
}

/* Removing a warband leaves no step back to it (button audit, 29.09.2026). */
test('after removing a warband, Back does not lead to it', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: 'Warbands' }).click();
  await importSample(page);
  await removeFromDevice(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Warbands' })).toBeVisible();
  await page.goBack();
  await expect(page.getByText('Not on this device')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Warbands' })).toBeVisible();
});

/* The undo notice must not stand in the way (Rob, 28.09.2026). */
test('the undo notice goes quickly, can be dismissed and lets taps through', async ({ page }) => {
  await page.goto('./');
  await importSample(page);
  await removeFromDevice(page);
  const toast = page.locator('[role=status]', { hasText: 'removed.' });
  await expect(toast).toBeVisible();
  await shot(page, 'undo-toast');
  const through = await toast.evaluate((el) => {
    const r = el.querySelector('span')!.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !el.contains(hit);
  });
  expect(through, 'a tap on the text reaches what lies under it').toBe(true);
  await expect(toast).toBeHidden({ timeout: 6000 });
  // Undo brings the warband back; the next notice is dismissed at once
  await importSample(page);
  await removeFromDevice(page);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('link', { name: /The Silver Caravan/ })).toBeVisible();
  await page.getByRole('link', { name: /The Silver Caravan/ }).click();
  await removeFromDevice(page);
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await expect(toast).toBeHidden({ timeout: 500 });
});

/* On a desktop screen the list and the selected warrior stand side by side
   (Rob, 18.10.2026: the whole width is used, the information is in sight at
   once, and many warriors are not a wall of text). A desktop has a mouse,
   not a finger: the controls are the smaller ones (docs/ui.md §5). */
for (const theme of THEMES) {
  test(`the compact roster list on a phone, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto('./');
    await importSample(page);
    const strips = page.getByRole('img', { name: /^M \S+, WS \S+, BS \S+/ });
    await expect(strips).toHaveCount(7);
    await page.getByRole('button', { name: 'Compact list' }).click();
    // the profile strips and the gear are folded away, the row still says what sets him apart
    await expect(strips.first()).toBeHidden();
    await expect(page.getByRole('button', { name: /^Magda/ })).toBeVisible();
    await expect(page.locator('span:visible', { hasText: /^Leg Wound \(-1 M\)$/ })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-roster-compact`);
    // an opened warrior shows everything again, and the choice survives a reload
    await page.getByRole('button', { name: /^Ulrich the Grey/ }).click();
    await expect(page.getByRole('article')).toHaveCount(1);
    await shot(page, `${theme}-roster-compact-open`);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Show full profiles' })).toBeVisible();
    await page.getByRole('button', { name: 'Show full profiles' }).click();
    await expect(strips.first()).toBeVisible();
  });
}

for (const theme of THEMES) {
  test(`the app name in the header is shown whole at 360 px, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto('./');
    const title = page.locator('header a').first();
    await expect(title).toBeVisible();
    const clipped = await title.evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      return r.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.5;
    });
    expect(clipped, 'the name is wider than its box').toBe(false);
  });
}

test.describe('with a mouse', () => {
  test.use({ hasTouch: false, isMobile: false });
  for (const theme of THEMES) {
    test(`the roster uses the width of a desktop screen, in ${theme}`, async ({ page }) => {
      await useTheme(page, theme);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('./');
      await importSample(page);
      await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout', 'split');
      // the first warrior is selected; every section stands in the pane, nothing behind tabs
      const pane = page.getByRole('complementary', { name: 'Selected warrior' });
      await expect(pane.getByRole('article', { name: 'Ulrich the Grey' })).toBeVisible();
      await expect(pane.getByRole('button', { name: 'Rename Ulrich the Grey' })).toBeVisible();
      await expect(page.getByRole('tablist')).toHaveCount(0);
      for (const h of ['Profile', 'Experience', 'Equipment', 'Skills', 'Injuries', 'Leaving the warband']) {
        await expect(pane.getByRole('heading', { level: 3, name: new RegExp(`^${h}`) })).toBeVisible();
      }
      // the list beside the pane; a row is one table line: name, profile and experience across
      const heroes = page.getByRole('region', { name: 'Heroes' }).getByRole('listitem');
      const row = (await boxOf(heroes.first()))!;
      const side = (await boxOf(pane))!;
      expect(side.x, 'the pane stands beside the list').toBeGreaterThan(row.x + row.width);
      expect(row.height, 'a row is a line or two, not a card').toBeLessThan(90);
      expect(row.width + side.width, 'the width is used').toBeGreaterThan(1000);
      // the warband's own functions are in sight, not behind a menu
      await expect(page.getByRole('link', { name: 'House rules', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Make a copy' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Trade' })).toBeVisible();
      await noSideScroll(page);
      await tapTargets(page);
      await shot(page, `${theme}-desktop-roster`);

      // another warrior fills the pane; the experience is changed there
      await page.getByRole('button', { name: /^Magda/ }).click();
      await expect(page.getByRole('button', { name: /^Magda/ })).toHaveAttribute('aria-pressed', 'true');
      const magda = pane.getByRole('article', { name: 'Magda' });
      await expect(magda).toBeVisible();
      await magda.getByRole('button', { name: /One experience more for Magda/ }).click();
      await expect(magda.getByRole('button', { name: /Experience of Magda: 9\./ })).toBeVisible();
      await expect(page.getByRole('button', { name: /^Magda/ })).toContainText('Exp 9');
      // his name: the pencil in the head of the pane opens the sheet to name him
      await magda.getByRole('button', { name: 'Rename Magda' }).click();
      await page.locator('dialog[open]').getByRole('textbox').fill('Magda the Red');
      await page.locator('dialog[open]').getByRole('textbox').press('Enter');
      await expect(page.getByRole('button', { name: /^Magda the Red/ })).toBeVisible();
      await shot(page, `${theme}-desktop-roster-magda`);
    });

    test(`a very wide screen adds a third column, in ${theme}`, async ({ page }) => {
      await useTheme(page, theme);
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.goto('./');
      await importSample(page);
      await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout', 'triple');
      const pane = (await boxOf(page.getByRole('complementary', { name: 'Selected warrior' })))!;
      const warband = (await boxOf(page.getByRole('heading', { level: 2, name: 'Warband', exact: true })))!;
      expect(warband.x, 'the warband’s functions are the third column').toBeGreaterThan(pane.x + pane.width);
      await noSideScroll(page);
      await tapTargets(page);
      await shot(page, `${theme}-desktop-wide-roster`);
    });
  }

  test('the controls are smaller with a mouse than with a finger', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./');
    await importSample(page);
    const recruit = (await boxOf(page.getByRole('button', { name: '+ Recruit' })))!;
    expect(recruit.height).toBeGreaterThanOrEqual(32);
    expect(recruit.height).toBeLessThan(44);
  });
});

/* #271: on a phone the ways under the warband's functions are as wide as the buttons above them; a wide screen needs not. */
test('on a phone the last button of the warband’s functions fills the width', async ({ page }) => {
  await page.setViewportSize({ width: 468, height: 911 });
  await page.goto('./');
  await importSample(page);
  const above = (await boxOf(page.getByRole('link', { name: 'House rules' })))!;
  const last = page.getByRole('button', { name: /^Remove from this device/ });
  const box = (await boxOf(last))!;
  expect([Math.round(box.x), Math.round(box.width)]).toEqual([Math.round(above.x), Math.round(above.width)]);
  await last.scrollIntoViewIfNeeded();
  await shot(page, 'roster-foot-468');
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect.poll(async () => (await boxOf(last))!.width).toBeLessThan(320);
});

/* The same page on a phone that is turned: the list is wide enough for table lines, the warrior still opens in place. */
test('a tablet in landscape shows table lines and opens a warrior under his row', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1000 });
  await page.goto('./');
  await importSample(page);
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout', 'stack');
  await (await unit(page, 'Ulrich the Grey')).getByRole('list', { name: 'Experience steps' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('tablist', { name: 'Sections' })).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'tablet-roster-open');
});

/* Rob, 26.10.2026: the campaign app is for its players, not for a search engine: robots.txt, a noindex meta tag. The Quick Build is a public tool and stays findable. */
test('the campaign app asks search engines to leave it out; the Quick Build does not', async ({ page, request }) => {
  const quick = test.info().project.name === 'quickbuild';
  await page.goto('./');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(quick ? 0 : 1);
  if (!quick) await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  const robots = await request.get('robots.txt');
  const text = await robots.text();
  if (quick) expect(text).not.toMatch(/Disallow/i);
  else {
    expect(robots.status()).toBe(200);
    expect(text).toMatch(/^User-agent: \*\s*$/m);
    expect(text).toMatch(/^Disallow: \/\s*$/m);
  }
});

test('the navigation fits the flavour', async ({ page }) => {
  await page.goto('./');
  const labels = await page.getByRole('navigation', { name: 'Main' }).getByRole('link').allTextContents();
  expect(labels).toEqual(
    test.info().project.name === 'quickbuild'
      ? ['Home', 'Warbands', 'Rules', 'Settings']
      : ['Home', 'Warbands', 'Campaign', 'Rules', 'Account'],
  );
  await expect(page).toHaveTitle(
    test.info().project.name === 'quickbuild' ? 'Mordheim Quick Build' : 'Mordheim Campaign',
  );
  // the tab is named after the page one went to, without a reload (title.ts)
  const app = test.info().project.name === 'quickbuild' ? 'Mordheim Quick Build' : 'Mordheim Campaign';
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Warbands' }).click();
  await expect(page).toHaveTitle(`Warbands · ${app}`);
});

/* Wish #77: a planner – no gold limit, its value shown, the experience its advances need. */
test('a planner at 360 px: value instead of gold, advances with their experience, its own section in the list', async ({
  page,
}) => {
  const quick = test.info().project.name === 'quickbuild';
  await page.goto(quick ? '#/warbands/new' : 'warbands/new');
  await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
  await page.getByRole('combobox', { name: 'City' }).selectOption('midd');
  await page.getByLabel('Name').fill('The Late Company');
  await page.getByRole('checkbox', { name: /A planner/ }).check();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'planner-new');
  await page.getByRole('button', { name: 'Start the warband' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Late Company' })).toBeVisible();
  await expect(page.getByText('Value', { exact: true })).toBeVisible();
  await expect(page.getByText('Gold', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '+ Recruit' }).click();
  await page
    .locator('dialog[open]')
    .getByRole('button', { name: /^Mercenary Captain/ })
    .click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'planner-roster');
  await page.goto(quick ? '#/warbands' : 'warbands');
  await expect(page.getByRole('heading', { name: 'Planners' })).toBeVisible();
  await expect(page.getByRole('link', { name: /The Late Company/ }).getByText(/Planner/)).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'planner-list');
});

/* Wish #89: a planner can open the Trading Post and get a rare item – no roll, a price left empty is the average. */
test('a planner opens the Trading Post and takes a rare item without a roll', async ({ page }) => {
  const quick = test.info().project.name === 'quickbuild';
  await page.goto(quick ? '#/warbands/new' : 'warbands/new');
  await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
  await page.getByRole('combobox', { name: 'City' }).selectOption('midd');
  await page.getByLabel('Name').fill('The Rare Company');
  await page.getByRole('checkbox', { name: /A planner/ }).check();
  await page.getByRole('checkbox', { name: /Open the Trading Post/ }).check();
  await page.getByRole('button', { name: 'Start the warband' }).click();
  await page.getByRole('button', { name: '+ Recruit' }).click();
  await page
    .locator('dialog[open]')
    .getByRole('button', { name: /^Mercenary Captain/ })
    .click();
  await page.getByRole('link', { name: 'Trade' }).click();
  await page.getByRole('button', { name: 'Search rare' }).click();
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Mercenary Captain' })
    .getByRole('button', { name: 'Search' })
    .click();
  const sheet = page.locator('dialog[open]');
  await expect(sheet.getByRole('textbox', { name: '2D6 as rolled' })).toHaveCount(0);
  const dice = sheet
    .getByRole('group', { name: 'Rare items' })
    .getByRole('button')
    .filter({ hasText: /\dD\d/ })
    .first();
  await dice.click();
  await expect(sheet.getByText(/left empty: the average/)).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'planner-trade-search');
  await sheet.getByRole('button', { name: /^Buy · / }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

/* Wish #88: a copy of a warband that is a planner, to plan the late game from it. */
test('a warband is copied to the planner: the same men, a value instead of gold, the source untouched', async ({
  page,
}) => {
  const quick = test.info().project.name === 'quickbuild';
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto(quick ? '#/warbands/new' : 'warbands/new');
  await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
  await page.getByRole('combobox', { name: 'City' }).selectOption('midd');
  await page.getByLabel('Name').fill('The Played Company');
  await page.getByRole('button', { name: 'Start the warband' }).click();
  await page.getByRole('button', { name: '+ Recruit' }).click();
  await page
    .locator('dialog[open]')
    .getByRole('button', { name: /^Mercenary Captain/ })
    .click();
  await page.getByRole('button', { name: 'Copy to the planner' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Played Company (planner)' })).toBeVisible();
  await expect(page.getByText('Value', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Mercenary Captain/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy to the planner' })).toHaveCount(0);
  await page.goto(quick ? '#/warbands' : 'warbands');
  const list = page.getByRole('main');
  await expect(list.getByRole('link', { name: /^The Played Company Mercenaries/ })).toBeVisible();
  await expect(list.getByRole('link', { name: /^The Played Company \(planner\) Mercenaries · Planner/ })).toBeVisible();
});

/* Over plain http in a home network the browser has no
   crypto.randomUUID (Rob, 05.10.2026: import failed, "Start the warband"
   did nothing). The same without it here. */
test('without crypto.randomUUID (plain http) a warband can be started and imported', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined, configurable: true });
  });
  const quick = test.info().project.name === 'quickbuild';
  await page.goto(quick ? '#/warbands/new' : 'warbands/new');
  await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
  await page.getByRole('combobox', { name: 'City' }).selectOption('midd');
  await page.getByLabel('Name').fill('Over plain http');
  await page.getByRole('button', { name: 'Start the warband' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Over plain http' })).toBeVisible();
  await page.goto(quick ? '#/warbands' : 'warbands');
  await importSample(page);
  // the list tells apart warbands of one name by when they were made and changed
  await page.goto(quick ? '#/warbands' : 'warbands');
  await expect(page.getByRole('link', { name: /Over plain http/ }).getByText(/^Created /)).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'warband-list-dates');
});

test('the account is the campaign app’s: Account shows it there, the Quick Build has settings instead', async ({
  page,
}) => {
  const quick = test.info().project.name === 'quickbuild';
  await page.goto(quick ? '#/settings' : 'account');
  await expect(page.getByRole('heading', { level: 1, name: quick ? 'Settings' : 'Account' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sign-in and security' })).toHaveCount(quick ? 0 : 1);
  await page.goto(quick ? '#/sign-in' : 'sign-in');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(quick ? 'Not found' : 'Sign in');
});

test('installable: the manifest and its icons', async ({ page, request }) => {
  await page.goto('./');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const manifest = (await (await request.get(new URL(href ?? '', page.url()).href)).json()) as {
    name: string;
    display: string;
    icons: { src: string; sizes: string; purpose?: string }[];
  };
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  for (const i of manifest.icons) expect((await request.get(new URL(i.src, page.url()).href)).ok()).toBe(true);
});

test('starts offline once it has been opened', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await importSample(page);
  const roster = page.url();
  await context.setOffline(true);
  await page.goto(roster);
  await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeVisible();
  await expect(page.getByTitle('Saved on this device')).toContainText('Offline');
  await context.setOffline(false);
});

/* docs/ui.md "Leistungsgrenzen", on a throttled phone. */
/* The budgets of docs/ui.md. Each time is the median of three runs: a
   shared CI runner has slow moments that say nothing about the app, and a
   real regression still shows in the median. */
test.describe('start-up budgets', () => {
  async function throttle(page: Page) {
    const cdp = await page.context().newCDPSession(page);
    // a slow 4G line and a mid-range phone (4× slower CPU)
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
  const ready = (page: Page) => expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

  test('the size budget counts every script Home loads by itself', async ({ page }) => {
    const loaded = new Set<string>();
    page.on('request', (r) => {
      const path = new URL(r.url()).pathname;
      if (/^\/assets\/.*\.js$/.test(path) && !r.serviceWorker()) loaded.add(path);
    });
    const html = await (await page.goto('./'))!.text();
    // the list under "What's new" and the wide head are the last to come
    await expect(page.locator('[data-scene] svg').first()).toBeVisible();
    await expect.poll(() => [...loaded].filter((f) => /\/(wings|entries)-/.test(f)).length).toBe(2);
    await page.waitForLoadState('networkidle');
    const counted = new Set([...firstLoad(html), ...afterStart([...loaded].map((f) => f.replace('/assets/', '')))]);
    expect([...loaded].sort()).toEqual([...counted].sort());
  });

  test('first start online in under 3 s', async ({ browser, baseURL }) => {
    const times: number[] = [];
    for (let i = 0; i < 3; i++) {
      const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
      const page = await ctx.newPage();
      await throttle(page);
      const t0 = Date.now();
      await page.goto(baseURL!);
      await ready(page);
      times.push(Date.now() - t0);
      await ctx.close();
    }
    expect(median(times), `first starts: ${times.join(', ')} ms`).toBeLessThan(3000);
  });

  test('start from the cache in under 1 s, a reaction in under 100 ms', async ({ page }) => {
    await page.goto('./');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await throttle(page);
    const starts: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t0 = Date.now();
      await page.reload();
      await ready(page);
      starts.push(Date.now() - t0);
    }
    expect(median(starts), `starts from the cache: ${starts.join(', ')} ms`).toBeLessThan(1000);
    await page.getByRole('link', { name: test.info().project.name === 'quickbuild' ? 'Settings' : 'Account' }).click();
    // the screen must be there before its reaction is timed
    await expect(page.locator('input[value=codex]')).toBeAttached();
    const reactions: number[] = [];
    for (const theme of ['codex', 'ashes', 'codex', 'ashes', 'codex', 'ashes', 'codex']) {
      reactions.push(
        await page.evaluate(async (v) => {
          const radio = document.querySelector<HTMLInputElement>(`input[value=${v}]`)!;
          const t = performance.now();
          radio.click();
          await new Promise((r) => requestAnimationFrame(() => r(null)));
          return performance.now() - t;
        }, theme),
      );
    }
    expect(median(reactions), `reactions: ${reactions.map(Math.round).join(', ')} ms`).toBeLessThan(100);
  });

  /* The most frequent change on the roster: one step of experience. The
     whole roster is worked out again by core; it must still feel instant. */
  test('a step of experience shows in under 100 ms', async ({ page }) => {
    await page.goto('./');
    await importSample(page);
    await unit(page, 'Ulrich the Grey');
    await throttle(page);
    const button = 'article[aria-label="Ulrich the Grey"] button[aria-label^="One experience more"]';
    await expect(page.locator(button)).toBeVisible();
    const reactions: number[] = [];
    // the median of seven: three reads move with one slow one when the machine is busy (CI of 7.11.2026 ran other specs at the same time)
    for (let i = 0; i < 7; i++) {
      reactions.push(
        await page.evaluate(async (sel) => {
          const b = document.querySelector<HTMLButtonElement>(sel)!;
          const out = b.previousElementSibling!;
          const before = out.textContent;
          const t = performance.now();
          b.click();
          while (out.textContent === before) await new Promise((r) => requestAnimationFrame(() => r(null)));
          return performance.now() - t;
        }, button),
      );
    }
    expect(median(reactions), `experience steps: ${reactions.map(Math.round).join(', ')} ms`).toBeLessThan(100);
  });
});

/* Rob, 02.10.2026: the Roster Builder's tooltips are "essential and must be
   in". Every word on a card that names a rule opens a bubble with its text. */
for (const theme of THEMES) {
  test(`rule texts on the cards, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto('./');
    await importSample(page);
    const ulrich = await unit(page, 'Ulrich the Grey');
    // his own Leader rule: 12" in a Reikland warband
    await ulrich.getByRole('button', { name: 'Leader', exact: true }).click();
    const tip = page.getByRole('tooltip');
    await expect(tip).toContainText('Reikland');
    await unit(page, 'Ulrich the Grey', 'Gear');
    await ulrich.getByRole('button', { name: 'Sword', exact: true }).click();
    await expect(tip).toHaveCount(1);
    await expect(tip).toContainText('Parry');
    const box = (await boxOf(tip))!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-rule-tip`);
    // a tap elsewhere closes it
    await page.getByRole('heading', { level: 1 }).click();
    await expect(tip).toHaveCount(0);
    // an injury, a skill, a Hired Sword's rule
    await (await unit(page, 'Magda', 'Skills & injuries')).getByRole('button', { name: /Leg Wound/ }).click();
    await expect(tip).toContainText('Movement permanently');
    await (
      await unit(page, 'Ulrich the Grey', 'Skills & injuries')
    )
      .getByRole('button', { name: 'Strike to Injure' })
      .click();
    await expect(tip).toContainText('Skill');
    await page.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);
    await (await unit(page, 'Ogre Bodyguard')).getByRole('button', { name: 'Fear', exact: true }).click();
    await expect(tip).toBeVisible();
  });
}

/* Phase 3d: hiring (mockup docs/mockups/hire.html). Rob, 02.10.2026: the
   Hire button must be in reach without scrolling, and after hiring the list
   starts at its filters again. */
for (const theme of THEMES) {
  test(`hiring a Hired Sword, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto('./');
    await importSample(page);
    await page.getByRole('link', { name: 'Hire', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Hire' })).toBeVisible();
    const list = page.getByRole('list', { name: 'Hired Swords' });
    // the Ogre is already with the Silver Caravan
    await expect(list.getByRole('button', { name: /Ogre Bodyguard/ })).toContainText('with the warband');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-hire`);

    // one who wants his weapons chosen first
    await page.getByRole('searchbox', { name: 'Find by name or race' }).fill('troll');
    await list.getByRole('button', { name: /Troll Slayer/ }).click();
    const sheet = page.locator('dialog[open]');
    const hire = sheet.getByRole('button', { name: 'Hire', exact: true });
    await expect(hire).toBeDisabled();
    await expect(sheet).toContainText('choose weapons first');
    await sheet.getByRole('button', { name: 'Double-Handed Axe' }).click();
    await expect(hire).toBeEnabled();
    await expect(hire).toBeInViewport();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-hire-sheet`);
    await hire.click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'hired' })).toContainText(/Troll Slayer hired for \d+ gc/);
    await expect(page.getByRole('searchbox', { name: 'Find by name or race' })).toBeInViewport();
    await expect(list.getByRole('button', { name: /Troll Slayer/ })).toContainText('with the warband');

    // and he is on the roster
    await page.getByRole('main').getByRole('link', { name: 'The Silver Caravan', exact: true }).click();
    await expect(page.getByRole('button', { name: /Troll Slayer, Hired Sword/ })).toBeVisible();
  });
}

/* Report #78: a word with rules inside the Hire sheet drew its bubble under the sheet, so a tap showed nothing. */
test('a rule word in the Hire sheet opens its bubble above the sheet', async ({ page }) => {
  await page.goto('./');
  await importSample(page);
  await page.getByRole('link', { name: 'Hire', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Only those this warband may hire' }).uncheck();
  await page.getByRole('searchbox', { name: 'Find by name or race' }).fill('Halfling Scout');
  await page.getByRole('list', { name: 'Hired Swords' }).getByRole('button').first().click();
  const sheet = page.locator('dialog[open]');
  await sheet.getByRole('button', { name: 'Cook', exact: true }).click();
  const bubble = page.getByRole('tooltip');
  await expect(bubble).toBeVisible();
  await expect(bubble).toContainText('MAXIMUM SIZE');
  // <body> lies under the sheet's top layer: the bubble has to be drawn inside the sheet to be seen above it
  await expect(sheet.getByRole('tooltip')).toBeVisible();
  await shot(page, 'hire-sheet-tip');
});

/* #163: the (+1) of "12/12(+1)" stands level with the count, not lower. */
test('the (+1) of the models tile is level with the count', async ({ page }) => {
  await page.goto('./');
  await importSample(page);
  await page.getByRole('link', { name: 'Hire', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Only those this warband may hire' }).uncheck();
  await page.getByRole('searchbox', { name: 'Find by name or race' }).fill('Halfling Scout');
  await page.getByRole('list', { name: 'Hired Swords' }).getByRole('button').first().click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Hire', exact: true }).click();
  await page.getByRole('main').getByRole('link', { name: 'The Silver Caravan', exact: true }).click();
  const tile = page.locator('dl > div', { has: page.getByText('Models', { exact: true }) });
  await expect(tile.locator('small')).toHaveText('(+1)');
  const [figure, bonus] = await tile.locator('dd').evaluate((dd) => {
    const mid = (r: DOMRect) => r.top + r.height / 2;
    const r = document.createRange();
    r.selectNodeContents(dd.firstChild!.nextSibling ?? dd.firstChild!);
    const fig = document.createRange();
    fig.selectNodeContents([...dd.childNodes].find((n) => n.nodeType === 3 && /\d/.test(n.textContent ?? ''))!);
    return [mid(fig.getBoundingClientRect()), mid(dd.querySelector('small')!.getBoundingClientRect())];
  });
  expect(Math.abs(bonus! - figure!), 'the (+1) is centred on the figures, within a pixel').toBeLessThanOrEqual(1);
});

test('one who may not join says why, and cannot be hired', async ({ page }) => {
  await page.goto('./');
  await importSample(page);
  await page.getByRole('link', { name: 'Hire', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Only those this warband may hire' }).uncheck();
  await page.getByRole('searchbox', { name: 'Find by name or race' }).fill('Dark Elf Assassin');
  await page.getByRole('list', { name: 'Hired Swords' }).getByRole('button').first().click();
  const sheet = page.locator('dialog[open]');
  await expect(sheet).toContainText('Not now: not available to this warband type');
  await expect(sheet.getByRole('button', { name: 'Hire', exact: true })).toBeDisabled();
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

/* Phase 3e: a warband's house rules (mockup docs/mockups/house-rules.html). */
for (const theme of THEMES) {
  test(`house rules, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto('./');
    await importSample(page);
    await page.getByRole('link', { name: 'House rules', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'House rules' })).toBeVisible();
    await expect(page.getByText('Nothing: the rules as written.')).toBeVisible();
    // armour at 80 %, then a step up
    await page.getByRole('checkbox', { name: 'Armour', exact: true }).check();
    await page.getByRole('button', { name: 'More: Armour' }).click();
    await expect(page.getByRole('region', { name: 'Prices' })).toContainText('85 %');
    await expect(page.getByText(/House rules: Armour price: 85/)).toBeVisible();
    // a grade not played
    await page.getByRole('group', { name: 'Hired Sword grades played' }).getByRole('button', { name: '2a' }).click();
    await expect(page.getByText(/excluded: 2a/)).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-house-rules`);
    // the roster shows them, and leads back
    await page.getByRole('main').getByRole('link', { name: 'The Silver Caravan', exact: true }).click();
    await page.getByRole('link', { name: '⚖ 2 house rules' }).click();
    // all back, and undone
    await page.getByRole('button', { name: 'All back to the rules as written' }).click();
    await expect(page.getByText('Nothing: the rules as written.')).toBeVisible();
    await page
      .getByRole('status')
      .filter({ hasText: 'All house rules off' })
      .getByRole('button', { name: 'Undo' })
      .click();
    await expect(page.getByText(/House rules: Armour price: 85/)).toBeVisible();
  });
}

/* Phase 3e: exports – Tabletop Simulator cards, readable text, tool file
   and the official roster sheet, as the Roster Builder made them. */
for (const theme of THEMES) {
  test(`exports, in ${theme}`, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await useTheme(page, theme);
    await page.goto('./');
    await importSample(page);
    // the last tab of a warrior leads to his Tabletop Simulator entry
    await (
      await unit(page, 'Ulrich the Grey', 'Story & more')
    )
      .getByRole('link', { name: /^Tabletop Simulator card/ })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Export' })).toBeVisible();
    const card = page.locator('details[open]').filter({ hasText: 'Ulrich the Grey' });
    await expect(card.getByRole('textbox', { name: 'Name' })).toHaveValue('[B8860B]Ulrich the Grey[-]');
    await expect(card.getByRole('textbox', { name: 'Description' })).toHaveValue(/Special Rules:/);
    await card.getByRole('button', { name: 'Copy name' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'copied' })).toHaveText('Name copied.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('[B8860B]Ulrich the Grey[-]');
    // the men of a group each have a card with their own name
    await expect(page.locator('summary').filter({ hasText: 'Otto' })).toContainText('of Warrior');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-export`);

    // the readable text, the tool file and the sheet
    await page.getByRole('button', { name: 'Show the text' }).click();
    await expect(page.getByRole('textbox', { name: 'Readable text' })).toHaveValue(/MORDHEIM-DATA:/);
    const [json] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Save as .json' }).click(),
    ]);
    expect(json.suggestedFilename()).toMatch(/\.json$/);
    const [txt] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Save as .txt' }).click(),
    ]);
    expect(txt.suggestedFilename()).toMatch(/\d{4}-\d\d-\d\d\.txt$/);
    const [pdf] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Save as PDF' }).click(),
    ]);
    expect(pdf.suggestedFilename()).toMatch(/official_sheet\.pdf$/);
    const bytes = readFileSync(await pdf.path());
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(100_000);
  });
}

/* Phase 3f: the builder's last gaps against the Roster Builder – setting the
   experience at once, the price paid for a rare item, printing the roster. */
test('experience set at once, a rare item’s price by hand, the roster printed', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed++;
    };
  });
  await page.goto('./');
  await importSample(page);
  const ulrich = await unit(page, 'Ulrich the Grey');
  await ulrich.getByRole('button', { name: /Experience of Ulrich the Grey: \d+\. Set it/ }).click();
  let sheet = page.locator('dialog[open]');
  await sheet
    .getByRole('group', { name: 'Steps of the track' })
    .getByRole('button', { name: '36', exact: true })
    .click();
  await expect(sheet.getByRole('spinbutton', { name: 'Experience' })).toHaveValue('36');
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'experience-set');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(ulrich.getByRole('button', { name: /Experience of Ulrich the Grey: 36/ })).toBeVisible();

  // the price rolled at the table, entered by hand (a rare item before the first battle needs the free market)
  await page.getByRole('link', { name: 'House rules', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Free market', exact: true }).check();
  await page.goBack();
  await (await unit(page, 'Magda', 'Gear')).getByRole('button', { name: /Equipment & rare items/ }).click();
  sheet = page.locator('dialog[open]');
  await sheet.getByRole('combobox', { name: 'Rare item to add' }).selectOption({ index: 1 });
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  const paid = sheet.getByRole('spinbutton', { name: /^Paid for / });
  await paid.fill('37');
  await paid.blur();
  await expect(page.getByRole('status').filter({ hasText: 'Paid set to 37 gc.' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Done' })).toBeInViewport();
  await sheet.getByRole('button', { name: 'Done' }).click();

  // printing: from Export to the roster, which prints once, without the screen's buttons
  await page.getByRole('link', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: 'Print the roster' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await expect(page.getByRole('button', { name: '+ Recruit' })).toBeHidden();
  await expect(page.getByRole('article', { name: 'Ulrich the Grey' })).toBeVisible();
  await shot(page, 'roster-print');
});

/* The rules index (Rules → Index A–Z): find a keyword and open its entry. The texts come from the server and are not in the
   repository, so these are invented. */
for (const theme of THEMES) {
  test(`rules index, in ${theme}`, async ({ page }, info) => {
    test.skip(info.project.name === 'quickbuild', 'the texts come from the campaign server');
    const entry = (id: string, term: string, group: string, extra = {}) => ({
      id,
      term,
      group,
      sources: [{ book: 'Rules', page: 11 }],
      blocks: [{ t: 'p', text: `An invented text about ${term}, long enough to wrap on a narrow phone screen.` }],
      ...extra,
    });
    await page.route('**/api/v1/rulebook', (r) =>
      r.fulfill({
        json: {
          ENTRIES: [
            entry('fear', 'Fear', 'rules'),
            entry('hiding', 'Hiding', 'rules', { faq: [{ q: 'An invented question?', a: 'An invented answer.' }] }),
            entry('long', 'Double-handed sword, hammer, axe, etc', 'weapons', {
              blocks: [
                {
                  t: 'table',
                  head: ['A', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'],
                  rows: [['1', '4', '5', '6', '6', '-', '-', '-', '-', '-', '-']],
                },
              ],
            }),
          ],
        },
      }),
    );
    await useTheme(page, theme);
    await page.goto('./rules?v=index');
    await page.getByText('Hiding', { exact: true }).click();
    await expect(page.getByRole('region', { name: 'FAQ on Hiding' })).toBeVisible();
    // the weapon is not a general rule, the filter chosen at first
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await page.getByText('Double-handed sword, hammer, axe, etc').click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    ).toBe(true);
    await shot(page, `${theme}-rules-index`);
  });
}

/* Lasting effects (Rob, 27.12.2026): Nurgle's Rot from the catalogue, its roll on the card, and a player's own effect with its profile change. */
for (const theme of [...THEMES, 'chronicle']) {
  test(`a lasting effect is added, rolled and shown in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto('./');
    await importText(page, FOUGHT);
    const card = await unit(page, 'Ulrich the Grey', 'Skills & injuries');
    await card.getByRole('button', { name: '+ Add effect' }).click();
    const add = page.getByRole('dialog', { name: 'Lasting effect for Ulrich the Grey' });
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-effect-add`);
    // the closed list, the own effect first, stands on a phone without scrolling
    await expect(add.getByRole('list', { name: 'Effects' }).getByRole('listitem')).toHaveCount(12);
    expect(await add.evaluate((d) => d.scrollHeight - d.clientHeight)).toBeLessThanOrEqual(0);
    await add.getByRole('button', { name: /^Nurgle's Rot/ }).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-effect-add-open`);
    await add.getByRole('button', { name: "Add Nurgle's Rot" }).click();

    const list = card.getByRole('list', { name: 'Lasting effects of Ulrich the Grey' });
    await list.getByRole('button', { name: "Roll for Nurgle's Rot" }).click();
    const roll = page.getByRole('dialog', { name: "Nurgle's Rot" });
    await dice(roll, 'D6', [5]);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-effect-roll`);
    await roll.getByRole('button', { name: 'Settle it' }).click();
    await expect(list.getByText('T −1', { exact: true })).toBeVisible();

    await card.getByRole('button', { name: '+ Add effect' }).click();
    await add.getByRole('button', { name: /^Own effect/ }).click();
    await expect(add.getByRole('textbox', { name: 'Name' })).toBeInViewport({ ratio: 1 });
    await add.getByRole('textbox', { name: 'Name' }).fill('Blessed by the Lady');
    await add.getByRole('button', { name: 'Ld: one more' }).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-effect-own`);
    await add.getByRole('button', { name: 'Add it' }).click();
    await expect(list.getByText('Ld +1', { exact: true })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-effects`);
  });
}
