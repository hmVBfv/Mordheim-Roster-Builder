/* The map of a campaign (package K4): the tab on a phone and on a desktop in the three themes, sliding and zooming in its own frame, the
   sheet of a district, and the small map of the overview that leads there. The campaign is the invented one of src/campaign/map/testView.ts;
   the stand-in server gives the rest of the app. */
import { expect, test, type Page } from '@playwright/test';
import { CLAW, RAVENS, testView, TROUPE } from '../src/campaign/map/testView.ts';
import { boxOf, noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer } from './play.ts';

const DESKTOP = { width: 1440, height: 900 };

/** Opens a screen of the campaign, signed in as the player of The Iron Ravens. */
async function campaign(page: Page, path: string, o: Parameters<typeof testView>[0] = {}) {
  const srv = await playServer(page);
  const c = srv.addCampaign({ name: 'Ashes over the Stir', role: o.role ?? 'player' });
  const view = testView({ me: 'u1', ...o });
  view.campaign.id = c.id;
  await page.route(new RegExp(`/api/v1/campaigns/${c.id}$`), (route) => route.fulfill({ json: view }));
  await page.goto(`campaign/${c.id}${path}`);
  return c.id;
}
const map = (page: Page) => page.getByRole('group', { name: /^Map of Mordheim/ });
const place = (page: Page, name: string) => map(page).getByRole('button', { name: new RegExp(`^${name}, `) });
const frame = (page: Page) => page.locator('[data-map-frame]');
/** Is the middle of this district in view in the frame? */
async function inFrame(page: Page, name: string) {
  const f = (await boxOf(frame(page)))!;
  const b = (await boxOf(place(page, name).locator('circle, rect').first()))!;
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2;
  return x > f.x && x < f.x + f.width && y > f.y && y < f.y + f.height;
}
const crestsLoaded = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(async () => {
        const hrefs = [...document.querySelectorAll('svg image')].map((i) => i.getAttribute('href')!);
        const ok = await Promise.all(hrefs.map((h) => fetch(h).then((r) => r.ok)));
        return hrefs.length > 0 && ok.every(Boolean);
      }),
    )
    .toBe(true);

for (const theme of ['chronicle', 'ashes', 'codex'] as const) {
  test(`the map on a phone, in ${theme}: it slides in its own frame and the district’s sheet follows below`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    await campaign(page, '/map');
    await expect(page.getByRole('region', { name: 'Market Square' })).toContainText('control · since battle 2');
    await crestsLoaded(page);
    // the last battlefield is in view, the page itself does not scroll sideways
    expect(await inFrame(page, 'Market Square')).toBe(true);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-map`);

    // a district chosen on the map; its name is legible and its place big enough for a finger
    await place(page, 'Merchants. Quarter').click();
    const sheet = page.getByRole('region', { name: "Merchants' Quarter" });
    await expect(sheet).toBeVisible();
    expect((await boxOf(sheet))!.y).toBeGreaterThan((await boxOf(frame(page)))!.y + 300);
    expect((await boxOf(place(page, 'Merchants. Quarter').locator('circle').first()))!.width).toBeGreaterThanOrEqual(
      44,
    );

    // the list says the same without the drawing, and leads to the sheet
    await page.getByText('All districts as a list').click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-map-list`);
    await page
      .getByRole('region', { name: 'The West' })
      .getByRole('button', { name: /^The Cemetery/ })
      .click();
    const title = page.getByRole('heading', { name: 'The Cemetery' });
    await expect(title).toBeFocused();
    await expect(title).toBeInViewport();
    // the map went along
    await expect.poll(() => inFrame(page, 'The Cemetery')).toBe(true);
  });

  test(`the map on a desktop, in ${theme}: the map beside the sheet, with where two could fight`, async ({ page }) => {
    await useTheme(page, theme);
    await page.setViewportSize(DESKTOP);
    await campaign(page, '/map', { role: 'leader' });
    await page.getByRole('combobox', { name: 'One warband' }).selectOption(RAVENS);
    await page.getByRole('combobox', { name: 'The other warband' }).selectOption(TROUPE);
    await expect(page.getByText(/^14 of 30 districts within reach/)).toBeVisible();
    await crestsLoaded(page);
    const m = (await boxOf(frame(page)))!,
      s = (await boxOf(page.getByRole('region', { name: 'Market Square' })))!;
    expect(s.x).toBeGreaterThan(m.x + m.width);
    expect(s.y).toBeLessThan(m.y);
    // the whole map is in view: nothing to slide
    expect(await frame(page).evaluate((f) => [f.scrollWidth - f.clientWidth, f.scrollHeight - f.clientHeight])).toEqual(
      [0, 0],
    );
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-map-desktop`);

    await page.getByRole('combobox', { name: 'Show the reach of' }).selectOption(CLAW);
    await place(page, 'Poor Quarter').click();
    await expect(page.getByRole('region', { name: 'Poor Quarter' })).toContainText('Set by hand');
    await page.getByRole('button', { name: 'Correct the holders…' }).click();
    await shot(page, `${theme}-map-desktop-reach`);
  });
}

test('beside the side navigation, just wide enough for it, the map stays legible and slides', async ({ page }) => {
  await useTheme(page, 'codex');
  await page.setViewportSize({ width: 900, height: 700 });
  await campaign(page, '/map', { districtBenefits: false });
  await expect(page.getByRole('region', { name: 'Market Square' })).toContainText('switched off for this campaign');
  expect(await inFrame(page, 'Market Square')).toBe(true);
  expect((await boxOf(map(page)))!.width).toBeGreaterThanOrEqual(799);
  await noSideScroll(page);
  await shot(page, 'codex-map-900');
});

test('the map grows with its buttons and with two fingers, around the place one looks at, and goes back', async ({
  page,
}) => {
  await campaign(page, '/map');
  await expect(place(page, 'Market Square')).toBeVisible();
  const width = async () => (await boxOf(map(page)))!.width;
  const before = await width();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(width).toBeCloseTo(before * 1.5, 0);
  expect(await inFrame(page, 'Market Square')).toBe(true);
  await page.getByRole('button', { name: 'Reset the map' }).click();
  await expect.poll(width).toBeCloseTo(before, 0);
  await expect(page.getByRole('button', { name: 'Zoom out' })).toBeDisabled();

  await frame(page).scrollIntoViewIfNeeded();
  const f = (await boxOf(frame(page)))!;
  const x = f.x + f.width / 2,
    y = f.y + 150;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  const two = (apart: number) => [
    { x: x - apart, y, id: 0 },
    { x: x + apart, y, id: 1 },
  ];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: two(30) });
  for (const d of [36, 44, 52, 60])
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: two(d) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(width).toBeGreaterThan(before * 1.7);
  // the page did not zoom along
  expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);
  await noSideScroll(page);
});

test('the overview has a small map that leads to the tab', async ({ page }) => {
  await useTheme(page, 'ashes');
  await campaign(page, '');
  const link = page.getByRole('link', { name: 'Open the map' });
  await link.scrollIntoViewIfNeeded();
  await expect(link.locator('image')).toHaveCount(4);
  await crestsLoaded(page);
  await noSideScroll(page);
  await shot(page, 'ashes-map-overview');
  await page.setViewportSize(DESKTOP);
  await shot(page, 'ashes-map-overview-desktop');
  await link.click();
  await expect(map(page)).toBeVisible();
  await expect(page).toHaveURL(/\/map$/);
});
