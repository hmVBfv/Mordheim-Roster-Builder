/* "Take a photo" in the built campaign app (the name keeps this spec to the
   campaign project, playwright.config.ts): with a finger the button opens the
   camera's file chooser and what comes back is made smaller and sent like a
   chosen file; with a mouse only there is no such button. */
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer } from './play.ts';

// a real picture for the browser to read, 512 × 512
const PHOTO = 'public/icon-512.png';

for (const theme of ['ashes', 'codex'] as const) {
  test(`take a photo for the notes, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player' });
    await page.goto(`campaign/${c.id}/notes`);
    await page.getByRole('button', { name: 'New picture' }).click();
    const sheet = page.getByRole('dialog', { name: 'A picture' });
    const chooser = page.waitForEvent('filechooser');
    await sheet.getByRole('button', { name: 'Take a photo' }).tap();
    const camera = await chooser;
    expect(await camera.element().getAttribute('capture')).toBe('environment');
    await camera.setFiles(PHOTO);
    await expect(sheet.getByText(/512 × 512 · \d+ KB · only the pixels leave this phone/)).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-picture-take-a-photo`);
    await sheet.getByRole('button', { name: 'Save the picture' }).click();
    await expect.poll(() => [...srv.state.pictures.values()].map((p) => [p.stored, p.width])).toEqual([[true, 512]]);
  });
}

test.describe('with a mouse only', () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false });

  test('there is no camera button', async ({ page }) => {
    const srv = await playServer(page);
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player' });
    await page.goto(`campaign/${c.id}/notes`);
    await page.getByRole('button', { name: 'New picture' }).click();
    const sheet = page.getByRole('dialog', { name: 'A picture' });
    await expect(sheet.getByLabel('Screenshot or photo')).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Take a photo' })).toHaveCount(0);
  });
});
