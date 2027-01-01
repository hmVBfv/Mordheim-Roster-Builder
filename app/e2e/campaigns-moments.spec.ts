/* A moment of the battle (C3): picked with a few taps at the game night, then
   read wherever the story is told – protocol, timeline, the warrior's life,
   the AI pack; and how somebody went out of action. */
import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

/** Kai's Silver Caravan against Ben's rats, turn 2. */
async function gameNight(page: Page, role: 'leader' | 'player') {
  const srv = await playServer(page, true, { totp: role === 'leader' });
  const c = srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    role,
    others: [{ player: 'Ben', data: { ...SAVE, name: 'Clan Skrittle' } }],
  });
  const mine = crypto.randomUUID();
  srv.handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), {
    warbandId: mine,
    data: { ...SAVE, name: 'The Silver Caravan' },
  });
  c.enrolments.find((e) => e.warbandId === mine)!.status = 'active';
  const skrittle = c.enrolments.find((e) => e.name === 'Clan Skrittle')!.warbandId;
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry', warbandIds: [mine, skrittle] });
  b.turn = 2;
  srv.entryElsewhere(b.id, {
    id: '11111111-1111-4111-8111-111111111111',
    turn: 1,
    kind: 'casualty',
    author: 'Anna',
    payload: {
      victim: { warbandId: skrittle, uid: 3, idx: 0, name: 'Magda', grade: 'hero' },
      attacker: { warbandId: mine, name: 'Ogre Bodyguard', grade: 'hench' },
      note: '',
    },
  });
  await page.goto(`campaign/${c.id}/battles/${b.id}`);
  return { srv, c, b, mine };
}

for (const theme of ['ashes', 'codex'] as const) {
  test(`a moment in four taps, and everywhere it is told, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const { srv, c, b, mine } = await gameNight(page, 'leader');
    await expect(page.getByRole('button', { name: 'Undo last' })).toHaveCount(0);

    // how the one of turn 1 went down
    const protocol = page.getByRole('list', { name: 'Protocol' });
    await protocol.getByRole('button', { name: 'Correct' }).click();
    const cas = page.getByRole('dialog', { name: 'Correct the casualty' });
    await cas.getByRole('button', { name: 'In close combat' }).click();
    await cas.getByRole('button', { name: 'Critical hit' }).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-casualty-how`);
    await cas.getByRole('button', { name: 'Save the correction' }).click();
    await expect(protocol).toContainText('– in close combat, critical hit.');

    // the leader's own hand: all warbands alike
    await page.getByRole('button', { name: '+ Moment' }).click();
    const sheet = page.getByRole('dialog', { name: 'A moment · turn 2' });
    const own = sheet.getByRole('group', { name: 'The Silver Caravan' });
    await own.getByRole('button', { name: 'Ulrich the Grey' }).click();
    await own.getByRole('button', { name: 'Ogre Bodyguard' }).click();
    await sheet.getByRole('button', { name: 'Heroic deed' }).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-moment-sheet`);
    await sheet.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(protocol.getByText('Heroic deed')).toBeVisible();
    await expect.poll(() => srv.state.notes.size, { timeout: 8000 }).toBe(1);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-moment-protocol`);

    b.status = 'closed';
    b.closedAt = '2026-10-04T13:00:00.000Z';
    b.seq = ++srv.state.seq;
    await page.goto(`campaign/${c.id}/timeline`);
    await expect(page.getByText('Heroic deed · turn 2 · Kai')).toBeVisible();
    await shot(page, `${theme}-moment-timeline`);
    await expect(page.getByRole('button', { name: 'AI pack…' })).toBeEnabled();
    await page.getByRole('button', { name: 'AI pack…' }).click();
    const prompt = page.getByLabel('The prompt, as it will be copied');
    await expect(prompt).toHaveValue(/- Heroic deed \(turn 2, Kai\): Ulrich the Grey, Ogre Bodyguard\n/);
    await expect(prompt).toHaveValue(/Magda.* by Ogre Bodyguard.* – in close combat, critical hit/);

    // his life, and the Hired Sword's
    await page.goto(`warbands/${mine}/story`);
    for (const [group, name] of [
      ['Heroes', 'Ulrich the Grey'],
      ['Hired Swords', 'Ogre Bodyguard'],
    ] as const) {
      await page.getByRole('group', { name: group }).getByRole('button', { name }).click();
      const life = page.getByRole('dialog', { name });
      await expect(life.getByText('Battle 1 · Heroic deed · turn 2 · Kai')).toBeVisible();
      if (group === 'Heroes') await shot(page, `${theme}-moment-life`);
      await life.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(life).toBeHidden();
    }
  });
}

test('a player’s buttons and sheet: the own warriors first, the others fold out', async ({ page }) => {
  await useTheme(page, 'ashes');
  await gameNight(page, 'player');
  await page.getByRole('button', { name: '+ Moment' }).click();
  const sheet = page.getByRole('dialog', { name: 'A moment · turn 2' });
  await expect(sheet.getByRole('button', { name: 'Ulrich the Grey' })).toHaveCount(1);
  await shot(page, 'moment-sheet-player');
  await sheet.getByRole('button', { name: 'Others…' }).click();
  await expect(sheet.getByRole('button', { name: 'Ulrich the Grey' })).toHaveCount(2);
  await noSideScroll(page);
  await tapTargets(page);
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toBeHidden();
  await shot(page, 'moment-buttons-player');
});

for (const theme of ['ashes', 'codex'] as const) {
  test(`with “Undo last” the small buttons still stand in one line, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const { srv, b, mine } = await gameNight(page, 'leader');
    srv.entryElsewhere(b.id, {
      id: '22222222-2222-4222-8222-222222222222',
      turn: 2,
      kind: 'casualty',
      author: 'Kai',
      payload: {
        victim: { warbandId: mine, uid: 2, idx: 0, name: 'Ulrich the Grey', grade: 'hero' },
        attacker: null,
        note: '',
      },
    });
    await page.reload();
    await expect(page.getByRole('button', { name: 'Undo last' })).toBeVisible();
    const tops = await page
      .getByRole('group', { name: 'More for the protocol' })
      .getByRole('button')
      .evaluateAll((all) => all.map((x) => Math.round(x.getBoundingClientRect().top)));
    expect(tops).toHaveLength(5);
    expect(new Set(tops).size).toBe(1);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-moment-buttons-leader`);
  });
}
