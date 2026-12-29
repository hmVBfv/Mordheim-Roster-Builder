/* Captives between two players (package S8): the captors decide in the aftermath, the captive's player answers on the roster, and each side
   writes its part into its own warband. Against the stand-in server; the other player's word is put there as the server would keep it. */
import { captiveBooked, ctxOf, FORMAT, goldCurrent } from '@mordheim/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { captiveSave } from '../../../core/test/support/captives.ts';
import { resetSession, signedIn } from '../account/session.ts';
import { ME as KAI } from '../account/testServer.ts';
import { AppRoutes } from '../app/App.tsx';
import { db } from '../db/db.ts';
import { newId } from '../db/ids.ts';
import { readSave } from '../sync/engine.ts';
import { createFakeSync } from '../sync/fakeSync.ts';
import { stopSync } from '../sync/runner.ts';
import { data } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';

const T0 = '2026-10-05T10:00:00.000Z';
const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
const empty = () => Promise.all([db.warbands.clear(), db.meta.clear(), db.outbox.clear()]);
beforeEach(empty);
afterEach(async () => {
  cleanup();
  stopSync();
  resetSession();
  localStorage.clear();
  await empty();
});

/** Kai's warband against Ben's in one closed battle; `held`: whose man is a captive of the other. */
async function world(kai: string, held: { mine?: boolean; theirs?: boolean }) {
  const srv = createFakeSync({ me: { id: KAI.id, username: KAI.username, displayName: KAI.displayName }, data });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost/');
      const path = url.pathname.replace(/^\/api\/v1/, '');
      if (path === '/auth/me')
        return new Response(JSON.stringify({ user: KAI, pending: false }), {
          headers: { 'content-type': 'application/json' },
        });
      return srv.handle(init?.method ?? 'GET', path, url.searchParams, init?.body ? JSON.parse(String(init.body)) : {});
    }),
  );
  signedIn({ stage: 'full', user: KAI });
  const c = srv.addCampaign({
    name: 'Hel Fenn',
    others: [{ player: 'Ben', data: captiveSave(data, 'merc', 'The Iron Ravens', 'Greta', null).data }],
  });
  const ravens = c.enrolments[0]!.warbandId;
  const mine = newId();
  srv.handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), {
    warbandId: mine,
    data: captiveSave(data, kai, 'Night Watch', 'Morkar', null).data,
  });
  const b = srv.addBattle(c.id, { title: 'The ferry', warbandIds: [mine, ravens] });
  b.status = 'closed';
  const me = captiveSave(data, kai, 'Night Watch', 'Morkar', b.id, !!held.mine);
  const they = captiveSave(data, 'merc', 'The Iron Ravens', 'Greta', b.id, !!held.theirs);
  c.enrolments[0]!.data = they.data;
  srv.state.warbands.get(mine)!.versions[0]!.data = me.data;
  await db.warbands.add({
    id: mine,
    name: 'Night Watch',
    wb: kai,
    wbName: 'X',
    state: readSave(data, me.data)!,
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
  const stateNow = async () => (await db.warbands.get(mine))!.state;
  const goldNow = async () => goldCurrent(ctxOf(data, await stateNow()));
  /** What Ben's Ravens ask or did, as the server keeps it. */
  const theyDeal = (deal: object) =>
    srv.state.captiveDeals.push({
      id: newId(),
      campaignId: c.id,
      battleId: b.id,
      warbandId: mine,
      uid: me.uid,
      name: 'Morkar',
      captorId: ravens,
      kind: 'ransom',
      gold: 0,
      swap: null,
      gear: [],
      status: 'open',
      authorId: 'user-ben',
      createdAt: T0,
      ...deal,
    });
  return { srv, c, b, mine, me, they, stateNow, goldNow, theyDeal, aftermath: `/warbands/${mine}/aftermath/${b.id}` };
}
const card = () => screen.findByRole('region', { name: 'Captives' }, { timeout: 5000 });

describe('the captors, in the aftermath', () => {
  it('ask a ransom; once it is paid the gold is booked, once', async () => {
    const w = await world('undead', { theirs: true });
    const before = await w.goldNow();
    const user = userEvent.setup();
    const page = at(w.aftermath);
    const greta = within(await card()).getByRole('listitem', { name: 'Greta' });
    expect(greta.textContent).toContain('Greta (The Iron Ravens)');
    await user.click(within(greta).getByRole('button', { name: 'Decide his fate…' }));
    const sheet = screen.getByRole('dialog', { name: 'What becomes of Greta?' });
    // the ways of the rule for the Undead; nobody of theirs is held, so there is no exchange
    expect(
      within(sheet)
        .getAllByRole('radio')
        .map((r) => (r as HTMLInputElement).disabled),
    ).toEqual([false, true, false, false]);
    expect(within(sheet).getByRole('radio', { name: /Exchange.*The Iron Ravens hold none of yours/ })).toBeTruthy();
    await user.click(within(sheet).getByRole('radio', { name: /Ask a ransom/ }));
    expect(within(sheet).getByRole('button', { name: 'Send the offer' })).toHaveProperty('disabled', true);
    await user.type(within(sheet).getByLabelText('Your price, in gc'), '30');
    await user.click(within(sheet).getByRole('button', { name: 'Send the offer' }));
    expect(await screen.findByText('You ask 30 gc. The Iron Ravens have not answered yet.')).toBeTruthy();
    expect(await w.goldNow()).toBe(before);

    // Ben pays
    w.srv.state.captiveDeals[0]!.status = 'accepted';
    page.unmount();
    at(w.aftermath);
    await user.click(await screen.findByRole('button', { name: 'Book the gold' }, { timeout: 5000 }));
    await waitFor(async () => expect(await w.goldNow()).toBe(before + 30));
    expect(within(await card()).queryByRole('button', { name: 'Book the gold' })).toBeNull();
    expect((await card()).textContent).toContain('The Iron Ravens paid 30 gc for him.');
  });

  it('have it on their roster too, and among what is still open before the mark', async () => {
    const w = await world('undead', { theirs: true });
    const user = userEvent.setup();
    const page = at(w.aftermath);
    const open = await screen.findByRole('list', { name: 'Still open' }, { timeout: 5000 });
    // the captives arrive with the campaign, a moment after the steps
    await waitFor(() => expect(open.textContent).toContain('Captive: Greta – decide his fate'), { timeout: 5000 });
    expect(within(open).getByRole('button', { name: 'Go to Captive: Greta – decide his fate' })).toBeTruthy();
    page.unmount();
    at(`/warbands/${w.mine}`);
    const greta = within(await card()).getByRole('listitem', { name: 'Greta' });
    await user.click(within(greta).getByRole('button', { name: 'Decide his fate…' }));
    expect(screen.getByRole('dialog', { name: 'What becomes of Greta?' })).toBeTruthy();
  });

  it('book the ransom from their roster', async () => {
    const w = await world('undead', { theirs: true });
    const before = await w.goldNow();
    const user = userEvent.setup();
    w.srv.handle('PUT', `/campaigns/${w.c.id}/battles/${w.b.id}/captives/${newId()}`, new URLSearchParams(), {
      by: w.mine,
      warbandId: w.c.enrolments[0]!.warbandId,
      uid: w.they.uid,
      kind: 'ransom',
      gold: 40,
    });
    w.srv.state.captiveDeals[0]!.status = 'accepted';
    at(`/warbands/${w.mine}`);
    await user.click(await screen.findByRole('button', { name: 'Book the gold' }, { timeout: 5000 }));
    await waitFor(async () => expect(await w.goldNow()).toBe(before + 40));
  });

  it('a rejected offer changes nothing, and they may ask again', async () => {
    const w = await world('undead', { theirs: true });
    const before = await w.goldNow();
    const user = userEvent.setup();
    w.srv.handle('PUT', `/campaigns/${w.c.id}/battles/${w.b.id}/captives/${newId()}`, new URLSearchParams(), {
      by: w.mine,
      warbandId: w.c.enrolments[0]!.warbandId,
      uid: w.they.uid,
      kind: 'ransom',
      gold: 90,
    });
    w.srv.state.captiveDeals[0]!.status = 'rejected';
    at(w.aftermath);
    expect(await screen.findByText(/The Iron Ravens rejected your offer \(90 gc\)/)).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: 'Decide his fate…' }));
    expect(await w.goldNow()).toBe(before);
  });

  it('sell him: the die, the gold and his sword, at once and with Undo', async () => {
    const w = await world('undead', { theirs: true });
    const before = await w.goldNow();
    const user = userEvent.setup();
    at(w.aftermath);
    await user.click(await screen.findByRole('button', { name: 'Decide his fate…' }, { timeout: 5000 }));
    const sheet = screen.getByRole('dialog', { name: 'What becomes of Greta?' });
    await user.click(within(sheet).getByRole('radio', { name: /Sell him to slavers/ }));
    await user.type(within(sheet).getByLabelText('D6 of the slavers'), '4');
    expect(within(sheet).getByText('They pay 20 gc.')).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: 'Do it' }));
    await waitFor(async () => expect(await w.goldNow()).toBe(before + 20));
    expect((await w.stateNow()).stash!.items).toEqual([expect.objectContaining({ key: 'Schwert', source: 'captive' })]);
    expect((await card()).textContent).toContain('Sold to slavers for 20 gc. His equipment is yours.');
    // taken back here, it can be booked again: the sale stands on the server
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => expect(await w.goldNow()).toBe(before));
    expect(await screen.findByRole('button', { name: 'Book the sale' })).toBeTruthy();
  });

  it('an error of the server is said, and nothing is booked', async () => {
    const w = await world('undead', { theirs: true });
    const user = userEvent.setup();
    at(w.aftermath);
    await user.click(await screen.findByRole('button', { name: 'Decide his fate…' }, { timeout: 5000 }));
    // meanwhile Ben has settled it by hand
    w.c.enrolments[0]!.data = captiveSave(data, 'merc', 'The Iron Ravens', 'Greta', null).data;
    const sheet = screen.getByRole('dialog', { name: 'What becomes of Greta?' });
    await user.click(within(sheet).getByRole('radio', { name: /gain a Zombie/ }));
    const models = (await w.stateNow()).models.length;
    await user.click(within(sheet).getByRole('button', { name: 'Do it' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Nothing was agreed\. That is no longer open/);
    expect(screen.queryByRole('region', { name: 'Captives' })).toBeNull();
    expect((await w.stateNow()).models).toHaveLength(models);
  });

  it('exchange him for one of theirs: both ends in the book once it is agreed', async () => {
    const w = await world('undead', { mine: true, theirs: true });
    const user = userEvent.setup();
    const page = at(w.aftermath);
    const greta = within(await card()).getByRole('listitem', { name: 'Greta' });
    await user.click(within(greta).getByRole('button', { name: 'Decide his fate…' }));
    const sheet = screen.getByRole('dialog', { name: 'What becomes of Greta?' });
    await user.click(within(sheet).getByRole('radio', { name: /Exchange him/ }));
    expect(within(sheet).getByLabelText('In return for').textContent).toBe('Morkar');
    await user.click(within(sheet).getByRole('button', { name: 'Send the offer' }));
    expect(await screen.findByText(/You ask Morkar in exchange/)).toBeTruthy();
    const deal = w.srv.state.captiveDeals[0]!;
    deal.status = 'accepted';
    page.unmount();
    at(w.aftermath);
    await user.click(await screen.findByRole('button', { name: 'Book the exchange' }, { timeout: 5000 }));
    await waitFor(async () => expect(captiveBooked(await w.stateNow(), deal.id)).toBe(true));
    expect((await w.stateNow()).models.some((m) => m.captive)).toBe(false);
    // one line for both men
    expect(within(await card()).getAllByRole('listitem')).toHaveLength(1);
  });
});

describe('the captive’s player, on the roster', () => {
  it('sees the ransom, cannot pay what he has not, and pays: gold off, his man back', async () => {
    const w = await world('undead', { mine: true });
    const before = await w.goldNow();
    const user = userEvent.setup();
    w.theyDeal({ gold: before + 5 });
    const page = at(`/warbands/${w.mine}`);
    const line = within(await card()).getByRole('listitem', { name: 'Morkar' });
    expect(line.textContent).toContain('Morkar: captive of The Iron Ravens');
    expect(line.textContent).toContain('5 gc too little');
    expect(within(line).getByRole('button', { name: `Pay ${before + 5} gc` })).toHaveProperty('disabled', true);
    page.unmount();

    w.srv.state.captiveDeals[0]!.gold = 30;
    at(`/warbands/${w.mine}`);
    await user.click(await screen.findByRole('button', { name: 'Pay 30 gc' }, { timeout: 5000 }));
    await waitFor(async () => expect(await w.goldNow()).toBe(before - 30));
    expect((await w.stateNow()).models.some((m) => m.captive)).toBe(false);
    expect(w.srv.state.captiveDeals[0]!.status).toBe('accepted');
  });

  it('rejects it: nothing changes', async () => {
    const w = await world('undead', { mine: true });
    const before = await w.goldNow();
    w.theyDeal({ gold: 30 });
    at(`/warbands/${w.mine}`);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Reject' }, { timeout: 5000 }));
    expect(await screen.findByText(/You rejected their offer \(30 gc\)/)).toBeTruthy();
    expect(await w.goldNow()).toBe(before);
    expect((await w.stateNow()).models.some((m) => m.captive)).toBe(true);
    expect(w.srv.state.captiveDeals[0]!.status).toBe('rejected');
  });

  it('reads that he never returned, and why', async () => {
    const w = await world('undead', { mine: true });
    w.theyDeal({ kind: 'sold', gold: 20, status: 'accepted' });
    at(`/warbands/${w.mine}`);
    expect(await screen.findByText(/Never returned: sold to slavers by The Iron Ravens/)).toBeTruthy();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Write him off' }));
    await waitFor(async () => expect((await w.stateNow()).models.some((m) => m.uid === w.me.uid)).toBe(false));
    expect(JSON.stringify((await w.stateNow()).fallen!.at(-1))).toContain('Morkar');
  });

  it('may still enter by hand how it ended, and sets no games to miss for a captive', async () => {
    const w = await world('undead', { mine: true });
    const user = userEvent.setup();
    at(`/warbands/${w.mine}`);
    await user.click(within(await card()).getByRole('button', { name: 'Settled at the table…' }));
    expect(screen.getByRole('dialog', { name: 'Captivity · Morkar' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getAllByRole('button', { name: /^Morkar/ })[0]!);
    expect(await screen.findByRole('button', { name: 'Captivity of Morkar: how it ended' })).toBeTruthy();
    expect(screen.getByText('Held captive')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Next battles' })).toBeNull();
  });
});
