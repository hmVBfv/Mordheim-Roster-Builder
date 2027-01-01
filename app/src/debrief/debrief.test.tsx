/* The debrief after a battle (C4): four questions, each answer a public note of one warband; shown again it changes those notes. Against
   the stand-in server (sync/fakeSync.ts). */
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
import { wishOptions } from './debrief.ts';

const E1 = '11111111-1111-4111-8111-111111111111';
const E2 = '22222222-2222-4222-8222-222222222222';
const totals = (save: unknown) => stageTotals(ctxOf(data, readSave(data, save)!));
const single = () => sampleSave().models.filter((m) => (Number(m.qty) || 1) === 1);

/** The sample warband with names one can pick: Ulrich leads, Magda sat this one out. */
const saveOf = (name: string) => {
  const s = { ...sampleSave(), name };
  const heroes = s.models.filter((m) => (Number(m.qty) || 1) === 1);
  heroes[0]!.name = `Ulrich of ${name}`;
  heroes[1]!.name = `Magda of ${name}`;
  heroes[1]!.sitsOut = true;
  return writeSave(ctxOf(data, s));
};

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

/** A closed battle: Kai's own "Penitents" against Ben's "Skrittle". Ben's man put Ulrich out of action in turn 1. */
async function afterwards() {
  const me = { ...KAI, totp: false };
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
    role: 'player',
    others: [
      { player: 'Anna', data: saveOf('Penitents') },
      { player: 'Ben', data: saveOf('Skrittle') },
    ],
  });
  const b = srv.addBattle(c.id);
  const [penitents, skrittle] = b.participants.map((p) => p.warbandId) as [string, string];
  c.enrolments.find((e) => e.warbandId === penitents)!.playerId = KAI.id;
  srv.entryElsewhere(b.id, {
    id: E1,
    turn: 1,
    kind: 'casualty',
    author: 'Anna',
    payload: {
      victim: { warbandId: penitents, uid: single()[0]!.uid, idx: 0, name: 'Ulrich of Penitents', grade: 'hero' },
      attacker: { warbandId: skrittle, name: 'Ogre Bodyguard', grade: 'hench' },
      note: '',
    },
  });
  srv.entryElsewhere(b.id, { id: E2, turn: 2, kind: 'event', author: 'Anna', payload: { text: 'The gate falls.' } });
  b.status = 'closed';
  b.closedAt = '2026-10-04T13:00:00.000Z';
  return { srv, c, b, penitents, skrittle, user: userEvent.setup() };
}
const open = async (t: Awaited<ReturnType<typeof afterwards>>, query = '') => {
  render(
    <MemoryRouter initialEntries={[`/campaign/${t.c.id}/battles/${t.b.id}${query}`]}>
      <AppRoutes />
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { level: 1, name: 'Battle 1' });
};
const sheet = () => screen.getByRole('dialog', { name: /^Debrief · Battle 1 · Penitents/ });
const group = (name: string) => within(within(sheet()).getByRole('group', { name }));
/** The sheet, once the notes are there. */
const ready = async () => {
  await screen.findByRole('group', { name: 'Mood in camp' });
};
const pressed = () =>
  within(sheet())
    .getAllByRole('button', { pressed: true })
    .map((x) => x.textContent);
const button = (name: string) => within(sheet()).getByRole('button', { name }) as HTMLButtonElement;
const notesThere = (t: Awaited<ReturnType<typeof afterwards>>) =>
  [...t.srv.state.notes.values()].filter((n) => !n.deleted);

describe('Debrief', () => {
  it('four taps write four public notes of the warband; shown again they are changed, not doubled', async () => {
    const t = await afterwards();
    await open(t);
    await t.user.click(await screen.findByRole('button', { name: 'Debrief' }));
    await ready();
    // who fought: not who sat it out
    const ulrich = await group('Warrior of the battle').findByRole('button', { name: 'Ulrich of Penitents' });
    expect(group('Warrior of the battle').queryByRole('button', { name: /^Magda/ })).toBeNull();
    expect(button('Save').disabled).toBe(true);
    // newest first
    expect(
      group('The moment to remember')
        .getAllByRole('button')
        .map((x) => x.textContent),
    ).toEqual([
      'Turn 2 · The gate falls',
      'Turn 1 · Ulrich of Penitents (Penitents) was put out of action by Ogre Bodyguard (Skrittle)',
      'Something else…',
    ]);
    await t.user.click(ulrich);
    await t.user.click(group('The moment to remember').getByRole('button', { name: /^Turn 1/ }));
    await t.user.click(button('Vengeful'));
    await t.user.click(button('Revenge on Ogre Bodyguard (Skrittle)'));
    await t.user.click(button('New blood'));
    // two wishes, no more
    expect(button('More wyrdstone').disabled).toBe(true);
    await t.user.click(button('Save'));

    await waitFor(() => expect(notesThere(t)).toHaveLength(4));
    const base = { battleId: t.b.id, turn: null, visibility: 'public', warbandId: t.penitents };
    const byTag = Object.fromEntries(notesThere(t).map((n) => [n.tag, n]));
    expect(byTag.mvp).toMatchObject({
      ...base,
      kind: 'scene',
      text: 'Warrior of the battle: Ulrich of Penitents.',
      mentions: [{ warbandId: t.penitents, uid: single()[0]!.uid, name: 'Ulrich of Penitents' }],
    });
    expect(byTag.memory).toMatchObject({
      ...base,
      kind: 'scene',
      protocolEntryId: E1,
      text: 'The moment to remember: Ulrich of Penitents (Penitents) was put out of action by Ogre Bodyguard (Skrittle).',
    });
    expect(byTag.memory!.mentions).toHaveLength(2);
    expect(byTag.mood).toMatchObject({ ...base, kind: 'general', text: 'Mood in camp: vengeful.' });
    expect(byTag.wish).toMatchObject({
      ...base,
      kind: 'hook',
      text: 'What they want next: revenge on Ogre Bodyguard (Skrittle); new blood.',
    });

    // opened again: the answers are there; one changed, one taken back
    await t.user.click(screen.getByRole('button', { name: 'Debrief' }));
    await waitFor(() => expect(button('Vengeful').getAttribute('aria-pressed')).toBe('true'));
    expect(pressed()).toEqual([
      'Ulrich of Penitents',
      'Turn 1 · Ulrich of Penitents (Penitents) was put out of action by Ogre Bodyguard (Skrittle)',
      'Vengeful',
      'Revenge on Ogre Bodyguard (Skrittle)',
      'New blood',
    ]);
    expect(within(sheet()).queryByRole('button', { name: 'Skip' })).toBeNull();
    await t.user.click(button('Wary'));
    await t.user.click(button('New blood'));
    await t.user.click(button('Revenge on Ogre Bodyguard (Skrittle)'));
    await t.user.click(button('Save'));
    await waitFor(() => expect(notesThere(t)).toHaveLength(3));
    await waitFor(() =>
      expect(notesThere(t).find((n) => n.tag === 'mood')).toMatchObject({
        id: byTag.mood!.id,
        text: 'Mood in camp: wary.',
      }),
    );
    expect(
      notesThere(t)
        .map((n) => n.tag)
        .sort(),
    ).toEqual(['memory', 'mood', 'mvp']);
    // read under its question, not as a "Note"
    const protocol = screen.getByRole('list', { name: 'Protocol' });
    await waitFor(() => expect(protocol.textContent).toContain('Mood in camp'));
    expect(protocol.textContent).toContain('Wary');
    expect(protocol.textContent).not.toContain('Mood in camp: wary');
  });

  it('something else is a line of text; without a connection the answer waits on the phone', async () => {
    const t = await afterwards();
    await open(t);
    await t.user.click(await screen.findByRole('button', { name: 'Debrief' }));
    await ready();
    t.srv.state.down = true;
    await t.user.click(button('Something else…'));
    expect(button('Save').disabled).toBe(true);
    await t.user.type(within(sheet()).getByLabelText('What was it?'), 'The ferryman laughed');
    await t.user.click(button('Save'));
    await waitFor(async () => expect(await db.outbox.toArray()).toHaveLength(1));
    expect((await db.outbox.toArray())[0]!.body).toMatchObject({
      tag: 'memory',
      text: 'The moment to remember: The ferryman laughed.',
      protocolEntryId: null,
      mentions: [],
      warbandId: t.penitents,
    });
    // and it is shown as the answer
    await t.user.click(screen.getByRole('button', { name: 'Debrief' }));
    await waitFor(() =>
      expect((within(sheet()).getByLabelText('What was it?') as HTMLInputElement).value).toBe('The ferryman laughed'),
    );
  });

  it('“Open for you” leads to the sheet; “Skip” takes the line away on this device', async () => {
    const t = await afterwards();
    const view = render(
      <MemoryRouter initialEntries={[`/campaign/${t.c.id}`]}>
        <AppRoutes />
      </MemoryRouter>,
    );
    const line = await screen.findByRole('link', { name: /Debrief · Battle 1 · Penitents/ });
    expect(line.textContent).toContain('Four taps for the chronicle');
    await t.user.click(line);
    await waitFor(() => expect(sheet().hasAttribute('open')).toBe(true));
    await t.user.click(button('Skip'));
    // the sheet closes first, and that takes a moment
    await waitFor(() => expect(localStorage.getItem(`debrief-skip:${t.b.id}:${t.penitents}`)).toBe('1'));
    view.unmount();
    render(
      <MemoryRouter initialEntries={[`/campaign/${t.c.id}`]}>
        <AppRoutes />
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { name: 'Open for you' });
    expect(screen.queryByRole('link', { name: /Debrief/ })).toBeNull();
  });
});

describe('what they want next', () => {
  it('offers revenge, the dead of the round, the captives and the district, then the three that always are', () => {
    const s = structuredClone(readSave(data, saveOf('Penitents'))!);
    const [ulrich, magda] = s.models.filter((m) => (Number(m.qty) || 1) === 1);
    magda!.captive = { by: 'Skrittle', round: 2 };
    const side = { wb: 'x', grade: 'hero', value: null };
    s.campaign!.casualties = [
      {
        id: 1,
        round: 2,
        battleId: 1,
        victim: { uid: ulrich!.uid, name: 'Ulrich of Penitents', ...side },
        attacker: { uid: null, name: 'Rat', ...side },
        result: 'dead',
        detail: '',
        fallenId: null,
        note: '',
      },
      {
        id: 2,
        round: 1,
        battleId: 0,
        victim: { uid: 99, name: 'Long dead', ...side },
        attacker: { uid: null, name: 'Rat', ...side },
        result: 'dead',
        detail: '',
        fallenId: null,
        note: '',
      },
    ];
    const hit = (turn: number, name: string, warbandId?: string) => ({
      id: `${turn}${name}`,
      turn,
      author: 'a',
      createdAt: '',
      updatedAt: '',
      kind: 'casualty' as const,
      payload: { victim: { warbandId: 'w1', uid: 1, name: 'x' }, attacker: { warbandId, name }, note: '' },
    });
    expect(
      wishOptions({
        warbandId: 'w1',
        round: 2,
        names: { w1: 'Penitents', w2: 'Skrittle' },
        entries: [
          hit(1, 'Skritch', 'w2'),
          hit(2, 'Skritch', 'w2'),
          hit(2, 'Skrittle', 'w2'),
          hit(3, 'A ghoul'),
          hit(4, 'Nibb', 'w2'),
          hit(4, 'Own man', 'w1'),
        ],
        state: s,
        data,
        district: { name: 'Market Square', held: false },
      }),
    ).toEqual([
      'Revenge on Skritch (Skrittle)',
      'Revenge on Skrittle',
      'Revenge on A ghoul',
      'Avenge Ulrich of Penitents',
      'Free Magda of Penitents',
      'Take Market Square',
      'More wyrdstone',
      'New blood',
      'Lie low and heal',
    ]);
  });
});
