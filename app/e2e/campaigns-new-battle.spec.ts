/* "New battle" with the campaign's map (package K6): per district what the ticked warbands reach, the others locked unless it is the
   leaders' call, what the place brings, and picking the district on the map. The campaign is the invented one of
   src/campaign/map/testView.ts; the stand-in server gives the rest of the app. */
import { expect, test, type Page } from '@playwright/test';
import { testView } from '../src/campaign/map/testView.ts';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer } from './play.ts';

async function campaign(page: Page, path: string) {
  const srv = await playServer(page);
  const c = srv.addCampaign({ name: 'Ashes over the Stir' });
  const view = testView({ me: 'u1', role: 'leader' });
  view.campaign.id = c.id;
  await page.route(new RegExp(`/api/v1/campaigns/${c.id}$`), (route) => route.fulfill({ json: view }));
  await page.goto(`campaign/${c.id}${path}`);
}
const sheetOf = (page: Page) => page.getByRole('dialog', { name: /^Battle / });

for (const theme of ['chronicle', 'ashes', 'codex'] as const) {
  test(`a new battle on a phone, in ${theme}: the district says what the warbands reach, and the map picks it`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    await campaign(page, '');
    await page.getByRole('button', { name: 'New battle' }).click();
    const sheet = sheetOf(page);
    // two of the four fight
    await sheet.getByRole('checkbox', { name: /Von Drak/ }).uncheck();
    await sheet.getByRole('checkbox', { name: /Festering/ }).uncheck();
    const field = sheet.getByRole('combobox', { name: 'District' });
    await field.selectOption('marketsquare');
    await expect(sheet.getByRole('list', { name: 'At this district' })).toContainText('Gate fee 5 gc');
    await expect(field.locator('option[value="ravenbarracks"]')).toHaveAttribute('disabled', '');
    await noSideScroll(page);
    await tapTargets(page);
    // the picture shows the lower part of the sheet: the district, the call and what the place brings
    await sheet.getByRole('list', { name: 'At this district' }).scrollIntoViewIfNeeded();
    await shot(page, `${theme}-new-battle`);

    await sheet.getByRole('button', { name: 'Pick on the map' }).click();
    const map = sheet.getByRole('group', { name: /^Map of Mordheim/ });
    await expect(map.getByRole('button', { name: /^Raven Barracks, .*out of reach$/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-new-battle-map`);
    await map.getByRole('button', { name: /^City Hall, .*within reach$/ }).click();
    await expect(field).toHaveValue('cityhall');
  });
}

test('"New battle here…" on a district’s sheet opens the sheet at that district', async ({ page }) => {
  await useTheme(page, 'codex');
  await page.setViewportSize({ width: 1440, height: 900 });
  await campaign(page, '/map?district=templemorr');
  await page.getByRole('button', { name: 'New battle here…' }).click();
  const sheet = sheetOf(page);
  await expect(sheet.getByRole('combobox', { name: 'District' })).toHaveValue('templemorr');
  await noSideScroll(page);
  await shot(page, 'codex-new-battle-here-desktop');
});
