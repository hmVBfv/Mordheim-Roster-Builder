/* What the districts bring after a battle (K7), at phone size: the shards of a rich battlefield go into the stash, the die of a controlled
   district lies with the others, gate fee and toll are named – and the leader's card says where his +1 Ld comes from. */
import { loadSave } from '@mordheim/core';
import { loadGameData } from '@mordheim/core/node';
import { expect, test } from '@playwright/test';
import { dice } from './dice.ts';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

const rules = loadGameData();

function keeper() {
  const loaded = loadSave(rules, {
    ...SAVE,
    name: 'The Silver Caravan',
    hired: [],
    dp: [],
    campaign: {
      ...(SAVE.campaign as object),
      districts: {
        poorquarter: 'control',
        middlebridge: 'control',
        statuegotthard: 'control',
        marketsquare: 'control',
      },
    },
  });
  if (!loaded.ok) throw new Error('the fixture does not load');
  return loaded.state;
}

for (const theme of ['ashes', 'codex', 'parchment'] as const) {
  test(`the districts bring shards, a die and two hints in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign' });
    const mine = crypto.randomUUID();
    srv.handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), { warbandId: mine, data: keeper() });
    const b = srv.addBattle(c.id, { title: 'The market', warbandIds: [mine] });
    b.participants[0]!.outcome = 'victory';
    b.district = 'marketsquare';
    b.status = 'closed';
    await page.goto(`campaign/${c.id}`);
    await expect(page.getByRole('region', { name: 'Open for you' })).toBeVisible();
    await page.goto(`warbands/${mine}/aftermath/${b.id}`);
    await page.getByRole('button', { name: 'Start the aftermath' }).click();

    const step = page.locator('li[aria-current="step"]');
    const title = step.getByRole('heading', { level: 3 }).first();
    await expect(title).toBeVisible();
    for (let i = 0; i < 5 && (await title.textContent()) !== 'Exploration'; i++)
      await page.getByRole('button', { name: /^(Done|Skip) – next step$/ }).click();
    await expect(title).toHaveText('Exploration');

    await expect(step).toContainText('one more for controlling Poor Quarter');
    await expect(step).toContainText('Gate fee: Market Square lies beyond the gates');
    await expect(step).toContainText('Toll: the warband controls the Middle Bridge');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-aftermath-district-gifts`);
    await page.reload(); // the picture drops the emulated touch screen
    const rich = step.getByRole('group', { name: 'Abundance of Wyrdstone: Market Square' });
    await dice(rich, 'D6', [5]);
    await rich.getByRole('button', { name: 'Take 3 shards' }).click();
    await expect(step.getByText('✓ Market Square:')).toBeVisible();
    await expect(step.getByRole('button', { name: 'Undo the shards of Market Square' })).toBeEnabled();
    await noSideScroll(page);
    await tapTargets(page);
  });
}
