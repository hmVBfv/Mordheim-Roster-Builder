/* "Install the app" under "This device" (app/install.ts). The headless browser never offers to install, so the offer is sent by hand;
   iPhone and iPad offer nothing, there the way is said. */
import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';

const WAY = 'On iPhone and iPad: tap Share, then ‘Add to Home Screen’.';

async function settings(page: Page) {
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
  await page.goto(test.info().project.name === 'quickbuild' ? '#/settings' : 'account');
  const device = page.getByRole('group', { name: 'This device' });
  await expect(device).toBeVisible();
  return device;
}

for (const theme of ['ashes', 'codex'] as const) {
  test(`the offer of the browser becomes a button that asks once, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const device = await settings(page);
    const button = device.getByRole('button', { name: 'Install the app' });
    await expect(button).toBeHidden();
    await page.evaluate(() => {
      const prompt = () => {
        document.body.dataset.asked = 'yes';
        return Promise.resolve();
      };
      window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt }));
    });
    await expect(button).toBeVisible();
    await expect(device.getByText(WAY)).toBeHidden();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-install-the-app`);
    await button.tap();
    await expect(page.locator('body')).toHaveAttribute('data-asked', 'yes');
    await expect(button).toBeHidden();
  });
}

test.describe('on an iPhone', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  test('the way to the home screen is said', async ({ page }) => {
    const device = await settings(page);
    await expect(device.getByText(WAY)).toBeVisible();
    await expect(device.getByRole('button', { name: 'Install the app' })).toBeHidden();
    await noSideScroll(page);
    await shot(page, 'iphone-install-the-app');
  });
});
