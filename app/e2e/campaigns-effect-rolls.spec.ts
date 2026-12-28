/* The rolls of lasting effects and drugs after a battle stay short (plan E5): five due rolls at phone size, in all three themes, one step on one
   and a half screens; the rule of each is folded away, and what is still open is counted as rolls, not as duties. */
import { addEffect, ctxOf, loadSave, type WarbandState } from '@mordheim/core';
import { loadGameData } from '@mordheim/core/node';
import { expect, test } from '@playwright/test';
import { dice } from './dice.ts';
import { boxOf, noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

const rules = loadGameData();

/** The Silver Caravan with five rolls to make: two with Nurgle's Rot (one a man of a group), two tests of their own, and a drug. */
function sick(): WarbandState {
  const models = (SAVE.models as { uid: number }[]).map((m) =>
    m.uid === 5 ? { ...m, eq: { 'Dolch (1. gratis)': 1, Alraunenwurzel: 1 } } : m,
  );
  const loaded = loadSave(rules, { ...SAVE, name: 'The Silver Caravan', models, hired: [], dp: [] });
  if (!loaded.ok) throw new Error('the fixture does not load');
  let s = loaded.state;
  const add = (key: string, uid: number, man?: number) => {
    s = addEffect(ctxOf(rules, s), { kind: 'model', uid, ...(man == null ? {} : { man }) }, { key });
  };
  add('nurgles-rot', 6, 1);
  add('temple-of-skulls', 7);
  add('nurgles-rot', 2);
  add('lycanthropy', 3);
  return s;
}

for (const theme of ['ashes', 'codex', 'parchment'] as const) {
  test(`five rolls after a battle are short to read in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign' });
    const mine = crypto.randomUUID();
    srv.handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), { warbandId: mine, data: sick() });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry', warbandIds: [mine] });
    b.participants[0]!.outcome = 'victory';
    b.status = 'closed';
    await page.goto(`campaign/${c.id}`);
    await expect(page.getByRole('region', { name: 'Open for you' })).toBeVisible();
    await page.goto(`warbands/${mine}/aftermath/${b.id}`);
    await page.getByRole('button', { name: 'Start the aftermath' }).click();

    // on to the step: everything before it is skipped
    const step = page.locator('li[aria-current="step"]');
    const title = step.getByRole('heading', { level: 3 }).first();
    await expect(title).toBeVisible();
    for (let i = 0; i < 10 && (await title.textContent()) !== 'Lasting effects'; i++)
      await page.getByRole('button', { name: /^(Done|Skip) – next step$/ }).click();
    await expect(title).toHaveText('Lasting effects');

    const settle = step.getByRole('button', { name: 'Settle it' });
    await expect(settle).toHaveCount(5);
    // by warrior in the roster's order (Heroes, then henchmen), the man of a group by his name
    const legends = await step.getByRole('group').locator('legend').allTextContents();
    expect(legends.map((t) => t.replace(/^[^:]+: /, ''))).toEqual([
      'Ulrich the Grey',
      'Magda',
      'Youngblood',
      'Fritz',
      'Marksman (group)',
    ]);
    await expect(step.locator('legend', { hasText: "Nurgle's Rot" }).first()).toBeVisible();
    // among what is still open they are rolls, not duties
    await expect(page.getByRole('list', { name: 'Still open' })).toContainText('Lasting effects: 5 rolls to make');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-aftermath-effect-rolls`);
    const box = (await boxOf(step))!;
    expect(box.height).toBeLessThanOrEqual(1400);

    // with a number in, the outcome shows before it is settled
    const first = step.getByRole('group').first();
    await dice(first, 'D6', [5]);
    await expect(first.locator('[aria-live="polite"]')).not.toBeEmpty();
    await shot(page, `${theme}-aftermath-effect-outcome`);
    await first.getByRole('button', { name: 'Settle it' }).click();
    await expect(settle).toHaveCount(4);
    await noSideScroll(page);
    await shot(page, `${theme}-aftermath-effect-settled`);
  });
}
