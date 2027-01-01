/* The game night as the table uses it (phase 4a2): a leader sets up a
   battle and writes its protocol – also without a connection, nothing is
   lost – players see it and suggest corrections, the leader takes them
   over or not. Against the stand-in server (sync/fakeSync.ts). */
import { ctxOf, FORMAT, killHero, stageTotals, writeSave } from '@mordheim/core';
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
import { createFakeSync } from '../sync/fakeSync.ts';
import { stopSync } from '../sync/runner.ts';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { warriorsOf } from './sides.ts';

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
const saveOf = (name: string) => writeSave(ctxOf(data, { ...sampleSave(), name }));
const totals = (save: unknown) => stageTotals(ctxOf(data, readSave(data, save)!));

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

/** The stand-in server behind fetch, signed in as Kai; `down` makes the next requests fail as offline. */
function server(o: { totp?: boolean } = {}) {
  const me = { ...KAI, totp: !!o.totp };
  const srv = createFakeSync({
    me: { id: KAI.id, username: KAI.username, displayName: KAI.displayName },
    totals,
    wbName: (wb) => data.WARBANDS[wb]?.name ?? wb,
    districtName: (id) => (id === 'marketsquare' ? 'Market Square' : id),
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (srv.state.down) throw new TypeError('Failed to fetch');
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

const others = () => [
  { player: 'Anna', data: saveOf('The Grey Penitents') },
  { player: 'Ben', data: saveOf('Clan Skrittle') },
];

describe('setting up a battle', () => {
  it('a leader picks who fights and opens the game night; members see it listed', async () => {
    const srv = server({ totp: true });
    // without the map's reach rule (campaign/newBattle.test.tsx has it)
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others(), mapReach: false });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    await user.click(await screen.findByRole('button', { name: 'New battle' }));
    const sheet = screen.getByRole('dialog', { name: 'Battle 1' });
    expect(
      within(sheet)
        .getAllByRole('checkbox')
        .map((x) => (x as HTMLInputElement).checked),
    ).toEqual([true, true]);
    await user.type(within(sheet).getByLabelText('Title (optional)'), 'Hel Fenn ferry');
    await user.selectOptions(await within(sheet).findByRole('combobox', { name: 'District' }), 'artisanquarter');
    await user.click(within(sheet).getByRole('button', { name: 'Start the game night' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Battle 1 · Hel Fenn ferry' })).toBeTruthy();
    expect([...srv.state.battles.values()]).toMatchObject([
      { title: 'Hel Fenn ferry', district: 'artisanquarter', participants: [{ outcome: '' }, { outcome: '' }] },
    ]);
    // full screen on the phone: the game night's own buttons, not the navigation
    expect(screen.getByRole('button', { name: '+ Casualty' })).toBeTruthy();
    cleanup();
    at(`/campaign/${c.id}`);
    expect((await screen.findByRole('list', { name: 'Battles' })).textContent).toMatch(
      /Battle 1 · Hel Fenn ferry.*live/,
    );
  });
});

describe('the number of a battle', () => {
  it('is the next one unless the leader chooses another; the campaign comes to it', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    await user.click(await screen.findByRole('button', { name: 'New battle' }));
    const sheet = screen.getByRole('dialog', { name: 'Battle 1' });
    const number = within(sheet).getByLabelText('Battle number') as HTMLInputElement;
    expect(number.value).toBe('1');
    await user.clear(number);
    await user.type(number, '4');
    expect(within(sheet).getByText(/battles 1–3 are not played here/)).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: 'Start the game night' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Battle 4' })).toBeTruthy();
    expect([...srv.state.battles.values()]).toMatchObject([{ round: 4 }]);
    expect(c.round).toBe(3);
  });

  it('takes no number the history before the app has played', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const [anna] = c.enrolments.map((e) => e.warbandId) as [string];
    srv.pastBattle(c.id, { round: 3, outcomes: { [anna]: 'victory' } });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    await user.click(await screen.findByRole('button', { name: 'New battle' }));
    const sheet = screen.getByRole('dialog', { name: 'Battle 4' });
    const number = within(sheet).getByLabelText('Battle number') as HTMLInputElement;
    expect(number.value).toBe('4');
    await user.clear(number);
    await user.type(number, '2');
    expect(within(sheet).getByText(/From 4 – battles before it were played before the app/)).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Start the game night' })).toHaveProperty('disabled', true);
  });
});

describe('the protocol', () => {
  it('says when the device cannot keep an entry, instead of losing it in silence', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/battles/${b.id}`);
    await user.click(await screen.findByRole('button', { name: '+ Event' }));
    const sheet = screen.getByRole('dialog', { name: /Event/ });
    await user.type(within(sheet).getByRole('textbox'), 'The ferry burns');
    const put = vi.spyOn(db.outbox, 'put').mockRejectedValue(new DOMException('no room', 'QuotaExceededError'));
    await user.click(within(sheet).getByRole('button', { name: 'Add to the protocol' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /entry was not saved\. This device could not store it/,
    );
    put.mockRestore();
  });

  it('a leader enters who went out of action, by whom; corrects it; takes it out', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    const [penitents, skrittle] = b.participants.map((p) => p.warbandId) as [string, string];
    const user = userEvent.setup();
    at(`/campaign/${c.id}/battles/${b.id}`);
    await user.click(await screen.findByRole('button', { name: 'Next turn' }));
    await user.click(screen.getByRole('button', { name: 'Next turn' }));
    expect(screen.getByText('Turn 3')).toBeTruthy();
    await waitFor(() => expect(srv.state.battles.get(b.id)!.turn).toBe(3));

    await user.click(screen.getByRole('button', { name: '+ Casualty' }));
    const sheet = screen.getByRole('dialog', { name: 'Out of action · turn 3' });
    const [victimWb, attackerWb] = within(sheet).getAllByRole('combobox', { name: 'Warband' });
    await user.selectOptions(victimWb!, penitents);
    const victim = await within(sheet).findByRole('combobox', { name: 'Who' });
    const first = within(victim).getAllByRole('option')[1]!;
    await user.selectOptions(victim, first);
    await user.selectOptions(attackerWb!, skrittle);
    await user.type(within(sheet).getByLabelText('What happened (optional)'), 'into the black water');
    await user.click(within(sheet).getByRole('button', { name: 'Add to the protocol' }));
    const protocol = screen.getByRole('list', { name: 'Protocol' });
    expect(await within(protocol).findByText(/is out of action/)).toBeTruthy();
    await waitFor(() => expect(srv.state.battles.get(b.id)!.entries).toHaveLength(1));
    const entry = srv.state.battles.get(b.id)!.entries[0]!;
    expect(entry).toMatchObject({
      turn: 3,
      kind: 'casualty',
      payload: {
        victim: { warbandId: penitents, name: first.textContent },
        attacker: { warbandId: skrittle, name: 'Clan Skrittle' },
        note: 'into the black water',
      },
    });
    expect(protocol.textContent).toContain(
      `${first.textContent} (The Grey Penitents) is out of action – by someone of Clan Skrittle. into the black water`,
    );

    await user.click(within(protocol).getByRole('button', { name: 'Correct' }));
    const fix = screen.getByRole('dialog', { name: 'Correct the casualty' });
    await user.selectOptions(within(fix).getAllByRole('combobox', { name: 'Warband' })[1]!, 'env');
    await user.click(within(fix).getByRole('button', { name: 'Save the correction' }));
    await waitFor(() =>
      expect(srv.state.battles.get(b.id)!.entries[0]!.payload).toMatchObject({
        attacker: { name: 'The surroundings', env: true },
      }),
    );
    expect(srv.state.battles.get(b.id)!.entries).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: '+ Event' }));
    await user.type(
      within(screen.getByRole('dialog', { name: 'Event · turn 3' })).getByLabelText('What happened'),
      'The ferry drifts.',
    );
    await user.click(
      within(screen.getByRole('dialog', { name: 'Event · turn 3' })).getByRole('button', {
        name: 'Add to the protocol',
      }),
    );
    await waitFor(() => expect(srv.state.battles.get(b.id)!.entries).toHaveLength(2));
    await user.click(screen.getByRole('button', { name: 'Undo last' }));
    await waitFor(() => expect(srv.state.battles.get(b.id)!.entries.filter((e) => !e.deleted)).toHaveLength(1));
    expect(within(protocol).queryByText('The ferry drifts.')).toBeNull();

    await user.selectOptions(screen.getByLabelText('Outcome for The Grey Penitents'), 'victory');
    expect(await screen.findByText('Outcome saved.')).toBeTruthy();
    expect(srv.state.battles.get(b.id)!.participants.find((p) => p.warbandId === penitents)!.outcome).toBe('victory');
  });

  /* K5: a tap less for every casualty – the warband that need not be chosen is chosen. */
  it('has the warband of a new casualty already chosen where one alone fights, or one of them is the leader’s own', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const all = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    const [penitents] = all.participants.map((p) => p.warbandId) as [string, string];
    const alone = srv.addBattle(c.id, { title: 'Alone', warbandIds: [penitents] });
    const user = userEvent.setup();
    const sheetOf = async (bid: string) => {
      at(`/campaign/${c.id}/battles/${bid}`);
      await user.click(await screen.findByRole('button', { name: '+ Casualty' }));
      return screen.getByRole('dialog', { name: 'Out of action · turn 1' });
    };
    const chosen = (sheet: HTMLElement) =>
      within(sheet)
        .getAllByRole('combobox', { name: 'Warband' })
        .map((x) => (x as HTMLSelectElement).value);

    // two warbands of others: the leader chooses
    expect(chosen(await sheetOf(all.id))).toEqual(['', '']);
    cleanup();
    // one alone: it is chosen, who of it is still asked; "taken out by" stays open
    const sheet = await sheetOf(alone.id);
    expect(chosen(sheet)).toEqual([penitents, '']);
    expect(((await within(sheet).findByRole('combobox', { name: 'Who' })) as HTMLSelectElement).value).toBe('');
    cleanup();
    // one of the two is the leader's own: that one
    const mine = srv.addBattle(c.id, { title: 'With mine' });
    const second = mine.participants[1]!.warbandId;
    c.enrolments.find((e) => e.warbandId === second)!.playerId = KAI.id;
    expect(chosen(await sheetOf(mine.id))).toEqual([second, '']);
  });

  it('without a connection nothing is lost: the entry waits on this phone and goes when the server answers', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id);
    const user = userEvent.setup();
    at(`/campaign/${c.id}/battles/${b.id}`);
    await screen.findByRole('heading', { level: 1, name: 'Battle 1' });
    srv.state.down = true;
    await user.click(screen.getByRole('button', { name: '+ Event' }));
    const ev = screen.getByRole('dialog', { name: 'Event · turn 1' });
    await user.type(within(ev).getByLabelText('What happened'), 'A building collapses.');
    await user.click(within(ev).getByRole('button', { name: 'Add to the protocol' }));
    const protocol = screen.getByRole('list', { name: 'Protocol' });
    expect(await within(protocol).findByText('A building collapses.')).toBeTruthy();
    // the mark follows once the entry is in the outbox: wait for it, do not look at once
    expect(await within(protocol).findByText(/on this phone/)).toBeTruthy();
    expect(await screen.findByText('⏳ 1 waiting')).toBeTruthy();
    expect(await db.outbox.count()).toBe(1);
    expect(srv.state.battles.get(b.id)!.entries).toHaveLength(0);

    srv.state.down = false;
    const { flushOutbox } = await import('./outbox.ts');
    expect(await flushOutbox(KAI.id)).toBe(1);
    expect(srv.state.battles.get(b.id)!.entries).toMatchObject([
      { kind: 'event', payload: { text: 'A building collapses.' } },
    ]);
    expect(await db.outbox.count()).toBe(0);
    // sent twice (the answer lost): there once
    expect(await flushOutbox(KAI.id)).toBe(0);
  });

  it('a player only reads the protocol and suggests corrections; the leader takes one over', async () => {
    const srv = server();
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [{ ...others()[0]!, role: 'leader' }, others()[1]!],
    });
    const b = srv.addBattle(c.id);
    srv.entryElsewhere(b.id, {
      id: '11111111-1111-4111-8111-111111111111',
      turn: 2,
      kind: 'event',
      payload: { text: 'Rain.' },
      author: 'Anna',
    });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/battles/${b.id}`);
    const protocol = await screen.findByRole('list', { name: 'Protocol' });
    expect(await within(protocol).findByText('Rain.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '+ Casualty' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next turn' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: /Outcome for/ })).toBeNull();
    // no wide button under each entry: it sits behind the entry's ⋯
    expect(within(protocol).queryByRole('button', { name: 'Suggest a correction' })).toBeNull();
    await user.click(within(protocol).getByRole('button', { name: 'More for “Rain.”, turn 2' }));
    const menu = screen.getByRole('dialog', { name: 'Turn 2 · Event' });
    await user.click(within(menu).getByRole('button', { name: 'Suggest a correction' }));
    const sheet = await screen.findByRole('dialog', { name: 'Suggest a correction' });
    expect(within(sheet).getByText(/About: “Rain.”/)).toBeTruthy();
    await user.type(within(sheet).getByLabelText('What should it say?'), 'It was snow.');
    await user.click(within(sheet).getByRole('button', { name: 'Send to the leader' }));
    expect(await screen.findByText('Sent to the leader.')).toBeTruthy();
    await waitFor(() =>
      expect(srv.state.battles.get(b.id)!.proposals).toMatchObject([
        {
          targetType: 'protocol_entry',
          targetId: '11111111-1111-4111-8111-111111111111',
          payload: { text: 'It was snow.' },
          status: 'open',
        },
      ]),
    );
    expect(within(await screen.findByRole('list', { name: 'Corrections' })).getByText('It was snow.')).toBeTruthy();
  });

  it('the leader takes a correction over or rejects it', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id);
    b.proposals.push({
      id: 'p1',
      targetType: 'battle',
      targetId: b.id,
      authorId: 'user-ben',
      author: 'Ben',
      payload: { text: 'We held, we did not rout.' },
      status: 'open',
      decidedBy: null,
      createdAt: '2026-10-05T20:00:00Z',
    });
    b.proposals.push({
      id: 'p2',
      targetType: 'battle',
      targetId: b.id,
      authorId: 'user-anna',
      author: 'Anna',
      payload: { text: 'It was turn 5.' },
      status: 'open',
      decidedBy: null,
      createdAt: '2026-10-05T20:01:00Z',
    });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/battles/${b.id}`);
    const list = await screen.findByRole('list', { name: 'Corrections' });
    await user.click(within(within(list).getAllByRole('listitem')[0]!).getByRole('button', { name: 'Take over' }));
    expect(await screen.findByText(/Taken over/)).toBeTruthy();
    await user.click(within(list).getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(b.proposals.map((p) => p.status)).toEqual(['accepted', 'rejected']));
    expect(within(list).queryByRole('button', { name: 'Take over' })).toBeNull();
  });
});

describe('opponents in a running battle', () => {
  it('a leader sets an opponent against the warbands without leaving the game night', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    srv.opponentGroupFrom(c.id, { name: 'The ferrymen' });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/battles/${b.id}`);
    const heading = await screen.findByRole('heading', { name: 'Opponents ⚑' }, { timeout: 15_000 });
    // K12: the flag once per section, not again before "Only leaders see this"
    expect(heading.closest('section')!.textContent!.match(/⚑/g)).toHaveLength(1);
    expect(
      await within(await screen.findByRole('list', { name: 'Opponent groups' })).findByText('The ferrymen'),
    ).toBeTruthy();
    // no campaign skills here: they stay with the Background tab
    expect(screen.queryByRole('list', { name: 'Our own skills' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'New group' }));
    const form = await screen.findByRole('dialog', { name: 'New group of opponents' });
    await user.type(within(form).getByLabelText('Group name'), 'Latecomers');
    await user.click(within(form).getByRole('button', { name: 'Write your own' }));
    await user.type(within(form).getByLabelText('Name'), 'Stray ogre');
    await user.click(within(form).getByRole('button', { name: 'Save the group' }));
    await waitFor(() =>
      expect([...srv.state.opponentGroups.values()].map((g) => g.name).sort()).toEqual(['Latecomers', 'The ferrymen']),
    );
    expect(await screen.findByText('“Latecomers” saved. Only leaders see it.')).toBeTruthy();
    expect(within(await screen.findByRole('list', { name: 'Opponent groups' })).getByText('Stray ogre')).toBeTruthy();
    // still on the game night
    expect(screen.getByRole('button', { name: '+ Casualty' })).toBeTruthy();
  });

  it('is for leaders only, with or without the authenticator, and only while the battle runs', async () => {
    // a player
    let srv = server({ totp: true });
    let c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [{ ...others()[0]!, role: 'leader' }, others()[1]!],
    });
    let b = srv.addBattle(c.id);
    at(`/campaign/${c.id}/battles/${b.id}`);
    expect(await screen.findByRole('heading', { name: 'Who fought' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Opponents/ })).toBeNull();
    cleanup();
    await db.meta.clear(); // the device kept the first campaign's views under the same ids
    // a leader without the authenticator is a leader (ADR 0030)
    srv = server({ totp: false });
    c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    b = srv.addBattle(c.id);
    at(`/campaign/${c.id}/battles/${b.id}`);
    expect(await screen.findByRole('heading', { name: 'Who fought' })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: /Opponents/ })).toBeTruthy();
    cleanup();
    await db.meta.clear();
    // a leader, the battle closed
    srv = server({ totp: true });
    c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    b = srv.addBattle(c.id);
    b.status = 'closed';
    at(`/campaign/${c.id}/battles/${b.id}`);
    expect(await screen.findByRole('heading', { name: 'Who fought' })).toBeTruthy();
    expect(await screen.findByText(/This battle is closed/)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Opponents/ })).toBeNull();
    expect(srv.state.calls.filter((x) => x.includes('/opponents'))).toEqual([]);
  });
});

describe('taking an open battle out', () => {
  it('a leader deletes a battle made by mistake after asking twice; it is gone here and on the server', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id, { title: 'Made by mistake' });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/battles/${b.id}`);
    await user.click(await screen.findByRole('button', { name: 'Delete the battle…' }));
    const sheet = screen.getByRole('dialog', { name: 'Delete Battle 1 · Made by mistake?' });
    // the warbands' versions stay; say what goes
    expect(sheet.textContent).toMatch(/protocol/i);
    await user.click(within(sheet).getByRole('button', { name: 'Keep it' }));
    expect(srv.state.battles.has(b.id)).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Delete the battle…' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Delete Battle 1 · Made by mistake?' })).getByRole('button', {
        name: 'Delete the battle',
      }),
    );
    await waitFor(() => expect(srv.state.battles.has(b.id)).toBe(false));
    expect(srv.state.calls).toContain(`DELETE /campaigns/${c.id}/battles/${b.id}`);
    // back on the campaign, which no longer lists it; nothing of it is kept on the phone
    expect(await screen.findByRole('heading', { level: 1, name: 'The Hel Fenn Campaign' })).toBeTruthy();
    expect(screen.queryByText(/Made by mistake/)).toBeNull();
    expect(
      (await db.meta.toArray()).filter((m) => String(m.key).includes(`battle:`) && String(m.key).includes(b.id)),
    ).toEqual([]);
  });

  it('with notes on it, the leader is asked once more; then the notes go with it (reports #34, #35)', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id, { title: 'Made by mistake' });
    const note = srv.noteFrom(c.id, { author: 'Kai', text: 'The ferryman knows.', battleId: b.id });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/battles/${b.id}`);
    await user.click(await screen.findByRole('button', { name: 'Delete the battle…' }));
    const sheet = screen.getByRole('dialog', { name: 'Delete Battle 1 · Made by mistake?' });
    await user.click(within(sheet).getByRole('button', { name: 'Delete the battle' }));
    // refused by the server: the sheet stays and says what else goes
    expect(await within(sheet).findByRole('alert')).toBeTruthy();
    expect(srv.state.battles.has(b.id)).toBe(true);
    await user.click(within(sheet).getByRole('button', { name: 'Delete the battle and everything on it' }));
    await waitFor(() => expect(srv.state.battles.has(b.id)).toBe(false));
    expect(srv.state.calls.filter((x) => x.startsWith('DELETE'))).toEqual([
      `DELETE /campaigns/${c.id}/battles/${b.id}`,
      `DELETE /campaigns/${c.id}/battles/${b.id}`,
    ]);
    expect(srv.state.notes.get(note.id)).toMatchObject({ deleted: true, text: '' });
  });

  it('on a battle of the history a leader can take out the notes about it', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const past = srv.pastBattle(c.id, { round: 1, title: 'Das Urteil im Nebel', outcomes: {} });
    if (typeof past === 'string') throw new Error(past);
    srv.noteFrom(c.id, { author: 'Kai', text: 'Fog over the Stir.', battleId: past.id });
    at(`/campaign/${c.id}/battles/${past.id}`);
    expect(await screen.findByText('Fog over the Stir.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Take out' })).toBeTruthy();
  });

  it('a player sees no such button, nor does a leader on a closed battle', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    srv.state.battles.get(b.id)!.status = 'closed';
    at(`/campaign/${c.id}/battles/${b.id}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Battle 1 · Hel Fenn ferry' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete the battle…' })).toBeNull();
    cleanup();

    const srv2 = server();
    const c2 = srv2.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [{ ...others()[0]!, role: 'leader' }, others()[1]!],
    });
    const b2 = srv2.addBattle(c2.id, { title: 'Hel Fenn ferry' });
    at(`/campaign/${c2.id}/battles/${b2.id}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Battle 1 · Hel Fenn ferry' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete the battle…' })).toBeNull();
  });
});

/* Report of a test campaign (S5): two winners went unnoticed, "New battle" ticked
   warbands that had fought already, the released scenario was not on the battle,
   the casualty list did not tell who sits out and knew no opponents, and
   confirming an unchanged warband made a new version each time. */
describe('the outcomes of a battle', () => {
  it('says when two warbands won, and closing asks again, by name', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/battles/${b.id}`);
    await user.selectOptions(await screen.findByLabelText('Outcome for The Grey Penitents'), 'victory');
    await screen.findByText('Outcome saved.');
    expect(screen.queryByText(/More than one warband/)).toBeNull();
    await user.selectOptions(screen.getByLabelText('Outcome for Clan Skrittle'), 'victory');
    const fought = screen.getByRole('region', { name: 'Who fought' });
    expect(
      await within(fought).findByText('More than one warband has “Victory”: The Grey Penitents, Clan Skrittle.'),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Close the battle…' }));
    const sheet = screen.getByRole('dialog', { name: 'Close Battle 1 · Hel Fenn ferry?' });
    expect(within(sheet).getByRole('alert').textContent).toContain('More than one warband has “Victory”');
    expect(within(sheet).queryByRole('button', { name: 'Close the battle' })).toBeNull();
    await user.click(within(sheet).getByRole('button', { name: 'Close it anyway' }));
    expect(await screen.findByText(/This battle is closed/)).toBeTruthy();
    expect(srv.state.battles.get(b.id)!.status).toBe('closed');
  });

  it('says when one drew in a battle another won; a plain result is not remarked on', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id);
    b.participants[0]!.outcome = 'victory';
    b.participants[1]!.outcome = 'draw';
    const user = userEvent.setup();
    at(`/campaign/${c.id}/battles/${b.id}`);
    const fought = await screen.findByRole('region', { name: 'Who fought' });
    expect(
      within(fought).getByText('“Draw” beside “Victory”: Clan Skrittle drew, The Grey Penitents won.'),
    ).toBeTruthy();
    await user.selectOptions(screen.getByLabelText('Outcome for Clan Skrittle'), 'routed');
    await waitFor(() => expect(within(fought).queryByText(/beside “Victory”/)).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Close the battle…' }));
    const sheet = screen.getByRole('dialog', { name: 'Close Battle 1?' });
    expect(within(sheet).queryByRole('alert')).toBeNull();
    expect(within(sheet).getByRole('button', { name: 'Close the battle' })).toBeTruthy();
  });
});

describe('the way from a battle to the sequence of play', () => {
  const link = () => screen.getByRole('link', { name: 'Sequence of play' });
  const to = () => link().getAttribute('href');

  it('leads to before the battle while nothing has happened, to the battle once something has, and after it once closed', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id);
    const user = userEvent.setup();
    at(`/campaign/${c.id}/battles/${b.id}`);
    await screen.findByRole('heading', { level: 1, name: 'Battle 1' });
    expect(to()).toBe('/rules/sequence?p=a');

    await user.click(screen.getByRole('button', { name: '+ Event' }));
    const ev = screen.getByRole('dialog', { name: 'Event · turn 1' });
    await user.type(within(ev).getByLabelText('What happened'), 'A building collapses.');
    await user.click(within(ev).getByRole('button', { name: 'Add to the protocol' }));
    await waitFor(() => expect(to()).toBe('/rules/sequence?p=b'));
    await user.click(screen.getByRole('button', { name: 'Undo last' }));
    await waitFor(() => expect(to()).toBe('/rules/sequence?p=a'));

    // a turn gone by without anybody going down
    await user.click(screen.getByRole('button', { name: 'Next turn' }));
    expect(to()).toBe('/rules/sequence?p=b');

    await user.click(screen.getByRole('button', { name: 'Close the battle…' }));
    const sheet = screen.getByRole('dialog', { name: 'Close Battle 1?' });
    await user.click(within(sheet).getByRole('button', { name: /^Close (the battle|it anyway)$/ }));
    await screen.findByText(/This battle is closed/);
    expect(to()).toBe('/rules/sequence?p=c');
  });

  it('comes back to the game night, the turn still as set without a connection', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id);
    const user = userEvent.setup();
    at(`/campaign/${c.id}/battles/${b.id}`);
    await screen.findByRole('heading', { level: 1, name: 'Battle 1' });
    srv.state.down = true;
    await user.click(screen.getByRole('button', { name: 'Next turn' }));
    await user.click(link());
    expect(await screen.findByRole('heading', { level: 1, name: 'Sequence of play' })).toBeTruthy();
    // the page's own tabs keep the way back
    await user.click(screen.getByRole('link', { name: 'All' }));
    await user.click(screen.getByRole('link', { name: 'Back to the battle' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Battle 1' })).toBeTruthy();
    expect(screen.getByText('Turn 2')).toBeTruthy();
    expect(to()).toBe('/rules/sequence?p=b');
  });

  it('is not there on a battle played before the app', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const past = srv.pastBattle(c.id, { round: 1, outcomes: {} });
    if (typeof past === 'string') throw new Error(past);
    at(`/campaign/${c.id}/battles/${past.id}`);
    await screen.findByRole('heading', { level: 2, name: 'Notes and pictures' });
    expect(screen.queryByRole('link', { name: 'Sequence of play' })).toBeNull();
  });
});

describe('who is ticked in a new battle', () => {
  const ticked = (sheet: HTMLElement) =>
    within(sheet)
      .getAllByRole('checkbox')
      .map((x) => (x as HTMLInputElement).checked);

  it('leaves out who already fought the battle of this number, and names the battles of it', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [...others(), { player: 'Cleo', data: saveOf('The Drowned Men') }],
      // only the ticks of who fights, not the reach rule's
      mapReach: false,
    });
    const [penitents] = c.enrolments.map((e) => e.warbandId) as [string];
    srv.addBattle(c.id, { title: 'Among the graves', warbandIds: [penitents] });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    await user.click(await screen.findByRole('button', { name: 'New battle' }));
    const sheet = screen.getByRole('dialog', { name: 'Battle 1' });
    expect(within(sheet).getByText('Battle 1 exists: Among the graves.')).toBeTruthy();
    expect(ticked(sheet)).toEqual([false, true, true]);
    const number = within(sheet).getByLabelText('Battle number');
    await user.clear(number);
    await user.type(number, '2');
    expect(within(sheet).queryByText(/exists:/)).toBeNull();
    expect(ticked(sheet)).toEqual([true, true, true]);
    // what the leader ticked stays ticked, whatever the number
    await user.click(within(sheet).getAllByRole('checkbox')[1]!);
    await user.clear(number);
    await user.type(number, '1');
    expect(ticked(sheet)).toEqual([false, false, true]);
  });

  it('for a leader without a warband, "Enter a warband" is the one button in the accent colour', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    at(`/campaign/${c.id}`);
    const battle = await screen.findByRole('button', { name: 'New battle' });
    expect(battle.className).toContain('buttonQuiet');
    expect(screen.getByRole('button', { name: 'Enter a warband' }).className).not.toContain('buttonQuiet');
  });
});

describe('the scenario of a battle', () => {
  it('stands above the protocol, its rules folded, for every member', async () => {
    const srv = server();
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [{ ...others()[0]!, role: 'leader' }, others()[1]!],
    });
    const b = srv.addBattle(c.id);
    srv.scenarioFrom(c.id, { title: 'The Comet’s Shard', body: 'The shard lies in the middle.', battleId: b.id });
    srv.scenarioFrom(c.id, { title: 'Not this one', body: 'Elsewhere.' });
    at(`/campaign/${c.id}/battles/${b.id}`);
    const scenario = await screen.findByRole('region', { name: 'Scenario: The Comet’s Shard' });
    const rules = within(scenario).getByText('Rules').closest('details')!;
    expect(rules.open).toBe(false);
    expect(rules.textContent).toContain('The shard lies in the middle.');
    expect(screen.queryByText(/Not this one/)).toBeNull();
    const protocol = screen.getByRole('list', { name: 'Protocol' });
    expect(scenario.compareDocumentPosition(protocol) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('who went out of action', () => {
  /** A profile of a group of opponents, as the leaders keep it. */
  const profile = (p: { id: string; name?: string; type: string; count?: number }) => ({
    name: '',
    count: 1,
    profile: {},
    sv: '',
    skills: [],
    equipment: '',
    equipmentTips: [],
    rules: '',
    note: '',
    from: null,
    ...p,
  });

  const casualtySheet = async () => {
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: '+ Casualty' }));
    return { user, sheet: screen.getByRole('dialog', { name: 'Out of action · turn 1' }) };
  };

  it('lists who cannot be in the battle last, greyed out with the reason', async () => {
    const srv = server({ totp: true });
    const hurt = sampleSave();
    hurt.name = 'The Grey Penitents';
    const [first, second] = hurt.models.filter((m) => (Number(m.qty) || 1) === 1);
    first!.miss = 2;
    second!.sitsOut = true;
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [{ player: 'Anna', data: writeSave(ctxOf(data, hurt)) }, others()[1]!],
    });
    const b = srv.addBattle(c.id);
    at(`/campaign/${c.id}/battles/${b.id}`);
    const { user, sheet } = await casualtySheet();
    await user.selectOptions(
      within(sheet).getAllByRole('combobox', { name: 'Warband' })[0]!,
      b.participants[0]!.warbandId,
    );
    const who = await within(sheet).findByRole('combobox', { name: 'Who' });
    await waitFor(() => expect(within(who).getAllByRole('option').length).toBeGreaterThan(1));
    const labels = within(who)
      .getAllByRole('option')
      .slice(1)
      .map((o) => o.textContent!);
    const out = labels.filter((l) => /\((sits out|misses the battle)\)$/.test(l));
    expect(out).toHaveLength(2);
    expect(labels.slice(-2)).toEqual(out);
    // in neither place: they cannot go out of action, nor take anyone out
    for (const side of within(sheet).getAllByRole('group', { name: /^(Out of action|Taken out by)$/ })) {
      const warband = within(side).getByRole('combobox', { name: 'Warband' });
      await user.selectOptions(warband, b.participants[0]!.warbandId);
      const options = within(within(side).getByRole('combobox', { name: 'Who' })).getAllByRole('option');
      expect(options.filter((o) => (o as HTMLOptionElement).disabled).map((o) => o.textContent)).toEqual(out);
    }
  });

  /* Bug 291: the Fallen of earlier battles stood in the list, and the protocol took them without a word. */
  it('does not offer the Fallen, and keeps one an entry already names', async () => {
    const srv = server({ totp: true });
    const s = sampleSave();
    s.name = 'The Grey Penitents';
    const dead = s.models.find((m) => (Number(m.qty) || 1) === 1)!;
    dead.name = 'Magda';
    const after = killHero(ctxOf(data, s), dead.uid);
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [{ player: 'Anna', data: writeSave(ctxOf(data, after)) }, others()[1]!],
    });
    const b = srv.addBattle(c.id);
    const warbandId = b.participants[0]!.warbandId;
    at(`/campaign/${c.id}/battles/${b.id}`);
    const { user, sheet } = await casualtySheet();
    for (const side of within(sheet).getAllByRole('group', { name: /^(Out of action|Taken out by)$/ })) {
      await user.selectOptions(within(side).getByRole('combobox', { name: 'Warband' }), warbandId);
      const who = await within(side).findByRole('combobox', { name: 'Who' });
      await waitFor(() => expect(within(who).getAllByRole('option').length).toBeGreaterThan(1));
      expect(who.textContent).not.toContain('Magda');
    }
    cleanup();
    b.entries.push({
      id: newId(),
      turn: 1,
      kind: 'casualty',
      payload: {
        victim: { warbandId, uid: dead.uid, fallenIdx: 0, name: 'Magda', grade: 'hero' },
        attacker: null,
        note: '',
      },
      author: 'Kai',
      createdAt: '2026-10-01T10:00:00.000Z',
      updatedAt: '2026-10-01T10:00:00.000Z',
    } as never);
    b.seq = ++srv.state.seq;
    await db.meta.clear();
    at(`/campaign/${c.id}/battles/${b.id}`);
    await user.click(await screen.findByRole('button', { name: 'Correct' }));
    const fix = screen.getByRole('dialog', { name: 'Correct the casualty' });
    const who = (await within(fix).findByRole('combobox', { name: 'Who' })) as HTMLSelectElement;
    await waitFor(() => expect(who.value).toBe('f0'));
  });

  it('offers the opponents of the leaders under "Someone else", for the fallen and for who felled them', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id);
    srv.opponentGroupFrom(c.id, {
      name: 'The ferrymen',
      profiles: [
        profile({ id: 'p1', name: 'Bargemaster Brandt', type: 'Hero' }),
        profile({ id: 'p2', type: 'Ghoul', count: 3 }),
      ],
    });
    at(`/campaign/${c.id}/battles/${b.id}`);
    const { user, sheet } = await casualtySheet();
    const [victim, attacker] = within(sheet).getAllByRole('combobox', { name: 'Warband' });
    await user.selectOptions(victim!, 'other');
    await user.selectOptions(await within(sheet).findByRole('combobox', { name: 'Opponent' }), 'Ghoul ×3');
    expect((within(sheet).getByLabelText('Name') as HTMLInputElement).value).toBe('Ghoul');
    await user.selectOptions(attacker!, 'other');
    const picks = await within(sheet).findAllByRole('combobox', { name: 'Opponent' });
    await user.selectOptions(picks[1]!, 'Bargemaster Brandt');
    await user.click(within(sheet).getByRole('button', { name: 'Add to the protocol' }));
    await waitFor(() => expect(srv.state.battles.get(b.id)!.entries).toHaveLength(1));
    expect(srv.state.battles.get(b.id)!.entries[0]!.payload).toEqual({
      victim: { name: 'Ghoul' },
      attacker: { name: 'Bargemaster Brandt' },
      note: '',
    });
    expect(within(screen.getByRole('list', { name: 'Protocol' })).getByText('Ghoul')).toBeTruthy();
  });
});

describe('confirming one’s warband', () => {
  /** Kai's warband on the server and on the device, as entered, in a battle. */
  async function entered() {
    const srv = server();
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [{ ...others()[0]!, role: 'leader' }],
    });
    const mine = newId();
    const save = saveOf('The Silver Caravan');
    await srv
      .handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), { warbandId: mine, data: save })
      .json();
    const stamp = '2026-10-01T10:00:00.000Z';
    await db.warbands.add({
      id: mine,
      name: 'The Silver Caravan',
      wb: 'merc',
      wbName: 'Mercenaries',
      state: readSave(data, save)!,
      format: FORMAT,
      createdAt: stamp,
      updatedAt: stamp,
      syncedAt: stamp,
      serverRev: 1,
      draftSeq: null,
      ownerId: KAI.id,
      origin: 'save',
      campaignId: c.id,
    });
    const b = srv.addBattle(c.id, { warbandIds: [mine] });
    at(`/campaign/${c.id}/battles/${b.id}`);
    const user = userEvent.setup();
    const button = await screen.findByRole('button', { name: 'Confirm my warband for battle 1' });
    return { srv, b, mine, user, button };
  }

  it('makes no new version of a warband nothing changed in', async () => {
    const { srv, b, mine, user, button } = await entered();
    await user.click(button);
    expect(await screen.findByText(/✓ Version 1 goes in · confirmed by/)).toBeTruthy();
    expect(srv.state.calls).not.toContain(`POST /warbands/${mine}/versions`);
    expect(srv.state.battles.get(b.id)!.participants[0]).toMatchObject({ confirm: { rev: 1 } });
  });

  it('saves a version first when the warband was changed', async () => {
    const { srv, b, mine, user, button } = await entered();
    await db.warbands.update(mine, {
      state: { ...(await db.warbands.get(mine))!.state, name: 'The Silver Caravan II' },
    });
    await user.click(button);
    expect(await screen.findByText(/✓ Version 2 goes in · confirmed by/)).toBeTruthy();
    expect(srv.state.calls).toContain(`POST /warbands/${mine}/versions`);
    expect(srv.state.battles.get(b.id)!.participants[0]).toMatchObject({ confirm: { rev: 2 } });
  });
});

/* Finding K4 (25.12.2026): the fixed buttons took three rows, all alike, and the notice lay over them. */
describe('the buttons of the game night', () => {
  it('Casualty and Event are the big ones, the rest a quiet second row, and the notice stands above them', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    await user.click(await screen.findByRole('button', { name: 'New battle' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Battle 1' })).getByRole('button', { name: 'Start the game night' }),
    );
    const main = await screen.findByRole('group', { name: 'Protocol entry' });
    expect(
      within(main)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['+ Casualty', '+ Event']);
    const more = screen.getByRole('group', { name: 'More for the protocol' });
    expect(
      within(more)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['+ Moment', '+ Note', '+ Quote', '+ Picture']);
    for (const b of within(more).getAllByRole('button')) expect(b.className).toContain('buttonQuiet');
    await user.click(within(main).getByRole('button', { name: '+ Event' }));
    const sheet = screen.getByRole('dialog', { name: /^Event/ });
    await user.type(within(sheet).getByLabelText('What happened'), 'The ferry drifts.');
    await user.click(within(sheet).getByRole('button', { name: 'Add to the protocol' }));
    const notice = await screen.findByText('In the protocol.');
    expect(notice.closest('[role="status"]')!.parentElement).toBe(main.parentElement);
    expect(within(more).getByRole('button', { name: 'Undo last' })).toBeTruthy();
  });
});

/* Bug 291: the page of a battle said neither where nor when it was fought, and went on asking for the aftermath once all had marked it. */
describe('the facts and the state of a battle', () => {
  it('says where it is fought, with the way to the map, and when and what once it is closed', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id);
    b.district = 'marketsquare';
    at(`/campaign/${c.id}/battles/${b.id}`);
    const place = await screen.findByRole('link', { name: 'Market Square' });
    expect(place.getAttribute('href')).toBe(`/campaign/${c.id}/map?district=marketsquare`);
    cleanup();
    b.status = 'closed';
    b.playedAt = '2026-12-29';
    b.seq = ++srv.state.seq;
    await db.meta.clear();
    at(`/campaign/${c.id}/battles/${b.id}`);
    const line = (await screen.findByRole('link', { name: 'Market Square' })).closest('p')!;
    expect(line.textContent).toBe('Market Square·29 December 2026');
  });

  it('once every warband is marked, says so, and the own aftermath is only opened again', async () => {
    const srv = server();
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents'), role: 'leader' }],
    });
    const mine = newId();
    c.enrolments.push({ ...c.enrolments[0]!, id: newId(), warbandId: mine, playerId: KAI.id, player: KAI.displayName });
    const b = srv.addBattle(c.id);
    b.status = 'closed';
    const mark = (warbandId: string) => {
      const e = c.enrolments.find((x) => x.warbandId === warbandId)!;
      e.tags = [...(e.tags ?? []), { ...e.tag!, id: newId(), kind: 'after_battle', round: b.round, battleId: b.id }];
      b.seq = ++srv.state.seq;
    };
    mark(mine);
    at(`/campaign/${c.id}/battles/${b.id}`);
    expect(await screen.findByText(/Each player does the aftermath/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the aftermath again' })).toBeTruthy();
    cleanup();
    mark(c.enrolments[0]!.warbandId);
    await db.meta.clear();
    at(`/campaign/${c.id}/battles/${b.id}`);
    expect(await screen.findByText(/All warbands are marked/)).toBeTruthy();
    expect(screen.queryByText(/Each player does the aftermath/)).toBeNull();
    expect(screen.getByText('Nothing was entered.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Your aftermath' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open the aftermath again' })).toBeTruthy();
  });
});

describe('the battle at a glance', () => {
  /** A battle in which the first model of Anna's warband puts one of Ben's out of action. */
  function fought(role: 'leader' | 'viewer' = 'leader') {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role,
      others: role === 'leader' ? others() : [{ ...others()[0]!, role: 'leader' }, others()[1]!],
    });
    const b = srv.addBattle(c.id);
    srv.entryElsewhere(b.id, {
      id: '22222222-2222-4222-8222-222222222222',
      turn: 3,
      kind: 'casualty',
      author: 'Anna',
      payload: {
        victim: { warbandId: b.participants[1]!.warbandId, uid: null, name: 'Grot' },
        attacker: { warbandId: b.participants[0]!.warbandId, uid: 1, name: 'Ulrich', grade: 'hero' },
        note: '',
      },
    });
    b.participants[0]!.outcome = 'victory';
    b.participants[1]!.outcome = 'routed';
    return { srv, c, b };
  }
  const close = (b: ReturnType<ReturnType<typeof server>['addBattle']>) => {
    b.status = 'closed';
    b.closedAt = '2026-10-04T13:00:00.000Z';
  };
  const card = () => screen.queryByRole('region', { name: 'At a glance' });

  it('is not there while the battle is fought', async () => {
    const { srv, c, b } = fought();
    at(`/campaign/${c.id}/battles/${b.id}`);
    await screen.findByRole('button', { name: '+ Casualty' });
    expect(card()).toBeNull();
    // each roster is read once, for the warriors a moment is picked from – never for the facts
    const reads = srv.state.calls.filter((x) => x.includes('/warbands/'));
    expect(new Set(reads).size).toBe(reads.length);
  });

  it('stands above the protocol of a closed battle for every member, and stays without a connection', async () => {
    const { srv, c, b } = fought('viewer');
    close(b);
    at(`/campaign/${c.id}/battles/${b.id}`);
    const glance = await screen.findByRole('region', { name: 'At a glance' });
    expect(
      within(glance)
        .getAllByRole('listitem')
        .map((x) => x.textContent),
    ).toEqual([
      'The battle ran 3 turns.',
      'First blood: Ulrich (The Grey Penitents) put Grot out of action in turn 3.',
      'Clan Skrittle routed.',
    ]);
    const protocol = screen.getByRole('list', { name: 'Protocol' });
    expect(glance.compareDocumentPosition(protocol) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await waitFor(async () => expect((await db.meta.toArray()).some((m) => m.key.startsWith('facts:'))).toBe(true));
    cleanup();
    srv.state.down = true;
    at(`/campaign/${c.id}/battles/${b.id}`);
    expect((await screen.findByRole('region', { name: 'At a glance' })).textContent).toContain('First blood');
  });
});

describe('the scenario and the attacker of a battle (C5)', () => {
  function two(o: { role?: 'leader' | 'player' } = {}) {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: o.role ?? 'leader',
      others: o.role === 'player' ? [{ ...others()[0]!, role: 'leader' }, others()[1]!] : others(),
    });
    const b = srv.addBattle(c.id);
    return { srv, c, b, penitents: b.participants[0]!.warbandId, url: `/campaign/${c.id}/battles/${b.id}` };
  }

  it('a leader sets them on the battle’s page and changes them after closing; everybody reads the line', async () => {
    const { srv, c, b, penitents, url } = two();
    srv.scenarioFrom(c.id, { title: 'A plan nobody knows', body: '' });
    const user = userEvent.setup();
    at(url);
    await user.click(await screen.findByRole('button', { name: 'Scenario and attacker…' }));
    const sheet = screen.getByRole('dialog', { name: 'Scenario and attacker' });
    // a draft is not offered: the battle says to all what was played
    expect(within(sheet).queryByRole('option', { name: 'A plan nobody knows' })).toBeNull();
    await user.selectOptions(within(sheet).getByLabelText('Scenario (optional)'), 'Surprise Attack');
    await user.selectOptions(within(sheet).getByLabelText('Attacker (optional)'), 'The Grey Penitents');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    const line = 'Scenario: Surprise Attack – The Grey Penitents attacked, Clan Skrittle defended.';
    expect(await screen.findByText(line)).toBeTruthy();
    expect(b).toMatchObject({ scenario: '', scenarioName: 'Surprise Attack', attackerId: penitents });
    cleanup();
    b.status = 'closed';
    b.closedAt = '2026-10-04T13:00:00.000Z';
    b.seq = ++srv.state.seq;
    await db.meta.clear();
    at(url);
    await user.click(await screen.findByRole('button', { name: 'Change' }));
    const again = screen.getByRole('dialog', { name: 'Scenario and attacker' });
    expect((within(again).getByLabelText('Scenario (optional)') as HTMLSelectElement).selectedOptions[0]!.text).toBe(
      'Surprise Attack',
    );
    await user.selectOptions(within(again).getByLabelText('Scenario (optional)'), 'Your own scenario…');
    await user.type(within(again).getByLabelText('Name of the scenario'), 'The Long Night');
    await user.click(within(again).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/^Scenario: The Long Night – The Grey Penitents attacked/)).toBeTruthy();
  });

  it('a player reads it and has no button', async () => {
    const { b, penitents, url } = two({ role: 'player' });
    Object.assign(b, { scenarioName: 'Skirmish', attackerId: penitents });
    at(url);
    expect(
      await screen.findByText('Scenario: Skirmish – The Grey Penitents attacked, Clan Skrittle defended.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
  });
});

describe('a rout in the log (C5)', () => {
  function table() {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
    const b = srv.addBattle(c.id);
    b.turn = 3;
    return { srv, c, b, skrittle: b.participants[1]!.warbandId, url: `/campaign/${c.id}/battles/${b.id}` };
  }
  const told = (b: { entries: { deleted?: boolean; payload: unknown }[] }) =>
    b.entries.filter((e) => !e.deleted).map((e) => e.payload);

  it('“Routed” notes the turn once, can be undone, and a correction keeps whose rout it is', async () => {
    const { b, skrittle, url } = table();
    const user = userEvent.setup();
    at(url);
    const outcome = (o: string) =>
      user.selectOptions(screen.getByRole('combobox', { name: 'Outcome for Clan Skrittle' }), o);
    await screen.findByRole('combobox', { name: 'Outcome for Clan Skrittle' });
    await outcome('Routed');
    const notice = (await screen.findByText('Noted in the log')).closest<HTMLElement>('[role="status"]')!;
    await waitFor(() => expect(told(b)).toEqual([{ text: 'Clan Skrittle routed in turn 3', routOf: skrittle }]));
    expect(b.entries[0]).toMatchObject({ turn: 3, kind: 'event' });
    // the outcome stays, the entry goes
    await user.click(within(notice).getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(told(b)).toEqual([]));
    expect(b.participants[1]!.outcome).toBe('routed');
    // set again, it is noted again
    await outcome('Defeat');
    await outcome('Routed');
    await waitFor(() => expect(told(b)).toHaveLength(1));
    // and with it there, no second one; the leader learns that the log keeps it
    await outcome('Victory');
    expect(await screen.findByText(/The log still tells of the rout/)).toBeTruthy();
    await outcome('Routed');
    expect(await screen.findByText('Outcome saved.')).toBeTruthy();
    expect(told(b)).toHaveLength(1);
    // said in other words, it stays the note of that rout
    await user.click(screen.getByRole('button', { name: 'Correct' }));
    const sheet = screen.getByRole('dialog', { name: /event/i });
    await user.type(within(sheet).getByLabelText('What happened'), ', to the last rat');
    await user.click(within(sheet).getByRole('button', { name: 'Save the correction' }));
    await waitFor(() =>
      expect(told(b)).toEqual([{ text: 'Clan Skrittle routed in turn 3, to the last rat', routOf: skrittle }]),
    );
  });

  it('counts who is out of action under each warband, and says from a quarter on that the Rout test is due', async () => {
    const { srv, c, b, skrittle, url } = table();
    const men = warriorsOf(data, readSave(data, saveOf('Clan Skrittle'))!, skrittle).filter((p) => !p.dead && !p.away);
    const quarter = Math.ceil(men.length / 4);
    const fell = (i: number) =>
      srv.entryElsewhere(b.id, {
        id: `${i}1111111-1111-4111-8111-111111111111`,
        turn: 2,
        kind: 'casualty',
        author: 'Anna',
        payload: { victim: men[i]!.side, attacker: null, note: '' },
      });
    for (let i = 0; i < quarter - 1; i++) fell(i);
    at(url);
    expect(await screen.findByText(`${quarter - 1} of ${men.length} out of action`)).toBeTruthy();
    expect(screen.queryByText(/Rout test due/)).toBeNull();
    fell(quarter - 1);
    cleanup();
    await db.meta.clear();
    at(url);
    const hint = await screen.findByRole('link', { name: /^Rout test due at the start of your turn/ });
    expect(hint.textContent).toContain(`${quarter} of ${men.length} out of action, a quarter is ${quarter}`);
    // the way to the rule, and back to the table
    const user = userEvent.setup();
    await user.click(hint);
    expect(((await screen.findByText('Start of your turn')).closest('details') as HTMLDetailsElement).open).toBe(true);
    expect(screen.getByRole('link', { name: /Back to the battle/ }).getAttribute('href')).toBe(
      `/campaign/${c.id}/battles/${b.id}`,
    );
  });
});

describe('the material for the chapter (C5)', () => {
  /** A battle of Kai's own warband against Ben's: a log entry, a moment, a quote, a sealed note and a picture. */
  async function table(role: 'leader' | 'player' | 'viewer') {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role,
      others: role === 'leader' ? others() : [{ ...others()[0]!, role: 'leader' }, others()[1]!],
    });
    const b = srv.addBattle(c.id);
    b.turn = 3;
    if (role === 'player') c.enrolments[0]!.playerId = KAI.id;
    srv.entryElsewhere(b.id, {
      id: '22222222-2222-4222-8222-222222222222',
      turn: 3,
      kind: 'event',
      author: 'Anna',
      payload: { text: 'The ferry burns.' },
    });
    const say = (o: Parameters<typeof srv.noteFrom>[1]) => srv.noteFrom(c.id, { battleId: b.id, turn: 2, ...o });
    say({ author: 'Ben', text: 'Heroic deed: Otto.', kind: 'scene', tag: 'deed' });
    say({ author: 'Ben', text: 'Bolt the doors.', kind: 'quote' });
    say({ author: 'Ben', text: 'Nobody knows yet.', visibility: 'sealed' });
    say({ author: 'Anna', text: 'The ferryman lies.', visibility: 'leader' });
    srv.pictureFrom(c.id, { uploader: 'Ben', battleId: b.id, turn: 1 });
    return { srv, c, b, url: `/campaign/${c.id}/battles/${b.id}` };
  }
  const card = () => screen.findByRole('region', { name: 'Material for the chapter' });
  const says = (el: HTMLElement) =>
    within(el)
      .getAllByRole('listitem')
      .map((x) => x.textContent);

  it('counts what the reader may see, while the battle is fought: no sealed note, no leaders’ note for a player', async () => {
    const t = await table('player');
    at(t.url);
    await screen.findByText('The ferry burns.');
    const el = await card();
    await waitFor(() => expect(says(el)).toEqual(['Log 1', 'Moments 1', 'Notes 0', 'Quotes 1', 'Pictures 1']));
    // a number leads to its place
    await userEvent.setup().click(within(el).getByRole('button', { name: 'Quotes 1' }));
    expect(document.activeElement!.textContent).toContain('Bolt the doors.');
  });

  it('once closed it counts explanations, interludes and profiles, and leads the player to their own', async () => {
    const t = await table('player');
    t.b.status = 'closed';
    t.b.closedAt = '2099-01-01T00:00:00.000Z';
    const e = t.c.enrolments[0]!;
    const save = e.data as { models: Record<string, unknown>[]; story?: unknown };
    save.models[0]!.profile = { voice: 'dry' };
    save.story = { explain: { told: 'He slipped.' }, interludes: {} };
    const change = (changeKey: string, unexplained: boolean) => ({
      kind: 'died',
      uid: 77,
      name: 'Hans',
      changeKey,
      payload: {},
      eventRef: null,
      unexplained,
    });
    const tag = {
      ...e.tag!,
      id: newId(),
      kind: 'after_battle' as const,
      round: 1,
      battleId: t.b.id,
      changes: [change('told', true), change('open', true), change('known', false)],
    };
    e.tags = [...(e.tags ?? []), tag];
    at(t.url);
    const el = await card();
    const missing = await within(el).findByRole('link', { name: 'Explanations missing 1' });
    expect(missing.getAttribute('href')).toBe(`/warbands/${e.warbandId}/aftermath/${t.b.id}`);
    const interludes = within(el).getByRole('link', { name: 'Interludes 0 of 2' });
    expect(interludes.getAttribute('href')).toBe(`/warbands/${e.warbandId}/story#story-interludes`);
    expect(
      within(el)
        .getByRole('link', { name: /^Profiles: 1 of \d+ warriors have one$/ })
        .getAttribute('href'),
    ).toBe(`/warbands/${e.warbandId}/story#story-lives`);
  });

  it('counts the debriefs by warband, never among the notes, and opens one’s own while it is missing', async () => {
    const t = await table('player');
    t.b.status = 'closed';
    t.b.closedAt = '2026-10-04T13:00:00.000Z';
    const [mine, theirs] = t.b.participants;
    const answer = (author: string, warbandId: string, tag: string, text: string) =>
      Object.assign(t.srv.noteFrom(t.c.id, { author, battleId: t.b.id, kind: 'general', tag, text }), { warbandId });
    answer('Ben', theirs!.warbandId, 'mood', 'Mood in camp: shaken.');
    answer('Ben', theirs!.warbandId, 'wish', 'What they want next: new blood.');
    at(t.url);
    const el = await card();
    const user = userEvent.setup();
    const count = await within(el).findByRole('button', { name: 'Debriefs 1 of 2' });
    // the sealed note, open since the battle was closed
    expect(within(el).getByRole('button', { name: 'Notes 1' })).toBeTruthy();
    await user.click(count);
    expect(await screen.findByRole('dialog', { name: /^Debrief/ })).toBeTruthy();
    // with both there, the number leads to the answers
    answer('Kai', mine!.warbandId, 'mood', 'Mood in camp: wary.');
    cleanup();
    at(t.url);
    await user.click(await within(await card()).findByRole('button', { name: 'Debriefs 2 of 2' }));
    expect(document.activeElement!.textContent).toMatch(/Mood in camp|What they want next/);
  });

  it('a viewer reads the numbers; there is nothing of theirs to go to', async () => {
    const t = await table('viewer');
    t.b.status = 'closed';
    t.b.closedAt = '2099-01-01T00:00:00.000Z';
    at(t.url);
    const el = await card();
    expect(await within(el).findByText('Interludes 0 of 2')).toBeTruthy();
    expect(within(el).getByText('Debriefs 0 of 2')).toBeTruthy();
    expect(within(el).queryByRole('link')).toBeNull();
  });
});

describe('a closed battle still takes notes (C5)', () => {
  async function closed(role: 'leader' | 'player' | 'viewer') {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role,
      others: role === 'leader' ? others() : [{ ...others()[0]!, role: 'leader' }, others()[1]!],
    });
    const b = srv.addBattle(c.id);
    Object.assign(b, { status: 'closed', closedAt: '2026-10-04T13:00:00.000Z', turn: 4 });
    at(`/campaign/${c.id}/battles/${b.id}`);
    await screen.findByText(/This battle is closed/);
    return { srv, b, user: userEvent.setup() };
  }

  it('has Moment, Note, Quote and Picture, and neither Casualty nor Event', async () => {
    await closed('leader');
    const more = screen.getByRole('group', { name: 'Add to this battle' });
    expect(
      within(more)
        .getAllByRole('button')
        .map((x) => x.textContent),
    ).toEqual(['+ Moment', '+ Note', '+ Quote', '+ Picture']);
    for (const name of ['+ Casualty', '+ Event', 'Undo last'])
      expect(screen.queryByRole('button', { name })).toBeNull();
  });

  it('a quote is given its turn, or stands after the battle', async () => {
    const { srv, user } = await closed('player');
    const quote = async (text: string, turn?: string) => {
      await user.click(screen.getByRole('button', { name: '+ Quote' }));
      const sheet = screen.getByRole('dialog', { name: 'A quote' });
      const field = within(sheet).getByLabelText('Turn') as HTMLSelectElement;
      expect([...field.options].map((o) => o.text)).toEqual(['After the battle', '1', '2', '3', '4']);
      if (turn) await user.selectOptions(field, turn);
      await user.type(within(sheet).getByLabelText('What was said'), text);
      await user.click(within(sheet).getByRole('button', { name: 'Save the note' }));
      await screen.findByText(`“${text}”`);
    };
    await quote('Hold the door.', '2');
    await quote('Never again.');
    await waitFor(() =>
      expect([...srv.state.notes.values()].map((n) => [n.text, n.turn])).toEqual([
        ['Hold the door.', 2],
        ['Never again.', null],
      ]),
    );
    // what was said after it stands on top, as the newest
    const list = within(screen.getByRole('list', { name: 'Protocol' })).getAllByRole('listitem');
    expect(list.map((x) => x.textContent!.includes('Never again.'))).toEqual([true, false]);
  });

  it('offers a viewer nothing', async () => {
    await closed('viewer');
    expect(screen.queryByRole('group', { name: 'Add to this battle' })).toBeNull();
  });
});
