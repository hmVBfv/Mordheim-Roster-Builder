/* A Tainted One is asked for his Blessing of Nurgle before he joins the Carnival, on a phone (both flavours). */
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';

test('a Tainted One joins with his Blessing of Nurgle', async ({ page }) => {
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
  await useTheme(page, 'ashes');
  await page.goto('./');
  await page.getByRole('button', { name: 'Import a warband' }).first().click();
  await page
    .getByRole('textbox')
    .fill(JSON.stringify({ wb: 'carnival', name: 'The Festering Troupe', models: [], format: 2 }));
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('button', { name: '+ Recruit' }).click();
  await page.getByRole('button', { name: /^Tainted One/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Tainted One: his Blessing of Nurgle' });
  await sheet.getByRole('radio', { name: /^Mark of Nurgle/ }).check();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'ashes-recruit-blessing');
  await sheet.getByRole('button', { name: /^Recruit/ }).click();
  await expect(page.getByText(/^Recruited Tainted One with Mark of Nurgle/)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Warnings' })).not.toContainText('Blessing of Nurgle');
});
