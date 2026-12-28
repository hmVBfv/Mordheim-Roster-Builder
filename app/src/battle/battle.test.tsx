/* The game night as the table uses it (phase 4a2): a leader sets up a
   battle and writes its protocol – also without a connection, nothing is
   lost – players see it and suggest corrections, the leader takes them
   over or not. Against the stand-in server (sync/fakeSync.ts). */
import { ctxOf, stageTotals, writeSave } from '@mordheim/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSession, signedIn } from '../account/session.ts';
import { ME as KAI } from '../account/testServer.ts';
import { AppRoutes } from '../app/App.tsx';
import { db } from '../db/db.ts';
import { readSave } from '../sync/engine.ts';
import { createFakeSync } from '../sync/fakeSync.ts';
import { stopSync } from '../sync/runner.ts';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';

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
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: others() });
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
    await user.selectOptions(await within(sheet).findByRole('combobox'), 'artisanquarter');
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
    ).toEqual(['+ Note', '+ Quote', '+ Picture']);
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
