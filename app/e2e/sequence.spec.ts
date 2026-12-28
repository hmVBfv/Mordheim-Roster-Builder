/* The sequence of play on a phone and on a wide screen (app/src/rules/Sequence.tsx), in both flavours. */
import { expect, test, type Page } from '@playwright/test';
import { boxOf, noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';

const quick = () => test.info().project.name === 'quickbuild';
const address = (path: string) => (quick() ? `./#${path}` : `.${path}`);

test.beforeEach(async ({ page }) => {
  // the preview has no campaign server: nobody is signed in
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
});

const row = (page: Page, id: string) => page.locator(`details[id="seq-${id}"]`);

/* on the screen, between its top and the bar at the bottom */
async function inSight(page: Page, id: string) {
  await expect(async () => {
    const box = (await boxOf(row(page, id).locator('summary')))!;
    const bar = (await boxOf(page.getByRole('navigation', { name: 'Main' })))!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
  }).toPass();
}

for (const theme of ['ashes', 'codex']) {
  test(`the sequence of play, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.goto(address('/rules'));
    await page.getByRole('link', { name: /^Sequence of play/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sequence of play' })).toBeVisible();
    await expect(page.locator('details[id^="seq-"]')).toHaveCount(33);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-sequence`);

    await page.goto(address('/rules/sequence?p=b'));
    await expect(page.locator('details[id^="seq-"]')).toHaveCount(7);
    await shot(page, `${theme}-sequence-battle`);
    for (const id of ['B0', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6']) await inSight(page, id);

    await row(page, 'B2').locator('summary').click();
    await expect(row(page, 'B2').getByText('Who:')).toBeVisible();
    await noSideScroll(page);
    await shot(page, `${theme}-sequence-b2`);
  });
}

test('a mark opens its row, and a number leads to another', async ({ page }) => {
  await page.goto(address('/rules/sequence#seq-B2'));
  await expect(row(page, 'B2')).toHaveAttribute('open', '');
  await inSight(page, 'B2');

  await page.getByRole('link', { name: 'Before', exact: true }).click();
  await row(page, 'A5').locator('summary').click();
  await row(page, 'A5').getByRole('link', { name: 'W3' }).first().click();
  await expect(row(page, 'W3')).toHaveAttribute('open', '');
  await expect(row(page, 'W3').locator('summary')).toContainText('Stays behind');
  await inSight(page, 'W3');
  await noSideScroll(page);
});

test('the three parts stand side by side on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(address('/rules/sequence'));
  const [a, b, c, w] = await Promise.all(
    ['Before the battle', 'The battle', 'After the battle', 'Who is affected'].map((name) =>
      boxOf(page.getByRole('region', { name, exact: true })),
    ),
  );
  expect(b!.y).toBe(a!.y);
  expect(c!.y).toBe(a!.y);
  expect(b!.x).toBeGreaterThan(a!.x + a!.width);
  expect(c!.x).toBeGreaterThan(b!.x + b!.width);
  expect(w!.y).toBeGreaterThan(Math.max(a!.y + a!.height, b!.y + b!.height, c!.y + c!.height) - 1);
  await noSideScroll(page);
  await shot(page, 'sequence-wide');
});
