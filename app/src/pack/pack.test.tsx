/* The AI pack and the style guide (phase 4b4a): a leader's prompt for whoever
   writes the next chapter – the battle in story order, what changed, the
   canon, the world, the background with its hard rules, the style – made on
   the leader's device from what the app already reads. Against the stand-in
   server (sync/fakeSync.ts). */
import * as core from '@mordheim/core';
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
import { createFakeSync, type FakeRole } from '../sync/fakeSync.ts';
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
beforeAll(async () => {
  await import('./PackSheet.tsx');
  await import('./StyleSection.tsx');
}, SCREENS_MS);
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
  vi.restoreAllMocks();
  await db.warbands.clear();
  await db.meta.clear();
  await db.outbox.clear();
});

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

interface Bits {
  uid: number;
  name?: string;
  profile?: unknown;
}
const STYLE = 'German, past tense, close third person. No dice, no game terms.';
const STAT_KEY = '1:stat:ws';
const DIED_KEY = '1:died:hans';

/** A campaign with one closed battle, as a leader sees it: Anna's warband is marked (a death, an advance she explained), Ben's is not. */
function scene(role: FakeRole = 'leader', o: { totp?: boolean } = {}) {
  const srv = server({ totp: o.totp ?? true });
  const anna = saveOf('The Grey Penitents') as { canon?: unknown; story?: unknown; models: Bits[] };
  const hero = anna.models[0]!;
  hero.name = 'Ulrich';
  hero.profile = {
    name_de: 'Ulrich der Graue',
    name_en: 'Ulrich the Grey',
    voice: 'few words, all of them orders',
    origin: 'Stirland',
  };
  anna.canon = { name_de: 'Die Grauen Büßer', name_en: 'The Grey Penitents' };
  anna.story = {
    explain: { [STAT_KEY]: 'He learned it the hard way.' },
    interludes: { '1': 'They buried Hans by the river.' },
  };
  const c = srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    role,
    others: [
      { player: 'Anna', data: anna, role: role === 'leader' ? 'player' : 'leader' },
      { player: 'Ben', data: saveOf('Clan Skrittle') },
    ],
  });
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
  b.participants[0]!.outcome = 'victory';
  b.participants[1]!.outcome = 'defeat';
  srv.entryElsewhere(b.id, {
    id: '11111111-1111-4111-8111-111111111111',
    turn: 3,
    kind: 'event',
    payload: { text: 'The ferry burns.' },
    author: 'Anna',
  });
  srv.entryElsewhere(b.id, {
    id: '22222222-2222-4222-8222-222222222222',
    turn: 4,
    kind: 'casualty',
    author: 'Ben',
    payload: {
      victim: { warbandId: b.participants[1]!.warbandId, uid: null, name: 'Grot' },
      attacker: { warbandId: b.participants[0]!.warbandId, uid: hero.uid, name: 'Ulrich' },
      note: '',
    },
  });
  srv.noteFrom(c.id, { author: 'Kai', text: 'Bolt the doors.', battleId: b.id, turn: 2, kind: 'quote' });
  srv.noteFrom(c.id, {
    author: 'Ben',
    text: 'Skritch eyes the captain.',
    battleId: b.id,
    turn: 1,
    kind: 'scene',
    visibility: 'sealed',
  });
  srv.noteFrom(c.id, {
    author: 'Kai',
    text: 'LEADER-ONLY plan: the ferryman turns on them.',
    battleId: b.id,
    turn: 5,
    kind: 'general',
    visibility: 'leader',
  });
  srv.noteFrom(c.id, { author: 'Anna', text: 'Two quiet days at the Blind Cat.', kind: 'general' });
  b.status = 'closed';
  b.closedAt = '2026-10-04T13:00:00.000Z';
  // Anna's mark after the battle, with the changes frozen into it
  const e = c.enrolments[0]!;
  e.tags = [
    ...(e.tags ?? []),
    {
      id: 'tag-anna-1',
      kind: 'after_battle',
      rev: 1,
      round: b.round,
      battleId: b.id,
      totals: totals(e.data),
      createdBy: 'Anna',
      createdAt: '2026-10-04T14:00:00.000Z',
      changes: [
        {
          kind: 'died',
          uid: 77,
          name: 'Hans',
          changeKey: DIED_KEY,
          payload: { hero: true },
          eventRef: null,
          unexplained: true,
        },
        {
          kind: 'stat',
          uid: hero.uid,
          name: 'Ulrich',
          changeKey: STAT_KEY,
          payload: { stat: 'WS', before: 4, after: 5 },
          eventRef: null,
          unexplained: false,
        },
      ],
    },
  ];
  // the world
  const ferry = srv.factionFrom(c.id, {
    nameEn: 'The Ferrymen',
    nameDe: 'Die Fährleute',
    publicStatus: 'hold the Stir crossing',
  });
  srv.npcFrom(c.id, { nameEn: 'Old Marek', factionId: ferry.id, publicStatus: 'alive' });
  srv.reputationFrom(c.id, { warbandId: e.warbandId, factionId: ferry.id, delta: -2, reason: 'burned the ferry' });
  // the background: a hidden person, a hinted thread, a started place; a plan, a GM note and a scenario idea stay out
  srv.backgroundFrom(c.id, {
    kind: 'figure',
    title: 'The Pale Man',
    truth: 'He is the ferryman’s brother.',
    status: 'active',
    reveal: 'hidden',
  });
  srv.backgroundFrom(c.id, {
    kind: 'thread',
    title: 'The eel coin',
    truth: 'The Countess pays the ferrymen.',
    playersKnow: 'A coin with an eel on it.',
    status: 'active',
    reveal: 'hint',
    hintLimits: 'a coin, an eel, wet money',
  });
  srv.backgroundFrom(c.id, {
    kind: 'place',
    title: 'The Old Mill',
    truth: 'It was a smugglers’ cellar.',
    status: 'active',
    reveal: 'revealed',
  });
  srv.backgroundFrom(c.id, {
    kind: 'thread',
    title: 'PLANNED-ONLY thread',
    truth: 'Not started yet.',
    status: 'planned',
    reveal: 'hidden',
  });
  srv.backgroundFrom(c.id, {
    kind: 'gm_note',
    title: 'GM-ONLY note',
    truth: 'Remember the dice.',
    status: 'active',
    reveal: 'hidden',
  });
  srv.backgroundFrom(c.id, {
    kind: 'scenario',
    title: 'SCENARIO-IDEA',
    truth: 'A siege.',
    status: 'active',
    reveal: 'hidden',
  });
  // a scenario released to the battle, a chapter written before it, the style
  srv.scenarioFrom(c.id, {
    title: 'Fog on the Stir',
    body: 'The ferry is dark: no shooting beyond 8".',
    battleId: b.id,
  });
  const ch = '0000000c-0000-4000-8000-000000000000';
  srv.state.chapters.set(ch, {
    id: ch,
    campaignId: c.id,
    refKey: 'prologue',
    kind: 'prologue',
    publishedOn: '2026-06-21',
    createdAt: '2026-10-09T10:00:00.000Z',
    updatedAt: '2026-10-09T10:00:00.000Z',
    de: {
      label: 'Prolog',
      title: 'Auf Flügeln aus Feuer',
      icDate: '',
      place: '',
      victor: '',
      text: 'Die Fähre kam aus dem Nebel.',
    },
    en: null,
  });
  srv.state.positions.set(`chapter:${ch}`, {
    campaignId: c.id,
    itemType: 'chapter',
    itemId: ch,
    segment: 'pre',
    pos: '05',
    movedBy: 'user-anna',
    movedAt: '2026-10-09T10:00:00.000Z',
  });
  srv.styleFrom(c.id, STYLE);
  return { srv, c, b };
}

/** The pack sheet, opened and filled. */
async function openPack(user: ReturnType<typeof userEvent.setup>) {
  const button = await screen.findByRole('button', { name: 'AI pack…' });
  await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false)); // the timeline has come
  await user.click(button);
  const sheet = await screen.findByRole('dialog', { name: 'AI pack' });
  const prompt = (await within(sheet).findByLabelText('The prompt, as it will be copied')) as HTMLTextAreaElement;
  return { sheet, prompt };
}

describe('the AI pack', () => {
  it('hands the leaders’ plan of this battle to the writer as direction – not the plan of another battle', async () => {
    const { srv, c } = scene();
    srv.planFrom(c.id, 1, 'The ferrymen turn on the Caravan halfway across.');
    srv.planFrom(c.id, 2, 'PLAN-OF-BATTLE-2: the quay collapses.');
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { sheet, prompt } = await openPack(user);
    expect(prompt.value).toContain('## The leaders’ plan ⚑');
    expect(prompt.value).toContain('The ferrymen turn on the Caravan halfway across.');
    expect(prompt.value).not.toContain('PLAN-OF-BATTLE-2');
    await userEvent.setup().click(within(sheet).getByRole('checkbox', { name: /The leaders’ plan/ }));
    await waitFor(() =>
      expect(
        (within(sheet).getByLabelText('The prompt, as it will be copied') as HTMLTextAreaElement).value,
      ).not.toContain('The ferrymen turn on the Caravan'),
    );
  });

  it('carries the backstory that precedes the battle, as part of the story so far; what tells of this battle or a later one stays out', async () => {
    const { srv, c } = scene();
    srv.backstoryFrom(c.id, [
      { heading: 'Before the war', battleNo: null, text: 'The Silver Caravan left Nuln in the spring.' },
      { heading: 'Battle 1 – the ferry', battleNo: 1, text: 'BACKSTORY-THIS-BATTLE: told in a chapter already.' },
      { heading: 'Battle 2 – the quay', battleNo: 2, text: 'BACKSTORY-LATER: has not happened yet.' },
    ]);
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { sheet, prompt } = await openPack(user);
    const t = prompt.value;
    expect(t).toContain('### Backstory — before the app');
    expect(t).toContain('#### Before the war');
    expect(t).toContain('The Silver Caravan left Nuln in the spring.');
    expect(t).not.toContain('BACKSTORY-THIS-BATTLE');
    expect(t).not.toContain('BACKSTORY-LATER');
    expect(t.indexOf('### Backstory — before the app')).toBeGreaterThan(t.indexOf('## The story so far'));
    // the story part counts it with the chapters, and without that part it is gone
    expect(within(sheet).getByRole('checkbox', { name: /The story so far \(2\)/ })).toBeTruthy();
    await userEvent.setup().click(within(sheet).getByRole('checkbox', { name: /The story so far/ }));
    await waitFor(() =>
      expect(
        (within(sheet).getByLabelText('The prompt, as it will be copied') as HTMLTextAreaElement).value,
      ).not.toContain('Before the war'),
    );
  });

  it('a leader gets the battle in story order, with all that goes with it – and nothing only leaders may read', async () => {
    const { c } = scene();
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { sheet, prompt } = await openPack(user);
    const t = prompt.value;
    expect(t.split('\n')[0]).toBe('<!-- mordheim-ai-pack format=8 kind=battle -->');
    expect(t).toContain('# The Hel Fenn Campaign — Battle 1: Hel Fenn ferry');
    // what the records say at a glance stands before the warbands, the writer told to keep to it
    expect(t).toContain('Lines under ‘At a glance’ are computed from the records');
    expect(t).toContain(
      '## At a glance (derived from the records)\n\n- The battle ran 4 turns.\n- First blood: Ulrich (The Grey Penitents) put Grot out of action in turn 4.',
    );
    expect(t.indexOf('## At a glance')).toBeGreaterThan(t.indexOf('## Who fought'));
    expect(t.indexOf('## At a glance')).toBeLessThan(t.indexOf('## The warbands'));
    // who fought, the scenario
    expect(t).toMatch(/\*\*The Grey Penitents\*\*.*played by Anna.*Victory/);
    expect(t).toMatch(/\*\*Clan Skrittle\*\*.*played by Ben.*Defeat/);
    expect(t).toContain('### The scenario: Fog on the Stir');
    expect(t).toContain('no shooting beyond 8".');
    // the battle in the order of the timeline: the sealed scene opened, the quote verbatim, the protocol
    expect(t).toContain('Skritch eyes the captain.');
    expect(t).toMatch(/\(sealed, opened\)/);
    expect(t).toContain('> Bolt the doors.');
    expect(t).toContain('The ferry burns.');
    expect(t).toMatch(/Grot.*put out of action by Ulrich/);
    expect(t.indexOf('Skritch eyes the captain.')).toBeLessThan(t.indexOf('> Bolt the doors.'));
    expect(t.indexOf('> Bolt the doors.')).toBeLessThan(t.indexOf('The ferry burns.'));
    // what changed: the frozen changes of the mark, with the player's explanation and the deed
    expect(t).toContain('## Aftermath');
    expect(t).toMatch(/\*\*Hans\*\*.*no recorded cause/);
    expect(t).toContain('He learned it the hard way.');
    expect(t).toMatch(/In this battle: put Grot out of action/);
    expect(t).toContain('They buried Hans by the river.');
    // canon: the warband and the warrior the battle touched, with his voice
    expect(t).toContain(
      '| Ulrich the Grey | Ulrich der Graue | voice: few words, all of them orders; origin: Stirland | The Grey Penitents |',
    );
    expect(t).toContain('Die Grauen Büßer');
    // the world, the notes of the round, the chapters, the style
    expect(t).toContain('The Ferrymen');
    expect(t).toContain('Old Marek');
    expect(t).toContain('Two quiet days at the Blind Cat.');
    expect(t).toContain('### The last chapter in full: Prolog · Auf Flügeln aus Feuer');
    expect(t).toContain('Die Fähre kam aus dem Nebel.');
    expect(t).toContain(STYLE);
    // the background carries its rule; leaders’ own words stay out
    expect(t).toMatch(/### The Pale Man \(person\)\s+Rule: HIDDEN/);
    expect(t).toMatch(/### The eel coin \(thread\)\s+Rule: HINT ONLY.*a coin, an eel, wet money/);
    expect(t).toMatch(/### The Old Mill \(place\)\s+Rule: REVEALED/);
    expect(t).toContain('He is the ferryman’s brother.');
    for (const out of ['LEADER-ONLY', 'PLANNED-ONLY', 'GM-ONLY', 'SCENARIO-IDEA']) expect(t).not.toContain(out);
    // what is missing is told, not hidden
    const gaps = within(sheet).getByRole('list', { name: 'Gaps in the material' });
    expect(
      within(gaps).getByText(
        'Clan Skrittle has not been marked after this battle: its aftermath is missing, and its warriors are listed as they are now.',
      ),
    ).toBeTruthy();
    expect(within(sheet).getByText(/characters · about .* tokens/)).toBeTruthy();
    // the notes only leaders can read are counted, not shown
    expect(within(sheet).getByText('1 leaders’ note stays out')).toBeTruthy();
  });

  it('what was typed with a casualty reaches the writer', async () => {
    const { srv, c, b } = scene();
    srv.entryElsewhere(b.id, {
      id: '33333333-3333-4333-8333-333333333333',
      turn: 5,
      kind: 'casualty',
      author: 'Ben',
      payload: {
        victim: { warbandId: b.participants[1]!.warbandId, uid: null, name: 'Snikch' },
        attacker: { warbandId: b.participants[0]!.warbandId, uid: null, name: 'Magda' },
        note: 'cut down at the well',
      },
    });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { prompt } = await openPack(user);
    expect(prompt.value).toMatch(/Snikch.*was put out of action by Magda.* — cut down at the well/);
    // without a note nothing is added
    expect(prompt.value).toMatch(/Grot.*was put out of action by Ulrich \(The Grey Penitents\)\n/);
  });

  it('lists the warriors as they were marked after the battle, not as they are now, and what became of each casualty', async () => {
    const { srv, c, b } = scene();
    const e = c.enrolments[0]!;
    // version 1 was marked; since then Ulrich fell in a later battle and the others took names
    const marked = structuredClone(e.data) as {
      models: Bits[];
      campaign?: Record<string, unknown>;
    };
    const hero = marked.models[0]!;
    marked.campaign = {
      on: true,
      round: b.round,
      districts: {},
      battles: [{ id: 1, round: b.round, serverId: b.id }],
      casualties: [
        {
          id: 2,
          round: b.round,
          battleId: 1,
          victim: { uid: hero.uid, name: 'Ulrich', wb: 'merc', grade: 'hero', value: 60 },
          attacker: { uid: null, name: 'Skritch', wb: 'skaven', grade: '', value: null },
          result: 'injured',
          detail: 'Captured, held by Clan Skrittle',
          code: '61',
          fallenId: null,
          note: '',
          injury: { hero: { code: '61', dice: 61, captured: { fate: 'held' } } },
        },
      ],
    };
    const now = structuredClone(marked);
    now.models = now.models.filter((m) => m.uid !== hero.uid);
    Object.assign((now.campaign!.casualties as Record<string, unknown>[])[0]!, {
      detail: 'Captured, then ransomed for 40 gc',
    });
    const mark = e.tags!.at(-1)!;
    mark.rev = 7;
    e.versions = { 7: marked };
    e.data = now;
    srv.entryElsewhere(b.id, {
      id: '44444444-4444-4444-8444-444444444444',
      turn: 6,
      kind: 'casualty',
      author: 'Ben',
      payload: {
        victim: { warbandId: e.warbandId, uid: hero.uid, name: 'Ulrich' },
        attacker: { name: '', env: true },
        note: '',
      },
    });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { sheet, prompt } = await openPack(user);
    const t = prompt.value;
    expect(srv.state.calls).toContain(`GET /campaigns/${c.id}/warbands/${e.warbandId}`);
    const table = t.slice(t.indexOf('## The warbands'), t.indexOf('## The battle, in story order'));
    expect(table).toContain('### The Grey Penitents (');
    expect(table).toMatch(/Came out with rating \d+, \d+ models?, -?\d+ gc/);
    expect(table).toMatch(/\| Ulrich der Graue \| [^|]+ · Hero \|/);
    expect(table).toContain('### Clan Skrittle (');
    // the outcome comes from the newest version: the ransom was paid after the mark
    expect(t).toContain(
      '| 6 | Ulrich (The Grey Penitents) | the surroundings | – | 61 – Captured, then ransomed for 40 gc |',
    );
    // Ben has not taken the battle over yet
    expect(t).toContain('| 4 | Grot (Clan Skrittle) | Ulrich (The Grey Penitents) | – | not rolled yet |');
    expect(t.indexOf('## Casualties and what became of them')).toBeGreaterThan(
      t.indexOf('## The battle, in story order'),
    );
    const gaps = within(sheet).getByRole('list', { name: 'Gaps in the material' });
    expect(within(gaps).getByText(/^\d+ warriors still carry their unit’s name\.$/)).toBeTruthy();
    expect(within(gaps).queryByText(/The Grey Penitents/)).toBeNull();
  });

  it('without the marked version it lists the warriors as they are now, and says so', async () => {
    const { c } = scene();
    c.enrolments[0]!.tags!.at(-1)!.rev = 7; // nothing behind it
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { sheet, prompt } = await openPack(user);
    expect(prompt.value).toContain('| Ulrich der Graue |');
    expect(
      within(sheet).getByText(
        'The Grey Penitents: the version marked after this battle could not be read, so its warriors are listed as they are now.',
      ),
    ).toBeTruthy();
  });

  it('says whom a note tells of; the quote keeps its speaker alone', async () => {
    const { srv, c, b } = scene();
    const who = (...names: string[]) => names.map((name, i) => ({ warbandId: 'w', uid: i + 1, name }));
    srv.noteFrom(c.id, {
      author: 'Ben',
      text: 'They held the stairs.',
      battleId: b.id,
      turn: 3,
      kind: 'scene',
      mentions: who('Champion', 'Otto'),
    });
    srv.noteFrom(c.id, {
      author: 'Kai',
      text: 'Never again.',
      battleId: b.id,
      turn: 3,
      kind: 'quote',
      mentions: who('Otto'),
    });
    srv.noteFrom(c.id, { author: 'Anna', text: 'A quiet drink.', kind: 'general', mentions: who('Magda') });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { prompt } = await openPack(user);
    expect(prompt.value).toContain('- Scene (turn 3, Ben) (with Champion, Otto): They held the stairs.');
    expect(prompt.value).toContain('- Quote (turn 3, Otto):\n> Never again.');
    expect(prompt.value).toContain('- Note (Anna) (with Magda): A quiet drink.');
  });

  it('tells a moment by its name, and how somebody went out of action', async () => {
    const { srv, c, b } = scene();
    const who = (...names: string[]) => names.map((name, i) => ({ warbandId: 'w', uid: i + 1, name }));
    const moment = {
      author: 'Ben',
      battleId: b.id,
      turn: 3,
      kind: 'scene',
      tag: 'deed',
      mentions: who('Otto', 'Magda'),
    };
    srv.noteFrom(c.id, { ...moment, text: 'Heroic deed: Otto, Magda.' });
    srv.noteFrom(c.id, { ...moment, text: 'They held the stairs.' });
    srv.entryElsewhere(b.id, {
      id: '33333333-3333-4333-8333-333333333333',
      turn: 5,
      kind: 'casualty',
      author: 'Ben',
      payload: {
        victim: { warbandId: b.participants[1]!.warbandId, uid: null, name: 'Snikch' },
        attacker: { warbandId: b.participants[0]!.warbandId, uid: null, name: 'Magda' },
        note: 'at the well',
        how: ['crit', 'melee'],
      },
    });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { prompt } = await openPack(user);
    // the sentence the app wrote would only say it twice
    expect(prompt.value).toContain('- Heroic deed (turn 3, Ben): Otto, Magda\n');
    expect(prompt.value).toContain('- Heroic deed (turn 3, Ben) (with Otto, Magda): They held the stairs.');
    expect(prompt.value).toMatch(
      /Snikch.* by Magda \(The Grey Penitents\) – in close combat, critical hit — at the well/,
    );
    expect(prompt.value).toMatch(/\| 5 \| Snikch.*\| Magda.*\| in close combat, critical hit \|/);
    expect(prompt.value).toMatch(/\| 4 \| Grot.*\| Ulrich \(The Grey Penitents\) \| – \|/);
  });

  it('says what was played and who attacked; a quote added after closing stands in its turn (C5)', async () => {
    const { srv, c, b } = scene();
    Object.assign(b, { scenario: '', scenarioName: 'Surprise Attack', attackerId: b.participants[1]!.warbandId });
    srv.entryElsewhere(b.id, {
      id: '44444444-4444-4444-8444-444444444444',
      turn: 5,
      kind: 'event',
      author: 'Anna',
      payload: { text: 'Clan Skrittle routed in turn 5', routOf: b.participants[1]!.warbandId },
    });
    b.participants[1]!.outcome = 'routed';
    const late = srv.noteFrom(c.id, {
      author: 'Kai',
      text: 'Said in turn two.',
      battleId: b.id,
      turn: 2,
      kind: 'quote',
    });
    late.createdAt = '2026-10-06T10:00:00.000Z';
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { prompt } = await openPack(user);
    const md = prompt.value;
    expect(md).toContain('Scenario: Surprise Attack – Clan Skrittle attacked, The Grey Penitents defended.');
    expect(md).not.toContain('### The scenario');
    // the turn of the rout comes from the entry
    expect(md).toContain('- Clan Skrittle routed in turn 5.');
    const at2 = md.indexOf('> Said in turn two.');
    expect(at2).toBeGreaterThan(md.indexOf('### The course of the battle'));
    expect(at2).toBeLessThan(md.indexOf('The ferry burns.'));
  });

  it('carries what a player wrote since the last version: an interlude comes after the mark (C5)', async () => {
    const { srv, c } = scene();
    const e = c.enrolments[0]!;
    const save = e.data as { story: Record<string, unknown> };
    const at0 = '2026-10-04T15:00:00.000Z';
    srv.state.warbands.set(e.warbandId, {
      id: e.warbandId,
      headRev: 1,
      versions: [{ rev: 1, data: save, createdAt: at0, source: 'import' }],
      archivedAt: null,
      seq: 1,
      copiedFrom: null,
      createdAt: at0,
      owner: 'user-anna',
      draft: {
        baseRev: 1,
        data: { ...save, story: { ...save.story, interludes: { '1': 'They drank to Hans.' } } },
        device: 'd',
        updatedAt: at0,
        seq: 1,
      },
    });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { prompt } = await openPack(user);
    expect(prompt.value).toContain('They drank to Hans.');
  });

  it('tells the players’ debrief in a part of its own, and nowhere else', async () => {
    const { srv, c, b } = scene();
    const [mine] = b.participants;
    const answer = (tag: string, kind: string, text: string, o: object = {}) =>
      Object.assign(srv.noteFrom(c.id, { author: 'Anna', battleId: b.id, tag, kind, text }), {
        warbandId: mine!.warbandId,
        ...o,
      });
    answer('mood', 'general', 'Mood in camp: shaken.');
    answer('mood', 'general', 'Mood in camp: vengeful.', { updatedAt: '2030-01-01T00:00:00.000Z' });
    answer('memory', 'scene', 'The moment to remember: They held the stairs.');
    answer('wish', 'hook', 'What they want next: new blood.');
    answer('mvp', 'scene', 'Warrior of the battle: Otto.');
    srv.noteFrom(c.id, { author: 'Ben', battleId: b.id, turn: 3, tag: 'deed', text: 'They held the stairs.' });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { prompt } = await openPack(user);
    expect(prompt.value).toContain(
      '## The players’ debrief\n\n### The Grey Penitents\n\n- Warrior of the battle: Otto\n- The moment to remember: turn 3 – They held the stairs\n- Mood in camp: vengeful\n- What they want next: new blood\n',
    );
    for (const once of ['Warrior of the battle', 'Mood in camp', 'What they want next', 'new blood'])
      expect(prompt.value.split(once)).toHaveLength(2);
    expect(prompt.value).not.toContain('shaken');
  });

  it('the parts and the language are the leader’s to choose', async () => {
    const { c } = scene();
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { sheet, prompt } = await openPack(user);
    expect(prompt.value).toContain('Write the chapter in German.');
    expect(prompt.value).toContain(STYLE);
    await user.click(within(sheet).getByRole('checkbox', { name: /^Style/ }));
    await waitFor(() => expect(prompt.value).not.toContain(STYLE));
    await user.click(within(sheet).getByRole('checkbox', { name: /^Background/ }));
    await waitFor(() => expect(prompt.value).not.toContain('Rule: HIDDEN'));
    expect(prompt.value).not.toContain('He is the ferryman’s brother.');
    await user.click(within(sheet).getByRole('radio', { name: 'English' }));
    await waitFor(() => expect(prompt.value).toContain('Write the chapter in English.'));
    await user.click(within(sheet).getByRole('radio', { name: 'Both' }));
    await waitFor(() => expect(prompt.value).toContain('then give an English version'));
    // the parts that stay stand as they were
    expect(prompt.value).toContain('He learned it the hard way.');
  });

  it('a truth that becomes public only in a later battle goes in as hidden for the earlier one', async () => {
    const { srv, c, b } = scene();
    const later = srv.addBattle(c.id, { title: 'The siege', round: 2 });
    Object.assign(
      srv.backgroundFrom(c.id, {
        kind: 'thread',
        title: 'Early truth',
        truth: 'Told since the ferry.',
        status: 'active',
        reveal: 'revealed',
      }),
      { revealFromBattle: b.id },
    );
    Object.assign(
      srv.backgroundFrom(c.id, {
        kind: 'thread',
        title: 'Late truth',
        truth: 'Told only from the siege.',
        status: 'active',
        reveal: 'revealed',
      }),
      { revealFromBattle: later.id },
    );
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { sheet, prompt } = await openPack(user); // the latest battle first
    await waitFor(() => expect(prompt.value).toMatch(/# The Hel Fenn Campaign — Battle 2: The siege/));
    expect(prompt.value).toMatch(/### Late truth \(thread\)\s+Rule: REVEALED — public since Battle 2/);
    await user.selectOptions(within(sheet).getByLabelText('Battle'), b.id);
    // the field is made anew for the other battle, once its material has come
    await waitFor(() =>
      expect((within(sheet).getByLabelText('The prompt, as it will be copied') as HTMLTextAreaElement).value).toMatch(
        /# The Hel Fenn Campaign — Battle 1: Hel Fenn ferry/,
      ),
    );
    const now = (within(sheet).getByLabelText('The prompt, as it will be copied') as HTMLTextAreaElement).value;
    expect(now).toMatch(/### Early truth \(thread\)\s+Rule: REVEALED — public since Battle 1/);
    expect(now).toMatch(/### Late truth \(thread\)\s+Rule: HIDDEN/);
  });

  it('copies the prompt as it is shown, and saves it as a .md file named for the battle', async () => {
    const { c } = scene();
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { sheet, prompt } = await openPack(user);
    await user.click(within(sheet).getByRole('button', { name: 'Copy prompt' }));
    expect(await within(sheet).findByText('Prompt copied. Paste it into a chat with Claude.')).toBeTruthy();
    expect(await navigator.clipboard.readText()).toBe(prompt.value);
    // the download: a Blob behind an anchor with a name
    const blobs: Blob[] = [];
    const names: string[] = [];
    URL.createObjectURL = (b: Blob | MediaSource) => {
      blobs.push(b as Blob);
      return 'blob:pack';
    };
    URL.revokeObjectURL = () => undefined;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    await user.click(within(sheet).getByRole('button', { name: 'Download .md' }));
    expect(names).toEqual(['the-hel-fenn-campaign-battle-1-ai-pack.md']);
    const text = await new Promise<string>((ok) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.readAsText(blobs[0]!);
    });
    expect(text).toBe(prompt.value);
    expect(blobs[0]!.type).toBe('text/markdown');
  });

  it('the sheet is made anew each time: a change of the style shows when it opens again', async () => {
    const { srv, c } = scene();
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const first = await openPack(user);
    expect(first.prompt.value).toContain(STYLE);
    await user.click(within(first.sheet).getByRole('button', { name: 'Close' }));
    srv.styleFrom(c.id, 'English, present tense.');
    await user.click(screen.getByRole('button', { name: 'AI pack…' }));
    await waitFor(() =>
      expect(
        (
          within(screen.getByRole('dialog', { name: 'AI pack' })).getByLabelText(
            'The prompt, as it will be copied',
          ) as HTMLTextAreaElement
        ).value,
      ).toContain('English, present tense.'),
    );
  });

  it('only leaders have it; a player or viewer does not even see the button', async () => {
    const { c } = scene('player');
    at(`/campaign/${c.id}/timeline`);
    await screen.findByRole('list', { name: 'Timeline' });
    expect(screen.queryByRole('button', { name: 'AI pack…' })).toBeNull();
  });

  it('a leader without the authenticator is offered it too (ADR 0030)', async () => {
    const { c } = scene('leader', { totp: false });
    at(`/campaign/${c.id}/timeline`);
    await screen.findByRole('list', { name: 'Timeline' });
    expect(await screen.findByRole('button', { name: 'AI pack…' })).toBeTruthy();
  });

  it('says beside the button what an AI pack is (K12)', async () => {
    const { c } = scene('leader');
    at(`/campaign/${c.id}/timeline`);
    await screen.findByRole('button', { name: 'AI pack…' });
    expect(screen.getByText(/AI pack: one prompt with the material of a battle/)).toBeTruthy();
  });

  it('with no battle yet it is made for the prologue', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents') }],
    });
    at(`/campaign/${c.id}/timeline`);
    const { sheet, prompt } = await openPack(userEvent.setup());
    expect(prompt.value).toContain('# The Hel Fenn Campaign — The prologue');
    expect(within(sheet).getByRole<HTMLInputElement>('radio', { name: /^A battle/ }).disabled).toBe(true);
    expect(within(sheet).getByRole<HTMLInputElement>('radio', { name: /^The prologue/ }).checked).toBe(true);
  });
});

describe('the AI pack for more than a battle (C6)', () => {
  const field = (sheet: HTMLElement) =>
    within(sheet).getByLabelText<HTMLTextAreaElement>('The prompt, as it will be copied');
  const headings = (md: string) => [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  /** What the sheet saves, instead of a download. */
  function downloads() {
    const files: { name: string; blob: Blob }[] = [];
    let last: Blob;
    URL.createObjectURL = (b: Blob | MediaSource) => {
      last = b as Blob;
      return 'blob:pack';
    };
    URL.revokeObjectURL = () => undefined;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      files.push({ name: this.download, blob: last });
    });
    return files;
  }

  /** The scene above, and a second battle after it: Hans fell in the first, and what the players want next is said. */
  function campaign() {
    const s = scene();
    const { srv, c, b } = s;
    const anna = c.enrolments[0]!;
    // Anna's save as it is today: her own record of battle 1, where a second hero fell
    let st = readSave(data, anna.data)!;
    st = { ...st, campaign: { ...st.campaign, on: true, round: 1, districts: {} } };
    const hans = st.models[1]!.uid;
    st = core.setModelName(ctxOf(data, st), hans, 'Hans');
    st = core.addBattle(ctxOf(data, st), { round: 1, outcome: 'Victory' });
    st = core.addCasualty(ctxOf(data, st), {
      victim: { uid: hans, name: 'Hans' },
      attacker: { name: 'Skritch', wb: 'skaven' },
      battleId: (st.campaign!.battles as { id: number }[])[0]!.id,
    } as core.CasualtyInput);
    const fell = st.campaign!.casualties!.at(-1)!.id;
    st = core.injure(ctxOf(data, st), hans, { hero: { code: '11-15' } }, { casualtyId: fell });
    // the version marked before all that, in the stand-in's count (its newest is always 1)
    anna.versions = { 5: anna.data };
    for (const t of anna.tags!) t.rev = 5;
    anna.data = writeSave(ctxOf(data, st));
    c.round = 1;
    srv.noteFrom(c.id, {
      author: 'Anna',
      text: 'Ulrich dreams of the ferry.',
      battleId: b.id,
      kind: 'scene',
      mentions: [{ warbandId: anna.warbandId, uid: st.models[0]!.uid, name: 'Ulrich' }],
    });
    srv.noteFrom(c.id, { author: 'Ben', text: 'Who paid the ferrymen?', battleId: b.id, kind: 'hook' });
    srv.noteFrom(c.id, {
      author: 'Ben',
      text: 'What they want next: revenge on Ulrich.',
      battleId: b.id,
      kind: 'hook',
      tag: 'wish',
    });
    srv.noteFrom(c.id, {
      author: 'Kai',
      text: 'LEADER-ONLY thread: the Countess.',
      kind: 'hook',
      visibility: 'leader',
    });
    const second = srv.addBattle(c.id, { title: 'The mill', round: 2 });
    Object.assign(second, { scenarioName: 'Skirmish', attackerId: anna.warbandId });
    srv.noteFrom(c.id, {
      author: 'Kai',
      text: 'SEALED-STILL: I go for the mill.',
      battleId: second.id,
      kind: 'hook',
      visibility: 'sealed',
    });
    srv.draftFrom(c.id, { title: 'Die Mühle', text: 'DRAFT-TEXT', label: 'Kapitel 2' });
    return { ...s, second, anna };
  }

  it('the prologue: who came to Mordheim, the background not further than that, the chapters there are', async () => {
    const { srv, c, b, anna } = campaign();
    Object.assign(
      srv.backgroundFrom(c.id, {
        kind: 'thread',
        title: 'Early truth',
        truth: 'Told from the ferry.',
        status: 'active',
        reveal: 'revealed',
      }),
      { revealFromBattle: b.id },
    );
    const today = structuredClone(anna.data) as { story: { prologue?: string } };
    today.story.prologue = 'They came up the river with the last barge.';
    anna.data = today;
    anna.tags = [
      {
        ...anna.tags!.find((t) => t.kind === 'after_battle')!,
        id: 'tag-start',
        kind: 'start',
        rev: 5,
        round: 0,
        battleId: null,
      },
      ...anna.tags!.filter((t) => t.kind !== 'start'),
    ];
    const files = downloads();
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { sheet } = await openPack(user);
    await user.click(within(sheet).getByRole('radio', { name: /^The prologue/ }));
    await waitFor(() => expect(field(sheet).value).toContain('# The Hel Fenn Campaign — The prologue'));
    const t = field(sheet).value;
    expect(headings(t)).toEqual([
      'World',
      'The warbands',
      'The prologue so far',
      'Canon',
      'Background — hard rules ⚑',
      'Style',
    ]);
    expect(t).toContain('They came up the river with the last barge.');
    expect(t).toContain('### Prolog · Auf Flügeln aus Feuer\n\nDie Fähre kam aus dem Nebel.');
    expect(t).toMatch(/### Early truth \(thread\)\s+Rule: HIDDEN/);
    // from the version it began with: the man who fell since is there, without the name he got later
    expect(t).toMatch(/\| Ulrich der Graue \| .*Hero/);
    const cast = t.slice(t.indexOf('### The Grey Penitents'), t.indexOf('### Clan Skrittle'));
    const began = readSave(data, anna.versions![5])!;
    expect(cast.match(/^\| (?!Warrior|---)/gm)).toHaveLength(
      began.models.length + (began.hired ?? []).length + (began.dp ?? []).length,
    );
    expect(t).not.toContain('Hans');
    expect(t).not.toContain('Record');
    // there is no battle to choose, and no part of one
    expect(within(sheet).queryByLabelText('Battle')).toBeNull();
    expect(within(sheet).queryByRole('checkbox', { name: /Aftermath/ })).toBeNull();
    await user.click(within(sheet).getByRole('button', { name: 'Download .md' }));
    await user.click(within(sheet).getByRole('button', { name: 'Download .json' }));
    expect(files.map((f) => f.name)).toEqual([
      'the-hel-fenn-campaign-prologue-ai-pack.md',
      'the-hel-fenn-campaign-prologue-ai-pack.json',
    ]);
  });

  it('the campaign so far: both battles, the lives, who fell, the open threads and the chapters, as text and as data', async () => {
    const { c, anna } = campaign();
    const files = downloads();
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { sheet } = await openPack(user);
    await user.click(within(sheet).getByRole('radio', { name: /^The campaign so far/ }));
    await waitFor(() => expect(field(sheet).value).toContain('# The Hel Fenn Campaign — The campaign so far'));
    const t = field(sheet).value;
    expect(headings(t)).toEqual([
      'Where the campaign stands',
      'The battles',
      'The warbands',
      'Open threads',
      'The chapters',
      'World',
      'Canon',
      'Background — hard rules ⚑',
      'Style',
    ]);
    expect(t).toContain('After battle 1.');
    expect(t).toMatch(/### Battle 1: Hel Fenn ferry\n\nScenario: Fog on the Stir[^]*?- The battle ran 4 turns\./);
    expect(t).toMatch(
      /### Battle 2: The mill\n\nScenario: Skirmish – The Grey Penitents attacked, Clan Skrittle defended\.[^]*?Still being fought/,
    );
    expect(t).toMatch(/\*\*Ulrich\*\*[^]*?He learned it the hard way\./);
    expect(t).toContain('- Battle 1 · note by Anna: “Ulrich dreams of the ferry.”');
    expect(t).toMatch(/#### The fallen\n\n- Hans \(.+\) fell.* Slain by Skritch\./);
    // the newest thread first
    expect(t).toContain(
      '## Open threads\n\n- What they want next (Battle 1, Ben): Revenge on Ulrich\n- Open thread (Battle 1, Ben): Who paid the ferrymen?\n',
    );
    expect(t).toContain('- Prolog · Auf Flügeln aus Feuer — published\n- Kapitel 2 · Die Mühle — draft');
    expect(within(sheet).getByText('2 leaders’ notes stay out')).toBeTruthy();

    await user.click(within(sheet).getByRole('button', { name: 'Download .json' }));
    expect(files[0]!.name).toBe('the-hel-fenn-campaign-so-far-ai-pack.json');
    expect(files[0]!.blob.type).toBe('application/json');
    const raw = await files[0]!.blob.text();
    const j = core.packJsonSchema.parse(JSON.parse(raw));
    if (j.kind !== 'campaign') throw new Error(j.kind);
    expect(j.battles.map((x) => x.title)).toEqual(['Hel Fenn ferry', 'The mill']);
    expect(j.warbands[0]!.fallen!.map((f) => f.name)).toEqual(['Hans']);
    for (const text of [t, raw]) {
      for (const out of ['LEADER-ONLY', 'SEALED-STILL', 'DRAFT-TEXT', 'PLANNED-ONLY', 'GM-ONLY'])
        expect(text).not.toContain(out);
      // nobody's account
      for (const m of c.members) expect(text).not.toMatch(new RegExp(`\\b${m.userId}\\b`));
    }

    // without the lives and without Anna's warriors
    await user.click(within(sheet).getByRole('checkbox', { name: /^Lives/ }));
    expect(field(sheet).value).not.toContain('#### Lives');
    await user.click(within(sheet).getByRole('checkbox', { name: 'The Grey Penitents' }));
    expect(field(sheet).value).not.toContain('Hans');
    expect(field(sheet).value).toContain('| The Grey Penitents |');
    expect(anna.data).toBeTruthy();
  });

  it('reads the campaign once, one warband after the other, and says how far it is', async () => {
    const { srv, c, anna } = campaign();
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { sheet } = await openPack(user);
    srv.state.calls.length = 0;
    // the last warband answers only when it may
    const answer = globalThis.fetch;
    let open = () => {};
    const gate = new Promise<void>((ok) => (open = ok));
    const ben = c.enrolments[1]!.warbandId;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes(`/warbands/${ben}`)) await gate;
      return answer(input, init);
    });
    await user.click(within(sheet).getByRole('radio', { name: /^The campaign so far/ }));
    expect(await within(sheet).findByText('Reading 2 of 2 warbands…')).toBeTruthy();
    open();
    await waitFor(() => expect(field(sheet).value).toContain('The campaign so far'));
    const asked = () => srv.state.calls.filter((x) => x.endsWith(`/warbands/${anna.warbandId}`)).length;
    // the newest version and the one marked after the battle
    const once = asked();
    expect(once).toBe(2);
    await user.click(within(sheet).getByRole('radio', { name: /^A battle/ }));
    await user.click(within(sheet).getByRole('radio', { name: /^The campaign so far/ }));
    await waitFor(() => expect(field(sheet).value).toContain('The campaign so far'));
    expect(asked()).toBe(once);
  });

  it('a battle as data: the same choice, and no word only leaders may read', async () => {
    const { c, b } = scene();
    const files = downloads();
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const { sheet } = await openPack(user);
    await user.click(within(sheet).getByRole('checkbox', { name: /^Background/ }));
    await user.click(within(sheet).getByRole('button', { name: 'Download .json' }));
    expect(files[0]!.name).toBe('the-hel-fenn-campaign-battle-1-ai-pack.json');
    const raw = await files[0]!.blob.text();
    const j = core.packJsonSchema.parse(JSON.parse(raw));
    if (j.kind !== 'battle') throw new Error(j.kind);
    expect(j.format).toBe(core.PACK_FORMAT);
    expect(j.battle).toMatchObject({ round: 1, title: 'Hel Fenn ferry', scenario: 'Fog on the Stir', turns: 4 });
    expect(j.warbands.map((w) => w.uid)).toEqual(b.participants.map((p) => p.warbandId));
    expect(j.protocol.map((x) => x.text)).toContain('The ferry burns.');
    expect(j).not.toHaveProperty('background');
    for (const out of ['LEADER-ONLY', 'He is the ferryman’s brother.', 'user-', `"${KAI.id}"`])
      expect(raw).not.toContain(out);
  });

  it('says when a pack is long, and what can go', async () => {
    const { srv, c } = campaign();
    const user = userEvent.setup();
    at(`/campaign/${c.id}/timeline`);
    const first = await openPack(user);
    await user.click(within(first.sheet).getByRole('radio', { name: /^The campaign so far/ }));
    await waitFor(() => expect(field(first.sheet).value).toContain('The campaign so far'));
    expect(within(first.sheet).getByText(/about [\d,]+ words/)).toBeTruthy();
    expect(within(first.sheet).queryByText(/^Long:/)).toBeNull();
    await user.click(within(first.sheet).getByRole('button', { name: 'Close' }));
    srv.styleFrom(c.id, 'word '.repeat(core.LONG_PACK));
    const { sheet } = await openPack(user);
    await user.click(within(sheet).getByRole('radio', { name: /^The campaign so far/ }));
    expect(await within(sheet).findByText('Long: leave out “Lives” or pick fewer warbands.')).toBeTruthy();
  });
});

describe('the style guide', () => {
  const manage = (id: string) => at(`/campaign/${id}/manage`);

  it('a leader writes it; it is saved for the campaign, and read back', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents') }],
    });
    const user = userEvent.setup();
    manage(c.id);
    const box = (await screen.findByLabelText('Instructions for the writer')) as HTMLTextAreaElement;
    await waitFor(() => expect(box.disabled).toBe(false)); // it waits for what the server has
    const save = screen.getByRole('button', { name: 'Save the style' });
    expect(save.hasAttribute('disabled')).toBe(true); // nothing changed yet
    await user.click(box);
    await user.paste(STYLE);
    await user.click(save);
    expect(await screen.findByText('Style guide saved.')).toBeTruthy();
    expect(srv.state.styles.get(c.id)).toMatchObject({ text: STYLE, updatedBy: 'Kai' });
    expect(save.hasAttribute('disabled')).toBe(true);
  });

  it('quick choices sit in a closed fold and write lines into the text, which the leader can still edit', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents') }],
    });
    const user = userEvent.setup();
    manage(c.id);
    const box = (await screen.findByLabelText('Instructions for the writer')) as HTMLTextAreaElement;
    await waitFor(() => expect(box.disabled).toBe(false));
    const fold = screen.getByText('Quick choices').closest('details')!;
    expect(fold.open).toBe(false); // the page stays calm until asked
    await user.click(screen.getByText('Quick choices'));
    const german = screen.getByRole('button', { name: 'German' });
    expect(german.getAttribute('aria-pressed')).toBe('false');
    await user.click(german);
    expect(box.value).toBe('Language: German.');
    expect(german.getAttribute('aria-pressed')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'English' }));
    expect(box.value).toBe('Language: English.'); // one language, not two
    await user.click(screen.getByRole('button', { name: 'No dice' }));
    await user.click(screen.getByRole('button', { name: 'No game terms' }));
    expect(box.value.split('\n')).toEqual(['Language: English.', 'Keep out: dice.', 'Keep out: game terms.']);
    await user.click(screen.getByRole('button', { name: 'No dice' }));
    expect(box.value).not.toMatch(/dice/);
    await user.click(screen.getByRole('button', { name: 'Save the style' }));
    expect(await screen.findByText('Style guide saved.')).toBeTruthy();
    expect(srv.state.styles.get(c.id)!.text).toBe('Language: English.\nKeep out: game terms.');
  });

  it('shows what is there, and what the leader has typed is not overwritten by what arrives', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents') }],
    });
    srv.styleFrom(c.id, STYLE);
    manage(c.id);
    const box = (await screen.findByLabelText('Instructions for the writer')) as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toBe(STYLE));
    expect(screen.getByText(/Last saved by Anna\./)).toBeTruthy();
  });

  it('another leader changed it meanwhile: theirs is shown, with why', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents') }],
    });
    srv.styleFrom(c.id, STYLE);
    const user = userEvent.setup();
    manage(c.id);
    const box = (await screen.findByLabelText('Instructions for the writer')) as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toBe(STYLE));
    await user.clear(box);
    await user.click(box);
    await user.paste('My version.');
    srv.styleFrom(c.id, 'Theirs.', 'Anna'); // another leader got in first
    await user.click(screen.getByRole('button', { name: 'Save the style' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /Anna changed the style guide while you were editing it/,
    );
    expect(box.value).toBe('Theirs.');
    expect(srv.state.styles.get(c.id)!.text).toBe('Theirs.');
  });

  it('offline it shows the last text it saw, says so, and cannot be saved', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents') }],
    });
    srv.styleFrom(c.id, STYLE);
    const user = userEvent.setup();
    const first = manage(c.id);
    const box = (await screen.findByLabelText('Instructions for the writer')) as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toBe(STYLE));
    first.unmount();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    manage(c.id);
    const again = (await screen.findByLabelText('Instructions for the writer')) as HTMLTextAreaElement;
    await waitFor(() => expect(again.value).toBe(STYLE));
    expect(await screen.findByText('You are offline – this needs the connection.')).toBeTruthy();
    await user.type(again, ' More.');
    expect(screen.getByRole('button', { name: 'Save the style' }).hasAttribute('disabled')).toBe(true);
    expect(srv.state.styles.get(c.id)!.text).toBe(STYLE);
  });
});
