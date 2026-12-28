/* A held hint in the campaign app: a short column head of the step "Experience" after a battle says what it stands for (the name keeps
   this spec to the campaign project, playwright.config.ts). */
import { expect, test } from '@playwright/test';
import { playServer, SAVE } from './play.ts';
import { hold } from './touch.ts';

test('holding the column head "Surv." in the experience step says "Survived"', async ({ page }) => {
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign' });
  const mine = crypto.randomUUID();
  srv.handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), {
    warbandId: mine,
    data: { ...SAVE, name: 'The Silver Caravan' },
  });
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry', warbandIds: [mine] });
  await page.goto(`campaign/${c.id}/battles/${b.id}`);
  await page.getByRole('button', { name: 'Close the battle…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close the battle' }).click();
  await page.getByRole('link', { name: 'Your aftermath' }).click();
  await page.getByRole('button', { name: 'Start the aftermath' }).click();
  await page.getByRole('button', { name: /^(Done – next step|Skip)/ }).click();

  const table = page.getByRole('table', { name: 'Experience of the battle' });
  const head = table.getByRole('columnheader', { name: 'Surv.' });
  await hold(page, head);
  await expect(page.getByRole('tooltip')).toHaveText('Survived');
});
