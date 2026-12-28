/* "This device" under the theme, in both flavours: the switch for the gestures of a row (ui/swipe/). The gestures themselves are checked
   where a list has them (touch-*.spec.ts, with the finger of touch.ts). */
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';

for (const theme of ['ashes', 'codex'] as const) {
  test(`the switch for swipe gestures is on, and stays off once it is turned off, in ${theme}`, async ({ page }) => {
    await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
    await useTheme(page, theme);
    await page.goto(test.info().project.name === 'quickbuild' ? '#/settings' : 'account');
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
    await expect(gestures).not.toBeChecked();
    await gestures.tap();
    await page.reload();
    await expect(gestures).toBeChecked();
  });
}
