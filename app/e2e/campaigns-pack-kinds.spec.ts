/* The AI pack for more than a battle, and "Story material" for a player (C6): chosen, read and downloaded at 360 px. */
import { readFile } from 'node:fs/promises';
import { packJsonSchema } from '@mordheim/core';
import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

/** A campaign led by Kai with Ben's rats, one battle closed, one open thread and one note for leaders only. */
async function led(page: Page) {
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
  srv.noteFrom(c.id, { author: 'Ben', battleId: b.id, kind: 'hook', text: 'Who rang the bell?' });
  srv.noteFrom(c.id, {
    author: 'Ben',
    battleId: b.id,
    turn: 2,
    kind: 'scene',
    tag: 'stand',
    text: 'Held the line: Ulrich the Grey.',
    mentions: [{ warbandId: mine, uid: 2, name: 'Ulrich the Grey' }],
  });
  srv.noteFrom(c.id, { author: 'Ben', battleId: b.id, kind: 'hook', text: 'LEADER-ONLY plan.', visibility: 'leader' });
  b.status = 'closed';
  b.closedAt = '2026-10-04T13:00:00.000Z';
  b.seq = ++srv.state.seq;
  return { c, mine };
}

async function saved(page: Page, press: () => Promise<void>) {
  const waiting = page.waitForEvent('download');
  await press();
  const file = await waiting;
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
}

for (const theme of ['ashes', 'codex'] as const) {
  test(`the AI pack for the prologue and the campaign so far, as text and as data, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const { c } = await led(page);
    await page.goto(`campaign/${c.id}/timeline`);
    await page.getByRole('button', { name: 'AI pack…' }).click();
    const sheet = page.getByRole('dialog', { name: 'AI pack' });
    const prompt = sheet.getByLabel('The prompt, as it will be copied');

    await sheet.getByRole('radio', { name: /^The prologue/ }).check();
    await expect(prompt).toHaveValue(/kind=prologue/);
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-pack-prologue`);

    await sheet.getByRole('radio', { name: /^The campaign so far/ }).check();
    await expect(prompt).toHaveValue(/Who rang the bell\?/);
    await expect(prompt).not.toHaveValue(/LEADER-ONLY/);
    await expect(sheet.getByText(/about [\d,]+ words/)).toBeVisible();
    await sheet.getByRole('checkbox', { name: 'Clan Skrittle' }).uncheck();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-pack-campaign`);

    const md = await saved(page, () => sheet.getByRole('button', { name: 'Download .md' }).click());
    expect(md.name).toBe('the-hel-fenn-campaign-so-far-ai-pack.md');
    expect(md.text).toBe(await prompt.inputValue());
    const json = await saved(page, () => sheet.getByRole('button', { name: 'Download .json' }).click());
    expect(json.name).toBe('the-hel-fenn-campaign-so-far-ai-pack.json');
    const pack = packJsonSchema.parse(JSON.parse(json.text));
    expect(pack.kind).toBe('campaign');
    expect(pack.warbands.map((w) => [w.name, !!w.cast]).sort()).toEqual([
      ['Clan Skrittle', false],
      ['The Silver Caravan', true],
    ]);
    expect(json.text).not.toContain('LEADER-ONLY');

    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('button', { name: 'AI pack…' })).toBeVisible();
  });

  test(`story material: a player takes along the lives of the own warriors, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const { mine } = await led(page);
    await page.goto(`warbands/${mine}/story`);
    const button = page.getByRole('button', { name: 'Story material (.md)' });
    const file = await saved(page, () => button.click());
    expect(file.name).toBe('the-silver-caravan-story-material.md');
    expect(file.text).toContain('- Held the line (Battle 1, Ben): Ulrich the Grey');
    expect(file.text).not.toContain('LEADER-ONLY');
    await expect(page.getByText('Saved as a .md file.')).toBeVisible();
    await button.scrollIntoViewIfNeeded();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-story-material`);
  });
}
