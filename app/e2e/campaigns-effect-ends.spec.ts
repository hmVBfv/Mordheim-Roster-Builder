/* An effect for the next battle only ends in the aftermath of that battle: the experience step counts the battle, the list of changes names
   what is gone and the balance of the round says so. */
import { addEffect, ctxOf, loadSave } from '@mordheim/core';
import { loadGameData } from '@mordheim/core/node';
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

const rules = loadGameData();

test('a warrior drugged for the next battle is himself again after it', async ({ page }) => {
  await useTheme(page, 'ashes');
  const loaded = loadSave(rules, { ...SAVE, name: 'The Silver Caravan' });
  if (!loaded.ok) throw new Error('the fixture does not load');
  const uid = loaded.state.models.find((m) => m.name === 'Ulrich the Grey')!.uid;
  const drugged = addEffect(
    ctxOf(rules, loaded.state),
    { kind: 'model', uid },
    { key: 'custom', name: 'Drugged', mod: { T: -1 }, lasts: 1 },
  );
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign' });
  const mine = crypto.randomUUID();
  srv.handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), { warbandId: mine, data: drugged });
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry', warbandIds: [mine] });
  b.participants[0]!.outcome = 'victory';
  b.status = 'closed';
  await page.goto(`campaign/${c.id}`);
  await expect(page.getByRole('region', { name: 'Open for you' })).toBeVisible();
  await page.goto(`warbands/${mine}/aftermath/${b.id}`);
  await page.getByRole('button', { name: 'Start the aftermath' }).click();

  const step = page.locator('li[aria-current="step"]');
  const title = step.getByRole('heading', { level: 3 }).first();
  await expect(title).toBeVisible();
  const goOn = page.getByRole('button', { name: /^(Done|Skip) – next step$/ });
  const grant = page.getByRole('button', { name: 'Grant and write onto the roster' });
  for (let i = 0; i < 5 && !(await grant.isVisible()); i++) await goOn.click();
  await expect(page.getByText('Effect gone')).toHaveCount(0);
  await grant.click();

  const gone = page.getByRole('listitem').filter({ hasText: 'Effect gone' }).last();
  await expect(gone).toContainText('Drugged (T −1)');
  await expect(gone).toContainText('Ulrich the Grey: Drugged is over.');
  await expect(gone).not.toContainText('no cause found');
  for (let i = 0; i < 12 && (await goOn.isVisible()); i++) {
    if (await page.getByText('Ulrich the Grey: Drugged is over.').isVisible()) break;
    await goOn.click();
  }
  await expect(page.getByText('Ulrich the Grey: Drugged is over.')).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'ashes-aftermath-effect-ended');
});
