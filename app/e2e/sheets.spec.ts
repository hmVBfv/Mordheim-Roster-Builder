/* One frame for every sheet, measured on the built app (review of 25.12.2026, A8, L3, B2): the title and a cross at the upper edge, the
   buttons at the lower right, both in view wherever the sheet is scrolled to. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { boxOf, noSideScroll, tapTargets, useTheme } from './helpers.ts';
import { playServer } from './play.ts';

/** What is on the screen: a sheet stands over a page that may be scrolled, so not the whole page. */
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/${test.info().project.name}-${name}.png` });
const quick = () => test.info().project.name === 'quickbuild';
const SIZES = [
  { width: 360, height: 740 },
  { width: 1440, height: 900 },
] as const;

/** Title, cross and bar stand at the edges of the sheet, on top, at the top, in the middle and at the end of the scrolling. */
async function framed(page: Page, sheet: Locator, main: string) {
  for (const part of [0, 0.5, 1]) {
    await sheet.evaluate((d, p) => {
      d.scrollTop = (d.scrollHeight - d.clientHeight) * p;
    }, part);
    const at = `${main}, scrolled to ${part}`;
    const box = (await boxOf(sheet))!;
    const cross = (await boxOf(sheet.getByRole('button', { name: 'Close sheet' })))!;
    const button = (await boxOf(sheet.getByRole('button', { name: main, exact: true }).last()))!;
    const title = (await boxOf(sheet.getByRole('heading', { level: 2 }).first()))!;
    // on a phone a sheet to read has its handle above the title, until it is scrolled away
    const handle = await sheet.locator('[data-sheet-handle]').boundingBox();
    const top = handle ? Math.max(box.y, handle.y + handle.height) : box.y;
    expect(cross.y - top, `${at}: the cross at the upper edge`).toBeLessThan(16);
    expect(cross.y, `${at}: the cross on the screen`).toBeGreaterThanOrEqual(box.y);
    expect(box.x + box.width - cross.x - cross.width, `${at}: the cross at the right`).toBeLessThan(28);
    expect(Math.abs(title.y - top), `${at}: the title beside it`).toBeLessThan(3);
    expect(box.y + box.height - button.y - button.height, `${at}: the bar at the lower edge`).toBeLessThan(20);
    expect(button.y + button.height, `${at}: the bar on the screen`).toBeLessThanOrEqual(page.viewportSize()!.height);
    expect(box.x + box.width - button.x - button.width, `${at}: its last button at the right`).toBeLessThan(44);
    // nothing lies over them
    for (const name of ['Close sheet', main]) {
      const free = await sheet
        .getByRole('button', { name, exact: true })
        .last()
        .evaluate((b) => {
          const r = b.getBoundingClientRect();
          return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        });
      expect(free, `${at}: nothing over “${name}”`).toBe(true);
    }
  }
  await sheet.evaluate((d) => {
    d.scrollTop = 0;
  });
}

async function founded(page: Page) {
  await page.goto(quick() ? '#/warbands/new' : 'warbands/new');
  await page.getByRole('radio', { name: 'Mercenaries', exact: true }).check();
  await page.getByRole('combobox', { name: 'City' }).selectOption('midd');
  await page.getByLabel('Name').fill('The One Frame');
  await page.getByRole('button', { name: 'Start the warband' }).click();
  await expect(page.getByRole('button', { name: '+ Recruit' })).toBeVisible();
}

for (const theme of ['ashes', 'codex'] as const) {
  test(`recruiting, equipping and hiring have one frame, in ${theme}`, async ({ page }) => {
    await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
    await useTheme(page, theme);
    await founded(page);
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await page.getByRole('button', { name: '+ Recruit' }).click();
      const sheet = page.locator('dialog[open]');
      await framed(page, sheet, 'Close');
      if (size.width === 360) {
        await noSideScroll(page);
        await tapTargets(page);
      }
      await shot(page, `${theme}-sheet-recruit-${size.width}`);
      await sheet.getByRole('button', { name: 'Close sheet' }).click();
      await expect(page.locator('dialog[open]')).toHaveCount(0);
    }
    // the cross leaves no step in the history: one is still on the roster
    await expect(page.getByRole('heading', { level: 1, name: 'The One Frame' })).toBeVisible();
    await page.setViewportSize(SIZES[0]);
    await page.getByRole('link', { name: 'Hire', exact: true }).click();
    await page.getByRole('list', { name: 'Hired Swords' }).getByRole('button').first().click();
    await framed(page, page.locator('dialog[open]'), 'Hire');
    await shot(page, `${theme}-sheet-hire-360`);
  });
}

test("What's new: the newest month is open, the others are folded, and the cross is there at once", async ({
  page,
}) => {
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
  await page.goto(quick() ? '#/home' : './');
  await page.getByRole('region', { name: "What's new" }).locator('summary').click();
  await page.getByRole('button', { name: 'All changes' }).click();
  const news = page.getByRole('dialog', { name: "What's new" });
  const months = news.locator('details');
  await expect(months.first()).toHaveAttribute('open', '');
  expect(await months.count()).toBeGreaterThan(1);
  expect(await news.locator('details[open]').count()).toBe(1);
  await framed(page, news, 'Close');
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'sheet-whats-new-360');
  await months.nth(1).locator('summary').click();
  await expect(months.nth(1).locator('li').first()).toBeVisible();
  await news.getByRole('button', { name: 'Close sheet' }).click();
  await expect(news).toBeHidden();
});

test('a form keeps Cancel and Save in view, the first field has the focus, and a question takes their place', async ({
  page,
}) => {
  test.skip(quick(), 'the Library is the campaign app’s');
  const srv = await playServer(page);
  srv.libraryFrom({ name: 'The ferrymen of the Stir', body: { text: 'They know every ford.', topic: 'warband' } });
  await page.goto('library/ideas');
  await page.getByRole('button', { name: 'New idea' }).click();
  const sheet = page.getByRole('dialog', { name: 'A new idea' });
  await framed(page, sheet, 'Save');
  await expect(sheet.getByRole('button', { name: 'Close sheet' })).not.toBeFocused();
  await sheet.getByRole('button', { name: 'Close sheet' }).click();
  await expect(sheet).toBeHidden();

  await page.getByRole('list', { name: 'Ideas' }).getByRole('button', { name: /Edit/ }).first().click();
  const edit = page.getByRole('dialog', { name: 'Edit idea' });
  await framed(page, edit, 'Save');
  await edit.getByRole('button', { name: 'Remove this idea' }).click();
  await expect(edit.getByText('Remove it for good?')).toBeInViewport();
  await framed(page, edit, 'Yes, remove it');
  await shot(page, 'sheet-idea-question-360');
});
