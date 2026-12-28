/* The two switches of the campaign map (K5) in the built campaign app: the
   leader moves them under House rules, a player reads them, the overview
   says what changed, and a new campaign chooses the reach rule. */
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('console', (m) => {
    if (m.type() !== 'error' || /net::ERR_/.test(m.text())) return;
    if (m.location().url.includes('/api/v1/') && /status of 4\d\d/.test(m.text())) return;
    errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
});
test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

const others = [{ player: 'Anna', data: { ...SAVE, name: 'The Grey Penitents' }, role: 'leader' as const }];

for (const theme of ['ashes', 'codex'] as const) {
  test(`the map’s switches: a leader moves them, the overview says so, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
    await page.goto(`campaign/${c.id}/house-rules`);
    const map = page.getByRole('region', { name: 'The map' });
    await map.getByRole('checkbox', { name: 'Reach rule switched off' }).check();
    await map.getByRole('checkbox', { name: 'District benefits switched off' }).check();
    await expect.poll(() => c.houseRules?.districtBenefits).toBe(false);
    expect(c.houseRules?.mapReach).toBe(false);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-campaign-map-switches`);

    await page.goto(`campaign/${c.id}`);
    const news = page.getByRole('region', { name: 'Changes to the map’s rules' });
    await expect(news).toContainText('Reach rule switched off');
    await expect(news).toContainText('District benefits switched off');
    await noSideScroll(page);
    await shot(page, `${theme}-campaign-map-switches-overview`);
  });

  test(`the map’s switches as a player reads them, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player', others });
    c.houseRules = { mapReach: true, districtBenefits: false };
    await page.goto(`campaign/${c.id}/house-rules`);
    const map = page.getByRole('region', { name: 'The map' });
    await expect(map).toContainText('as written');
    await expect(map).toContainText('switched off');
    await expect(map.getByRole('checkbox')).toHaveCount(0);
    await noSideScroll(page);
    await shot(page, `${theme}-campaign-map-switches-player`);
  });
}

test('the two choices about a Hero who sat a battle out, moved by a leader', async ({ page }) => {
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
  await page.goto(`campaign/${c.id}/house-rules`);
  const after = page.getByRole('region', { name: 'After a battle' });
  await after.getByRole('checkbox', { name: 'Exploration die for Heroes who sat out' }).check();
  await expect.poll(() => c.houseRules?.satOutExplores).toBe(true);
  expect(c.houseRules?.satOutNoSearch).toBe(false);
  await expect(after).toContainText('By default');
  await noSideScroll(page);
  await tapTargets(page);
  await after.scrollIntoViewIfNeeded();
  await shot(page, 'campaign-sat-out-choices');
});

test('the reach rule is chosen when a campaign starts', async ({ page }) => {
  const srv = await playServer(page, true, { totp: true });
  await page.goto('campaign');
  await page.getByRole('button', { name: 'Start a campaign' }).click();
  await page.getByLabel('Name of the campaign').fill('The Hel Fenn Campaign');
  await page.getByRole('checkbox', { name: /^Reach rule of the map/ }).uncheck();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'campaign-start-reach');
  await page.getByRole('button', { name: 'Start it' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Hel Fenn Campaign' })).toBeVisible();
  expect([...srv.state.campaigns.values()][0]!.houseRules?.mapReach).toBe(false);
});
