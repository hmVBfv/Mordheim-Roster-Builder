/* Campaigns (phase 4a1) in the built campaign app, against the stand-in
   server (e2e/play.ts): the overview, another player's warband to read,
   entering a warband, what a leader manages, starting a campaign. Campaign
   app only (playwright.config.ts). */
import { crc32, deflateSync } from 'node:zlib';
import type { ScenarioNpc } from '@mordheim/core';
import { expect, test, type Locator } from '@playwright/test';
import { d66 } from './d66.ts';
import { dice } from './dice.ts';
import { noSideScroll, boxOf, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, SAVE, serverWarband } from './play.ts';

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('console', (m) => {
    if (m.type() !== 'error' || /net::ERR_/.test(m.text())) return;
    if (m.location().url.includes('/api/v1/') && /status of 4\d\d/.test(m.text())) return;
    errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
});
test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

const others = [
  { player: 'Anna', data: { ...SAVE, name: 'The Grey Penitents' }, role: 'leader' as const },
  { player: 'Ben', data: { ...SAVE, name: 'Clan Skrittle' }, pending: true },
];

for (const theme of ['ashes', 'codex'] as const) {
  test(`the overview, and another player's warband to read, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player', others });
    await page.goto('campaign');
    // the tab lists the campaigns, also a single one (#75); the overview is one tap further
    await page
      .getByRole('list', { name: 'Your campaigns' })
      .getByRole('link', { name: /The Hel Fenn Campaign/ })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'The Hel Fenn Campaign' })).toBeVisible();
    const list = page.getByRole('list', { name: 'Warbands' });
    await expect(list.getByRole('link')).toHaveCount(2);
    await expect(list.getByRole('link').first()).toContainText('✓ Start');
    await expect(list.getByRole('link').nth(1)).toContainText('Waiting for a leader');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-campaign-overview`);
    await list.getByRole('link').first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'The Grey Penitents' })).toBeVisible();
    await expect(page.getByText(/Start marked .*: rating \d+/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Advance' })).toHaveCount(0);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-campaign-warband`);
    expect(c.id).toBeTruthy();
  });
}

/* The Warbands tab (Rob, 19.10.2026): every warband as a card for a quick overview – side by side on a desktop, one under the other on a phone. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`the Warbands tab: cards side by side on a desktop, stacked on a phone, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const four = [
      { player: 'Anna', data: { ...SAVE, name: 'The Grey Penitents' }, role: 'leader' as const },
      { player: 'Ben', data: { ...SAVE, name: 'Clan Skrittle' } },
      { player: 'Cleo', data: { ...SAVE, name: 'The Ferrymen of the Stir' } },
      { player: 'Dag', data: { ...SAVE, name: 'Sisters of the Ashen Rose' }, pending: true },
    ];
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player', others: four });
    await page.goto(`campaign/${c.id}/warbands`);
    const cards = page.getByRole('list', { name: 'Warbands', exact: true }).getByRole('link');
    await expect(cards).toHaveCount(3);
    await expect(page.getByRole('list', { name: 'Waiting warbands' }).getByRole('link')).toHaveCount(1);
    await expect(cards.first()).toContainText('Rating');
    // a phone: one under the other
    await noSideScroll(page);
    await tapTargets(page);
    const phone = await Promise.all([0, 1].map((i) => boxOf(cards.nth(i))));
    expect(phone[1]!.y, 'stacked').toBeGreaterThan(phone[0]!.y + phone[0]!.height - 1);
    await shot(page, `${theme}-campaign-warbands`);
    // a desktop: side by side
    await page.setViewportSize({ width: 1440, height: 900 });
    await noSideScroll(page);
    const wide = await Promise.all([0, 1, 2].map((i) => boxOf(cards.nth(i))));
    expect(Math.abs(wide[0]!.y - wide[1]!.y), 'two side by side').toBeLessThan(2);
    expect(wide[1]!.x, 'to the right').toBeGreaterThan(wide[0]!.x + wide[0]!.width - 1);
    await shot(page, `${theme}-campaign-warbands-desktop`);
    // the side navigation has it as a section, and it opens a warband
    await expect(
      page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Warbands' }).last(),
    ).toBeVisible();
    await cards.nth(1).click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
}

/* Report of 11.11.2026 (as #139 for the Export page): on Manage every heading sits closer to its own text than to the block above it. */
test('the headings of Manage sit closer to their text than to the block above', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
  await page.goto(`campaign/${c.id}/manage`);
  await expect(page.getByRole('heading', { name: 'Waiting for a leader' })).toBeVisible();
  const gaps = await page.evaluate(() =>
    [...document.querySelectorAll('main h2, main h3')].flatMap((h) => {
      const r = h.getBoundingClientRect();
      const above = h.closest('section, form')?.previousElementSibling ?? h.previousElementSibling;
      const below = h.nextElementSibling;
      // the first heading of a column has nothing above it, a heading with nothing under it nothing below
      if (!above || !below || h.closest('dialog')) return [];
      return [
        {
          title: h.textContent,
          up: Math.round(r.top - above.getBoundingClientRect().bottom),
          down: Math.round(below.getBoundingClientRect().top - r.bottom),
        },
      ];
    }),
  );
  expect(gaps.length).toBeGreaterThan(5);
  for (const g of gaps) expect(g.up, `${g.title}: room above ${g.up}, room below ${g.down}`).toBeGreaterThan(g.down);
});

test('a leader manages: confirms a warband, adds someone, changes a role', async ({ page }) => {
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
  await page.goto(`campaign/${c.id}/manage`);
  await expect(page.getByRole('heading', { name: 'Waiting for a leader' })).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'campaign-manage');
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('Clan Skrittle takes part; its start is marked.')).toBeVisible();
  await page.getByLabel('Who').selectOption('user-rob');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByText('Rob: Player.')).toBeVisible();
  await page.getByLabel('Role of Rob').selectOption('viewer');
  await expect(page.getByText('Rob: Viewer.')).toBeVisible();
  expect(srv.state.campaigns.get(c.id)!.enrolments.map((e) => e.status)).toEqual(['active', 'active']);
});

test('entering a warband: a copy goes in and opens; it can leave again', async ({ page }) => {
  const srv = await playServer(page);
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player', others: others.slice(0, 1) });
  serverWarband(srv, 'The Silver Caravan');
  await page.goto('warbands');
  await expect(page.getByRole('link', { name: /The Silver Caravan/ })).toBeVisible();
  await page.goto(`campaign/${c.id}`);
  await page.getByRole('button', { name: 'Enter a warband' }).click();
  const sheet = page.getByRole('dialog', { name: 'Enter a warband' });
  await sheet.getByRole('radio', { name: /The Silver Caravan/ }).check();
  await tapTargets(page);
  await shot(page, 'campaign-enter');
  await sheet.getByRole('button', { name: 'Enter a copy' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeVisible();
  // said at once that this is the campaign's copy, and its head names the campaign (K10)
  await expect(page.getByText('Entered in The Hel Fenn Campaign. This is the campaign’s copy.')).toBeVisible();
  await expect(page.locator('header').getByRole('link', { name: 'The Hel Fenn Campaign' })).toBeVisible();
  await shot(page, 'campaign-entered');
  await expect(page.getByRole('link', { name: 'In The Hel Fenn Campaign' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove the warband' })).toHaveCount(0);
  await noSideScroll(page);
  await tapTargets(page);
  // on a phone the two ways fill the width together, as the buttons above them do (#271)
  await page.setViewportSize({ width: 468, height: 911 });
  const rules = (await boxOf(page.getByRole('link', { name: 'House rules', exact: true })))!;
  const into = (await boxOf(page.getByRole('link', { name: 'In The Hel Fenn Campaign' })))!;
  const out = (await boxOf(page.getByRole('button', { name: 'Leave the campaign…' })))!;
  expect(Math.round(into.x)).toBe(Math.round(rules.x));
  expect(Math.round(out.x + out.width)).toBe(Math.round(rules.x + rules.width));
  if (into.y === out.y) expect(Math.abs(into.width - out.width)).toBeLessThan(2);
  else expect([into.width, out.width].map(Math.round)).toEqual([rules.width, rules.width].map(Math.round));
  await page.getByRole('button', { name: 'Leave the campaign…' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-campaign-roster-foot.png` });
  await page.getByRole('button', { name: 'Leave the campaign…' }).click();
  await page
    .getByRole('dialog', { name: 'Leave The Hel Fenn Campaign?' })
    .getByRole('button', { name: 'Leave the campaign' })
    .click();
  await expect(page.getByText('The warband has left the campaign.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove the warband' })).toBeVisible();
});

/* Wish #77: a planner joins a running campaign late, measured by the others. */
test('a planner joins late at 360 px: the plan, the Heroes moved, an ordinary warband entered', async ({ page }) => {
  const srv = await playServer(page);
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player', others: others.slice(0, 1) });
  srv.addBattle(c.id).status = 'closed';
  serverWarband(srv, 'The Late Company', undefined, { planner: true });
  await page.goto(`campaign/${c.id}`);
  await page.getByRole('button', { name: 'Enter a warband' }).click();
  const sheet = page.getByRole('dialog', { name: 'Enter a warband' });
  await sheet.getByRole('radio', { name: /The Late Company/ }).check();
  await expect(sheet.getByText(/median of 1 warband that has fought/)).toBeVisible();
  await expect(sheet.getByRole('list', { name: 'Experience from the catch-up' })).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'campaign-latecomer');
  await sheet.getByRole('button', { name: /^Enter (as a latecomer|anyway)$/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Late Company' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'In The Hel Fenn Campaign' })).toBeVisible();
  await noSideScroll(page);
});

test('a new warband for the campaign: free under Warbands, its copy entered and opened', async ({ page }) => {
  const srv = await playServer(page);
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player', others: others.slice(0, 1) });
  await page.goto(`campaign/${c.id}`);
  await page.getByRole('button', { name: 'Enter a warband' }).click();
  const sheet = page.getByRole('dialog', { name: 'Enter a warband' });
  await expect(sheet).toContainText('None of your warbands is free yet');
  await tapTargets(page);
  await shot(page, 'campaign-enter-none');
  await sheet.getByRole('button', { name: 'New warband for this campaign' }).click();
  await expect(page.getByText('For The Hel Fenn Campaign:', { exact: false })).toBeVisible();
  await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
  await page.getByRole('combobox', { name: 'City' }).selectOption('midd');
  await page.getByLabel('Name').fill('The Ardent Caravan');
  await noSideScroll(page);
  await shot(page, 'campaign-new-warband');
  await page.getByRole('button', { name: 'Start the warband' }).click();
  await expect(page.getByRole('link', { name: 'In The Hel Fenn Campaign' })).toBeVisible();
  await page.goto('warbands');
  await expect(page.getByRole('link', { name: /The Ardent Caravan/ })).toHaveCount(2);
  await expect(page.getByRole('link', { name: /in The Hel Fenn Campaign/ })).toHaveCount(1);
  await shot(page, 'campaign-new-warband-list');
});

test('starting a campaign, with the authenticator', async ({ page }) => {
  await playServer(page, true, { totp: true });
  await page.goto('campaign');
  await expect(page.getByText('You are not part of a campaign yet', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Start a campaign' }).click();
  await page.getByLabel('Name of the campaign').fill('The Hel Fenn Campaign');
  await shot(page, 'campaign-start');
  await page.getByRole('button', { name: 'Start it' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Hel Fenn Campaign' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Manage' })).toHaveAttribute('aria-current', 'page');
  // Manage is the tenth tab, far past the edge of a phone: it is brought into view (K1); the last one, so nothing fades
  const line = page.getByRole('navigation', { name: 'Campaign' });
  // (not ratio 1: the line clips the tab's lowest pixel, which lies over the line's border)
  await expect(line.getByRole('link', { name: 'Manage' })).toBeInViewport({ ratio: 0.95 });
  await expect(line).not.toHaveAttribute('data-more');
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'campaign-started-tabs');
  // a tab in the middle of the line: in view and near its middle, the line fading at the right
  await line.getByRole('link', { name: 'Chronicle' }).evaluate((a: HTMLElement) => a.click());
  await expect(line).toHaveAttribute('data-more');
  const [tab, all] = [await boxOf(line.getByRole('link', { name: 'Chronicle' })), await boxOf(line)];
  expect(Math.abs(tab!.x + tab!.width / 2 - (all!.x + all!.width / 2)), 'in the middle').toBeLessThan(3);
  await page.reload();
  await expect(line.getByRole('link', { name: 'Chronicle' })).toBeInViewport({ ratio: 0.95 });
  await shot(page, 'campaign-tabs-middle');
});

/* Rob, 19.10.2026: the archive of one's own list, and a leader deleting a campaign. */
test('a player files a campaign away in the list; a leader deletes one by its name', async ({ page }) => {
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
  srv.addCampaign({ name: 'Summer in Sylvania', role: 'player' });
  srv.addCampaign({ name: 'The Long Winter', role: 'viewer', round: 2 });
  await page.goto('campaign');
  const list = page.getByRole('list', { name: 'Your campaigns' });
  await expect(list.getByRole('link')).toHaveCount(3);
  await page.getByRole('button', { name: 'Archive: The Long Winter' }).click();
  await expect(page.getByRole('list', { name: 'Archived campaigns' }).getByRole('link')).toHaveCount(1);
  await expect(list.getByRole('link')).toHaveCount(2);
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'campaign-archive');

  await page.goto(`campaign/${c.id}/manage`);
  await page.getByRole('button', { name: 'Delete the campaign…' }).click();
  const sheet = page.locator('dialog[open]');
  await expect(sheet.getByRole('button', { name: 'Delete it for everyone' })).toBeDisabled();
  await sheet.getByLabel('Type the name of the campaign').fill('The Hel Fenn Campaign');
  await expect(sheet.getByRole('button', { name: 'Delete it for everyone' })).toBeEnabled();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'campaign-delete');
  await sheet.getByRole('button', { name: 'Delete it for everyone' }).click();
  await expect(
    page.getByText('“The Hel Fenn Campaign” is deleted. Its warbands are with their players again.'),
  ).toBeVisible();
  await expect(page.getByRole('list', { name: 'Your campaigns' }).getByRole('link')).toHaveCount(1);
  expect(srv.state.campaigns.has(c.id)).toBe(false);
});

/* Rob, 19.10.2026: the side navigation opens into its entries; the account is a person, not three dots. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`the side navigation: warbands, campaigns and the open campaign's sections, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.setViewportSize({ width: 1440, height: 900 });
    const srv = await playServer(page, true, { totp: true });
    serverWarband(srv, 'The Silver Caravan');
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
    srv.addCampaign({ name: 'Summer in Sylvania', role: 'player' });
    await page.goto(`campaign/${c.id}/timeline`);
    const nav = page.getByRole('navigation', { name: 'Main' });
    const sections = nav.getByRole('list', { name: 'The Hel Fenn Campaign: sections' });
    await expect(sections.getByRole('link')).toHaveText([
      'Overview',
      'Warbands',
      'Battles',
      'Map',
      'Notes',
      'Timeline',
      'Chronicle',
      'Statistics',
      'World',
      'Questions',
      'Background ⚑',
      'Manage',
    ]);
    await expect(sections.getByRole('link', { name: 'Timeline' })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link', { name: 'Summer in Sylvania' })).toBeVisible();
    // the campaign's own tabs are the phone's: here the side carries them
    await expect(page.getByRole('navigation', { name: 'Campaign' })).toBeHidden();
    await nav.getByRole('button', { name: 'Open Warbands' }).click();
    await expect(nav.getByRole('link', { name: 'The Silver Caravan' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Account' })).toBeVisible();
    await noSideScroll(page);
    await shot(page, `${theme}-side-nav`);
    await sections.getByRole('link', { name: 'Manage' }).click();
    await expect(page.getByRole('heading', { name: 'Waiting for a leader' })).toBeVisible();
  });
}

/* Rob, 19.10.2026: the desktop overview. A campaign's overview sorts who (the
   warbands, the members) to the left from what happened (battles, the map) to
   the right; Home puts the campaigns beside the warbands. */
const box = async (page: import('@playwright/test').Page, name: string | RegExp) => {
  const b = await boxOf(page.getByRole('heading', { name, exact: typeof name === 'string' }).first());
  if (!b) throw new Error(`no heading ${String(name)} on the screen`);
  return b;
};

for (const theme of ['ashes', 'codex'] as const) {
  test(`on a desktop the campaign overview has who on the left and what happened on the right, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    await page.setViewportSize({ width: 1440, height: 900 });
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'leader',
      others: [...others, { player: 'Carla', data: { ...SAVE, name: 'Sisters of the Pale Rose' } }],
    });
    srv.addBattle(c.id, { title: 'The Well at Dusk' });
    await page.goto(`campaign/${c.id}`);
    await expect(page.getByRole('list', { name: 'Battles' }).getByRole('link')).toHaveCount(1);
    // the layout may still settle for a moment on a slow runner: measure and judge together until it holds
    await expect(async () => {
      const [warbands, members, battles, map] = [
        await box(page, 'Warbands'),
        await box(page, 'Members'),
        await box(page, 'Battles'),
        await box(page, 'The map'),
      ];
      // who: one under the other on the left …
      expect(Math.abs(members.x - warbands.x)).toBeLessThan(2);
      expect(members.y).toBeGreaterThan(warbands.y + 150);
      // … what happened: beside them on the right, the map under the battles
      expect(battles.x).toBeGreaterThan(warbands.x + 300);
      expect(Math.abs(battles.y - warbands.y)).toBeLessThan(4);
      expect(Math.abs(map.x - battles.x)).toBeLessThan(2);
      expect(map.y).toBeGreaterThan(battles.y + 100);
      // the members are a line each, two to a row; an empty map is a small picture, not a poster
      const people = page.getByRole('list', { name: 'Members' }).getByRole('listitem');
      await expect(people).toHaveCount(4);
      const [p1, p2, p3] = [await boxOf(people.nth(0)), await boxOf(people.nth(1)), await boxOf(people.nth(2))];
      expect(p1!.height).toBeLessThan(60);
      expect(Math.abs(p1!.y - p2!.y)).toBeLessThan(2);
      expect(p3!.y).toBeGreaterThan(p1!.y + p1!.height - 2);
      expect((await boxOf(page.locator('[data-scene="map"]')))!.height).toBeLessThan(140);
    }).toPass({ timeout: 10_000 });
    await noSideScroll(page);
    await shot(page, `${theme}-campaign-desktop`);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await noSideScroll(page);
    await shot(page, `${theme}-campaign-desktop-wide`);
  });

  test(`on a desktop Home has the campaigns beside the warbands, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.setViewportSize({ width: 1440, height: 900 });
    const srv = await playServer(page, true, { totp: true });
    for (const name of ['The Silver Caravan', 'Brothers of the Black Ford', 'Ashes of Ostland'])
      serverWarband(srv, name);
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'leader', others });
    srv.addCampaign({ name: 'Summer in Sylvania', role: 'player' });
    await page.goto('./');
    const list = page.getByRole('list', { name: 'Your campaigns' });
    await expect(list.getByRole('link')).toHaveText([
      /Summer in Sylvania\s*Player · Setup · 0 warbands/,
      /The Hel Fenn Campaign\s*Leader · Setup · 1 warband/,
    ]); // the newest first, as the server lists them
    const warbandLinks = page
      .getByRole('main')
      .getByRole('link')
      .filter({ hasText: /Mercenaries/ });
    await expect(warbandLinks).toHaveCount(3);
    // measure and judge together until the layout holds (see the campaign overview above)
    await expect(async () => {
      const [campaigns, warbands, first, second, third] = [
        await box(page, 'Campaigns'),
        await box(page, 'Your latest warbands'),
        await boxOf(warbandLinks.nth(0)),
        await boxOf(warbandLinks.nth(1)),
        await boxOf(warbandLinks.nth(2)),
      ];
      // the campaigns stand on the right, at the top; the warbands on the left, two to a row
      expect(campaigns.x).toBeGreaterThan(warbands.x + 400);
      expect(campaigns.y).toBeLessThan(warbands.y);
      expect(Math.abs(first!.y - second!.y)).toBeLessThan(2);
      expect(second!.x).toBeGreaterThan(first!.x + 200);
      expect(third!.y).toBeGreaterThan(first!.y + first!.height - 2);
      // the button under the list stands apart from the last card, as the warbands' buttons do
      const lastCampaign = await boxOf(list.getByRole('link').last());
      const allCampaigns = await boxOf(page.getByRole('link', { name: 'All campaigns' }));
      expect(allCampaigns!.y - (lastCampaign!.y + lastCampaign!.height)).toBeGreaterThanOrEqual(8);
    }).toPass({ timeout: 10_000 });
    await list.getByRole('link').last().click();
    await expect(page).toHaveURL(new RegExp(`/campaign/${c.id}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'The Hel Fenn Campaign' })).toBeVisible();
    await page.goBack();
    await noSideScroll(page);
    await shot(page, `${theme}-home-desktop`);
  });
}

/* Plan P7: another player's warband shows its rating over the marks as a small line, readable in both themes, with the numbers behind it. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`a warband in a campaign shows its rating over the battles, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player', others: [others[0]!] });
    const e = c.enrolments[0]!;
    const start = e.tags![0]!;
    const marks = [14, 9, 31].map((plus, i) => ({
      ...start,
      id: `tag-after-${i + 1}`,
      kind: 'after_battle' as const,
      round: i + 1,
      createdAt: `2026-10-0${i + 5}T12:00:00.000Z`,
      totals: { ...start.totals, rating: start.totals.rating + plus },
    }));
    e.tags = [start, ...marks];
    e.tag = marks.at(-1)!;
    await page.goto(`./campaign/${c.id}/warbands/${e.warbandId}`);
    const fig = page.getByRole('figure', { name: /Rating over the battles/ });
    await expect(fig).toBeVisible();
    await expect(fig.getByRole('img')).toBeVisible();
    // the line and its points are drawn, and the last value is written beside them
    await expect(fig.locator('circle')).toHaveCount(4);
    const box = (await boxOf(fig.getByRole('img')))!;
    expect(box.width).toBeGreaterThan(250);
    await noSideScroll(page);
    await fig.scrollIntoViewIfNeeded();
    await fig.getByText('The numbers').click();
    await expect(fig.getByRole('row')).toHaveCount(5);
    await fig.screenshot({ path: `test-results/screens/${test.info().project.name}-${theme}-rating-line.png` });
    // and the overview of the campaign draws the same line for the warband
    await page.goto(`./campaign/${c.id}`);
    const line = page.getByRole('figure', { name: /The Grey Penitents/ });
    await expect(line).toBeVisible();
    await expect(line.locator('circle')).toHaveCount(4);
    await noSideScroll(page);
    await line.scrollIntoViewIfNeeded();
    await shot(page, `${theme}-rating-lines-overview`);
  });
}

/* Plan P14: the Statistics tab – every warband over the marks in one chart, readable in both themes at 360 px, with the numbers behind it. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`the statistics tab draws all warbands in one chart, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [others[0]!, { player: 'Cid', data: { ...SAVE, name: 'The Resting Band' } }],
    });
    const base = {
      rating: 100,
      spent: 300,
      models: 5,
      heroes: 2,
      gold: 80,
      fallen: 0,
      value: 380,
      stash: 0,
      wealth: 380,
      exp: 20,
      heroExp: 20,
      lost: 0,
      wyrd: 0,
      wyrdFound: 0,
      income: 0,
      incomeWyrd: 0,
      incomeLocations: 0,
      incomeScenario: 0,
      incomeGoods: 0,
      incomeOther: 0,
      upkeepPaid: 0,
      lootValue: 0,
      spentBuy: 0,
      spentSearch: 0,
      stashItems: 0,
      rareCarried: 0,
      rareStash: 0,
    };
    c.enrolments.forEach((e, k) => {
      const start = e.tags![0]!;
      const marks = [1, 2, 3].map((n) => ({
        ...start,
        id: `tag-${k}-${n}`,
        kind: 'after_battle' as const,
        round: n,
        createdAt: `2026-10-0${n + 4}T12:00:00.000Z`,
        totals: { ...start.totals, rating: 100 + k * 10 + n * (12 + k * 5) },
        metrics: {
          ...base,
          rating: 100 + k * 10 + n * (12 + k * 5),
          wealth: 380 + n * (40 + 25 * k),
          exp: 20 + n * (6 + k),
          income: n * (30 + 20 * k),
        },
      }));
      const warriors = (exp: number) => ({
        warriors: [
          { uid: 1, label: 'Brother Anselm', unit: 'Captain', hero: true, exp },
          { uid: 2, label: 'Zealots', unit: 'Zealots', hero: false, exp: exp / 2 },
        ],
        fallen: exp > 25 ? [{ unit: 'Zealots', count: 1 }] : [],
      });
      e.tags = [
        { ...start, metrics: base, warriors: warriors(20) },
        ...marks.map((m, i) => ({ ...m, warriors: warriors(20 + 6 * (i + 1)) })),
      ];
      e.tag = marks.at(-1)!;
    });
    await page.goto(`./campaign/${c.id}/statistics`);
    const fig = page.getByRole('figure', { name: /Warband rating/ });
    await expect(fig).toBeVisible();
    expect(c.enrolments.length).toBe(2);
    await expect(fig.getByRole('img').locator('polyline')).toHaveCount(2);
    await expect(fig.getByRole('list', { name: 'Warbands' }).getByRole('button')).toHaveCount(2);
    await expect(
      page.getByRole('heading', { level: 2, name: 'Battles' }).or(page.getByText(/No battle is closed yet/)),
    ).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-statistics`);
    // another number: the total gold value, with the numbers behind it
    await page.getByLabel('Show').selectOption('wealth');
    const wealth = page.getByRole('figure', { name: /Total gold value incl. stash/ });
    await expect(wealth).toBeVisible();
    await wealth.getByRole('button', { name: 'The numbers' }).click();
    await expect(wealth.getByRole('table').getByRole('row')).toHaveCount(3);
    await wealth.getByRole('button', { name: /Penitents/ }).click();
    await expect(wealth.getByRole('img').locator('polyline')).toHaveCount(1);
    await noSideScroll(page);
    await shot(page, `${theme}-statistics-wealth`);
    // two warbands side by side, and the export
    const compare = page.getByRole('region', { name: 'Compare two warbands' });
    await compare.scrollIntoViewIfNeeded();
    await expect(compare.getByRole('row', { name: /Warband rating/ })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-statistics-compare`);
    const warriors = page.getByRole('region', { name: 'Warriors' });
    await warriors.scrollIntoViewIfNeeded();
    await expect(warriors.getByRole('figure', { name: /Experience of each warrior/ })).toBeVisible();
    await expect(warriors.getByRole('row', { name: /Zealots\s+1/ })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-statistics-warriors`);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download all numbers (CSV)' }).click();
    expect((await download).suggestedFilename()).toBe('statistics.csv');
  });
}

/* The game night (phase 4a2). */
for (const theme of ['ashes', 'codex'] as const) {
  test(`the game night: a leader writes the protocol, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [others[0]!, { ...others[1]!, pending: false }],
    });
    await page.goto(`campaign/${c.id}`);
    await page.getByRole('button', { name: 'New battle' }).click();
    const setup = page.getByRole('dialog', { name: 'Battle 1' });
    await expect(setup.getByLabel('Battle number')).toHaveValue('1');
    await setup.getByLabel('Title (optional)').fill('Hel Fenn ferry');
    await tapTargets(page);
    await shot(page, `${theme}-battle-new`);
    await setup.getByRole('button', { name: 'Start the game night' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Battle 1 · Hel Fenn ferry' })).toBeVisible();
    await page.getByRole('button', { name: 'Next turn' }).click();
    await page.getByRole('button', { name: '+ Casualty' }).click();
    const cas = page.getByRole('dialog', { name: 'Out of action · turn 2' });
    await cas.getByRole('combobox', { name: 'Warband' }).first().selectOption({ label: 'The Grey Penitents' });
    await cas.getByRole('combobox', { name: 'Who' }).selectOption({ index: 2 });
    await cas.getByRole('combobox', { name: 'Warband' }).nth(1).selectOption({ label: 'Clan Skrittle' });
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-battle-casualty`);
    await cas.getByRole('button', { name: 'Add to the protocol' }).click();
    await page.getByRole('button', { name: '+ Event' }).click();
    const ev = page.getByRole('dialog', { name: 'Event · turn 2' });
    await ev.getByLabel('What happened', { exact: true }).fill('The ferry drifts towards the Stir.');
    await ev.getByRole('button', { name: 'Add to the protocol' }).click();
    await expect(page.getByRole('list', { name: 'Protocol' }).getByRole('listitem')).toHaveCount(2);
    await expect.poll(() => [...srv.state.battles.values()][0]!.entries.length, { timeout: 8000 }).toBe(2);
    await page.getByLabel('Outcome for The Grey Penitents').selectOption('victory');
    await expect(page.getByText('Outcome saved.')).toBeVisible();
    // the version that goes in: a leader confirms Anna's warband, and the comparison starts
    await expect(page.getByText('Version not confirmed yet').first()).toBeVisible();
    await page.getByRole('button', { name: 'Confirm for Anna' }).click();
    await expect(page.getByText(/✓ Version 1 goes in · confirmed by/)).toBeVisible();
    await expect(page.getByRole('list', { name: 'Before and after' })).toContainText('before: version 1');
    // full screen on the phone: no navigation, the buttons for one hand instead
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-game-night`);
  });
}

test('the game night without a connection: entered here, sent when back', async ({ page, context }) => {
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: [others[0]!, { ...others[1]!, pending: false }] });
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
  await page.goto(`campaign/${c.id}/battles/${b.id}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Battle 1 · Hel Fenn ferry' })).toBeVisible();
  srv.state.down = true;
  await context.setOffline(true);
  await page.getByRole('button', { name: '+ Event' }).click();
  const ev = page.getByRole('dialog', { name: 'Event · turn 1' });
  await ev.getByLabel('What happened', { exact: true }).fill('A building collapses on the quay.');
  await ev.getByRole('button', { name: 'Add to the protocol' }).click();
  await expect(page.getByText('No connection.', { exact: false })).toBeVisible();
  await expect(page.getByText('⏳ 1 waiting')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Protocol' })).toContainText('on this phone');
  await noSideScroll(page);
  await shot(page, 'game-night-offline');
  srv.state.down = false;
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => b.entries.length, { timeout: 15000 }).toBe(1);
  await expect(page.getByText('⏳ 1 waiting')).toBeHidden({ timeout: 10000 });
});

test('a player at the game night sees the protocol and suggests a correction', async ({ page }) => {
  const srv = await playServer(page);
  const c = srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    role: 'player',
    others: [
      { ...others[0]!, role: 'leader' },
      { ...others[1]!, pending: false },
    ],
  });
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
  srv.entryElsewhere(b.id, {
    id: '11111111-1111-4111-8111-111111111111',
    turn: 2,
    kind: 'event',
    payload: { text: 'Rain over the Stir.' },
    author: 'Anna',
  });
  await page.goto(`campaign/${c.id}/battles/${b.id}`);
  await page
    .getByRole('list', { name: 'Protocol' })
    .getByRole('button', { name: /^More for / })
    .click();
  await page.getByRole('button', { name: 'Suggest a correction' }).last().click();
  await page.getByLabel('What should it say?').fill('It was snow, not rain.');
  await page.getByRole('button', { name: 'Send to the leader' }).click();
  await expect(page.getByRole('list', { name: 'Corrections' })).toContainText('It was snow, not rain.');
  await expect.poll(() => b.proposals.length, { timeout: 8000 }).toBe(1);
  // what another leader's device writes appears within seconds
  srv.entryElsewhere(b.id, {
    id: '22222222-2222-4222-8222-222222222222',
    turn: 3,
    kind: 'event',
    payload: { text: 'The ferry drifts.' },
    author: 'Anna',
  });
  await expect(page.getByRole('list', { name: 'Protocol' })).toContainText('The ferry drifts.', { timeout: 10000 });
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'game-night-player');
});

/* The game night after a test campaign: the scenario on the battle, the opponents
   in the casualty list, a second battle of the same number, two winners. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`setting up and closing a battle: what the leader is told, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [others[0]!, { ...others[1]!, pending: false }],
    });
    const b = srv.addBattle(c.id, { title: 'Among the graves' });
    srv.scenarioFrom(c.id, {
      title: 'The Comet’s Shard',
      body: 'A shard of wyrdstone lies in the middle of the table.\nWhoever holds it at the end wins.',
      battleId: b.id,
    });
    srv.opponentGroupFrom(c.id, {
      name: 'The ferrymen',
      profiles: [
        {
          id: 'p1',
          name: 'Bargemaster Brandt',
          type: 'Hero',
          count: 1,
          profile: {},
          sv: '',
          skills: [],
          equipment: '',
          equipmentTips: [],
          rules: '',
          note: '',
          from: null,
        },
      ],
    });

    await page.goto(`campaign/${c.id}/battles/${b.id}`);
    const scenario = page.getByRole('region', { name: 'Scenario: The Comet’s Shard' });
    await scenario.getByText('Rules').click();
    await expect(scenario).toContainText('Whoever holds it at the end wins.');
    await page.getByRole('button', { name: '+ Casualty' }).click();
    const cas = page.getByRole('dialog', { name: 'Out of action · turn 1' });
    await cas.getByRole('combobox', { name: 'Warband' }).first().selectOption({ label: 'Someone else' });
    await cas.getByRole('combobox', { name: 'Opponent' }).selectOption({ label: 'Bargemaster Brandt' });
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-battle-casualty-opponent`);
    await cas.getByRole('button', { name: 'Add to the protocol' }).click();
    await expect(page.getByRole('list', { name: 'Protocol' })).toContainText('Bargemaster Brandt is out of action');

    await page.getByLabel('Outcome for The Grey Penitents').selectOption('victory');
    await page.getByLabel('Outcome for Clan Skrittle').selectOption('victory');
    await expect(page.getByRole('region', { name: 'Who fought' })).toContainText('More than one warband has “Victory”');
    await noSideScroll(page);
    await shot(page, `${theme}-battle-two-winners`);
    await page.getByRole('button', { name: 'Close the battle…' }).click();
    const closing = page.getByRole('dialog', { name: /^Close Battle 1/ });
    await expect(closing.getByRole('alert')).toContainText('More than one warband has “Victory”');
    await tapTargets(page);
    await shot(page, `${theme}-battle-close-two-winners`);
    await closing.getByRole('button', { name: 'Close it anyway' }).click();
    await expect(page.getByText('This battle is closed', { exact: false })).toBeVisible();
    // a second battle of the same number: it is named, and who fought it is not ticked
    await page.goto(`campaign/${c.id}`);
    await page.getByRole('button', { name: 'New battle' }).click();
    const setup = page.getByRole('dialog', { name: 'Battle 1' });
    await expect(setup.getByText('Battle 1 exists: Among the graves.')).toBeVisible();
    for (const box of await setup.getByRole('checkbox').all()) await expect(box).not.toBeChecked();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-battle-new-again`);
  });
}

/* Notes (phase 4a3). */
for (const theme of ['ashes', 'codex'] as const) {
  test(`the Notes tab: who can read a note, chosen when writing, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [others[0]!, { ...others[1]!, pending: false }],
    });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    srv.noteFrom(c.id, { author: 'Ben', text: 'Skritch goes for the captain.', battleId: b.id, visibility: 'sealed' });
    srv.noteFrom(c.id, {
      author: 'Anna',
      text: 'Brother Anselm passes his fear test on a double one.',
      battleId: b.id,
      turn: 3,
      kind: 'dice',
    });
    srv.noteFrom(c.id, {
      author: 'Anna',
      text: 'The ferryman is in the Countess’s pay.',
      battleId: b.id,
      visibility: 'leader',
    });
    await page.goto(`campaign/${c.id}/notes`);
    await expect(page.getByText('This note is sealed. It opens for everyone when battle 1 is closed.')).toBeVisible();
    await page.getByRole('button', { name: 'New note' }).click();
    const sheet = page.getByRole('dialog', { name: 'A note' });
    await sheet.getByLabel('What happened').fill('Ulrich means to cut the ferry rope once the rats are aboard.');
    await sheet.getByRole('radio', { name: /Sealed until/ }).check();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-note-new`);
    await sheet.getByRole('button', { name: 'Save the note' }).click();
    await expect(
      page
        .getByRole('region', { name: 'Battle 1 · Hel Fenn ferry' })
        .getByText('Ulrich means to cut the ferry rope once the rats are aboard.'),
    ).toBeVisible();
    await expect
      .poll(() => [...srv.state.notes.values()].filter((n) => n.author === 'Kai').length, { timeout: 8000 })
      .toBe(1);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-notes`);
  });
}

/* The background (phase 4b1): the leaders' side of the story, and what a player is sent of it. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`the Background tab: threads, the truth behind them, revealing a note, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [others[0]!, { ...others[1]!, pending: false }],
    });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    srv.backgroundFrom(c.id, {
      title: 'Who pays the ferryman?',
      truth:
        'Countess Adelheid von Rauch pays the ferrymen’s guild to row warbands into ambushes. She wants the Hel Fenn wyrdstone for her own alchemists.',
      playersKnow: 'Skritch was paid in advance. The coin carries the eel of the ferrymen’s guild.',
      status: 'active',
      reveal: 'hint',
      hintLimits: 'Traces yes – the Countess’s name never.',
      battleId: b.id,
    });
    srv.backgroundFrom(c.id, {
      title: 'The bell of St. Voss',
      truth: 'The bell tolls for whoever carries the reliquary. The Grey Penitents carry it without knowing.',
    });
    srv.backgroundFrom(c.id, {
      title: 'Skritch’s debt',
      truth: 'Skritch owed the clan a warlock engineer; he paid with Nibble’s tail.',
      status: 'resolved',
      reveal: 'revealed',
    });
    await page.goto(`campaign/${c.id}/background`);
    await expect(page.getByText('Only campaign leaders see this area.', { exact: false })).toBeVisible();
    const list = page.getByRole('list', { name: 'Threads' });
    await expect(list.getByRole('listitem')).toHaveCount(3);
    await expect(page.getByRole('link', { name: 'Background ⚑' })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-background`);

    await list
      .getByRole('listitem')
      .filter({ hasText: 'Who pays the ferryman?' })
      .getByRole('button', { name: 'Reveal…' })
      .click();
    const sheet = page.getByRole('dialog', { name: 'Reveal to everyone' });
    await sheet
      .getByLabel('Public note')
      .fill('The ferryman did not come back for the Caravan. Someone had paid him not to.');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-background-reveal`);
    await sheet.getByRole('button', { name: 'Reveal to everyone' }).click();
    await expect
      .poll(() => [...srv.state.notes.values()].filter((n) => n.visibility === 'public').length, { timeout: 8000 })
      .toBe(1);
    await expect(page.getByText(/Revealed as a public note in/)).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
  });
}

/* "Refers to" (Rob, 19.10.2026): a thread refers to a battle, a faction or a Named NPC – picked from tiles, not typed. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`the Background tab: a thread refers to a battle, a faction and a Named NPC, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [others[0]!, { ...others[1]!, pending: false }],
    });
    srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    const f = srv.factionFrom(c.id, { nameEn: 'The Ferrymen', publicStatus: 'hold the Stir crossing' });
    srv.factionFrom(c.id, { nameEn: 'The Watch' });
    srv.npcFrom(c.id, { nameEn: 'Old Marek', factionId: f.id, named: true });
    srv.npcFrom(c.id, { nameEn: 'The Countess', named: true });
    await page.goto(`campaign/${c.id}/background`);
    await page.getByRole('button', { name: 'New thread' }).click();
    const sheet = page.getByRole('dialog', { name: 'New thread' });
    await sheet.getByLabel('Title').fill('Who pays the ferryman?');
    const kinds = sheet.getByRole('group', { name: 'What does it refer to?' });
    await sheet.getByRole('button', { name: 'Battle 1 · Hel Fenn ferry' }).click();
    await kinds.getByRole('button', { name: 'Faction' }).click();
    await sheet.getByRole('button', { name: 'The Ferrymen' }).click();
    await kinds.getByRole('button', { name: 'Named NPC' }).click();
    await sheet.getByRole('button', { name: /^Old Marek/ }).click();
    await sheet.getByRole('button', { name: /^The Countess/ }).scrollIntoViewIfNeeded();
    await expect(sheet.getByRole('list', { name: 'Refers to' }).getByRole('listitem')).toHaveCount(3);
    // a name keeps clear of the cross that takes it out, and stands in the middle of its tile
    const place = (l: Locator) =>
      l.evaluate((el) => {
        const words = document.createRange();
        words.selectNodeContents(el.querySelector('span')!);
        const [w, box, cross] = [
          words.getBoundingClientRect(),
          el.getBoundingClientRect(),
          el.querySelector('button')?.getBoundingClientRect(),
        ];
        return {
          middle: Math.abs(w.top + w.bottom - box.top - box.bottom) / 2,
          gap: cross ? cross.left - w.right : null,
        };
      });
    for (const li of await sheet.getByRole('list', { name: 'Refers to' }).getByRole('listitem').all()) {
      const p = await place(li);
      expect(p.gap, 'room before the cross').toBeGreaterThanOrEqual(8);
      expect(p.middle, 'the name level with the cross').toBeLessThan(3);
    }
    for (const tile of await sheet.getByRole('list', { name: 'Named NPCs to pick' }).getByRole('button').all())
      expect((await place(tile)).middle, 'in the middle of the tile').toBeLessThan(3);
    await noSideScroll(page);
    await tapTargets(page);
    await page.screenshot({ path: `test-results/screens/campaign-${theme}-background-refs.png` });
    await sheet.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => [...srv.state.background.values()][0]?.refs.length, { timeout: 8000 }).toBe(3);
    const card = page
      .getByRole('list', { name: 'Threads' })
      .getByRole('listitem')
      .filter({ hasText: 'Who pays the ferryman?' });
    await expect(card.getByRole('list', { name: 'Refers to' }).getByText('Named NPC')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-background-refs-card`);
  });

  test(`the Background tab on a desktop: the references sit across the window, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: [] });
    srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    const f = srv.factionFrom(c.id, { nameEn: 'The Ferrymen' });
    for (const n of ['Old Marek', 'The Countess', 'Skritch', 'Brother Anselm', 'Gerhard Voss'])
      srv.npcFrom(c.id, { nameEn: n, factionId: f.id, named: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`campaign/${c.id}/background`);
    await page.getByRole('button', { name: 'New thread' }).click();
    const sheet = page.getByRole('dialog', { name: 'New thread' });
    await sheet
      .getByRole('group', { name: 'What does it refer to?' })
      .getByRole('button', { name: 'Named NPC' })
      .click();
    const pick = sheet.getByRole('list', { name: 'Named NPCs to pick' }); // a tile that is picked reads “✓ Old Marek …”
    await pick.getByRole('button', { name: /Old Marek/ }).click();
    await pick.getByRole('button', { name: /Skritch/ }).click();
    const box = (await boxOf(sheet))!;
    const tiles = (await boxOf(pick))!;
    expect(tiles.width, 'the tiles use the width of the window').toBeGreaterThan(box.width * 0.8);
    const [t1, t2] = [
      (await boxOf(pick.getByRole('button', { name: /Brother Anselm/ })))!,
      (await boxOf(pick.getByRole('button', { name: /Gerhard Voss/ })))!,
    ]; // the first two
    expect(Math.abs(t1.y - t2.y), 'tiles in a row').toBeLessThan(2);
    await page.screenshot({ path: `test-results/screens/campaign-${theme}-background-refs-desktop.png` });
    await sheet.getByRole('button', { name: 'Cancel' }).click();
  });
}

/* Questions to players (phase 4b3a): a leader asks, a player finds the question under "Open for you" and answers. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`questions: a leader asks one player, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [others[0]!, { ...others[1]!, pending: false }],
    });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    await page.goto(`campaign/${c.id}/questions`);
    await expect(page.getByRole('heading', { name: 'Questions to players' })).toBeVisible();
    await expect(page.getByText('No questions yet.')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-questions-empty`);

    await page.getByRole('button', { name: 'Ask a question' }).click();
    const sheet = page.getByRole('dialog', { name: 'Ask a question' });
    await sheet.getByLabel('To').selectOption('user-anna');
    await sheet.getByLabel('About').selectOption(b.id);
    await sheet
      .getByLabel('Question')
      .fill('How did Robba spend the night after the ferry? Who paid for the rooms, and what did the landlord say?');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-questions-ask`);
    await sheet.getByRole('button', { name: 'Ask', exact: true }).click();
    const list = page.getByRole('list', { name: 'Questions' });
    await expect(list.getByText('To Anna')).toBeVisible();
    await expect(list.getByText('How did Robba spend the night', { exact: false })).toBeVisible();
    await expect.poll(() => srv.state.questions.size, { timeout: 8000 }).toBe(1);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-questions`);
  });

  test(`questions: a player finds it under Open for you and answers, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player', others });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    srv.questionFrom(c.id, {
      text: 'How did Robba spend the night after the ferry? Who paid for the rooms, and what did the landlord say?',
      battleId: b.id,
    });
    await page.goto('./');
    const open = page.getByRole('list', { name: 'Open for you' });
    await expect(open.getByRole('link', { name: /Question from Anna/ })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-home-open`);
    await open.getByRole('link', { name: /Question from Anna/ }).click();
    await expect(page.getByRole('heading', { name: 'Questions for you' })).toBeVisible();
    await page.getByRole('button', { name: 'Answer' }).click();
    const sheet = page.getByRole('dialog', { name: 'Answer' });
    await expect(sheet.getByLabel(/Sealed until/)).toBeVisible();
    await sheet
      .getByLabel('Your answer')
      .fill('In the Three Crows, losing at dice. The landlord said nothing; he had been paid.');
    await sheet.getByLabel(/Sealed until/).check();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-questions-answer`);
    await sheet.getByRole('button', { name: 'Answer', exact: true }).click();
    await expect(page.getByText('Answered. Your note is in Notes.')).toBeVisible();
    await expect
      .poll(() => [...srv.state.notes.values()].filter((n) => n.visibility === 'sealed').length, { timeout: 8000 })
      .toBe(1);
    await expect(page.getByRole('list', { name: 'Questions' }).getByText('Answered', { exact: true })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-questions-answered`);
  });
}

/* The world (phase 4b3b): factions, the people around them and the reputation log – a leader writes, a player reads. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`the World tab: a leader adds a faction and records reputation, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [others[0]!, { ...others[1]!, pending: false }],
    });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    const f = srv.factionFrom(c.id, {
      nameEn: 'The Ferrymen',
      nameDe: 'Die Fährleute',
      publicStatus: 'hold the Stir crossing, and every coin that passes it',
    });
    srv.npcFrom(c.id, {
      nameEn: 'Old Marek',
      nameDe: 'Der alte Marek',
      factionId: f.id,
      publicStatus: 'alive',
      statlineTts: 'M4 WS3 BS3 S3 T3 W1 I3 A1 Ld7\n• Knows every shoal of the Stir',
    });
    srv.reputationFrom(c.id, {
      warbandId: c.enrolments[0]!.warbandId,
      factionId: f.id,
      delta: 2,
      reason: 'Escorted the barge through the fog.',
      battleId: b.id,
    });
    await page.goto(`campaign/${c.id}/world`);
    await expect(page.getByRole('heading', { name: 'The world' })).toBeVisible();
    const card = page.getByRole('article', { name: 'The Ferrymen' });
    await expect(card.getByText('Old Marek')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Reputation log' })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-world`);

    await page.getByRole('button', { name: 'Record reputation' }).click();
    const sheet = page.getByRole('dialog', { name: 'Record reputation' });
    await sheet.getByLabel('Warband').selectOption({ label: 'Clan Skrittle · Ben' });
    await sheet.getByLabel('Loses reputation').check();
    await sheet.getByLabel('By how much (1–100)').fill('3');
    await sheet.getByLabel('Why').fill('Sank the ferryman’s skiff and let the crew swim.');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-world-record`);
    await sheet.getByRole('button', { name: 'Record', exact: true }).click();
    await expect(page.getByText('Reputation recorded.')).toBeVisible();
    await expect.poll(() => srv.state.reputation.size, { timeout: 8000 }).toBe(2);
    await expect(page.getByRole('list', { name: 'Standing with The Ferrymen' }).getByText('−3')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-world-after`);

    await page.getByRole('button', { name: 'Add an NPC' }).click();
    const npc = page.getByRole('dialog', { name: 'Add an NPC' });
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-world-npc`);
    await npc.getByRole('button', { name: 'Cancel' }).click();
  });

  test(`the World tab: a player reads it, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player', others });
    const f = srv.factionFrom(c.id, {
      nameEn: 'The Ferrymen',
      nameDe: 'Die Fährleute',
      publicStatus: 'hold the Stir crossing',
    });
    srv.npcFrom(c.id, {
      nameEn: 'Old Marek',
      factionId: f.id,
      publicStatus: 'alive',
      statlineTts: 'M4 WS3 BS3 S3 T3 W1 I3 A1 Ld7',
    });
    srv.reputationFrom(c.id, {
      warbandId: c.enrolments[0]!.warbandId,
      factionId: f.id,
      delta: 2,
      reason: 'Escorted the barge through the fog.',
    });
    await page.goto(`campaign/${c.id}`);
    await page.getByRole('link', { name: 'World' }).click();
    await expect(page.getByRole('article', { name: 'The Ferrymen' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add a faction' })).toHaveCount(0);
    await page.getByText('Statline').click();
    await expect(page.getByText('M4 WS3 BS3 S3 T3 W1 I3 A1 Ld7')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-world-player`);
  });
}

/* An NPC is written as values – a grid for movement, weapon skill and the rest – and, when it is a monster of the game, copied from it
   (Rob, 19.10.2026: typing the Tabletop Simulator text by hand was too much work). */
for (const theme of ['ashes', 'codex'] as const) {
  test(`the World tab: a leader writes an NPC as values, copied from a monster, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [others[0]!, { ...others[1]!, pending: false }],
    });
    srv.factionFrom(c.id, { nameEn: 'The Ferrymen', nameDe: 'Die Fährleute', publicStatus: 'hold the Stir crossing' });
    await page.goto(`campaign/${c.id}/world`);
    await page.getByRole('button', { name: 'Add an NPC' }).click();
    const npc = page.getByRole('dialog', { name: 'Add an NPC' });
    await expect(npc.getByRole('group', { name: 'Characteristics' })).toBeVisible(); // the grid is the start …
    await expect(npc.getByLabel('Statline and rules as text')).toHaveCount(0); // … the text is the fallback
    await npc.getByRole('button', { name: 'Copy from a model…' }).click();
    await npc.getByLabel('Search every model').fill('ogre bodyguard');
    await npc.getByRole('button', { name: /^Copy Ogre Bodyguard \(/ }).click();
    await npc.getByLabel('Name (English)').fill('Big Grul');
    await npc.getByLabel('Named', { exact: false }).check();
    await expect(npc.getByLabel('S of Big Grul', { exact: true })).toHaveValue('4');
    await npc.getByLabel('Equipment', { exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/screens/campaign-${theme}-world-npc-values.png` });
    await noSideScroll(page);
    await tapTargets(page);
    await npc.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('NPC added.')).toBeVisible();
    await expect
      .poll(
        () =>
          [...srv.state.npcs.values()].map((n) => [
            n.nameEn,
            n.named,
            (n.profile as { profile?: { S?: string } } | null)?.profile?.S,
          ]),
        { timeout: 8000 },
      )
      .toEqual([['Big Grul', true, '4']]);
    const person = page.getByRole('listitem').filter({ hasText: 'Big Grul' });
    await expect(person.getByText('Named')).toBeVisible();
    await expect(person.getByRole('table', { name: 'Characteristics of Big Grul' })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-world-npc-card`);
  });

  test(`the World tab on a desktop: the NPC form is wide and holds the picker beside the grid, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: [] });
    srv.npcFrom(c.id, {
      nameEn: 'Black Hand',
      named: true,
      publicStatus: 'alive',
      statlineTts: 'M4 WS4 BS3 S4 T3 W2 I4 A2 Ld8 Sv 5+',
      profile: {
        type: 'Hero',
        profile: { M: '4', WS: '4', BS: '3', S: '4', T: '3', W: '2', I: '4', A: '2', Ld: '8' },
        sv: '5+',
        skills: [],
        equipment: 'Sword',
        rules: 'Fear',
        from: null,
      },
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`campaign/${c.id}/world`);
    await expect(page.getByRole('table', { name: 'Characteristics of Black Hand' })).toBeVisible();
    await shot(page, `${theme}-world-npc-card-desktop`);
    await page.getByRole('button', { name: 'Add an NPC' }).click();
    const npc = page.getByRole('dialog', { name: 'Add an NPC' });
    const box = (await boxOf(npc))!;
    expect(box.width, 'wider than an ordinary sheet').toBeGreaterThan(1000);
    expect(box.y, 'room above').toBeGreaterThan(20);
    expect(900 - (box.y + box.height), 'room below').toBeGreaterThan(20);
    await npc.getByRole('button', { name: 'Copy from a model…' }).click();
    await npc.getByLabel('Search every model').fill('ogre');
    const hits = npc.getByRole('list', { name: 'Models found' }).getByRole('listitem');
    await expect(hits.first()).toBeVisible();
    const [h1, h2] = [(await boxOf(hits.nth(0)))!, (await boxOf(hits.nth(1)))!];
    expect(Math.abs(h1.y - h2.y), 'two hits to a row').toBeLessThan(2);
    expect(h2.x, 'side by side').toBeGreaterThan(h1.x + h1.width - 1);
    await page.screenshot({ path: `test-results/screens/campaign-${theme}-world-npc-picker-desktop.png` });
    await npc.getByRole('button', { name: /^Copy Ogre Bodyguard \(/ }).click();
    const grid = (await boxOf(npc.getByRole('group', { name: 'Characteristics' })))!;
    expect(grid.height, 'the ten characteristics in one row').toBeLessThan(110);
    await page.screenshot({ path: `test-results/screens/campaign-${theme}-world-npc-values-desktop.png` });
    await npc.getByRole('button', { name: 'Cancel' }).click();
  });
}

/* A sheet on a desktop is a window in the middle of the screen, wide, with its fields side by side – and the page behind it stays put
   (Rob, 19.10.2026: it hugged the bottom edge with room left above, and the page had to be scrolled down to reach its end). */
for (const theme of ['ashes', 'codex'] as const) {
  test(`a sheet on a desktop sits in the middle and is wide, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: [] });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`campaign/${c.id}/world`);
    await page.getByRole('button', { name: 'Add an NPC' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add an NPC' });
    const box = (await boxOf(sheet))!;
    expect(box.width, 'wide').toBeGreaterThan(800);
    expect(box.y, 'room above').toBeGreaterThan(20);
    expect(900 - (box.y + box.height), 'room below').toBeGreaterThan(20);
    expect(Math.abs(box.x + box.width / 2 - 720), 'centred').toBeLessThan(2);
    // the fields stand two to a row
    await expect(sheet.getByLabel('Name (English)')).toBeVisible(); // the form loads when it opens: measure once it is there
    const y = async (label: string) => (await boxOf(sheet.getByLabel(label)))!.y;
    await expect
      .poll(async () => Math.abs((await y('Faction')) - (await y('Name (English)'))), { message: 'same row' })
      .toBeLessThan(2);
    const a = (await boxOf(sheet.getByLabel('Faction')))!;
    const b = (await boxOf(sheet.getByLabel('Name (English)')))!;
    expect(b.x, 'to the right').toBeGreaterThan(a.x + a.width);
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).overflow),
      'page behind does not scroll',
    ).toBe('hidden');
    await page.screenshot({ path: `test-results/screens/campaign-${theme}-sheet-desktop.png` });
    await sheet.getByRole('button', { name: 'Cancel' }).click();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('visible');
  });
}

/* Scenarios (phase 4b3c): a leaders' draft, released to a battle for everybody – a leader writes and releases, a player reads the played ones. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`the Scenarios section: a leader writes a draft and releases it to a battle, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [others[0]!, { ...others[1]!, pending: false }],
    });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    srv.scenarioFrom(c.id, {
      title: 'Fog on the Stir',
      body: 'Fog covers the table: no shooting beyond 8".\nThe ferry is a bridge: two models wide.',
      npcStatlines: 'Old Marek M4 WS3 BS3 S3 T3 W1 I3 A1 Ld7',
      battleId: b.id,
    });
    await page.goto(`campaign/${c.id}/world`);
    await expect(page.getByRole('heading', { name: 'Scenarios' })).toBeVisible();
    await expect(page.getByRole('article', { name: 'Fog on the Stir' })).toBeVisible();
    await page.getByRole('button', { name: 'Write a scenario' }).click();
    const form = page.getByRole('dialog', { name: 'Write a scenario' });
    await form.getByLabel('Title').fill('The night at the ferry');
    await form
      .getByLabel('Rules')
      .fill('The Countess’s men wait on the far bank. They deploy hidden; a model that comes within 6" reveals them.');
    await form
      .getByLabel('NPC statlines (optional)')
      .fill('Captain Brandt M4 WS4 BS3 S3 T3 W1 I4 A1 Ld8\n• Cannot be ambushed');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-scenario-write`);
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Draft saved. Only leaders see it.')).toBeVisible();
    const draft = page.getByRole('article', { name: 'Draft: The night at the ferry' });
    await expect(draft.getByText('⚑ Draft – only leaders read it')).toBeVisible();
    await expect.poll(() => srv.state.scenarios.size, { timeout: 8000 }).toBe(2);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-scenarios`);

    await draft.getByRole('button', { name: 'Release The night at the ferry to a battle' }).click();
    const release = page.getByRole('dialog', { name: 'Release The night at the ferry' });
    await release.getByLabel('Played in').selectOption({ label: 'Battle 1 · Hel Fenn ferry' });
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-scenario-release`);
    await release.getByRole('button', { name: 'Release', exact: true }).click();
    await expect(page.getByText('Released. Everybody in the campaign reads it now.')).toBeVisible();
    await expect(page.getByRole('article', { name: 'The night at the ferry' })).toBeVisible();
    await expect
      .poll(() => [...srv.state.scenarios.values()].filter((x) => x.visibility === 'public').length, { timeout: 8000 })
      .toBe(2);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-scenarios-released`);
  });

  test(`the Scenarios section: a player reads the played ones, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player', others });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    srv.scenarioFrom(c.id, { title: 'ZEBRA the ambush', body: 'ZEBRA' });
    srv.scenarioFrom(c.id, {
      title: 'Fog on the Stir',
      body: 'Fog covers the table: no shooting beyond 8".',
      npcStatlines: 'Old Marek M4 WS3 BS3 S3 T3 W1 I3 A1 Ld7',
      battleId: b.id,
    });
    await page.goto(`campaign/${c.id}`);
    await page.getByRole('link', { name: 'World' }).click();
    const card = page.getByRole('article', { name: 'Fog on the Stir' });
    await expect(card).toBeVisible();
    await expect(card.getByText(/Played in Battle 1 · Hel Fenn ferry/)).toBeVisible();
    await card.getByText('Rules').click();
    await expect(card.getByText('Fog covers the table: no shooting beyond 8".')).toBeVisible();
    await expect(page.getByText(/ZEBRA/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Write a scenario' })).toHaveCount(0);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-scenarios-player`);
  });
}

/* The NPCs of a scenario (ADR 0022): added once the scenario exists; what the leader hides reads "?" for the players. */
const brandt = (o: Partial<ScenarioNpc> = {}): ScenarioNpc => ({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Captain Brandt',
  type: 'Hero',
  hidden: [],
  profile: { M: '4', WS: '4', BS: '3', S: '3', T: '3', W: '1', I: '4', A: '1', Ld: '8' },
  sv: '5+',
  skills: [{ name: 'Step Aside', text: '' }],
  equipment: 'Sword',
  equipmentTips: [],
  rules: 'Cannot be ambushed',
  from: null,
  ...o,
});

for (const theme of ['ashes', 'codex'] as const) {
  test(`the Scenarios section: a leader adds an NPC after the scenario exists and hides parts of it, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [others[0]!, { ...others[1]!, pending: false }],
    });
    const sc = srv.scenarioFrom(c.id, {
      title: 'The night at the ferry',
      body: 'The Countess’s men wait on the far bank.',
    });
    await page.goto(`campaign/${c.id}/world`);
    const draft = page.getByRole('article', { name: 'Draft: The night at the ferry' });
    await draft.getByRole('button', { name: 'Add the NPCs of The night at the ferry' }).click();
    const form = page.getByRole('dialog', { name: 'NPCs of The night at the ferry' });
    await form.getByRole('button', { name: 'New NPC' }).click();
    await form.getByLabel('Name of the NPC').fill('Captain Brandt');
    for (const [k, v] of Object.entries({ M: '4', WS: '4', BS: '3', S: '3', T: '3', W: '1', I: '4', A: '1', Ld: '8' }))
      await form.getByLabel(`${k} of Captain Brandt`, { exact: true }).fill(v);
    await form.getByLabel('Save of Captain Brandt', { exact: true }).fill('5+');
    await form.getByLabel('Equipment', { exact: true }).fill('Sword');
    await form.getByLabel('Hide WS of Captain Brandt', { exact: true }).check();
    await form.getByLabel('Hide BS of Captain Brandt', { exact: true }).check();
    await form.getByLabel('Hide the skills of Captain Brandt', { exact: true }).check();
    await expect(
      form.getByRole('table', { name: 'Characteristics of Captain Brandt' }).getByRole('cell').nth(1),
    ).toHaveText('?');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-scenario-npc-form`);
    await form.getByLabel('Hide all stats of Captain Brandt', { exact: true }).check();
    await shot(page, `${theme}-scenario-npc-form-all`);
    await form.getByLabel('Hide all stats of Captain Brandt', { exact: true }).uncheck();
    await form.getByLabel('Hide WS of Captain Brandt', { exact: true }).check(); // the skills stay hidden
    // one click hides everything (Rob, 20.10.2026), and one click clears it again
    await form.getByLabel('Hide everything of Captain Brandt', { exact: true }).check();
    await expect(form.getByLabel('Hide the name of Captain Brandt', { exact: true })).toBeChecked();
    await expect(form.getByLabel('Hide the special rules of Captain Brandt', { exact: true })).toBeChecked();
    await expect(form.getByRole('table', { name: 'Characteristics of ?' }).getByRole('cell').nth(1)).toHaveText('?');
    await shot(page, `${theme}-scenario-npc-form-everything`);
    await form.getByLabel('Hide everything of Captain Brandt', { exact: true }).uncheck();
    await expect(form.getByLabel('Hide the name of Captain Brandt', { exact: true })).not.toBeChecked();
    await expect(form.getByLabel('Type', { exact: true })).toHaveCount(0); // nobody asks for the type, nobody reads it
    await form.getByLabel('Hide WS of Captain Brandt', { exact: true }).check();
    await form.getByLabel('Hide the skills of Captain Brandt', { exact: true }).check();
    await form.getByRole('button', { name: 'Save NPCs' }).click();
    await expect(page.getByText('NPCs saved.')).toBeVisible();
    await expect.poll(() => srv.state.scenarios.get(sc.id)!.npcs.length, { timeout: 8000 }).toBe(1);
    expect(srv.state.scenarios.get(sc.id)!.npcs[0]).toMatchObject({ name: 'Captain Brandt', hidden: ['WS', 'skills'] });
    await expect(draft.getByText(/The players read “\?” for: WS, skills\./)).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-scenario-npcs-card`);
    // the eye shows the card the way the players read it, and back; the fold-out has a chevron and opens
    const eye = draft.getByRole('button', { name: 'Players’ view' });
    await expect(eye).toHaveAttribute('aria-pressed', 'false');
    const cell = (i: number) =>
      draft
        .getByRole('table', { name: /^Characteristics of/ })
        .getByRole('cell')
        .nth(i);
    await expect(cell(1)).toHaveText('4');
    await eye.click();
    await expect(eye).toHaveAttribute('aria-pressed', 'true');
    await expect(cell(1)).toHaveText('?');
    await expect(draft.getByText('This is the card as the players read it.')).toBeVisible();
    await tapTargets(page);
    await shot(page, `${theme}-scenario-npcs-eye`);
    await eye.click();
    await expect(cell(1)).toHaveText('4');
    const fold = draft.getByText('Skills, equipment and rules');
    await fold.click();
    await expect(draft.getByText('Equipment: Sword')).toBeVisible();
    await noSideScroll(page);
    await shot(page, `${theme}-scenario-npcs-fold`);
  });

  test(`the Scenarios section: a leader adds a person made under World straight from the list, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [others[0]!, { ...others[1]!, pending: false }],
    });
    const guard = srv.factionFrom(c.id, { nameEn: 'The Countess’s Guard' });
    srv.npcFrom(c.id, {
      nameEn: 'Old Marek',
      factionId: guard.id,
      profile: {
        type: 'Henchman',
        profile: { M: '4', WS: '3', BS: '3', S: '3', T: '3', W: '1', I: '3', A: '1', Ld: '7' },
        sv: '6+',
        skills: [],
        equipment: 'Boat hook',
        rules: 'Knows the river',
        from: null,
      },
    });
    const sc = srv.scenarioFrom(c.id, {
      title: 'The night at the ferry',
      body: 'The Countess’s men wait on the far bank.',
    });
    await page.goto(`campaign/${c.id}/world`);
    await page
      .getByRole('article', { name: 'Draft: The night at the ferry' })
      .getByRole('button', { name: 'Add the NPCs of The night at the ferry' })
      .click();
    const form = page.getByRole('dialog', { name: 'NPCs of The night at the ferry' });
    const pick = form.getByLabel('Add an NPC of the world');
    await expect(pick.locator('option')).toHaveCount(2);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-scenario-npc-from-world`);
    await pick.selectOption({ label: 'Old Marek' });
    await form.getByRole('button', { name: 'Add this one' }).click();
    await expect(form.getByLabel('Name of the NPC')).toHaveValue('Old Marek');
    await expect(form.getByLabel('WS of Old Marek', { exact: true })).toHaveValue('3');
    await form.getByRole('button', { name: 'Save NPCs' }).click();
    await expect.poll(() => srv.state.scenarios.get(sc.id)!.npcs.length, { timeout: 8000 }).toBe(1);
    expect(srv.state.scenarios.get(sc.id)!.npcs[0]).toMatchObject({
      name: 'Old Marek',
      equipment: 'Boat hook',
      hidden: [],
    });
  });

  test(`the Scenarios section: a leader arms an NPC from the equipment list and hides what the item does, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [others[0]!, { ...others[1]!, pending: false }],
    });
    const sc = srv.scenarioFrom(c.id, {
      title: 'The night at the ferry',
      body: 'The Countess’s men wait on the far bank.',
    });
    await page.goto(`campaign/${c.id}/world`);
    const draft = page.getByRole('article', { name: 'Draft: The night at the ferry' });
    await draft.getByRole('button', { name: 'Add the NPCs of The night at the ferry' }).click();
    const form = page.getByRole('dialog', { name: 'NPCs of The night at the ferry' });
    await form.getByRole('button', { name: 'New NPC' }).click();
    await form.getByLabel('Name of the NPC').fill('Gaunt Reaper');
    await form.getByRole('button', { name: 'Add equipment' }).click();
    const adder = form.getByRole('group', { name: 'Add equipment' });
    await expect(adder).toBeVisible({ timeout: 15_000 });
    await adder.getByLabel('Find equipment').fill('sword breaker');
    await expect(adder.getByRole('list', { name: 'Equipment found' }).getByRole('listitem')).toHaveCount(1);
    await adder.evaluate((el) => el.scrollIntoView({ block: 'start' })); // the picker is what the picture is about
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-scenario-npc-equipment-picker`);
    await adder.getByRole('button', { name: 'Add the equipment Sword breaker' }).click();
    // a thing the database does not know goes in by hand, with a tooltip of its own
    await adder.getByLabel('Item name').fill('Huge sickle');
    await adder.getByLabel('Tooltip (optional)').fill('Strikes the whole rank.');
    await adder.getByRole('button', { name: 'Add this item' }).click();
    await adder.getByRole('button', { name: 'Done' }).click();
    await expect(form.getByRole('textbox', { name: 'Equipment' })).toHaveValue('Sword breaker, Huge sickle');
    await form.getByLabel('Hide the equipment tooltips of Gaunt Reaper', { exact: true }).check();
    await shot(page, `${theme}-scenario-npc-equipment-form`);
    await form.getByRole('button', { name: 'Save NPCs' }).click();
    await expect(page.getByText('NPCs saved.')).toBeVisible();
    await expect.poll(() => srv.state.scenarios.get(sc.id)!.npcs.length, { timeout: 8000 }).toBe(1);
    const saved = srv.state.scenarios.get(sc.id)!.npcs[0]!;
    expect(saved).toMatchObject({
      name: 'Gaunt Reaper',
      equipment: 'Sword breaker, Huge sickle',
      hidden: ['equipmentTips'],
    });
    expect(saved.equipmentTips.map((t) => t.name)).toEqual(['Sword breaker', 'Huge sickle']);
    // the leader reads the tooltips; the players’ view says what is carried and not what it does
    await draft.getByText('Skills, equipment and rules').click();
    await expect(draft.getByText('Huge sickle: Strikes the whole rank.', { exact: true })).toBeVisible();
    await draft.getByRole('button', { name: 'Players’ view' }).click();
    await expect(draft.getByText('Equipment: Sword breaker, Huge sickle', { exact: true })).toBeVisible();
    await expect(draft.getByText('Strikes the whole rank.', { exact: false })).toHaveCount(0);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-scenario-npc-equipment-players`);
  });

  test(`the Scenarios section: a player reads the “?” of a released scenario, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player', others });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    srv.scenarioFrom(c.id, {
      title: 'The night at the ferry',
      body: 'The Countess’s men wait on the far bank.',
      battleId: b.id,
      npcs: [
        brandt({
          name: 'QUOKKA Brandt',
          hidden: ['name', 'WS', 'BS', 'skills', 'equipment'],
          equipment: 'QUOKKA axe',
          equipmentTips: [{ name: 'QUOKKA axe', text: 'QUOKKA bleed' }],
        }),
        brandt({
          id: '22222222-2222-4222-8222-222222222222',
          name: 'Old Marek',
          equipment: 'Boat hook',
          equipmentTips: [{ name: 'Boat hook', text: 'Reach: strikes first.' }],
        }),
        brandt({
          id: '33333333-3333-4333-8333-333333333333',
          name: 'Gaunt Reaper',
          equipment: 'Huge sickle',
          equipmentTips: [{ name: 'Huge sickle', text: 'QUOKKA whole rank' }],
          hidden: ['equipmentTips'],
        }),
      ],
    });
    await page.goto(`campaign/${c.id}`);
    await page.getByRole('link', { name: 'World' }).click();
    const card = page.getByRole('article', { name: 'The night at the ferry' });
    await expect(card.getByRole('table', { name: 'Characteristics of ?' })).toBeVisible();
    await expect(card.getByRole('table', { name: 'Characteristics of Old Marek' })).toBeVisible();
    await expect(page.getByText(/QUOKKA/)).toHaveCount(0);
    // the tooltips of a shown item are there; where they are hidden the item is, its effect is not
    await card.getByRole('listitem').filter({ hasText: 'Old Marek' }).getByText('Skills, equipment and rules').click();
    await expect(card.getByText('Boat hook: Reach: strikes first.', { exact: true })).toBeVisible();
    await card
      .getByRole('listitem')
      .filter({ hasText: 'Gaunt Reaper' })
      .getByText('Skills, equipment and rules')
      .click();
    await expect(card.getByText('Equipment: Huge sickle', { exact: true })).toBeVisible();
    await expect(page.getByText(/QUOKKA/)).toHaveCount(0);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-scenario-npcs-player`);
  });

  test(`the Scenarios section on a desktop: the NPC form is wide, the NPCs of a card sit side by side, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [others[0]!, { ...others[1]!, pending: false }],
    });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    srv.scenarioFrom(c.id, {
      title: 'The night at the ferry',
      body: 'The Countess’s men wait on the far bank.',
      battleId: b.id,
      npcs: [
        brandt({ hidden: ['WS', 'BS', 'skills'] }),
        brandt({
          id: '22222222-2222-4222-8222-222222222222',
          name: 'Old Marek',
          equipment: 'Boat hook',
          hidden: ['name'],
        }),
        brandt({ id: '33333333-3333-4333-8333-333333333333', name: 'The Ferryman', equipment: 'Pole' }),
      ],
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`campaign/${c.id}/world`);
    const card = page.getByRole('article', { name: 'The night at the ferry' });
    const tables = card.getByRole('table');
    await expect(tables).toHaveCount(3);
    const [t1, t2] = [(await boxOf(tables.nth(0)))!, (await boxOf(tables.nth(1)))!];
    expect(Math.abs(t1.y - t2.y), 'two NPCs to a row').toBeLessThan(2);
    // the title of a fold-out carries a chevron: that it opens can be seen
    const chevron = await card
      .getByText('Skills, equipment and rules')
      .first()
      .evaluate((el) => {
        const c = getComputedStyle(el, '::after');
        return { content: c.content, width: c.width, mask: c.maskImage };
      });
    expect(chevron).toMatchObject({ content: '""', width: '20px' });
    expect(chevron.mask).toContain('svg');
    await shot(page, `${theme}-scenario-npcs-desktop`);
    await card.getByRole('button', { name: 'Change the NPCs of The night at the ferry' }).click();
    const form = page.getByRole('dialog', { name: 'NPCs of The night at the ferry' });
    const box = (await boxOf(form))!;
    expect(box.width, 'wider than an ordinary sheet').toBeGreaterThan(1000);
    expect(box.y, 'room above').toBeGreaterThan(20);
    await expect(form.getByLabel('Name of the NPC').first()).toBeVisible();
    // after the release what was hidden is fixed: the value cannot be typed over, nothing else can be hidden
    await expect(form.getByLabel('WS of Captain Brandt', { exact: true })).toBeDisabled();
    await expect(form.getByLabel('Hide T of Captain Brandt', { exact: true })).toBeDisabled();
    await expect(form.getByLabel('BS of Captain Brandt', { exact: true })).toBeDisabled();
    await expect(form.getByLabel('Hide WS of Captain Brandt', { exact: true })).toBeEnabled(); // to show it
    await page.screenshot({ path: `test-results/screens/campaign-${theme}-scenario-npc-form-desktop.png` });
    await form.getByRole('button', { name: 'Cancel' }).click();
  });
}

/* Rob, 19.10.2026: use the width of a desktop. The factions, the people without one, the scenarios and the log sit side by side. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`the World tab on a desktop: factions, scenarios and the log sit side by side, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [others[0]!, { ...others[1]!, pending: false }],
    });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    const watch = srv.factionFrom(c.id, { nameEn: 'The Watch', publicStatus: 'holds the Stir crossing' });
    srv.factionFrom(c.id, { nameEn: 'Sisters of Sigmar', publicStatus: 'guards the shrine' });
    srv.factionFrom(c.id, { nameEn: 'River rats', publicStatus: 'no one knows' });
    srv.npcFrom(c.id, {
      nameEn: 'Captain Brandt',
      factionId: watch.id,
      named: true,
      profile: {
        type: 'Hero',
        profile: { M: '4', WS: '4', BS: '3', S: '3', T: '3', W: '1', I: '4', A: '1', Ld: '8' },
        sv: '5+',
        skills: [],
        equipment: 'Sword',
        rules: '',
        from: null,
      },
    });
    srv.npcFrom(c.id, { nameEn: 'Old Marek', publicStatus: 'alive' });
    srv.npcFrom(c.id, { nameEn: 'The Ferryman', publicStatus: 'missing' });
    srv.scenarioFrom(c.id, { title: 'Fog on the Stir', body: 'Fog covers the table.', battleId: b.id });
    srv.scenarioFrom(c.id, { title: 'The night at the ferry', body: 'The Countess’s men wait.', battleId: b.id });
    srv.scenarioFrom(c.id, { title: 'The bridge', body: 'A draft.' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`campaign/${c.id}/world`);
    const sideBySide = async (
      a: ReturnType<typeof page.getByRole>,
      z: ReturnType<typeof page.getByRole>,
      what: string,
    ) => {
      const [x, y] = [(await boxOf(a))!, (await boxOf(z))!];
      expect(Math.abs(x.y - y.y), `${what}: one row`).toBeLessThan(2);
      const [left, right] = x.x < y.x ? [x, y] : [y, x]; // the order the server lists them in is not the test's business
      expect(right.x, `${what}: side by side`).toBeGreaterThan(left.x + left.width - 1);
    };
    await expect(page.getByRole('article', { name: 'The Watch' })).toBeVisible();
    await shot(page, `${theme}-world-desktop`);
    await sideBySide(
      page.getByRole('article', { name: 'The Watch' }),
      page.getByRole('article', { name: 'Sisters of Sigmar' }),
      'two factions',
    );
    await sideBySide(
      page.getByRole('article', { name: 'Fog on the Stir' }),
      page.getByRole('article', { name: 'The night at the ferry' }),
      'two scenarios',
    );
    await noSideScroll(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await shot(page, `${theme}-world-desktop-wide`);
  });
}

test('View as player shows what the server gives a player', async ({ page }) => {
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: [others[0]!, { ...others[1]!, pending: false }] });
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
  srv.noteFrom(c.id, {
    author: 'Anna',
    text: 'The ferryman is in the Countess’s pay.',
    battleId: b.id,
    visibility: 'leader',
  });
  srv.noteFrom(c.id, { author: 'Ben', text: 'Skritch goes for the captain.', battleId: b.id, visibility: 'sealed' });
  srv.noteFrom(c.id, { author: 'Ben', text: 'The rain will not stop.', battleId: b.id });
  await page.goto(`campaign/${c.id}/notes`);
  await expect(page.getByText('The ferryman is in the Countess’s pay.')).toBeVisible();
  await page.getByRole('link', { name: 'View as player' }).click();
  await expect(page.getByText('The rain will not stop.')).toBeVisible();
  await expect(page.getByText('This is what a player gets from the server', { exact: false })).toBeVisible();
  await expect(page.getByText(/Countess/)).toHaveCount(0);
  await expect(page.getByText(/Skritch goes/)).toHaveCount(0);
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'notes-as-player');
});

test('notes and quotes at the game night, in the protocol by turn', async ({ page }) => {
  const srv = await playServer(page);
  const c = srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    role: 'player',
    others: [
      { ...others[0]!, role: 'leader' },
      { ...others[1]!, pending: false },
    ],
  });
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
  b.turn = 3;
  srv.entryElsewhere(b.id, {
    id: '11111111-1111-4111-8111-111111111111',
    turn: 2,
    kind: 'event',
    payload: { text: 'The ferry drifts.' },
    author: 'Anna',
  });
  await page.goto(`campaign/${c.id}/battles/${b.id}`);
  await page.getByRole('button', { name: '+ Quote' }).click();
  const q = page.getByRole('dialog', { name: 'A quote · turn 3' });
  await expect(q.getByLabel('Who says it?').locator('option')).not.toHaveCount(1);
  await q.getByLabel('Who says it?').selectOption({ index: 1 });
  await q.getByLabel('What was said').fill('Bolt the doors. Whatever knocks tonight is not a customer.');
  await tapTargets(page);
  await shot(page, 'game-night-quote');
  await q.getByRole('button', { name: 'Save the note' }).click();
  await page.getByRole('button', { name: '+ Note' }).click();
  const n = page.getByRole('dialog', { name: 'A note · turn 3' });
  await n.getByLabel('Kind').selectOption('scene');
  await n.getByLabel('What happened').fill('Ulrich holds the gangway alone.');
  await n.getByRole('button', { name: 'Save the note' }).click();
  const protocol = page.getByRole('list', { name: 'Protocol' });
  await expect(protocol.getByRole('listitem')).toHaveCount(3);
  await expect(protocol.getByRole('listitem').last()).toContainText('The ferry drifts.');
  await expect.poll(() => srv.state.notes.size, { timeout: 8000 }).toBe(2);
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'game-night-notes');
});

/* After the battle (phase 4a4): the leader closes it, the player takes it
   over into the warband, goes through the post-battle sequence and marks it;
   the campaign moves on. */
async function battleFought(page: Parameters<typeof playServer>[0]) {
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: [others[0]!, { ...others[1]!, pending: false }] });
  const mine = crypto.randomUUID();
  srv.handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), {
    warbandId: mine,
    data: { ...SAVE, name: 'The Silver Caravan' },
  });
  const skrittle = c.enrolments.find((e) => e.name === 'Clan Skrittle')!.warbandId;
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry', warbandIds: [mine, skrittle] });
  b.participants[0]!.outcome = 'victory';
  b.participants[1]!.outcome = 'defeat';
  srv.entryElsewhere(b.id, {
    id: '11111111-1111-4111-8111-111111111111',
    turn: 2,
    kind: 'casualty',
    author: 'Kai',
    payload: {
      victim: { warbandId: mine, uid: 3, idx: 0, name: 'Magda', grade: 'hero', wb: 'merc' },
      attacker: { warbandId: skrittle, uid: null, name: 'Clan Skrittle' },
      note: 'on the gangway',
    },
  });
  srv.entryElsewhere(b.id, {
    id: '22222222-2222-4222-8222-222222222222',
    turn: 4,
    kind: 'casualty',
    author: 'Kai',
    payload: {
      victim: { warbandId: skrittle, uid: null, name: 'Clan Skrittle' },
      attacker: { warbandId: mine, uid: 2, idx: 0, name: 'Ulrich the Grey', grade: 'hero', wb: 'merc' },
      note: '',
    },
  });
  return { srv, c, b, mine };
}

test('after the battle: the leader closes it, the player starts the aftermath, goes through the steps and marks it', async ({
  page,
}) => {
  const { srv, c, b, mine } = await battleFought(page);
  await page.goto(`campaign/${c.id}/battles/${b.id}`);
  await page.getByRole('button', { name: 'Close the battle…' }).click();
  const close = page.getByRole('dialog', { name: 'Close Battle 1 · Hel Fenn ferry?' });
  await tapTargets(page);
  await shot(page, 'battle-close');
  await close.getByRole('button', { name: 'Close the battle' }).click();
  await expect(page.getByText(/This battle is closed: its protocol is fixed/)).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'battle-closed');
  await page.getByRole('link', { name: 'Your aftermath' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'After battle 1' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'From the protocol' })).toContainText(
    'Magda (The Silver Caravan) out of action – by someone of Clan Skrittle.',
  );
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'aftermath-take');
  await page.getByRole('button', { name: 'Start the aftermath' }).click();

  // injuries
  const casualties = page.getByRole('table', { name: 'Your casualties' });
  await casualties.getByRole('button', { name: 'Roll' }).click();
  const roll = page.getByRole('dialog', { name: 'Serious injury · Magda' });
  await d66(roll, 'D66 as rolled', '45');
  await roll.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('Nothing left to roll.')).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'aftermath-injuries');
  await page.getByRole('button', { name: 'Done – next step' }).click();
  // experience
  await expect(page.getByRole('table', { name: 'Experience of the battle' })).toContainText('Ulrich the Grey');
  await noSideScroll(page);
  await shot(page, 'aftermath-experience');
  await page.getByRole('button', { name: 'Grant and write onto the roster' }).click();
  await expect(page.getByText('✓ Battle experience granted.')).toBeVisible();
  await page.getByRole('button', { name: 'Done – next step' }).click();
  // exploration: two shards found
  // the dice: every die a 3 – the shards follow from the total, the roll is recorded and the shards are in the stash
  await dice(page, 'Die', []); // taps nothing: only says again that there is a finger, after the picture
  await expect(page.getByRole('radiogroup', { name: 'Die 1' })).toBeVisible();
  await dice(page, 'Die', Array<number>(await page.getByRole('radiogroup', { name: /^Die \d+$/ }).count()).fill(3));
  await expect(page.getByText(/→ \d+ shards?\./).first()).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'aftermath-exploration');
  await page.getByRole('button', { name: /^Record: \d+ shards? into the stash$/ }).click();
  await expect(page.getByText('✓ Explored:')).toBeVisible();
  // every die a 3: three 3s (or four) – an unusual place, taken and shown with what it brought
  await expect(page.getByText(/^An unusual place:/).first()).toBeVisible();
  await shot(page, 'aftermath-place');
  // the shards of the roll go back, and the stash is corrected by hand to the two this test sells
  await page.getByRole('button', { name: 'Undo the whole exploration' }).click();
  await page.getByText('Correct the stash by hand').click();
  await page.getByRole('button', { name: 'One shard more' }).click();
  await page.getByRole('button', { name: 'One shard more' }).click();
  // the roll was taken back: the button says that the step is skipped
  await page.getByRole('button', { name: 'Skip – next step' }).click();
  // wyrdstone
  // the warband's own column of the price table: its header is marked like the cells under it, not left pale under the dark ink (#286)
  const prices = page.getByRole('table', { name: /^Wyrdstone prices/ }).first();
  const paint = (cell: string) =>
    prices
      .locator(cell)
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await paint('thead th[aria-current="true"]')).toBe(await paint('tbody td[aria-current="true"]'));
  await page.getByRole('button', { name: /^Sell for \d+ gc$/ }).click();
  await expect(page.getByText(/✓ Sold 2 shards for \d+ gc/)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Changes' })).toContainText('Ulrich the Grey');
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'aftermath-steps');

  await page.getByRole('button', { name: 'Looks right – mark after battle 1' }).click();
  await expect(page.getByText(/✓ Marked after battle 1 – version 2/)).toBeVisible({ timeout: 10000 });
  const e = c.enrolments.find((x) => x.warbandId === mine)!;
  expect(e.tag).toMatchObject({ kind: 'after_battle', rev: 2, battleId: b.id });
  expect(e.tag!.changes!.map((x) => x.kind)).toEqual(expect.arrayContaining(['experience', 'gold']));
  expect(srv.state.warbands.get(mine)!.headRev).toBe(2);
  await shot(page, 'aftermath-marked');

  // on a desktop the sequence and what changed stand side by side
  await page.setViewportSize({ width: 1280, height: 900 });
  const steps = await boxOf(page.getByRole('heading', { level: 2, name: 'After the battle' }));
  const changed = await boxOf(page.getByRole('heading', { level: 2, name: 'What changed' }));
  expect(changed!.x).toBeGreaterThan(steps!.x + 200);
  await shot(page, 'aftermath-desktop');
});

/* The change list of the aftermath: compared with the mark, what changed up to the version of the battle in a group of its own, each with its cause. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`the change list after a battle, with what changed between the battles, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const { srv, c, b, mine } = await battleFought(page);
    const save = structuredClone(SAVE) as unknown as {
      name: string;
      models: { uid: number; adv?: Record<string, number>; effects?: unknown[]; miss?: number }[];
      stash?: { items?: unknown[] };
    };
    save.name = 'The Silver Caravan';
    const ulrich = save.models.find((m) => m.uid === 2)!;
    ulrich.adv = { ...ulrich.adv, BS: (ulrich.adv?.BS ?? 0) + 1 };
    save.stash = { ...save.stash, items: [{ name: 'Buckler', qty: 2 }] };
    const post = (path: string, body: Record<string, unknown>) =>
      srv.handle('POST', path, new URLSearchParams(), body).status;
    expect(post(`/warbands/${mine}/versions`, { baseRev: 1, data: save, source: 'save' })).toBeLessThan(300);
    expect(post(`/campaigns/${c.id}/battles/${b.id}/confirm`, { warbandId: mine, rev: 2 })).toBe(200);
    b.status = 'closed';
    await page.goto(`campaign/${c.id}`);
    await expect(page.getByRole('region', { name: 'Open for you' })).toBeVisible();
    await page.goto(`warbands/${mine}/aftermath/${b.id}`);
    await page.getByRole('button', { name: 'Start the aftermath' }).click();
    await page.getByRole('table', { name: 'Your casualties' }).getByRole('button', { name: 'Roll' }).click();
    const roll = page.getByRole('dialog', { name: 'Serious injury · Magda' });
    await d66(roll, 'D66 as rolled', '35');
    await roll.getByRole('group', { name: 'D3' }).getByRole('button', { name: '2' }).click();
    await roll.getByRole('button', { name: 'Apply' }).click();

    await expect(
      page.getByText(/^Compared with the start \(version 1\)\. The battle was fought with version 2\./),
    ).toBeVisible();
    const list = page.getByRole('list', { name: 'Changes' });
    await expect(list.getByRole('heading', { name: 'Between the battles' })).toBeVisible();
    await expect(list).toContainText('Misses');
    await expect(list).toContainText('the next 2 games');
    await list.getByRole('button', { name: 'Worth' }).first().click();
    await expect(page.getByText('What the warriors and their gear cost.', { exact: false })).toBeVisible();
    await page.keyboard.press('Escape');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `change-list-${theme}`);
  });
}

/* K2 and K11: a step gone past without an entry is skipped and named before the mark; on a phone "next step" stays at the bottom of the screen
   through a long step, and the step that opens comes into view under the header. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`skipped steps of the aftermath and the button that stays in reach, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const { c, b, mine } = await battleFought(page);
    b.status = 'closed';
    await page.goto(`campaign/${c.id}`);
    await expect(page.getByRole('region', { name: 'Open for you' })).toBeVisible();
    await page.goto(`warbands/${mine}/aftermath/${b.id}`);
    await page.getByRole('button', { name: 'Start the aftermath' }).click();
    const next = page.getByRole('button', { name: /^(Done|Skip) – next step$/ });
    const dots = page.getByRole('list', { name: 'Steps', exact: true }).getByRole('button');
    await expect(next).toBeVisible();
    const steps = await dots.count();
    const nav = (await boxOf(page.getByRole('navigation', { name: 'Main' })))!;
    for (let i = 0; i < steps; i++) {
      const step = page.locator('li[aria-current="step"]');
      const title = step.getByRole('heading', { level: 3 }).first();
      if (i > 0) {
        // the step that opened: its title is on the screen, not under the header
        const h = (await boxOf(title))!;
        expect(h.y).toBeGreaterThan(56);
        expect(h.y).toBeLessThan(nav.y);
        const long = (await boxOf(step))!;
        if (long.y + long.height > nav.y) {
          const button = (await boxOf(next))!;
          expect(Math.abs(button.y + button.height + 8 - nav.y)).toBeLessThanOrEqual(2);
        }
      }
      if ((await title.textContent()) === 'Dramatis Personae') {
        await noSideScroll(page);
        await tapTargets(page);
        await page.screenshot({ path: `test-results/screens/${test.info().project.name}-${theme}-aftermath-next.png` });
      }
      await next.click();
    }
    await expect(page.getByText(new RegExp(`^At the end of ${steps} steps, \\d still open$`))).toBeVisible();
    const open = page.getByRole('list', { name: 'Still open' });
    await expect(open).toContainText('Exploration: not rolled');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-aftermath-skipped`);
    await open.getByRole('button', { name: 'Go to Exploration' }).click();
    await expect(page.getByRole('button', { name: 'Close Exploration' })).toBeInViewport();
    await dice(page, 'Die', []); // taps nothing: only says again that there is a finger, after the picture
    await expect(page.getByRole('radiogroup', { name: 'Die 1' })).toBeVisible();
  });
}

test('the aftermath in codex', async ({ page }) => {
  await useTheme(page, 'codex');
  const { c, b, mine } = await battleFought(page);
  b.status = 'closed';
  await page.goto(`campaign/${c.id}`);
  await expect(page.getByRole('region', { name: 'Open for you' })).toBeVisible();
  await page.goto(`warbands/${mine}/aftermath/${b.id}`);
  await page.getByRole('button', { name: 'Start the aftermath' }).click();
  await expect(page.getByRole('table', { name: 'Your casualties' })).toContainText('Magda');
  await noSideScroll(page);
  await shot(page, 'codex-aftermath');
});

test('the campaign after the battle: open for each player, and a leader moves it on', async ({ page }) => {
  const { c, b } = await battleFought(page);
  b.status = 'closed';
  await page.goto(`campaign/${c.id}`);
  const open = page.getByRole('region', { name: 'Open for you' });
  await expect(open.getByRole('link')).toHaveText([
    /Aftermath.*Battle 1 · Hel Fenn ferry · The Silver Caravan/,
    /Debrief · Battle 1 · Hel Fenn ferry · The Silver Caravan/,
  ]);
  await expect(page.getByRole('list', { name: 'Battles' })).toContainText('closed · 0/2 marked');
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'campaign-open-for-you');
  await page.getByRole('link', { name: 'Manage' }).click();
  await expect(page.getByText(/The Grey Penitents fought none/)).toBeVisible();
  await page.getByRole('button', { name: 'Move on to After battle 1' }).click();
  await expect(page.getByText('On to After battle 1.')).toBeVisible();
  // no battle of round 2 yet: the button says so by looking disabled too – grey, not the accent (docs/ui.md §5)
  const next = page.getByRole('button', { name: 'Move on to After battle 2' });
  await expect(next).toBeDisabled();
  const look = await next.evaluate((el) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--accent)';
    document.body.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    const s = getComputedStyle(el);
    return { background: s.backgroundColor, accent, cursor: s.cursor };
  });
  expect(look.background).not.toBe(look.accent);
  expect(look.cursor).toBe('not-allowed');
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'campaign-next-round');
  await page.getByRole('link', { name: 'Overview' }).click();
  await expect(page.getByRole('list', { name: 'Warbands' })).toContainText('Sat out battle 1');
});

/* The campaign's house rules and the districts (phase 4a4, part 2). */
async function enteredCampaign(page: Parameters<typeof playServer>[0], o: { totp?: boolean } = {}) {
  const srv = await playServer(page, true, o);
  const skrittle = {
    ...SAVE,
    name: 'Clan Skrittle',
    campaign: { ...(SAVE.campaign as object), districts: { artisanquarter: 'foothold', richquarter: 'foothold' } },
  };
  const c = srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    role: o.totp ? 'leader' : 'player',
    others: [
      { ...others[0]!, role: 'leader', data: { ...SAVE, name: 'The Grey Penitents', house: { priceArmour: 80 } } },
      { player: 'Ben', data: skrittle },
    ],
  });
  const mine = crypto.randomUUID();
  srv.handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), {
    warbandId: mine,
    data: { ...SAVE, name: 'The Silver Caravan' },
  });
  return { srv, c, mine };
}

test('the campaign’s house rules: a leader sets them; a warband whose file differs takes them over', async ({
  page,
}) => {
  const { c, mine } = await enteredCampaign(page, { totp: true });
  await page.goto(`campaign/${c.id}/manage`);
  await page.getByRole('link', { name: 'Set the house rules' }).click();
  await page.getByRole('checkbox', { name: 'All daggers free' }).check();
  await expect(page.getByRole('list', { name: 'Warbands that differ' })).toContainText(
    'The Silver Caravan (Kai): All daggers free',
  );
  await expect.poll(() => c.houseRules?.freeDagger).toBe(true);
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'campaign-house-rules');

  await page.goto(`warbands/${mine}`);
  await page.getByRole('link', { name: '⚠ House rules differ from the campaign’s' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'own file differs' })).toContainText('All daggers free');
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'warband-house-in-campaign');
  await page.getByRole('button', { name: 'Take The Hel Fenn Campaign’s rules' }).click();
  await expect(page.getByText(/own file differs/)).toBeHidden();
});

/** The campaign with its map as the server works it out (the stand-in server knows none): the Silver Caravan won at the Artisan Quarter in
    battle 1, where Clan Skrittle stood already. A suggestion that is sent waits for the leaders. */
async function withMap(
  page: Parameters<typeof playServer>[0],
  srv: Awaited<ReturnType<typeof playServer>>,
  cid: string,
  mine: string,
) {
  const at = '2026-10-05T20:00:00.000Z';
  const suggestions: Record<string, unknown>[] = [];
  const sent: Record<string, unknown>[] = [];
  await page.route(new RegExp(`/api/v1/campaigns/${cid}(/map/.*)?$`), async (route) => {
    const req = route.request();
    const cor = /\/map\/suggestions\/([0-9a-f-]+)$/.exec(req.url());
    if (cor) {
      const body = req.postDataJSON() as Record<string, unknown>;
      sent.push(body);
      suggestions.push({ ...body, id: cor[1], districtName: 'The Gaol', round: 1, at, author: 'Kai', status: 'open' });
    }
    const res = srv.handle('GET', `/campaigns/${cid}`, new URLSearchParams(), {});
    const v = (await res.json()) as {
      enrolments: { warbandId: string; name: string; districts: { id: string; name: string; hold: string }[] }[];
    };
    const skrittle = v.enrolments.find((e) => e.name === 'Clan Skrittle')!;
    const foothold = { id: 'artisanquarter', name: 'Artisan Quarter', hold: 'foothold' };
    Object.assign(
      v.enrolments.find((e) => e.warbandId === mine)!,
      { status: 'active', districts: [foothold] },
    );
    skrittle.districts = skrittle.districts.map((d) => ({ ...d, hold: d.id === foothold.id ? 'foothold' : 'control' }));
    const byHand = (id: string, district: string, districtName: string) => ({
      id,
      district,
      districtName,
      warbandId: skrittle.warbandId,
      foothold: true,
      reason: 'carried over',
      round: 0,
      at: '2026-10-01T10:00:00.000Z',
      by: null,
      suggestedBy: null,
    });
    const corrections = [
      byHand('c1', 'artisanquarter', 'Artisan Quarter'),
      byHand('c2', 'richquarter', 'The Rich Quarter'),
    ];
    const hand = { warbandId: skrittle.warbandId, by: 'hand' };
    const map = {
      mapReach: false,
      districtBenefits: true,
      battles: [
        {
          id: 'b1',
          round: 1,
          district: 'artisanquarter',
          closedAt: at,
          sides: [{ warbandId: mine, outcome: 'victory' }],
        },
      ],
      corrections,
      holders: {
        artisanquarter: [hand, { warbandId: mine, by: 'battle', battleId: 'b1', round: 1 }],
        richquarter: [hand],
      },
      explored: { [mine]: ['artisanquarter'] },
      suggestions,
      history: corrections.map((c) => ({ ...c, kind: 'correction', warband: 'Clan Skrittle' })),
    };
    return route.fulfill({ json: { ...v, map } });
  });
  return sent;
}

test('the districts: the warband’s file follows the campaign’s map; a player suggests a correction, and the timeline shows them', async ({
  page,
}) => {
  await useTheme(page, 'codex');
  const { srv, c, mine } = await enteredCampaign(page);
  await page.goto(`campaign/${c.id}`);
  await expect(page.getByRole('list', { name: 'Districts held' })).toContainText('Artisan QuarterClan Skrittlecontrol');
  await shot(page, 'codex-campaign-map');

  const sent = await withMap(page, srv, c.id, mine);
  await page.goto(`warbands/${mine}`);
  await page.getByRole('link', { name: 'Districts' }).click();
  const artisan = page.getByRole('group', { name: 'Artisan Quarter' });
  await expect(artisan).toContainText('Foothold Won in battle 1.');
  await expect(artisan.getByRole('button', { name: 'Control', exact: true })).toHaveCount(0);
  await expect(page.getByText('Also a foothold here: Clan Skrittle').first()).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'codex-warband-districts');

  await page.getByRole('button', { name: 'Suggest a correction: The Gaol' }).click();
  const sheet = page.getByRole('dialog', { name: 'Suggest a correction' });
  await sheet.getByRole('textbox', { name: 'Why?' }).fill('We held it before the app.');
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'codex-suggest-correction');
  await sheet.getByRole('button', { name: 'Send to the leaders' }).click();
  await expect(page.getByText('Sent to the leaders.')).toBeVisible();
  await expect(page.getByText('“We held it before the app.” – Kai')).toBeVisible();
  expect(sent).toMatchObject([{ district: 'gaol', warbandId: mine, foothold: true }]);
  await shot(page, 'codex-suggested-corrections');

  await page.goto(`campaign/${c.id}/timeline`);
  await expect(page.getByText('Clan Skrittle: a foothold at Artisan Quarter – carried over')).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'codex-timeline-map-corrected');
});

/* Pictures (phase 4a3, part 2): a real picture, made smaller by the browser. */

/** A 960×540 PNG – a dusk sky over a dark street, as a TTS screenshot might be. */
function screenshotPng(): Buffer {
  const w = 960,
    h = 540;
  const rows = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    rows[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3;
      const ground = y > h * 0.62 + Math.sin(x / 37) * 18;
      rows[o] = ground ? 30 : 90 + Math.round((y / h) * 120);
      rows[o + 1] = ground ? 26 : 60 + Math.round((x / w) * 40);
      rows[o + 2] = ground ? 34 : 110 - Math.round((y / h) * 60);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('a picture at the game night and among the notes: made smaller here, shown from the server', async ({ page }) => {
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: [others[0]!, { ...others[1]!, pending: false }] });
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
  await page.goto(`campaign/${c.id}/battles/${b.id}`);
  await page.getByRole('button', { name: 'Next turn' }).click();
  await page.getByRole('button', { name: '+ Picture' }).click();
  const sheet = page.getByRole('dialog', { name: 'A picture · turn 2' });
  await sheet
    .getByLabel('Screenshot or photo')
    .setInputFiles({ name: 'tts-turn-2.png', mimeType: 'image/png', buffer: screenshotPng() });
  await expect(sheet.getByText(/960 × 540 · \d+ KB · only the pixels leave this phone/)).toBeVisible();
  await sheet.getByLabel('Caption (optional)').fill('Turn two: the ferry from above.');
  await tapTargets(page);
  await shot(page, 'picture-new');
  await sheet.getByRole('button', { name: 'Save the picture' }).click();
  await expect
    .poll(() => [...srv.state.pictures.values()].map((p) => [p.stored, p.mime, p.width, p.turn]))
    .toEqual([[true, 'image/webp', 960, 2]]);
  const pic = [...srv.state.pictures.values()][0]!;
  // what arrived is a WebP made here, not the file picked
  expect(Buffer.from(pic.data!).subarray(8, 12).toString('latin1')).toBe('WEBP');
  const img = page
    .getByRole('list', { name: 'Protocol' })
    .getByRole('img', { name: 'Turn two: the ferry from above.' });
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(960);
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'game-night-picture');
  await page.goto(`campaign/${c.id}/notes`);
  await expect(
    page
      .getByRole('region', { name: 'Battle 1 · Hel Fenn ferry' })
      .getByRole('img', { name: 'Turn two: the ferry from above.' }),
  ).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'notes-picture');
});

/* The timeline (phase 4a3, part 2). */
for (const theme of ['ashes', 'codex'] as const) {
  test(`the timeline: the story in its order, a block moved, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [
        { ...others[0]!, role: 'leader' },
        { ...others[1]!, pending: false },
      ],
    });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    b.participants[0]!.outcome = 'victory';
    b.participants[1]!.outcome = 'defeat';
    srv.entryElsewhere(b.id, {
      id: '11111111-1111-4111-8111-111111111111',
      turn: 3,
      kind: 'event',
      payload: { text: 'The ferry burns and drifts towards the Stir.' },
      author: 'Anna',
    });
    srv.state.notes.set('0000000a-0000-4000-8000-000000000000', {
      id: '0000000a-0000-4000-8000-000000000000',
      campaignId: c.id,
      battleId: b.id,
      turn: 2,
      authorId: 'u1',
      author: 'Kai',
      kind: 'quote',
      text: 'Bolt the doors. Whatever knocks tonight is not a customer.',
      visibility: 'public',
      mentions: [],
      createdAt: '2026-10-04T12:00:30.000Z',
      updatedAt: '2026-10-04T12:00:30.000Z',
      seq: ++srv.state.seq,
    });
    srv.noteFrom(c.id, {
      author: 'Anna',
      text: 'Brother Anselm sets the mill wheel on fire to smoke the rats out of the cellar.',
      battleId: b.id,
      turn: 4,
      kind: 'scene',
    });
    b.status = 'closed';
    b.closedAt = '2026-10-04T13:00:00.000Z';
    await page.goto(`campaign/${c.id}/timeline`);
    const course = page.getByRole('listitem', { name: 'Battle 1 · Hel Fenn ferry · course' });
    await expect(course).toContainText('Bolt the doors');
    await page.getByRole('button', { name: /^Move up: Bolt the doors/ }).click();
    await expect.poll(() => [...srv.state.positions.values()].map((p) => p.segment)).toEqual([`b${b.id}:before`]);
    await expect(page.getByRole('listitem', { name: 'Battle 1 · Hel Fenn ferry · before' })).toContainText(
      'Bolt the doors',
    );
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-timeline`);
  });
}

/* Taking over a running campaign (phase 4a5): its battles before the app. */
test('the history: a leader records a battle before the app; the warband that fought it takes the campaign’s stage', async ({
  page,
}) => {
  const { c, mine } = await enteredCampaign(page, { totp: true });
  await page.goto(`campaign/${c.id}/manage`);
  await page.getByRole('button', { name: '+ A battle before the app' }).click();
  const sheet = page.getByRole('dialog', { name: 'New battle before the app' });
  await sheet.getByLabel('Title (optional)').fill('Das Urteil im Nebel');
  await sheet.getByRole('combobox', { name: 'District' }).selectOption('quayside');
  await sheet.getByLabel('Played on (optional)').fill('2026-06-12');
  await sheet.getByRole('combobox', { name: /The Silver Caravan/ }).selectOption('routed');
  await sheet.getByRole('combobox', { name: /Clan Skrittle/ }).selectOption('victory');
  await sheet.getByRole('combobox', { name: /The Grey Penitents/ }).selectOption('-');
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'campaign-history-new');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Battle 1 · Das Urteil im Nebel is in the history.')).toBeVisible();
  await expect(page.getByText('After battle 1', { exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Battles before the app' })).toContainText(
    '12 June 2026 · Clan Skrittle · The Silver Caravan',
  );
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'campaign-history');

  await page.goto(`campaign/${c.id}`);
  await expect(page.getByRole('list', { name: 'Battles' }).getByRole('link').first()).toContainText('before the app');
  await expect(page.getByRole('heading', { name: 'Open for you' })).toHaveCount(0);
  await page.getByRole('list', { name: 'Battles' }).getByRole('link').first().click();
  await expect(page.getByText('Played before the app, on 12 June 2026', { exact: false })).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'battle-before-the-app');

  await page.goto(`warbands/${mine}`);
  const flag = page.getByRole('status').filter({ hasText: 'fought before the app' });
  await expect(flag).toContainText('its own stage is Setup');
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'warband-campaign-stage');
  await flag.getByRole('button', { name: 'Take the campaign’s stage' }).click();
  await expect(page.getByText('Stage: After battle 1, as the campaign.')).toBeVisible();
  await expect(page.getByText(/· After battle 1/).first()).toBeVisible();

  await page.goto(`campaign/${c.id}/timeline`);
  const past = page.getByRole('listitem', { name: 'Battle 1 · Das Urteil im Nebel · before the app' });
  await expect(past).toContainText('Clan Skrittle: Victory');
  await expect(page.getByRole('listitem', { name: 'Interlude 1' })).toContainText(
    'Entered after battle 1 · The Silver Caravan',
  );
  await noSideScroll(page);
  await shot(page, 'timeline-history');
});

/* The chronicle's published chapters in the timeline (phase 4a5, part 2). */
const chapterFile = (name: string, front: string, body: string) => ({
  name,
  mimeType: 'text/markdown',
  buffer: Buffer.from(`---\n${front}\n---\n\n${body}\n`),
});
const PROSE_DE =
  '### Am Kai\n\nQuayside war einst das schlagende Herz des Handels von Mordheim gewesen – jene lange Reihe von Kais und Lagerhäusern am Ufer des Stir. Nun lagen die Anlegestege gebrochen im Wasser, und über allem stand noch ein Ladekran aus schwarzem Eichenholz.\n\n**Ottilie**, Robbas Lehrling und alles andere als eine geübte Klinge, rang den Great Crest **Wonton** zu Boden, ehe sie selbst überwältigt wurde.\n\n---\n\nDie Kinder des Sotek zogen sich zurück in den Nebel, aus dem sie gekommen waren.';
const PROSE_EN =
  '### At the Quay\n\nQuayside had once been the beating heart of Mordheim’s trade – the long row of quays and warehouses along the Stir. Now the landing stages lay broken in the water, and above it all still stood a crane of black oak.\n\n**Ottilie**, Robba’s apprentice and anything but a practised blade, wrestled the Great Crest **Wonton** to the ground before she was overwhelmed herself.';

for (const theme of ['ashes', 'codex'] as const) {
  test(`the chronicle's chapters: a leader imports them, everyone reads them, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const { srv, c } = await enteredCampaign(page, { totp: true });
    const [gp, sk] = c.enrolments.map((e) => e.warbandId) as [string, string];
    srv.pastBattle(c.id, {
      round: 1,
      title: 'Das Urteil im Nebel',
      district: 'quayside',
      outcomes: { [gp]: 'routed', [sk]: 'victory' },
    });
    await page.goto(`campaign/${c.id}/timeline`);
    await page.getByRole('button', { name: 'Import chapters…' }).click();
    const sheet = page.getByRole('dialog', { name: 'Import chapters' });
    await sheet
      .getByLabel('Chapter files')
      .setInputFiles([
        chapterFile(
          '2026-06-01-auf-fluegeln-aus-feuer.md',
          'ref: "prolog"\nkind: "prologue"\ntitle: "Auf Flügeln aus Feuer"\nchapter: "Prolog"\ndate: 2026-06-01',
          'Der Komet fiel, und die Stadt brannte. Drei Warbands machten sich auf den Weg.',
        ),
        chapterFile(
          '2026-06-14-das-urteil-im-nebel.md',
          'ref: "battle-1"\ntitle: "Das Urteil im Nebel"\nchapter: "Erste Schlacht"\nic_date: "Frühes Jahr 2000 IC"\nplace: "Quayside, Mordheim"\nvictor: >-\n  Das Feld blieb den Reavers – die Karawane wich\n  mit ihren Waren in den Nebel.\ndate: 2026-06-14',
          PROSE_DE,
        ),
        chapterFile(
          '2026-06-14-the-verdict-in-the-fog.md',
          'ref: "battle-1"\ntitle: "The Verdict in the Fog"\nchapter: "First Battle"\nic_date: "Early 2000 IC"\nplace: "Quayside, Mordheim"\ndate: 2026-06-14',
          PROSE_EN,
        ),
        chapterFile(
          '2026-06-21-der-nebel-hebt-sich.md',
          'ref: "interlude-1"\nkind: "interlude"\ntitle: "Der Nebel hebt sich"\nchapter: "Zwischenspiel"\ndate: 2026-06-21',
          'Die Tage danach waren still, und der Regen hielt an.',
        ),
      ]);
    await expect(sheet.getByRole('list', { name: 'Chapters to import' }).getByRole('listitem')).toHaveCount(3);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-chapters-import`);
    await sheet.getByRole('button', { name: 'Import 3 chapters' }).click();
    await expect(page.getByText('3 chapters imported.')).toBeVisible();
    const past = page.getByRole('listitem', { name: 'Battle 1 · Das Urteil im Nebel · before the app' });
    await expect(past).toContainText('Chapter · Erste Schlacht · Frühes Jahr 2000 IC · Quayside, Mordheim');
    await expect(page.getByRole('listitem', { name: 'Before the campaign' })).toContainText('Auf Flügeln aus Feuer');
    await expect(page.getByRole('listitem', { name: 'Interlude 1' })).toContainText('Der Nebel hebt sich');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-timeline-chapters`);
    await page.getByRole('button', { name: 'Read Das Urteil im Nebel in Deutsch' }).click();
    const reader = page.getByRole('dialog', { name: 'Das Urteil im Nebel' });
    await expect(reader.getByRole('heading', { name: 'Am Kai' })).toBeVisible();
    await expect(
      reader.getByText('Das Feld blieb den Reavers – die Karawane wich mit ihren Waren in den Nebel.'),
    ).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-chapter-read`);
    await reader.getByRole('button', { name: 'English' }).click();
    await expect(
      page.getByRole('dialog', { name: 'The Verdict in the Fog' }).getByRole('heading', { name: 'At the Quay' }),
    ).toBeVisible();
  });
}

/* Chapters as drafts (phase 4b5b): a leader brings a chapter in, is warned of hidden words, publishes it. */
const DRAFT_DE =
  'Gerhard Voss wartete am Steg, die Münze mit dem Aal in der Hand.\n\nDie Aalmünze glänzte nass. Der Nebel stieg über der Stir, und niemand sprach ein Wort.';

for (const theme of ['ashes', 'codex'] as const) {
  test(`chapter drafts: a leader brings one in, is warned of hidden words and publishes it, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
    const b = srv.addBattle(c.id, { title: 'City Hall' });
    b.status = 'closed';
    b.closedAt = '2026-10-04T13:00:00.000Z';
    srv.backgroundFrom(c.id, {
      kind: 'figure',
      title: 'The ferryman',
      truth: 'Gerhard Voss ferries the Countess across the Stir. He kills witnesses.',
      playersKnow: 'A ferryman takes coin.',
      status: 'active',
      reveal: 'hidden',
    });
    srv.backgroundFrom(c.id, {
      kind: 'thread',
      title: 'Aalmünze',
      truth: 'Die Gräfin bezahlt die Fährleute mit einer Aalmünze.',
      playersKnow: 'Eine Münze mit einem Aal.',
      status: 'active',
      reveal: 'hint',
      hintLimits: 'a coin, an eel, wet money',
    });
    await page.goto(`campaign/${c.id}/chronicle`);
    await expect(page.getByRole('heading', { name: /Drafts/ })).toBeVisible();
    await expect(page.getByText('No draft yet.')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-drafts-empty`);

    // bring one in from a file: the front matter fills the form, the check runs as it is read
    await page.getByRole('button', { name: 'Bring in a chapter' }).click();
    const form = page.getByRole('dialog', { name: 'Bring in a chapter' });
    await form
      .getByLabel('From a file (optional)')
      .setInputFiles(
        chapterFile(
          '2026-10-12-das-rathaus.md',
          'ref: "battle-1"\ntitle: "Das Rathaus"\nchapter: "Erste Schlacht"\nlang: "de"',
          DRAFT_DE,
        ),
      );
    await expect(form.getByLabel('Title')).toHaveValue('Das Rathaus');
    await expect(form.getByRole('list', { name: 'Words of the hidden background' })).toContainText('Gerhard');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-drafts-form`);
    await form.getByRole('button', { name: 'Save the draft' }).click();
    const list = page.getByRole('list', { name: 'Drafts' });
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('list', { name: 'Chapters' }).getByRole('listitem')).toHaveCount(0);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-drafts-list`);

    // review: the words found, what a hint may say; publishing needs the leader's knowing yes
    await page.getByRole('button', { name: 'Review Das Rathaus' }).click();
    const review = page.getByRole('dialog', { name: 'Das Rathaus' });
    await expect(review.getByRole('list', { name: 'Words of the hidden background' })).toContainText(
      'Allowed: a coin, an eel, wet money',
    );
    const publish = review.getByRole('button', { name: 'Publish anyway' });
    await expect(publish).toBeDisabled();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-drafts-review`);
    await review.getByLabel('I have read the places above and publish anyway').check();
    await expect(publish).toBeEnabled();
    await publish.click();
    await expect(
      page.getByText('“Das Rathaus” is published in Deutsch. Everyone in the campaign can read it now.'),
    ).toBeVisible();
    await expect(page.getByRole('list', { name: 'Chapters' }).getByRole('listitem')).toHaveCount(1);
    await expect(list.getByRole('listitem')).toHaveCount(0);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-drafts-published`);
  });
}

/* The backstory: a leader brings in the group's old chronicle, is warned of hidden words, and everyone reads it as sections. */
const BACKSTORY = [
  '# The Hel Fenn chronicle',
  '',
  'The Silver Caravan left Nuln in the spring, and the road was long.',
  '',
  '## Battle 1 – the ferry',
  'Rain over the Stir. Gerhard Voss waited at the jetty with a coin in his hand.',
  '',
  '## Battle 2 – the quay',
  'A building collapsed on the quay; nobody was found.',
  '',
].join('\n');

for (const theme of ['ashes', 'codex'] as const) {
  test(`the backstory: a leader brings it in from a file, is warned of hidden words, and it is read as sections, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
    srv.backgroundFrom(c.id, {
      kind: 'figure',
      title: 'The ferryman',
      truth: 'Gerhard Voss ferries the Countess across the Stir. He kills witnesses.',
      playersKnow: 'A ferryman takes coin.',
      status: 'active',
      reveal: 'hidden',
    });
    await page.goto(`campaign/${c.id}/chronicle`);
    await expect(page.getByRole('heading', { name: 'Backstory' })).toBeVisible();
    await expect(page.getByText('No backstory yet.')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-backstory-empty`);

    await page.getByRole('button', { name: 'Bring in the backstory…' }).click();
    const form = page.getByRole('dialog', { name: 'Bring in the backstory' });
    await form
      .getByLabel('From a file (optional)')
      .setInputFiles({ name: 'chronicle.md', mimeType: 'text/markdown', buffer: Buffer.from(BACKSTORY) });
    await expect(form.getByRole('list', { name: 'Sections found' }).getByRole('listitem')).toHaveCount(3);
    await expect(form.getByRole('list', { name: 'Words of the hidden background' })).toContainText('Gerhard');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-backstory-form`);
    await form.getByRole('button', { name: 'Save the backstory' }).click();
    await expect(form.getByText(/tick that you want everyone to read this/)).toBeVisible();
    await form.getByRole('checkbox', { name: /everyone in the campaign may read this/ }).check();
    await form.getByRole('button', { name: 'Save the backstory' }).click();
    await expect(page.getByText('Backstory saved: 3 sections. Everyone in the campaign can read it.')).toBeVisible();
    const list = page.getByRole('list', { name: 'Backstory sections' });
    await expect(list.getByRole('listitem')).toHaveCount(3);
    await list.getByText('Battle 1 – the ferry').click();
    await expect(list.getByText(/Rain over the Stir/)).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-backstory-read`);
  });
}

/* Plans and opponents (leaders only): the red thread of the next battle, and a group of opponents copied from the game, changed, carded for TTS. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`plans and opponents: a leader plans the next battle and builds a group of opponents, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
    await page.goto(`campaign/${c.id}/background`);
    await page.getByRole('button', { name: 'Plans' }).click();
    await page.getByRole('button', { name: 'Plan a battle' }).click();
    const plan = page.getByRole('dialog', { name: 'Plan a battle' });
    await plan
      .getByLabel('The red thread')
      .fill('The ferrymen turn on the Caravan halfway across. The Countess stays unseen – only her coin is found.');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-plan-form`);
    await plan.getByRole('button', { name: 'Save the plan' }).click();
    await expect(page.getByRole('list', { name: 'Plans' }).getByRole('listitem')).toHaveCount(1);
    await noSideScroll(page);
    await shot(page, `${theme}-plans`);

    await page.getByRole('button', { name: 'Opponents' }).click();
    await page.getByRole('button', { name: 'New group' }).click();
    const form = page.getByRole('dialog', { name: 'New group of opponents' });
    await form.getByLabel('Group name').fill('The ferrymen');
    await form.getByRole('button', { name: 'Copy a model from the game…' }).click();
    const picker = form.getByRole('group', { name: 'Copy a model' });
    await picker.getByLabel('Search every model').fill('ogre');
    await expect(picker.getByRole('list', { name: 'Models found' }).getByRole('listitem').first()).toBeVisible();
    await picker.getByRole('list', { name: 'Models found' }).scrollIntoViewIfNeeded();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-opponents-picker`);
    await picker.getByRole('button', { name: /^Add Ogre Bodyguard \(/ }).click();
    await picker.getByRole('button', { name: 'Done adding' }).click();
    await form.getByLabel('Name', { exact: true }).fill('Big Grul');
    await form.getByRole('button', { name: 'Add a skill' }).click();
    const adder = form.getByRole('group', { name: 'Add a skill' });
    await adder.getByLabel('Find a skill').fill('step aside');
    await adder.getByRole('button', { name: 'Add the skill Step Aside' }).click();
    await adder.getByRole('button', { name: 'Done' }).click();
    await form.getByRole('group', { name: 'Characteristics' }).scrollIntoViewIfNeeded();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-opponents-profile`);
    await form.getByRole('button', { name: 'Save the group' }).click();
    const groups = page.getByRole('list', { name: 'Opponent groups' });
    await expect(groups.getByText('Big Grul')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-opponents`);
    await page.getByRole('button', { name: 'Tabletop Simulator cards of The ferrymen' }).click();
    const tts = page.getByRole('dialog', { name: 'The ferrymen · Tabletop Simulator' });
    await expect(tts.getByLabel('Description')).toHaveValue(/Step Aside: /);
    await noSideScroll(page);
    await shot(page, `${theme}-opponents-tts`);
  });

  test(`opponents at the game night: a leader sets one against the warbands while the battle runs, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    srv.opponentGroupFrom(c.id, {
      name: 'The ferrymen',
      profiles: [
        {
          id: 'p1',
          name: 'Old Marek',
          type: 'Hero',
          count: 1,
          profile: { M: '4', WS: '4', BS: '3', S: '3', T: '3', W: '2', I: '4', A: '2', Ld: '8' },
          sv: '5+',
          skills: [],
          equipment: '',
          rules: '',
          note: '',
          from: null,
        },
      ],
    });
    await page.goto(`campaign/${c.id}/battles/${b.id}`);
    await expect(page.getByRole('heading', { name: 'Opponents ⚑' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Opponent groups' }).getByText('Old Marek')).toBeVisible();
    await page.getByRole('button', { name: 'New group' }).click();
    const form = page.getByRole('dialog', { name: 'New group of opponents' });
    await form.getByLabel('Group name').fill('Latecomers');
    await form.getByRole('button', { name: 'Write your own' }).click();
    await form.getByLabel('Name', { exact: true }).fill('Stray ogre');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-opponents-battle-form`);
    await form.getByRole('button', { name: 'Save the group' }).click();
    const groups = page.getByRole('list', { name: 'Opponent groups' });
    await expect(groups.getByText('Stray ogre')).toBeVisible();
    await expect(page.getByRole('button', { name: '+ Casualty' })).toBeVisible();
    await page.getByRole('heading', { name: 'Opponents ⚑' }).scrollIntoViewIfNeeded();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-opponents-battle`);
  });
}

/* The AI pack and the style guide (phase 4b4a): a leader's prompt for whoever writes the next chapter, and the style it carries. */
function packScene(srv: Awaited<ReturnType<typeof playServer>>) {
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: [others[0]!, { ...others[1]!, pending: false }] });
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
  b.participants[0]!.outcome = 'victory';
  b.participants[1]!.outcome = 'defeat';
  srv.entryElsewhere(b.id, {
    id: '11111111-1111-4111-8111-111111111111',
    turn: 3,
    kind: 'event',
    payload: { text: 'The ferry burns.' },
    author: 'Anna',
  });
  srv.noteFrom(c.id, { author: 'Kai', text: 'Bolt the doors.', battleId: b.id, turn: 2, kind: 'quote' });
  srv.noteFrom(c.id, {
    author: 'Kai',
    text: 'LEADER-ONLY plan: the ferryman turns on them.',
    battleId: b.id,
    turn: 5,
    kind: 'general',
    visibility: 'leader',
  });
  b.status = 'closed';
  b.closedAt = '2026-10-04T13:00:00.000Z';
  const e = c.enrolments[0]!;
  e.tags = [
    ...(e.tags ?? []),
    {
      id: 'tag-anna-1',
      kind: 'after_battle',
      rev: 1,
      round: b.round,
      battleId: b.id,
      totals: { rating: 1, spent: 0, models: 3, heroes: 1, gold: 0, fallen: 0 },
      createdBy: 'Anna',
      createdAt: '2026-10-04T14:00:00.000Z',
      changes: [
        {
          kind: 'died',
          uid: 77,
          name: 'Hans',
          changeKey: '1:died:hans',
          payload: { hero: true },
          eventRef: null,
          unexplained: true,
        },
      ],
    },
  ];
  srv.backgroundFrom(c.id, {
    kind: 'figure',
    title: 'The Pale Man',
    truth: 'He is the ferryman’s brother.',
    status: 'active',
    reveal: 'hidden',
  });
  srv.backgroundFrom(c.id, {
    kind: 'thread',
    title: 'The eel coin',
    truth: 'The Countess pays the ferrymen.',
    status: 'active',
    reveal: 'hint',
    hintLimits: 'a coin, an eel, wet money',
  });
  srv.styleFrom(c.id, 'German, past tense, close third person.\nNo dice, no game terms.');
  return c;
}

for (const theme of ['ashes', 'codex'] as const) {
  test(`the AI pack: a leader chooses the parts and the language and copies the prompt, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = packScene(srv);
    await page.goto(`campaign/${c.id}/timeline`);
    const open = page.getByRole('button', { name: 'AI pack…' });
    await expect(page.getByText('AI pack: one prompt with the material of a battle')).toBeVisible();
    await shot(page, `${theme}-timeline-leader`);
    await expect(open).toBeEnabled();
    await open.click();
    const sheet = page.getByRole('dialog', { name: 'AI pack' });
    const prompt = sheet.getByLabel('The prompt, as it will be copied');
    await expect(prompt).toHaveValue(/Bolt the doors\./);
    await expect(prompt).toHaveValue(/Rule: HIDDEN/);
    await expect(prompt).not.toHaveValue(/LEADER-ONLY/);
    await expect(sheet.getByText('1 leaders’ note stays out')).toBeVisible();
    await expect(prompt).toHaveValue(/## The warbands\n\n### .+\n\n.+\n\n\| Warrior \| What he is \|/);
    await expect(sheet.getByRole('list', { name: 'Gaps in the material' })).toContainText(
      'Clan Skrittle has not been marked after this battle',
    );
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-ai-pack`);
    await sheet.getByRole('radio', { name: 'English' }).check();
    await expect(prompt).toHaveValue(/Write the chapter in English\./);
    await sheet.getByRole('checkbox', { name: /^Style/ }).uncheck();
    await expect(prompt).not.toHaveValue(/close third person/);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-ai-pack-english`);
    await sheet.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(sheet).toBeHidden();
  });

  test(`the style guide: a leader writes it under Manage, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
    await page.goto(`campaign/${c.id}/manage`);
    await expect(page.getByRole('heading', { name: 'Style guide ⚑' })).toBeVisible();
    const box = page.getByLabel('Instructions for the writer');
    await expect(box).toBeEnabled();
    await box.fill('German, past tense, close third person.\nNo dice, no game terms.');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-style-guide`);
    await page.getByRole('button', { name: 'Save the style' }).click();
    await expect(page.getByText('Style guide saved.')).toBeVisible();
    await expect.poll(() => srv.state.styles.get(c.id)?.text, { timeout: 8000 }).toMatch(/close third person/);
  });

  test(`the canon export: a leader downloads the names for the linter under Manage, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [
        {
          ...others[0]!,
          data: {
            ...SAVE,
            name: 'The Grey Penitents',
            canon: { name_de: 'Die Grauen Büßer', name_en: 'The Grey Penitents' },
          },
        },
        { ...others[1]!, pending: false },
      ],
    });
    const ferry = srv.factionFrom(c.id, {
      nameEn: 'The Ferrymen',
      nameDe: 'Die Fährleute',
      publicStatus: 'hold the crossing',
    });
    srv.npcFrom(c.id, { nameEn: 'Old Marek', nameDe: 'Alter Marek', factionId: ferry.id, publicStatus: 'alive' });
    await page.goto(`campaign/${c.id}/manage`);
    await expect(page.getByRole('heading', { name: 'Canon for the linter' })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download the canon (.txt)' }).click(),
    ]);
    expect(file.suggestedFilename()).toBe('the-hel-fenn-campaign-canon.txt');
    await expect(page.getByText(/^Saved \d+ names?: /)).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-canon-export`);
  });
}

/* The Chronicle tab (phase 4b5a): the whole story as written, read chapter by chapter in either language, downloaded as one file. */
for (const theme of ['ashes', 'codex'] as const) {
  test(`the Chronicle tab: a player reads the story and downloads it, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player', others });
    const b = srv.addBattle(c.id, { title: 'City Hall' });
    b.status = 'closed';
    b.closedAt = '2026-10-04T13:00:00.000Z';
    const lang = (
      label: string,
      title: string,
      text: string,
      o: { icDate?: string; place?: string; victor?: string } = {},
    ) => ({ label, title, icDate: '', place: '', victor: '', ...o, text });
    const put = (
      id: string,
      refKey: string,
      kind: string,
      day: string,
      de: ReturnType<typeof lang> | null,
      en: ReturnType<typeof lang> | null,
      segment: string,
    ) => {
      srv.state.chapters.set(id, {
        id,
        campaignId: c.id,
        refKey,
        kind,
        publishedOn: day,
        createdAt: '2026-10-09T10:00:00.000Z',
        updatedAt: '2026-10-09T10:00:00.000Z',
        de,
        en,
      });
      srv.state.positions.set(`chapter:${id}`, {
        campaignId: c.id,
        itemType: 'chapter',
        itemId: id,
        segment,
        pos: '05',
        movedBy: 'u2',
        movedAt: '2026-10-09T10:00:00.000Z',
      });
    };
    put(
      '0000000c-0000-4000-8000-000000000001',
      'prolog',
      'prologue',
      '2026-06-01',
      lang(
        'Prolog',
        'Der Weg nach Mordheim',
        'Der Regen hatte die Straße nach Mordheim in einen Bach aus Lehm verwandelt, als **Ulrich der Graue** seine Leute zum letzten Mal zählte.\n\nSieben. Mehr waren es nicht.',
      ),
      lang('Prologue', 'The road to Mordheim', 'The rain had turned the road to mud.'),
      'pre',
    );
    put(
      '0000000c-0000-4000-8000-000000000002',
      'battle-1',
      'battle',
      '2026-06-08',
      lang('Kapitel 1', 'Das Rathaus', 'Das Rathaus stand noch, wenn man es so nennen wollte.', {
        icDate: '3. Nachgeheim',
        place: 'Mordheim',
        victor: 'Die Silberne Karavane',
      }),
      null,
      `b${b.id}:battle`,
    );
    await page.goto(`campaign/${c.id}/chronicle`);
    await expect(page.getByRole('list', { name: 'Chapters' }).getByRole('listitem')).toHaveCount(2);
    await page.getByRole('button', { name: 'Read Der Weg nach Mordheim' }).click();
    await expect(page.getByText('Sieben. Mehr waren es nicht.')).toBeVisible();
    // its paragraphs stand apart: they touched, a rule for the card took the step away (review of 25.12.2026, A6)
    const [para, last] = [
      (await boxOf(page.locator('p').filter({ hasText: /^Der Regen hatte/ })))!,
      (await boxOf(page.locator('p').filter({ hasText: /^Sieben\./ })))!,
    ];
    expect(last.y - (para.y + para.height)).toBeGreaterThanOrEqual(8);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-chronicle`);
    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.getByText('The rain had turned the road to mud.')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-chronicle-english`);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download all (.md)' }).click();
    expect((await download).suggestedFilename()).toBe('the-hel-fenn-campaign-chronicle-en.md');
    await expect(page.getByText(/Saved 2 chapters as a \.md file/)).toBeVisible();
  });
}

/* The width of a monitor (Rob, 20.10.2026): the roster used up to 1920 px, every other page stopped at 1320. Pages of cards and
   lists now take the same width; text and forms keep a measure that is good to read. */
test('on a wide monitor the pages use its width: lists and cards take it, text and forms keep a measure', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  const srv = await playServer(page);
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'leader', others });
  const width = async (path: string) => {
    await page.goto(path);
    await expect(page.locator('main > section').first()).toBeVisible();
    return Math.round((await boxOf(page.locator('main')))!.width);
  };
  const widthOfPage = async () => Math.round((await boxOf(page.locator('main > section').first()))!.width);
  // the screens with cards and lists: the whole width the roster has
  for (const path of ['./', 'warbands', `campaign/${c.id}`, `campaign/${c.id}/world`]) {
    expect(await width(path), path).toBeGreaterThanOrEqual(1900);
    expect(await widthOfPage(), `${path} page`).toBeGreaterThanOrEqual(1800);
  }
  // text and forms: a line of 1900 px is no way to read
  for (const path of [
    `campaign/${c.id}/chronicle`,
    `campaign/${c.id}/timeline`,
    `campaign/${c.id}/manage`,
    'account',
  ]) {
    await width(path);
    expect(await widthOfPage(), `${path} page`).toBeLessThanOrEqual(1120);
  }
});
