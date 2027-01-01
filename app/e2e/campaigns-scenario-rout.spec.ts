/* C5 from the first tap to the pack: the map's suggestion taken over in "New battle", the line in the battle's head, a rout noted in the
   log, the Rout test's hint, and what is still written down once the battle is closed. */
import { expect, test } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

for (const theme of ['ashes', 'codex'] as const) {
  test(`a battle at the Market Square, from the hint to the pack, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    const others = ['The Grey Penitents', 'Clan Skrittle'].map((name) => ({ player: name, data: { ...SAVE, name } }));
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others });
    // the Penitents won the Market Square: it is theirs to defend
    const first = srv.addBattle(c.id, { title: 'The first' });
    first.district = 'marketsquare';
    first.participants[0]!.outcome = 'victory';
    first.participants[1]!.outcome = 'defeat';
    Object.assign(first, { status: 'closed', closedAt: '2026-10-01T12:00:00.000Z' });
    c.round = 1;

    await page.goto(`campaign/${c.id}`);
    await page.getByRole('button', { name: 'New battle' }).click();
    const sheet = page.getByRole('dialog', { name: 'Battle 2' });
    await sheet.getByRole('combobox', { name: 'District' }).selectOption('marketsquare');
    // one's own needs a name and nothing else
    await sheet.getByLabel('Scenario (optional)').selectOption('Your own scenario…');
    await sheet.getByLabel('Name of the scenario').fill('The Long Night');
    await noSideScroll(page);
    await sheet.getByLabel('Name of the scenario').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/screens/${theme}-new-battle-own-scenario.png` });
    await sheet.getByRole('button', { name: 'Use this' }).click();
    await expect(sheet.getByLabel('Scenario (optional)')).toHaveValue('n:Surprise Attack');
    await noSideScroll(page);
    await tapTargets(page);
    await sheet.getByLabel('Attacker (optional)').scrollIntoViewIfNeeded();
    await shot(page, `${theme}-new-battle-scenario`);
    await sheet.getByRole('button', { name: 'Start the game night' }).click();

    const line = 'Scenario: Surprise Attack – Clan Skrittle attacked, The Grey Penitents defended.';
    await expect(page.getByText(line)).toBeVisible();
    const b = [...srv.state.battles.values()].find((x) => x.round === 2)!;
    const skrittle = b.participants.find((p) => p.warbandId !== first.participants[0]!.warbandId)!.warbandId;

    // men fall until the Rout test is due
    const counter = page.getByText(/^0 of \d+ out of action$/).first();
    await expect(counter).toBeVisible();
    const men = Number(/of (\d+)/.exec((await counter.textContent())!)![1]);
    for (let i = 0; i < Math.ceil(men / 4); i++)
      srv.entryElsewhere(b.id, {
        id: `${i}1111111-1111-4111-8111-111111111111`,
        turn: 2,
        kind: 'casualty',
        author: 'Anna',
        payload: {
          victim: { warbandId: skrittle, uid: 900 + i, idx: 0, name: `Rat ${i + 1}`, grade: 'hench' },
          attacker: null,
          note: '',
        },
      });
    const due = page.getByRole('link', { name: /^Rout test due at the start of your turn/ });
    await expect(due).toBeVisible({ timeout: 8000 });
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-battle-scenario-rout`);
    await due.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: `test-results/screens/${theme}-battle-rout-due.png` });

    await page.getByRole('button', { name: 'Next turn' }).click();
    await page.getByRole('combobox', { name: 'Outcome for Clan Skrittle' }).selectOption('routed');
    await expect(page.getByText('Noted in the log')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `test-results/screens/${theme}-battle-rout-noted.png` });
    await expect(due).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Protocol' })).toContainText('Clan Skrittle routed in turn 2');

    // the morning after
    await expect.poll(() => b.entries.filter((e) => e.kind === 'event').length, { timeout: 8000 }).toBe(1);
    Object.assign(b, { status: 'closed', closedAt: '2026-10-04T13:00:00.000Z', seq: ++srv.state.seq });
    await page.reload();
    await expect(page.getByRole('button', { name: '+ Casualty' })).toHaveCount(0);
    await page.getByRole('button', { name: '+ Quote' }).click();
    const quote = page.getByRole('dialog', { name: 'A quote' });
    await quote.getByLabel('Turn').selectOption('2');
    await quote.getByLabel('What was said').fill('Hold the well!');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-late-quote`);
    await quote.getByRole('button', { name: 'Save the note' }).click();
    await expect.poll(() => [...srv.state.notes.values()].map((n) => n.turn), { timeout: 8000 }).toEqual([2]);

    const card = page.getByRole('region', { name: 'Material for the chapter' });
    await expect(card.getByRole('button', { name: 'Quotes 1' })).toBeVisible();
    await expect(card.getByText(/^Profiles: \d+ of \d+ warriors have one$/)).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await card.scrollIntoViewIfNeeded();
    await shot(page, `${theme}-battle-material`);

    await expect.poll(() => page.evaluate(() => !!history.state?.mordheimSheet)).toBe(false);
    await page.goto(`campaign/${c.id}/timeline`);
    await page.getByRole('button', { name: 'AI pack…' }).click();
    const prompt = page.getByLabel('The prompt, as it will be copied');
    await expect(prompt).toHaveValue(new RegExp(`\n${line.replace(/\./g, '\\.')}\n`));
    const md = await prompt.inputValue();
    expect(md).toContain('- Clan Skrittle routed in turn 2.');
    const at = md.indexOf('> Hold the well!');
    expect(at).toBeGreaterThan(md.indexOf('### The course of the battle'));
    expect(md.indexOf('### Aftermath\n')).toBe(-1);
  });
}
