/* The debrief after a battle (C4): found under "Open for you", answered with four taps at 360 px, and read again in the warrior's life
   and the AI pack. */
import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

/** Kai's Silver Caravan against Ben's rats, fought and closed. */
async function afterTheBattle(page: Page) {
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    role: 'leader',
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
  srv.entryElsewhere(b.id, {
    id: '11111111-1111-4111-8111-111111111111',
    turn: 1,
    kind: 'casualty',
    author: 'Anna',
    payload: {
      victim: { warbandId: mine, uid: 2, idx: 0, name: 'Ulrich the Grey', grade: 'hero' },
      attacker: { warbandId: skrittle, name: 'Ogre Bodyguard', grade: 'hench' },
      note: '',
    },
  });
  srv.noteFrom(c.id, {
    author: 'Ben',
    battleId: b.id,
    turn: 2,
    kind: 'scene',
    tag: 'stand',
    text: 'Held the line: Ulrich the Grey.',
    mentions: [{ warbandId: mine, uid: 2, name: 'Ulrich the Grey' }],
  });
  b.status = 'closed';
  b.closedAt = '2026-10-04T13:00:00.000Z';
  b.seq = ++srv.state.seq;
  return { srv, c, b, mine };
}

for (const theme of ['ashes', 'codex'] as const) {
  test(`the debrief in four taps, and where it is read, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const { srv, c, mine } = await afterTheBattle(page);

    await page.goto(`campaign/${c.id}`);
    const line = page.getByRole('link', { name: /Debrief · Battle 1 · Hel Fenn ferry · The Silver Caravan/ });
    await expect(line).toContainText('Four taps for the chronicle');
    await noSideScroll(page);
    await shot(page, `${theme}-debrief-open-for-you`);
    await line.click();

    const sheet = page.getByRole('dialog', { name: 'Debrief · Battle 1 · Hel Fenn ferry · The Silver Caravan' });
    const warriors = sheet.getByRole('group', { name: 'Warrior of the battle' });
    await warriors.getByRole('button', { name: 'Ulrich the Grey' }).click();
    await sheet.getByRole('button', { name: /^Turn 2 · Held the line/ }).click();
    await sheet.getByRole('button', { name: 'Vengeful' }).click();
    await sheet.getByRole('button', { name: 'Revenge on Ogre Bodyguard (Clan Skrittle)' }).click();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-debrief-sheet`);
    await sheet.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(sheet).toBeHidden();
    // taken out of the address: Back leads to the campaign, not to the sheet again
    expect(new URL(page.url()).search).toBe('');
    await expect(page.getByRole('list', { name: 'Protocol' }).getByText('Mood in camp')).toBeVisible();
    await expect.poll(() => srv.state.notes.size, { timeout: 8000 }).toBe(5);
    await expect(page.getByRole('button', { name: 'Debrief', exact: true })).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-debrief-battle`);

    await page.goBack();
    await expect(page.getByRole('heading', { name: 'The Hel Fenn Campaign' })).toBeVisible();
    await expect(line).toHaveCount(0);

    await page.goto(`campaign/${c.id}/timeline`);
    await expect(page.getByRole('button', { name: 'AI pack…' })).toBeEnabled();
    await page.getByRole('button', { name: 'AI pack…' }).click();
    const prompt = page.getByLabel('The prompt, as it will be copied');
    await expect(prompt).toHaveValue(
      /## The players’ debrief\n\n### The Silver Caravan\n\n- Warrior of the battle: Ulrich the Grey\n- The moment to remember: turn 2 – Held the line: Ulrich the Grey\n- Mood in camp: vengeful\n/,
    );

    await page.goto(`warbands/${mine}/story`);
    await page.getByRole('group', { name: 'Heroes' }).getByRole('button', { name: 'Ulrich the Grey' }).click();
    const life = page.getByRole('dialog', { name: 'Ulrich the Grey' });
    await expect(life.getByText('Battle 1 · Warrior of the battle · Kai')).toBeVisible();
    await shot(page, `${theme}-debrief-life`);
  });
}
