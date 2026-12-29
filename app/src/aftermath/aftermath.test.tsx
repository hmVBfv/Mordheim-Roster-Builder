/* After the battle as the table does it (phase 4a4): the leader closes the
   battle; each player takes it over into their warband, goes through the
   post-battle sequence and marks the warband "after battle N" – the
   changes frozen as core finds them; then a leader moves the campaign on.
   Against the stand-in server (sync/fakeSync.ts), which computes the
   changes with core as the server does. */
import { FORMAT, ctxOf, injure, postBattleSummary, stageTotals, writeSave } from '@mordheim/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSession, signedIn } from '../account/session.ts';
import { ME as KAI } from '../account/testServer.ts';
import { AppRoutes } from '../app/App.tsx';
import { db } from '../db/db.ts';
import { newId } from '../db/ids.ts';
import { readSave } from '../sync/engine.ts';
import { createFakeSync, type FakeChange } from '../sync/fakeSync.ts';
import { stopSync } from '../sync/runner.ts';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { previewChanges } from './changes.ts';
import { takeOverBattle } from './takeover.ts';
import type { BattleView } from '../battle/api.ts';

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
const T0 = '2026-10-05T10:00:00.000Z';
/** The sample warband, its advances rolled unless `due`: an open one is named with the experience step. */
const saveOf = (name: string, due = false) => {
  const s = sampleSave();
  const models = due ? s.models : s.models.map((m) => ({ ...m, adv: { ...m.adv, I: 99 } }));
  return writeSave(ctxOf(data, { ...s, name, models }));
};
const totals = (save: unknown) => stageTotals(ctxOf(data, readSave(data, save)!));
const changes = (before: unknown, after: unknown, b: { round: number }) =>
  previewChanges(data, readSave(data, before)!, readSave(data, after)!, b.round) as FakeChange[];

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
beforeEach(async () => {
  await db.warbands.clear();
  await db.meta.clear();
  await db.outbox.clear();
});
afterEach(async () => {
  cleanup();
  stopSync();
  resetSession();
  localStorage.clear();
  await db.warbands.clear();
  await db.meta.clear();
  await db.outbox.clear();
});

/** The stand-in server behind fetch, signed in as Kai, who leads with the authenticator. */
function server() {
  const me = { ...KAI, totp: true };
  const srv = createFakeSync({
    me: { id: KAI.id, username: KAI.username, displayName: KAI.displayName },
    totals,
    changes,
    summary: (save, round) => postBattleSummary(ctxOf(data, readSave(data, save)!), round),
    wbName: (wb) => data.WARBANDS[wb]?.name ?? wb,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost/');
      const path = url.pathname.replace(/^\/api\/v1/, '');
      if (path === '/auth/me')
        return new Response(JSON.stringify({ user: me, pending: false }), {
          headers: { 'content-type': 'application/json' },
        });
      srv.state.calls.push(`${init?.method ?? 'GET'} ${path}`);
      return srv.handle(
        init?.method ?? 'GET',
        path,
        url.searchParams,
        init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
      );
    }),
  );
  signedIn({ stage: 'full', user: me });
  return srv;
}

/** A campaign with Anna's and Ben's warbands (sample Mercenaries, renamed) and Kai's Silver Caravan (entered, its start marked, on this device too); one battle of the Caravan against Clan Skrittle. */
async function world(due = false) {
  const srv = server();
  const c = srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    others: [
      { player: 'Anna', data: saveOf('The Grey Penitents') },
      { player: 'Ben', data: saveOf('Clan Skrittle') },
    ],
  });
  const mine = newId();
  const save = saveOf('The Silver Caravan', due);
  await srv
    .handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), { warbandId: mine, data: save })
    .json();
  await db.warbands.add({
    id: mine,
    name: 'The Silver Caravan',
    wb: 'merc',
    wbName: 'Mercenaries',
    state: readSave(data, save)!,
    format: FORMAT,
    createdAt: T0,
    updatedAt: T0,
    syncedAt: T0,
    serverRev: 1,
    draftSeq: null,
    ownerId: KAI.id,
    origin: 'save',
    campaignId: c.id,
  });
  const [penitents, skrittle] = c.enrolments.map((e) => e.warbandId) as [string, string];
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry', warbandIds: [mine, skrittle] });
  b.participants[0]!.outcome = 'victory';
  b.participants[1]!.outcome = 'defeat';
  srv.entryElsewhere(b.id, {
    id: '11111111-1111-4111-8111-111111111111',
    turn: 2,
    kind: 'casualty',
    author: 'Kai',
    payload: {
      victim: { warbandId: mine, uid: 2, idx: 0, name: 'Champion', grade: 'hero', wb: 'merc' },
      attacker: { warbandId: skrittle, uid: null, name: 'Clan Skrittle' },
      note: 'at the ferry',
    },
  });
  return { srv, c, b, mine, penitents, skrittle };
}

describe('closing a battle', () => {
  it('a leader closes it after a last look; then each player goes on to the aftermath', async () => {
    const { srv, c, b, mine } = await world();
    const user = userEvent.setup();
    at(`/campaign/${c.id}/battles/${b.id}`);
    await user.click(await screen.findByRole('button', { name: 'Close the battle…' }));
    const sheet = screen.getByRole('dialog', { name: 'Close Battle 1 · Hel Fenn ferry?' });
    expect(within(sheet).getByText(/Notes sealed until this battle open for everyone/)).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: 'Close the battle' }));
    expect(await screen.findByText(/This battle is closed: its protocol is fixed/)).toBeTruthy();
    expect(srv.state.battles.get(b.id)!.status).toBe('closed');
    expect(screen.queryByRole('button', { name: '+ Casualty' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close the battle…' })).toBeNull();
    const link = screen.getByRole('link', { name: 'Your aftermath' });
    expect(link.getAttribute('href')).toBe(`/warbands/${mine}/aftermath/${b.id}`);
    // the player's next step (K6): the main button, right under the word that the battle is closed, not a link among the fighters
    expect(screen.getByText(/This battle is closed/).nextElementSibling!.contains(link)).toBe(true);
    expect(link.className).toContain('button');
    expect(screen.getByRole('region', { name: 'Who fought' }).contains(link)).toBe(false);
    expect(screen.getAllByText('Aftermath not marked yet')).toHaveLength(2);
  });
});

describe('the aftermath of one’s warband', () => {
  it('starts the aftermath, goes through the sequence and marks the warband; the changes are frozen for everyone', async () => {
    const { srv, c, b, mine } = await world();
    b.status = 'closed';
    const user = userEvent.setup();
    at(`/warbands/${mine}/aftermath/${b.id}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'After battle 1' })).toBeTruthy();
    // what goes into the roster, shown first
    expect((await screen.findByRole('list', { name: 'From the protocol' })).textContent).toBe(
      'Champion (The Silver Caravan) out of action – by someone of Clan Skrittle.',
    );
    // K7: plain words for the step, what it writes into the roster, and no other program's name
    const start = screen.getByRole('region', { name: 'Start the aftermath' });
    expect(start.textContent).toContain('writes the battle into your roster');
    expect(start.textContent).not.toContain('Roster Builder');
    await user.click(screen.getByRole('button', { name: 'Start the aftermath' }));
    // the tables of a step do not link the page its head links already (#277)
    await waitFor(() => expect(document.getElementById('am-step-injuries')?.querySelector('table')).toBeTruthy());
    for (const step of document.querySelectorAll('li[id^="am-step-"]')) {
      const head = step.querySelector('h3 ~ a[href]')!.getAttribute('href');
      expect(step.querySelectorAll(`figure a[href="${head}"]`), step.id).toHaveLength(0);
    }
    const casualties = await screen.findByRole('table', { name: 'Your casualties' });
    expect(casualties.textContent).toMatch(/Champion.*out of action by Clan Skrittle \(Mercenaries\)/);
    expect((await db.warbands.get(mine))!.state.campaign).toMatchObject({
      round: 1,
      battles: [{ serverId: b.id, outcome: 'Victory' }],
    });

    // 1. injuries: the Champion rolls on the chart
    await user.click(within(casualties).getByRole('button', { name: 'Roll for Champion' }));
    const roll = screen.getByRole('dialog', { name: 'Serious injury · Champion' });
    await user.type(within(roll).getByRole('textbox', { name: 'Tens' }), '45');
    await user.click(within(roll).getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('Nothing left to roll.')).toBeTruthy();
    expect(casualties.textContent).toMatch(/Champion.*41-55.*Recovered/);
    // where we are, and the tables of the step at hand without leaving the page (N2)
    expect(screen.getByText('Step 1 of 11: Injuries')).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('button')).toHaveLength(11);
    await user.click(within(document.getElementById('am-step-injuries')!).getByText('Tables'));
    expect(screen.getByRole('table', { name: 'Heroes: Serious Injuries (D66)' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Done – next step' }));
    // the result of a done step stays, the step can be read again
    expect(screen.getByText('Step 2 of 11: Experience')).toBeTruthy();
    expect(screen.getByLabelText('Injuries: result').textContent).toBe('1 of 1 rolled');
    expect(screen.getByRole('button', { name: '1. Injuries, done' })).toBeTruthy();

    // 2. experience: granted once, then written onto the roster
    // the table of the battle's points is read before anything is granted
    const xp = await screen.findByRole('table', { name: 'Experience of the battle' });
    const captain = within(xp).getByRole('row', { name: /Mercenary Captain/ });
    expect(
      within(captain)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toContain('42 → 43');
    await user.click(screen.getByRole('button', { name: 'Grant and write onto the roster' }));
    expect(await screen.findByText('✓ Battle experience granted.')).toBeTruthy();
    await waitFor(async () =>
      expect((await db.warbands.get(mine))!.state.models.find((m) => m.uid === 1)!.exp).toBe(43),
    );

    // a step that sends you elsewhere carries the way back: veterans lead to Hire and return to this aftermath (N2)
    for (const step of ['experience', 'exploration', 'wyrdstone']) {
      await user.click(
        within(document.getElementById(`am-step-${step}`)!).getByRole('button', {
          name: step === 'exploration' ? 'Skip – next step' : 'Done – next step',
        }),
      );
    }
    // a warband with Hired Swords has the upkeep phase between the sale and the veterans
    if (screen.queryByText(/Step \d+ of 11: Upkeep/))
      await user.click(
        within(document.getElementById('am-step-duties')!).getByRole('button', { name: 'Skip – next step' }),
      );
    expect(screen.getByText(/Step \d+ of \d+: Available veterans/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Add men on the roster' }).getAttribute('href')).toBe(
      `/warbands/${mine}?from=${b.id}`,
    );

    // what changed since the start, and the mark
    const list = await screen.findByRole('list', { name: 'Changes' });
    expect(
      within(list)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toContain('Mercenary Captain');
    expect(screen.getByText(/^Compared with the start \(version 1\)\./)).toBeTruthy();
    // the note that it is a preview is a line of its own, not run on behind a dot
    expect(screen.getByText('A preview; nothing is marked yet.').tagName).toBe('SMALL');
    await user.click(screen.getByRole('button', { name: 'Looks right – mark after battle 1' }));
    expect(await screen.findByText(/✓ Marked after battle 1 – version 2/)).toBeTruthy();
    // the balance of the round is frozen with the mark and read beside the before and after (N13)
    expect(srv.state.campaigns.get(c.id)!.enrolments.find((x) => x.warbandId === mine)!.tag!.summary).toMatchObject({
      round: 1,
      income: { total: expect.any(Number) },
    });
    const e = srv.state.campaigns.get(c.id)!.enrolments.find((x) => x.warbandId === mine)!;
    expect(e.tag).toMatchObject({ kind: 'after_battle', rev: 2, round: 1, battleId: b.id });
    expect(e.tag!.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'experience', name: 'Mercenary Captain', unexplained: false }),
      ]),
    );
    expect(srv.state.warbands.get(mine)!.versions.at(-1)).toMatchObject({ rev: 2, note: 'after battle 1' });
    // marked again, the newer mark corrects the earlier
    expect(screen.getByRole('button', { name: 'Mark after battle 1 again' })).toBeTruthy();
  });

  it('calls a step gone past without an entry skipped, lists what is open before the mark, and lets it be entered later (K2, K3, K11)', async () => {
    const { b, mine } = await world();
    b.status = 'closed';
    const user = userEvent.setup();
    at(`/warbands/${mine}/aftermath/${b.id}`);
    await user.click(await screen.findByRole('button', { name: 'Start the aftermath' }));
    await screen.findByRole('table', { name: 'Your casualties' });
    const dots = () => within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('button');
    const steps = dots().length;
    for (let i = 0; i < steps; i++)
      await user.click(await screen.findByRole('button', { name: /^(Done|Skip) – next step$/ }));
    // at the end nothing claims to be done that is not; selling, searching, hiring and buying nothing is a choice
    expect(await screen.findByText(`At the end of ${steps} steps, 4 still open`)).toBeTruthy();
    expect(screen.queryByText(/The sequence is done/)).toBeNull();
    expect(
      dots()
        .filter((d) => d.getAttribute('aria-label')!.endsWith(', skipped'))
        .map((d) => d.getAttribute('aria-label')),
    ).toEqual(['1. Injuries, skipped', '2. Experience, skipped', '3. Exploration, skipped', '5. Upkeep, skipped']);
    expect(dots()[3]!.getAttribute('aria-label')).toBe('4. Sell wyrdstone, done');
    // the numbers stay in the circles
    expect(dots().map((d) => d.textContent)).toEqual(Array.from({ length: steps }, (_, i) => String(i + 1)));
    const open = () => screen.getByRole('list', { name: 'Still open' });
    expect(
      within(open())
        .getAllByRole('listitem')
        .map((x) => x.querySelector('span')!.textContent),
    ).toEqual([
      'Injuries: 1 injury to roll',
      'Experience: not granted',
      'Exploration: not rolled',
      'Upkeep: 1 not paid',
    ]);
    // it blocks nothing
    expect(screen.getByRole('button', { name: 'Looks right – mark after battle 1' })).toHaveProperty('disabled', false);

    // each is entered from the list, without undoing the steps after it
    await user.click(within(open()).getByRole('button', { name: 'Go to Injuries' }));
    await user.click(screen.getByRole('button', { name: 'Roll for Champion' }));
    const roll = screen.getByRole('dialog', { name: 'Serious injury · Champion' });
    await user.type(within(roll).getByRole('textbox', { name: 'Tens' }), '45');
    await user.click(within(roll).getByRole('button', { name: 'Apply' }));
    expect(await screen.findByRole('button', { name: '1. Injuries, done' })).toBeTruthy();
    await user.click(within(open()).getByRole('button', { name: 'Go to Experience' }));
    await user.click(screen.getByRole('button', { name: 'Grant and write onto the roster' }));
    // what the step shows afterwards stays until it is closed
    expect(await screen.findByText('✓ Battle experience granted.')).toBeTruthy();
    expect(screen.getByRole('button', { name: '2. Experience, done' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Close Experience' }));
    expect(screen.queryByText('✓ Battle experience granted.')).toBeNull();
    await user.click(within(open()).getByRole('button', { name: 'Go to Exploration' }));
    for (const [i, die] of screen.getAllByRole('textbox', { name: /^Die \d+$/ }).entries())
      await user.type(die, String((i % 6) + 1));
    await user.click(screen.getByRole('button', { name: /^Record: \d+ shards? into the stash$/ }));
    await user.click(within(open()).getByRole('button', { name: 'Go to Upkeep' }));
    await user.click(screen.getByRole('button', { name: /^Pay / }));
    expect(await screen.findByText(`All ${steps} steps done`)).toBeTruthy();
    expect(screen.getByText(/The sequence is done/)).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Still open' })).toBeNull();
  });

  it('says what happened behind a change; it joins the warband’s story and the line stops being a mystery', async () => {
    const { b, mine } = await world();
    b.status = 'closed';
    const user = userEvent.setup();
    at(`/warbands/${mine}/aftermath/${b.id}`);
    await user.click(await screen.findByRole('button', { name: 'Start the aftermath' }));
    await screen.findByRole('table', { name: 'Your casualties' });
    // a characteristic risen with no advance rolled: a change nothing in the chronicle explains
    const rec = (await db.warbands.get(mine))!;
    // (written as if from another tab: a change newer than the screen's own wins)
    await db.warbands.update(mine, {
      updatedAt: new Date(Date.now() + 60_000).toISOString(),
      state: {
        ...rec.state,
        models: rec.state.models.map((m) =>
          m.uid === 2 ? { ...m, adv: { ...(m.adv ?? {}), WS: (Number(m.adv?.WS) || 0) + 1 } } : m,
        ),
      },
    });
    const list = await screen.findByRole('list', { name: 'Changes' });
    const champion = (await within(list).findAllByRole('listitem')).find((x) =>
      within(x).queryByRole('heading', { name: 'Champion' }),
    )!;
    expect(within(champion).getByText('⚠ no cause found')).toBeTruthy();
    expect(screen.getByText('Not told yet')).toBeTruthy();
    // K12: the two counts say what they count
    expect(screen.getByText('Without a cause').closest('div')!.textContent).toContain(
      'nothing in the chronicle explains them',
    );
    expect(screen.getByText('Not told yet').closest('div')!.textContent).toContain('no “what happened” written yet');

    await user.click(within(champion).getByRole('button', { name: 'Say what happened' }));
    const sheet = await screen.findByRole('dialog', { name: 'Champion: WS +1' });
    await user.click(within(sheet).getByLabelText('What happened'));
    await user.paste('Three weeks of drill with the ferry guard.');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(await within(champion).findByText('Three weeks of drill with the ferry guard.')).toBeTruthy();
    expect(within(champion).queryByText('⚠ no cause found')).toBeNull();
    expect(within(champion).getByRole('button', { name: 'Edit what happened' })).toBeTruthy();
    const kept = (await db.warbands.get(mine))!.state.story as { explain: Record<string, string> };
    expect(Object.values(kept.explain)).toEqual(['Three weeks of drill with the ferry guard.']);
    expect(Object.keys(kept.explain)[0]).toMatch(/^1:2:stat:/);
  });

  it('compares with the mark, and puts what changed up to the version of the battle into a group of its own', async () => {
    const { srv, b, mine } = await world();
    // after the start he advances at the table, and that version is confirmed for the battle
    const save = saveOf('The Silver Caravan') as { models: { uid: number; adv?: Record<string, number> }[] };
    const champion = save.models.find((m) => m.uid === 2)!;
    champion.adv = { ...champion.adv, WS: (Number(champion.adv?.WS) || 0) + 1 };
    const post = (path: string, body: Record<string, unknown>) =>
      srv.handle('POST', path, new URLSearchParams(), body).status;
    expect(post(`/warbands/${mine}/versions`, { baseRev: 1, data: save, source: 'save' })).toBeLessThan(300);
    expect(post(`/campaigns/${b.campaignId}/battles/${b.id}/confirm`, { warbandId: mine, rev: 2 })).toBe(200);
    b.status = 'closed';
    await db.warbands.update(mine, { state: readSave(data, save)!, serverRev: 2 });
    const user = userEvent.setup();
    at(`/warbands/${mine}/aftermath/${b.id}`);
    await user.click(await screen.findByRole('button', { name: 'Start the aftermath' }));
    expect(
      await screen.findByText(
        /^Compared with the start \(version 1\)\. The battle was fought with version 2\.(?!.*Since)/,
      ),
    ).toBeTruthy();
    const list = await screen.findByRole('list', { name: 'Changes' });
    const between = within(list).getByRole('heading', { name: 'Between the battles' }).closest('article')!;
    expect(between.textContent).toContain('Champion · WS');
    expect(between.textContent).toContain('Worth');
    // the advance is told once, and "Worth" says what it counts
    expect(list.textContent!.match(/WS/g)).toHaveLength(1);
    expect(within(between).getByRole('button', { name: 'Worth' })).toBeTruthy();
    await user.click(within(between).getByRole('button', { name: 'Say what happened' }));
    expect(await screen.findByRole('dialog', { name: 'Champion: WS +1' })).toBeTruthy();
  });

  it('links the sequence of play after the battle, and leads back from it to the aftermath', async () => {
    const { b, mine } = await world();
    b.status = 'closed';
    const user = userEvent.setup();
    at(`/warbands/${mine}/aftermath/${b.id}`);
    await screen.findByRole('heading', { level: 1, name: 'After battle 1' });
    const link = screen.getByRole('link', { name: 'Sequence of play' });
    expect(link.getAttribute('href')).toBe('/rules/sequence?p=c');
    await user.click(link);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sequence of play' })).toBeTruthy();
    const back = screen.getByRole('link', { name: 'Back to the aftermath' });
    expect(back.getAttribute('href')).toBe(`/warbands/${mine}/aftermath/${b.id}`);
    await user.click(back);
    expect(await screen.findByRole('heading', { level: 1, name: 'After battle 1' })).toBeTruthy();
  });

  it('waits while the battle is still being fought', async () => {
    const { b, mine } = await world();
    at(`/warbands/${mine}/aftermath/${b.id}`);
    expect(await screen.findByText(/The battle is still being fought/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start the aftermath' })).toBeNull();
  });
});

describe('the campaign after the battle', () => {
  it('shows each player what is open for them; a leader moves the campaign on once the round’s battles are closed', async () => {
    const { c, b, mine, penitents } = await world();
    const user = userEvent.setup();
    at(`/campaign/${c.id}/manage`);
    expect(await screen.findByText(/1 of 1 battle of round 1 still being fought/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Move on to After battle 1' })).toHaveProperty('disabled', true);
    cleanup();

    b.status = 'closed';
    at(`/campaign/${c.id}`);
    // the device may still hold the battle as it was fought (then it asks for the version to confirm): wait for what the server says now
    const open = await screen.findByRole('region', { name: 'Open for you' });
    await waitFor(() =>
      expect(within(open).getByRole('link').getAttribute('href')).toBe(`/warbands/${mine}/aftermath/${b.id}`),
    );
    expect(within(open).getByRole('link').textContent).toMatch(/Battle 1 · Hel Fenn ferry · The Silver Caravan/);
    expect(screen.getByRole('list', { name: 'Battles' }).textContent).toMatch(/closed · 0\/2 marked/);
    cleanup();

    at(`/campaign/${c.id}/manage`);
    expect(await screen.findByText(/The Grey Penitents fought none/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Move on to After battle 1' }));
    expect(await screen.findByText('On to After battle 1.')).toBeTruthy();
    expect(c.round).toBe(1);
    expect(c.enrolments.find((e) => e.warbandId === penitents)!.tag).toMatchObject({ kind: 'sat_out', round: 1 });
    await user.click(screen.getByRole('link', { name: 'Overview' }));
    expect((await screen.findByRole('list', { name: 'Warbands' })).textContent).toMatch(/Sat out battle 1/);
  });
});

describe('before the battle: the version that goes in', () => {
  it('a player confirms their warband – saved as a version, its numbers fixed; a leader confirms the others’ newest', async () => {
    const { srv, c, b, mine, skrittle } = await world();
    // changed since it was entered: the confirmation has something to save
    await db.warbands.update(mine, {
      state: { ...(await db.warbands.get(mine))!.state, name: 'The Silver Caravan II' },
    });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/battles/${b.id}`);
    const fought = await screen.findByRole('region', { name: 'Who fought' });
    const caravan = (await within(fought).findByText('The Silver Caravan')).closest('li')!;
    const clan = within(fought).getByText('Clan Skrittle').closest('li')!;
    expect(within(caravan).getByText('Version not confirmed yet')).toBeTruthy();
    expect(within(clan).getByText('Version not confirmed yet')).toBeTruthy();
    await user.click(within(caravan).getByRole('button', { name: 'Confirm my warband for battle 1' }));
    expect(await within(caravan).findByText(/✓ Version 2 goes in · confirmed by/)).toBeTruthy();
    expect(srv.state.calls).toContain(`POST /warbands/${mine}/versions`);
    expect(srv.state.battles.get(b.id)!.participants[0]).toMatchObject({ warbandId: mine, confirm: { rev: 2 } });
    expect(within(caravan).queryByRole('button', { name: /Confirm/ })).toBeNull();
    // a leader confirms for Ben what stands on the server
    await user.click(within(clan).getByRole('button', { name: 'Confirm for Ben' }));
    expect(await within(clan).findByText(/✓ Version 1 goes in/)).toBeTruthy();
    expect(srv.state.battles.get(b.id)!.participants.find((p) => p.warbandId === skrittle)).toMatchObject({
      confirm: { rev: 1 },
    });
    cleanup();
    at(`/campaign/${c.id}`);
    const battles = await screen.findByRole('list', { name: 'Battles' });
    await waitFor(() => expect(battles.textContent).toMatch(/live · 2\/2 confirmed/));
  });

  it('what is open for a player: the version to confirm, until it is', async () => {
    const { srv, c, b, mine } = await world();
    at(`/campaign/${c.id}`);
    const open = await screen.findByRole('region', { name: 'Open for you' });
    const link = within(open).getByRole('link');
    expect(link.getAttribute('href')).toBe(`/campaign/${c.id}/battles/${b.id}`);
    expect(link.textContent).toMatch(/Confirm your version.*Battle 1 · Hel Fenn ferry · The Silver Caravan/);
    expect(within(open).getByText('to confirm')).toBeTruthy();
    cleanup();
    await srv.handle('POST', `/campaigns/${c.id}/battles/${b.id}/confirm`, new URLSearchParams(), {
      warbandId: mine,
      rev: 1,
    });
    at(`/campaign/${c.id}`);
    const battles = await screen.findByRole('list', { name: 'Battles' });
    await waitFor(() => expect(battles.textContent).toMatch(/live · 1\/2 confirmed/));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Open for you' })).toBeNull());
  });

  it('a leader sees what went in beside what came out; the player sees their own in the aftermath', async () => {
    const { srv, c, b, mine } = await world();
    const user = userEvent.setup();
    await srv.handle('POST', `/campaigns/${c.id}/battles/${b.id}/confirm`, new URLSearchParams(), {
      warbandId: mine,
      rev: 1,
    });
    at(`/campaign/${c.id}/battles/${b.id}`);
    const compare = await screen.findByRole('list', { name: 'Before and after' });
    const caravan = within(compare).getByText('The Silver Caravan').closest('li')!;
    expect(caravan.textContent).toMatch(/before: version 1/);
    expect(caravan.textContent).toMatch(/after: the battle is still on/);
    const clan = within(compare).getByText('Clan Skrittle').closest('li')!;
    expect(clan.textContent).toMatch(/before: not confirmed/);
    cleanup();
    b.status = 'closed';
    at(`/warbands/${mine}/aftermath/${b.id}`);
    await user.click(await screen.findByRole('button', { name: 'Start the aftermath' }));
    const own = await screen.findByRole('list', { name: 'Before and after' });
    expect(within(own).getAllByRole('listitem')).toHaveLength(1);
    expect(own.textContent).toMatch(/before: version 1/);
    expect(own.textContent).toMatch(/after: not marked yet/);
    await user.click(await screen.findByRole('button', { name: /Looks right – mark after battle 1/ }));
    await waitFor(() =>
      expect(screen.getByRole('list', { name: 'Before and after' }).textContent).toMatch(/after: version 2/),
    );
  });

  it('a version older than the confirmed one cannot be the one after the battle', async () => {
    const { srv, c, b, mine } = await world();
    const w = srv.state.warbands.get(mine)!;
    w.headRev = 2;
    w.versions.push({ rev: 2, data: w.versions[0]!.data, createdAt: '2026-10-05T10:00:00.000Z', source: 'save' });
    await srv.handle('POST', `/campaigns/${c.id}/battles/${b.id}/confirm`, new URLSearchParams(), {
      warbandId: mine,
      rev: 2,
    });
    b.status = 'closed';
    const r = await srv.handle('POST', `/campaigns/${c.id}/battles/${b.id}/marks`, new URLSearchParams(), {
      warbandId: mine,
      rev: 1,
    });
    expect(r.status).toBe(409);
  });
});

describe('the post-battle steps', () => {
  const start = async (due = false) => {
    const w = await world(due);
    w.b.status = 'closed';
    const user = userEvent.setup();
    at(`/warbands/${w.mine}/aftermath/${w.b.id}`);
    await user.click(await screen.findByRole('button', { name: 'Start the aftermath' }));
    await screen.findByRole('table', { name: 'Your casualties' });
    return { ...w, user };
  };
  const current = () =>
    within(screen.getByRole('list', { name: 'Steps' }))
      .getAllByRole('button')
      .filter((b) => b.getAttribute('aria-current') === 'step')
      .map((b) => b.getAttribute('aria-label'));

  it('names the advances that are not rolled under “Still open”', async () => {
    await start(true);
    expect(
      within(screen.getByRole('list', { name: 'Still open' })).getByText(/Advances: \d+ not rolled$/),
    ).toBeTruthy();
  });

  it('“Go to step” makes that step the current one, also one not reached yet', async () => {
    const { user } = await start();
    expect(current()).toEqual(['1. Injuries']);
    await user.click(screen.getByRole('button', { name: 'Go to Exploration' }));
    expect(current()).toEqual(['3. Exploration']);
    expect(screen.getByText(/^Step 3 of \d+: Exploration$/)).toBeTruthy();
    expect(screen.getAllByRole('textbox', { name: /^Die \d+$/ }).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Close Exploration' }));
    expect(current()).toEqual(['1. Injuries']);
  });

  it('reads anew what the other player has rolled for a casualty of ours', async () => {
    const w = await world();
    w.srv.entryElsewhere(w.b.id, {
      id: '22222222-2222-4222-8222-222222222222',
      turn: 3,
      kind: 'casualty',
      author: 'Ben',
      payload: {
        victim: { warbandId: w.skrittle, uid: 2, idx: 0, name: 'Champion', grade: 'hero', wb: 'merc' },
        attacker: { warbandId: w.mine, uid: 1, idx: 0, name: 'Mercenary Captain' },
        note: '',
      },
    });
    w.b.status = 'closed';
    // Ben has taken the battle over and rolled: his save holds the result
    const theirs = w.c.enrolments.find((e) => e.warbandId === w.skrittle)!;
    const view = (await w.srv
      .handle('GET', `/campaigns/${w.c.id}/battles/${w.b.id}`, new URLSearchParams(), {})
      .json()) as BattleView;
    let s = takeOverBattle(data, readSave(data, theirs.data)!, view, w.skrittle, '2026-10-05');
    s = injure(ctxOf(data, s), 2, { hero: { code: '41-55' } });
    theirs.data = writeSave(ctxOf(data, s));
    const user = userEvent.setup();
    at(`/warbands/${w.mine}/aftermath/${w.b.id}`);
    await user.click(await screen.findByRole('button', { name: 'Start the aftermath' }));
    const table = await screen.findByRole('table', { name: 'The others’ casualties – their players roll for them' });
    expect(await within(table).findByText(/Recovered/)).toBeTruthy();
    expect(within(table).queryByText('To roll')).toBeNull();
  });
});

describe('a change after the mark', () => {
  it('is said at the roster, with the way back to mark again', async () => {
    const { b, mine } = await world();
    b.status = 'closed';
    const user = userEvent.setup();
    at(`/warbands/${mine}/aftermath/${b.id}`);
    await user.click(await screen.findByRole('button', { name: 'Start the aftermath' }));
    await user.click(await screen.findByRole('button', { name: 'Looks right – mark after battle 1' }));
    await screen.findByRole('button', { name: 'Mark after battle 1 again' });
    cleanup();
    at(`/warbands/${mine}`);
    await screen.findByRole('link', { name: 'Export' });
    expect(screen.queryByText(/Changed since the mark/)).toBeNull();
    const rec = (await db.warbands.get(mine))!;
    await db.warbands.update(mine, {
      updatedAt: new Date(Date.now() + 60_000).toISOString(),
      state: { ...rec.state, name: 'The Golden Caravan' },
    });
    const note = (await screen.findByText(/Changed since the mark/)).closest('div')!;
    expect(within(note).getByRole('link', { name: 'Mark again' }).getAttribute('href')).toBe(
      `/warbands/${mine}/aftermath/${b.id}`,
    );
  });
});
