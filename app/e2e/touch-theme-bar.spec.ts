import { expect, test } from '@playwright/test';

/* The browser's bar has the theme's colour from the first paint, not only once
   the app has loaded. The app's own scripts are held back, so only
   theme-boot.js can have set it. */
test('a saved Codex colours the bar before the app has loaded', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mordheim-theme', 'codex'));
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.goto('./', { waitUntil: 'domcontentloaded' });

  await expect(page.locator('#root')).toBeEmpty();
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#d4c096');
});
