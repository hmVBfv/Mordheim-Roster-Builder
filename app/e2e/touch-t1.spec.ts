/* "This device" under the theme, in both flavours: the switch for the gestures of a row (ui/swipe/). The gestures themselves are checked
   where a list has them (touch-*.spec.ts, with the finger of touch.ts). */
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';

for (const theme of ['ashes', 'codex'] as const) {
  test(`the switch for swipe gestures is on, and stays off once it is turned off, in ${theme}`, async ({ page }) => {
    await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
    await useTheme(page, theme);
    const quickbuild = test.info().project.name === 'quickbuild';
    // the campaign app shows "This device" while the account part loads, and again below the sign-in once that is there: a tap aimed at the
    // first place misses
    const arrived = async () => {
      if (!quickbuild) await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
    };
    await page.goto(quickbuild ? '#/settings' : 'account');
    await arrived();
    const device = page.getByRole('group', { name: 'This device' });
    const gestures = device.getByRole('checkbox', { name: 'Swipe gestures' });
    await expect(gestures).toBeChecked();
    // right under the theme
    const at = async (name: string) => (await page.getByRole('group', { name }).boundingBox())!;
    const [above, below] = [await at('Theme'), await at('This device')];
    expect(below.y - above.y - above.height).toBeGreaterThan(0);
    expect(below.y - above.y - above.height).toBeLessThan(24);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-this-device`);
    await device.getByText('Swipe gestures').tap();
    await expect(gestures).not.toBeChecked();
    await page.reload();
    await arrived();
    await expect(gestures).not.toBeChecked();
    await gestures.tap();
    await page.reload();
    await arrived();
    await expect(gestures).toBeChecked();
  });
}
