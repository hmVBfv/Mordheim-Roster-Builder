/* A moment of the battle (C3): who and what, picked with two taps, kept as a
   public note – for leaders and players, with or without a connection – and
   how somebody went out of action. Against the stand-in server
   (sync/fakeSync.ts). */
import { ctxOf, stageTotals, writeSave } from '@mordheim/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSession, signedIn } from '../account/session.ts';
import { ME as KAI } from '../account/testServer.ts';
import { AppRoutes } from '../app/App.tsx';
import { db } from '../db/db.ts';
import { momentText, onlyNames } from '../notes/api.ts';
import { readSave } from '../sync/engine.ts';
import { createFakeSync } from '../sync/fakeSync.ts';
import { stopSync } from '../sync/runner.ts';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { howText } from './api.ts';
import { enqueue, flushOutbox } from './outbox.ts';

const E1 = '11111111-1111-4111-8111-111111111111';
const totals = (save: unknown) => stageTotals(ctxOf(data, readSave(data, save)!));

/** The sample warband with names one can pick: Ulrich leads, Magda sits this one out. */
const saveOf = (name: string, tweak: (s: ReturnType<typeof sampleSave>) => void = () => undefined) => {
  const s = { ...sampleSave(), name };
  const single = s.models.filter((m) => (Number(m.qty) || 1) === 1);
  single[0]!.name = `Ulrich of ${name}`;
  single[1]!.name = `Magda of ${name}`;
  single[1]!.sitsOut = true;
  tweak(s);
  return writeSave(ctxOf(data, s));
};
const ulrichUid = sampleSave().models.filter((m) => (Number(m.qty) || 1) === 1)[0]!.uid;

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
const clear = async () => {
  await db.warbands.clear();
  await db.meta.clear();
  await db.outbox.clear();
};
beforeEach(clear);
afterEach(async () => {
  cleanup();
  stopSync();
  resetSession();
  localStorage.clear();
  await clear();
});

/** An open battle at turn 2: Kai's own "Penitents" against Ben's "Skrittle"; Kai leads or plays. */
async function table(role: 'leader' | 'player' | 'viewer') {
  const me = { ...KAI, totp: role === 'leader' };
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
      return srv.handle(
        init?.method ?? 'GET',
        path,
        url.searchParams,
        init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
      );
    }),
  );
  signedIn({ stage: 'full', user: me });
  const c = srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    role,
    others: [
      { player: 'Anna', data: saveOf('Penitents') },
      { player: 'Ben', data: saveOf('Skrittle') },
    ],
  });
  const b = srv.addBattle(c.id);
  b.turn = 2;
  const [penitents, skrittle] = b.participants.map((p) => p.warbandId) as [string, string];
  c.enrolments.find((e) => e.warbandId === penitents)!.playerId = KAI.id;
  const casualty = () =>
    srv.entryElsewhere(b.id, {
      id: E1,
      turn: 1,
      kind: 'casualty',
      author: 'Anna',
      payload: {
        victim: { warbandId: penitents, uid: ulrichUid, idx: 0, name: 'Ulrich of Penitents', grade: 'hero' },
        attacker: { warbandId: skrittle, name: 'Ogre Bodyguard', grade: 'hench' },
        note: '',
      },
    });
  return { srv, c, b, penitents, skrittle, casualty, user: userEvent.setup() };
}
const open = async (t: Awaited<ReturnType<typeof table>>) => {
  render(
    <MemoryRouter initialEntries={[`/campaign/${t.c.id}/battles/${t.b.id}`]}>
      <AppRoutes />
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { level: 1, name: 'Battle 1' });
};
const button = (sheet: HTMLElement, name: string | RegExp) =>
  within(sheet).getByRole('button', { name }) as HTMLButtonElement;
const protocol = () => screen.getByRole('list', { name: 'Protocol' });

describe('+ Moment', () => {
  it('a player picks who and what, and saves: it is a public note that reads by itself', async () => {
    const t = await table('player');
    await open(t);
    await t.user.click(screen.getByRole('button', { name: '+ Moment' }));
    const sheet = screen.getByRole('dialog', { name: 'A moment · turn 2' });
    const ulrich = await within(sheet).findByRole('button', { name: 'Ulrich of Penitents' });
    // who stays away is there, grey and last; the other warbands fold out
    expect(button(sheet, 'Magda of Penitents (sits out)').disabled).toBe(true);
    expect(within(sheet).queryByRole('group', { name: 'Skrittle' })).toBeNull();
    expect(button(sheet, 'Save').disabled).toBe(true);
    await t.user.click(ulrich);
    expect(button(sheet, 'Save').disabled).toBe(true);
    await t.user.click(button(sheet, 'Blunder'));
    await t.user.click(button(sheet, 'Heroic deed'));
    expect(button(sheet, 'Blunder').getAttribute('aria-pressed')).toBe('false');
    await t.user.click(button(sheet, 'Save'));

    await waitFor(() => expect(t.srv.state.notes.size).toBe(1));
    expect([...t.srv.state.notes.values()]).toMatchObject([
      {
        battleId: t.b.id,
        turn: 2,
        kind: 'scene',
        tag: 'deed',
        text: 'Heroic deed: Ulrich of Penitents.',
        visibility: 'public',
        mentions: [{ warbandId: t.penitents, uid: ulrichUid, name: 'Ulrich of Penitents' }],
        protocolEntryId: null,
      },
    ]);
    const line = await within(protocol()).findByText('Ulrich of Penitents');
    expect(line.closest('li')!.textContent).toMatch(/^Heroic deed · turn 2 · Kai/);
    expect(protocol().textContent).not.toMatch(/Scene|With /);
  });

  it('takes up to four, from the other warbands too, and a few words', async () => {
    const t = await table('player');
    await open(t);
    await t.user.click(screen.getByRole('button', { name: '+ Moment' }));
    const sheet = screen.getByRole('dialog', { name: 'A moment · turn 2' });
    await within(sheet).findByRole('button', { name: 'Ulrich of Penitents' });
    await t.user.click(button(sheet, 'Others…'));
    await t.user.click(button(sheet, 'Ulrich of Skrittle'));
    const free = () =>
      within(within(sheet).getByRole('group', { name: 'Penitents' }))
        .getAllByRole('button')
        .filter((b) => !(b as HTMLButtonElement).disabled && b.getAttribute('aria-pressed') === 'false');
    for (let i = 0; i < 3; i++) await t.user.click(free()[0]!);
    expect(free()).toEqual([]);
    await t.user.click(button(sheet, 'Table laugh'));
    await t.user.type(within(sheet).getByLabelText('A few words (optional)'), 'They tripped over each other.');
    await t.user.click(button(sheet, 'Save'));
    await waitFor(() => expect(t.srv.state.notes.size).toBe(1));
    const [n] = [...t.srv.state.notes.values()];
    expect(n).toMatchObject({ kind: 'general', tag: 'laugh', text: 'They tripped over each other.' });
    expect(n!.mentions).toHaveLength(4);
    expect(await within(protocol()).findByText(/^With Ulrich of Skrittle, /)).toBeTruthy();
  });

  it('picks from the version confirmed for the battle, not from what the roster became since', async () => {
    const t = await table('player');
    const e = t.c.enrolments.find((x) => x.warbandId === t.penitents)!;
    e.versions = { 1: saveOf('Penitents', (s) => void (s.models[0]!.name = 'Ulrich as he went in')) };
    t.b.participants[0]!.confirm = { rev: 1, at: '2026-10-04T10:00:00.000Z', by: 'Anna' } as never;
    await open(t);
    await t.user.click(screen.getByRole('button', { name: '+ Moment' }));
    const sheet = screen.getByRole('dialog', { name: 'A moment · turn 2' });
    expect(await within(sheet).findByRole('button', { name: 'Ulrich as he went in' })).toBeTruthy();
  });

  it('without a connection it waits on this device and goes when the server answers', async () => {
    const t = await table('player');
    await open(t);
    await t.user.click(screen.getByRole('button', { name: '+ Moment' }));
    const sheet = screen.getByRole('dialog', { name: 'A moment · turn 2' });
    await t.user.click(await within(sheet).findByRole('button', { name: 'Ulrich of Penitents' }));
    t.srv.state.down = true;
    await t.user.click(button(sheet, 'Lucky escape'));
    await t.user.click(button(sheet, 'Save'));
    expect(await within(protocol()).findByText(/on this phone/)).toBeTruthy();
    expect(await db.outbox.toArray()).toMatchObject([{ op: 'note.put', body: { tag: 'escape', kind: 'dice' } }]);
    expect(t.srv.state.notes.size).toBe(0);
    t.srv.state.down = false;
    expect(await flushOutbox(KAI.id)).toBe(1);
    expect([...t.srv.state.notes.values()]).toMatchObject([{ tag: 'escape' }]);
  });

  it('is not offered to a viewer', async () => {
    for (const status of ['open', 'closed'] as const) {
      const t = await table('viewer');
      t.b.status = status;
      await open(t);
      expect(screen.queryByRole('button', { name: '+ Moment' })).toBeNull();
      cleanup();
      await clear();
    }
  });

  it('is written down after closing too, with the turn it belongs to (C5)', async () => {
    const t = await table('player');
    Object.assign(t.b, { status: 'closed', closedAt: '2026-10-04T13:00:00.000Z', turn: 3 });
    await open(t);
    await t.user.click(screen.getByRole('button', { name: '+ Moment' }));
    const sheet = screen.getByRole('dialog', { name: 'A moment' });
    // the warriors are fetched when the sheet opens
    await t.user.click(await within(sheet).findByRole('button', { name: 'Ulrich of Penitents' }));
    await t.user.click(button(sheet, 'Blunder'));
    await t.user.selectOptions(within(sheet).getByLabelText('Turn'), '2');
    await t.user.click(button(sheet, 'Save'));
    await waitFor(() => expect([...t.srv.state.notes.values()]).toMatchObject([{ tag: 'blunder', turn: 2 }]));
  });
});

describe('a moment about a casualty', () => {
  it('a leader adds it from the entry: both sides are named, every warband is offered alike', async () => {
    const t = await table('leader');
    t.casualty();
    await open(t);
    await t.user.click(await within(protocol()).findByRole('button', { name: 'Add a moment' }));
    const sheet = screen.getByRole('dialog', { name: 'A moment · turn 1' });
    expect(within(sheet).getByRole('group', { name: 'Skrittle' })).toBeTruthy();
    expect(within(sheet).queryByRole('button', { name: 'Others…' })).toBeNull();
    for (const name of ['Ulrich of Penitents', 'Ogre Bodyguard'])
      expect(button(sheet, name).getAttribute('aria-pressed')).toBe('true');
    await t.user.click(button(sheet, 'Duel'));
    await t.user.click(button(sheet, 'Save'));
    await waitFor(() => expect(t.srv.state.notes.size).toBe(1));
    expect([...t.srv.state.notes.values()]).toMatchObject([
      {
        turn: 1,
        tag: 'duel',
        text: 'Duel: Ulrich of Penitents, Ogre Bodyguard.',
        protocolEntryId: E1,
        mentions: [{ uid: ulrichUid }, { uid: 0, name: 'Ogre Bodyguard' }],
      },
    ]);
  });

  it('a player finds it behind the ⋯ of the entry', async () => {
    const t = await table('player');
    t.casualty();
    await open(t);
    await t.user.click(await within(protocol()).findByRole('button', { name: /^More for Ulrich of Penitents/ }));
    await t.user.click(
      within(screen.getByRole('dialog', { name: 'Turn 1 · Out of action' })).getByRole('button', {
        name: 'Add a moment',
      }),
    );
    const sheet = await screen.findByRole('dialog', { name: 'A moment · turn 1' });
    // the other side stands in the other warband: its fold is open
    expect(button(sheet, 'Ogre Bodyguard').getAttribute('aria-pressed')).toBe('true');
  });

  it('written without a connection, it arrives after its entry – also when that was corrected since – and without it once it is taken out', async () => {
    const t = await table('leader');
    await open(t);
    t.srv.state.down = true;
    const item = { userId: KAI.id, campaignId: t.c.id, battleId: t.b.id };
    const entry = (text: string) => ({ turn: 2, kind: 'event', payload: { text } });
    await enqueue({ ...item, key: E1, op: 'entry.put', targetId: E1, body: entry('The gate falls.') });
    const nid = '22222222-2222-4222-8222-222222222222';
    await enqueue({
      ...item,
      key: nid,
      op: 'note.put',
      targetId: nid,
      body: {
        battleId: t.b.id,
        turn: 2,
        kind: 'scene',
        tag: 'fled',
        text: 'Fled: Otto.',
        visibility: 'public',
        mentions: [],
        protocolEntryId: E1,
      },
    });
    await enqueue({ ...item, key: E1, op: 'entry.put', targetId: E1, body: entry('The gate burns.') });
    expect((await db.outbox.orderBy('at').toArray()).map((i) => i.op)).toEqual(['entry.put', 'note.put']);
    // taken out before it was ever sent
    await t.user.click(await within(protocol()).findByRole('button', { name: 'Take out' }));
    await waitFor(async () => expect((await db.outbox.get(nid))!.body).toMatchObject({ protocolEntryId: null }));
  });
});

describe('how somebody went out of action', () => {
  it('a leader picks up to three ways; the entry says them, and a correction starts from them', async () => {
    const t = await table('leader');
    t.casualty();
    await open(t);
    await t.user.click(await within(protocol()).findByRole('button', { name: 'Correct' }));
    const sheet = screen.getByRole('dialog', { name: 'Correct the casualty' });
    for (const h of ['Critical hit', 'In close combat', 'On the charge']) await t.user.click(button(sheet, h));
    expect(button(sheet, 'Shot').disabled).toBe(true);
    await t.user.click(button(sheet, 'On the charge'));
    expect(button(sheet, 'Shot').disabled).toBe(false);
    await waitFor(() => expect(button(sheet, 'Save the correction').disabled).toBe(false));
    await t.user.click(button(sheet, 'Save the correction'));
    await waitFor(() => expect(t.b.entries[0]!.payload).toMatchObject({ how: ['crit', 'melee'] }));
    expect(await within(protocol()).findByText(/– in close combat, critical hit\./)).toBeTruthy();
    await t.user.click(within(protocol()).getByRole('button', { name: 'Correct' }));
    expect(
      button(screen.getByRole('dialog', { name: 'Correct the casualty' }), 'Critical hit').getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('says nothing where nobody said', () => {
    expect(howText({ victim: { name: 'Tik' }, attacker: null, note: '' })).toBe('');
  });
});

describe('the sentence of a moment', () => {
  it('reads by itself where tags are not known; where they are, the names are enough', () => {
    expect(momentText('spell', ['Otto'])).toBe('A spell: Otto.');
    expect(momentText('laugh', ['Otto', 'Grot'])).toBe('The table laughed: Otto, Grot.');
    const mentions = [{ warbandId: 'w', uid: 1, name: 'Otto' }];
    const n = { kind: 'scene' as const, tag: 'fled', mentions };
    expect(onlyNames({ ...n, text: 'Fled: Otto.' })).toBe('Otto');
    expect(onlyNames({ ...n, text: 'He ran.' })).toBeNull();
    // a tag of a newer app, and a note from before tags
    expect(onlyNames({ ...n, tag: 'mvp', text: 'Fled: Otto.' })).toBeNull();
    expect(onlyNames({ kind: 'scene', mentions, text: 'Fled: Otto.' })).toBeNull();
  });
});
