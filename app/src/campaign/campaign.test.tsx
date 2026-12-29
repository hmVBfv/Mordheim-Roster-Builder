/* Campaigns as players reach them (phase 4a1): the Campaign tab, starting a
   campaign, the overview, another player's warband to read, entering a
   warband (a copy), what a leader manages, and leaving – against the
   stand-in server (sync/fakeSync.ts). */
import {
  FORMAT,
  addSkill,
  addUnit,
  asPlanner,
  ctxOf,
  newWarband,
  stageTotals,
  writeSave,
  type WarbandState,
} from '@mordheim/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSession, signedIn } from '../account/session.ts';
import { ME as KAI } from '../account/testServer.ts';
import { AppRoutes } from '../app/App.tsx';
import { OwnRatingLine } from './RatingLines.tsx';
import { db, type StoredWarband } from '../db/db.ts';
import { newId } from '../db/ids.ts';
import { holdUnsaved } from '../db/unsaved.ts';
import { readSave, syncOnce } from '../sync/engine.ts';
import { WORTH_TIP } from '../roster/worth.ts';
import { createFakeSync } from '../sync/fakeSync.ts';
import { stopSync } from '../sync/runner.ts';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { unfoldGrades } from '../test/unfoldGrades.ts';

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
const T0 = '2026-10-05T10:00:00.000Z';
const saveOf = (name: string) => writeSave(ctxOf(data, { ...sampleSave(), name }));
const totals = (save: unknown) => stageTotals(ctxOf(data, readSave(data, save)!));
const record = (over: Partial<StoredWarband> = {}): StoredWarband => {
  const s = sampleSave();
  return {
    id: newId(),
    name: s.name!,
    wb: s.wb as string,
    wbName: 'Mercenaries',
    state: s,
    format: FORMAT,
    createdAt: T0,
    updatedAt: T0,
    ownerId: KAI.id,
    origin: 'save',
    ...over,
  };
};

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
beforeEach(async () => {
  await db.warbands.clear();
  await db.meta.clear();
});
afterEach(async () => {
  cleanup();
  stopSync();
  resetSession();
  localStorage.clear();
  await db.warbands.clear();
  await db.meta.clear();
});

/** The stand-in server behind fetch, signed in as Kai (with or without the authenticator). */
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

describe('the Campaign tab', () => {
  it('without a campaign: starting one needs no authenticator (ADR 0030)', async () => {
    server();
    at('/campaign');
    expect(await screen.findByText(/You are not part of a campaign yet/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start a campaign' })).toBeTruthy();
    expect(screen.queryByText(/needs the authenticator/)).toBeNull();
  });

  it('with the authenticator a campaign is started, and its starter manages it', async () => {
    const srv = server({ totp: true });
    const user = userEvent.setup();
    at('/campaign');
    await user.click(await screen.findByRole('button', { name: 'Start a campaign' }));
    const sheet = screen.getByRole('dialog', { name: 'Start a campaign' });
    await user.type(within(sheet).getByLabelText('Name of the campaign'), 'The Hel Fenn Campaign');
    await user.click(within(sheet).getByRole('button', { name: 'Start it' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'The Hel Fenn Campaign' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Manage' }).getAttribute('aria-current')).toBe('page');
    // what the campaign is at stands under the name; the role is a marked chip at the end of the line, a flag for a leader (report of 11.11.2026)
    const line = screen.getByText('Setup').closest('p')!;
    expect(line.textContent).not.toMatch(/you are/);
    const chip = within(line).getByText('Leader').closest('[data-role]') as HTMLElement;
    expect(chip.getAttribute('data-role')).toBe('leader');
    expect(chip.textContent).toBe('⚑ Leader');
    expect(line.lastElementChild).toBe(chip);
    expect([...srv.state.campaigns.values()].map((c) => c.name)).toEqual(['The Hel Fenn Campaign']);
  });

  it('a place of the lore can be chosen when it starts, and its name stands under the title (#66)', async () => {
    const srv = server({ totp: true });
    const user = userEvent.setup();
    at('/campaign');
    await user.click(await screen.findByRole('button', { name: 'Start a campaign' }));
    const sheet = screen.getByRole('dialog', { name: 'Start a campaign' });
    await user.type(within(sheet).getByLabelText('Name of the campaign'), 'The Hel Fenn Campaign');
    // optional: starts without a place, the choice is a region of the lore
    const place = await within(sheet).findByLabelText('Place (optional)');
    expect((place as HTMLSelectElement).value).toBe('');
    // a place below another names it, and nothing is pushed in with blanks before the name (report of 11.11.2026)
    const labels = within(place)
      .getAllByRole('option')
      .map((o) => o.textContent ?? '');
    expect(labels).toContain('Ostermark › Mordheim');
    expect(labels.every((l) => l === l.trim() && !/^[\s\u00A0]/.test(l))).toBe(true);
    await user.selectOptions(place, 'mordheim');
    await user.click(within(sheet).getByRole('button', { name: 'Start it' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'The Hel Fenn Campaign' })).toBeTruthy();
    expect([...srv.state.campaigns.values()].map((c) => c.place)).toEqual(['mordheim']);
    expect(await screen.findByText('Setup · Mordheim')).toBeTruthy();
  });

  /* Report of 11.11.2026: two warbands of one name – one made here, one that came back free from another campaign – looked the same in the sheet that
     enters a warband. Each says when it was made and last changed, and which is a copy. */
  it('tells two warbands of one name apart in the sheet that enters a warband: when each was made and changed, and which is a copy', async () => {
    const srv = server();
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player' });
    await db.warbands.add(
      record({
        id: 'a',
        name: 'The Silver Caravan',
        createdAt: '2026-10-03T12:00:00.000Z',
        updatedAt: '2026-10-20T12:00:00.000Z',
      }),
    );
    await db.warbands.add(
      record({
        id: 'b',
        name: 'The Silver Caravan',
        createdAt: '2026-11-02T12:00:00.000Z',
        updatedAt: '2026-11-02T12:00:00.000Z',
        origin: 'copy',
      }),
    );
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    await user.click(await screen.findByRole('button', { name: 'Enter a warband' }));
    const sheet = screen.getByRole('dialog', { name: 'Enter a warband' });
    const rows = within(sheet)
      .getAllByRole('radio')
      .map((r) => r.closest('label')!);
    expect(rows).toHaveLength(2);
    // the newest comes first; which is which is told by what each says
    const texts = rows.map((r) => r.textContent ?? '');
    const first = texts.find((x) => /Created 3 Oct/.test(x))!;
    const second = texts.find((x) => /Created 2 Nov/.test(x))!;
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(first).not.toBe(second);
    expect(first).toMatch(/Created 3 Oct, .*Updated 20 Oct, /);
    expect(second).toMatch(/Created 2 Nov, /);
    expect(second).not.toMatch(/Updated/);
    expect(second).toMatch(/A copy/);
    expect(first).not.toMatch(/A copy/);
  });

  it('the Campaign tab always shows the list, also with a single campaign (#75)', async () => {
    const srv = server();
    srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player' });
    at('/campaign');
    const one = await screen.findByRole('list', { name: 'Your campaigns' });
    expect(
      within(one)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['The Hel Fenn CampaignPlayer · Setup · 0 warbands']);
    expect(screen.getByRole('heading', { level: 1, name: 'Campaigns' })).toBeTruthy();
    cleanup();
    srv.addCampaign({ name: 'Summer in Sylvania', role: 'viewer', round: 3 });
    at('/campaign');
    // what the device remembered shows first; the server's list follows
    const list = await screen.findByRole('list', { name: 'Your campaigns' });
    await waitFor(() =>
      expect(
        within(list)
          .getAllByRole('link')
          .map((a) => a.textContent),
      ).toEqual([
        'Summer in SylvaniaViewer · After battle 3 · 0 warbands',
        'The Hel Fenn CampaignPlayer · Setup · 0 warbands',
      ]),
    );
  });

  /* Rob, 19.10.2026: every player files campaigns away in their own list, in a section of its own. */
  it('a campaign is archived in one’s own list and taken back', async () => {
    const srv = server();
    srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player' });
    srv.addCampaign({ name: 'Summer in Sylvania', role: 'viewer', round: 3 });
    const user = userEvent.setup();
    at('/campaign');
    const list = await screen.findByRole('list', { name: 'Your campaigns' });
    await waitFor(() => expect(within(list).getAllByRole('link')).toHaveLength(2));
    expect(screen.queryByRole('heading', { name: 'Archived' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Archive: Summer in Sylvania' }));
    const archived = await screen.findByRole('list', { name: 'Archived campaigns' });
    expect(
      within(archived)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Summer in SylvaniaViewer · After battle 3 · 0 warbands']);
    expect(within(screen.getByRole('list', { name: 'Your campaigns' })).getAllByRole('link')).toHaveLength(1);
    await waitFor(() => expect(srv.state.campaigns.get('campaign-2')!.archivedBy).toEqual([KAI.id]));
    // opened again with one campaign left in play: the list, with the archive in its own section
    cleanup();
    at('/campaign');
    expect(await screen.findByRole('list', { name: 'Archived campaigns' })).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 1, name: 'The Hel Fenn Campaign' })).toBeNull();
    cleanup();
    render(
      <MemoryRouter initialEntries={[{ pathname: '/campaign' }]}>
        <AppRoutes />
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole('button', { name: 'Back to the list: Summer in Sylvania' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Archived' })).toBeNull());
    expect(srv.state.campaigns.get('campaign-2')!.archivedBy).toEqual([]);
  });

  it('signed out: campaigns need the account', async () => {
    createFakeSync();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ user: null, pending: false }), {
            headers: { 'content-type': 'application/json' },
          }),
      ),
    );
    at('/campaign');
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeTruthy();
  });
});

describe('the overview', () => {
  it('the warbands entered with their player, type, state and frozen rating; another player’s opens to read', async () => {
    const srv = server();
    const anna = saveOf('The Grey Penitents');
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [
        { player: 'Anna', data: anna, role: 'leader' },
        { player: 'Ben', data: saveOf('Clan Skrittle'), pending: true },
      ],
    });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    const list = await screen.findByRole('list', { name: 'Warbands' });
    expect(
      within(list)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual([
      `The Grey PenitentsAnna · Mercenaries · Rating ${totals(anna).rating}✓ Start`,
      'Clan SkrittleBen · MercenariesWaiting for a leader',
    ]);
    expect(
      within(screen.getByRole('list', { name: 'Members' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Anna⚑ Leader', 'BenPlayer', 'KaiPlayer']); // leaders first, then players, each by name: as the server lists them
    expect(screen.queryByRole('link', { name: 'Manage' })).toBeNull();

    await user.click(within(list).getAllByRole('link')[0]!);
    expect(await screen.findByRole('heading', { level: 1, name: 'The Grey Penitents' })).toBeTruthy();
    expect(screen.getByText(/^Anna · /)).toBeTruthy();
    expect(screen.getByText(new RegExp(`Start marked .* \\(version 1\\): rating ${totals(anna).rating}`))).toBeTruthy();
    // the word says what the number counts
    await user.click(screen.getByRole('button', { name: 'Worth' }));
    expect(screen.getByText(WORTH_TIP)).toBeTruthy();
    // one mark so far: no line yet (plan P7: a line needs two points)
    expect(screen.queryByRole('figure', { name: /Rating over the battles/ })).toBeNull();
    // to read only: a row each, and opened a card without any button to change something
    const row = (await screen.findAllByRole('button', { expanded: false })).find((b) =>
      b.hasAttribute('aria-describedby'),
    )!; // the first row, not a rule word above them
    await user.click(row);
    const card = await screen.findByRole('article');
    expect(within(card).getAllByRole('columnheader').length).toBeGreaterThan(8);
    for (const name of ['Advance', /^Injury for /, /One experience (less|more)/, /^Recruit/, 'Remove from the roster'])
      expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  /* #41: the warband's own page shows how full it is as a bar under "Models 12/12"; the campaign's view of it showed only the figures. */
  it('has one button in the accent colour: entering for a leader without a warband, else the new battle', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents') }],
    });
    at(`/campaign/${c.id}`);
    const enter = await screen.findByRole('button', { name: 'Enter a warband' });
    expect(enter.className).not.toContain('buttonQuiet');
    cleanup();
    // the same leader, with a warband of their own in it
    c.enrolments.push({ ...c.enrolments[0]!, id: 'e-kai', warbandId: 'w-kai', playerId: KAI.id });
    await db.meta.clear();
    at(`/campaign/${c.id}`);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Enter a warband' }).className).toContain('buttonQuiet'),
    );
    expect(screen.getByRole('button', { name: 'New battle' }).className).not.toContain('buttonQuiet');
  });

  /* The head says how many battles the campaign has moved past; a battle played since stands under it. */
  it('says under the name how far the round is, while the campaign has not moved on', async () => {
    const srv = server();
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      round: 2,
      others: [
        { player: 'Anna', data: saveOf('The Grey Penitents'), role: 'leader' },
        { player: 'Ben', data: saveOf('Clan Skrittle') },
      ],
    });
    const b = srv.addBattle(c.id);
    at(`/campaign/${c.id}`);
    expect(await screen.findByText('Battle 3 · live')).toBeTruthy();
    cleanup();
    b.status = 'closed';
    const [first] = c.enrolments;
    first!.tags = [
      ...(first!.tags ?? []),
      { ...first!.tag!, id: 't-after', kind: 'after_battle', round: 3, battleId: b.id },
    ];
    await db.meta.clear();
    at(`/campaign/${c.id}`);
    expect(await screen.findByText('Battle 3 · 1 of 2 marked')).toBeTruthy();
  });

  it('a warband in the campaign shows its models as a bar too, as its own page does', async () => {
    const srv = server();
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents'), role: 'leader' }],
    });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    await user.click(within(await screen.findByRole('list', { name: 'Warbands' })).getAllByRole('link')[0]!);
    await screen.findByRole('heading', { level: 1, name: 'The Grey Penitents' });
    const tile = screen.getByText('Models').parentElement!;
    const [have, max] = (tile.querySelector('dd')!.textContent ?? '').split('/').map(Number) as [number, number];
    const bar = tile.querySelector('dd span[aria-hidden="true"] i') as HTMLElement | null;
    expect(bar).toBeTruthy();
    expect(bar!.style.width).toBe(`${Math.min(100, Math.round((100 * have) / Math.max(1, max)))}%`);
  });

  /* Wish #77: a leader reads in the warband itself why it joined late and what it exceeds. */
  it('a warband that joined late says so to those who read it, and what it exceeds', async () => {
    const srv = server();
    const late = {
      ...saveOf('The Late Company'),
      campaign: {
        on: false,
        districts: {},
        catchUp: {
          round: 3,
          peers: 3,
          rating: 140,
          value: 900,
          battles: 3,
          gold: 900,
          exp: 88,
          over: ['A Champion needs 36 exp for its advances; the catch-up gives 30.'],
        },
      },
    };
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'leader',
      others: [{ player: 'Anna', data: late, role: 'player', pending: true }],
    });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    await user.click(await screen.findByRole('link', { name: /The Late Company/ }));
    const note = await screen.findByLabelText('Joined late');
    expect(note.textContent).toMatch(
      /Joined late, in round 3: a catch-up of up to 900 gc and 88 rating points of experience, by the median of 3 warbands \(rating 140, value 900 gc, 3 battles\)/,
    );
    expect(note.textContent).toMatch(/It exceeds the plan – a leader can still confirm it/);
    expect(note.textContent).toMatch(/needs 36 exp for its advances; the catch-up gives 30/);
  });

  /* Wish #79: a leader keeps hidden NPC warbands – planners, tracked by value, experience and rating; nobody else sees the section. */
  it('NPC warbands: a leader adds one of his warbands and reads its figures and cards; a player sees no such section', async () => {
    const srv = server({ totp: true });
    await db.warbands.add(record({ name: 'The Black Company' }));
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'leader', others: [] });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/warbands`);
    const form = await screen.findByRole('form', { name: 'Add an NPC warband' });
    await user.selectOptions(
      within(form).getByRole('combobox'),
      await within(form).findByRole('option', { name: /The Black Company/ }),
    );
    await user.click(within(form).getByRole('button', { name: 'Add as an NPC warband' }));
    const list = await screen.findByRole('list', { name: 'NPC warbands' });
    expect(list.textContent).toMatch(/The Black Company.*Value \d+ gc · Exp \d+ · Rating \d+ · \d+ models?/);
    const saved = [...srv.state.npcWarbands.values()][0]!;
    expect(saved.save).toMatchObject({ planner: true, plannerTrade: true });
    await user.click(within(list).getByText(/The Black Company/));
    expect(
      await within(list).findByRole('group', { name: /Tabletop Simulator cards of The Black Company/ }),
    ).toBeTruthy();
  });

  it('NPC warbands: a player is not offered the section', async () => {
    const srv = server();
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents'), role: 'leader' }],
    });
    at(`/campaign/${c.id}/warbands`);
    await screen.findByRole('list', { name: 'Warbands' });
    expect(screen.queryByText(/NPC warbands/)).toBeNull();
    expect(screen.queryByRole('form', { name: 'Add an NPC warband' })).toBeNull();
  });

  /* Rob, 19.10.2026: a section of its own, for the quick overview of every warband. */
  it('the Warbands tab: a card each with the numbers of its last mark, the waiting ones apart; a card opens the warband', async () => {
    const srv = server();
    const anna = saveOf('The Grey Penitents');
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [
        { player: 'Anna', data: anna, role: 'leader' },
        { player: 'Ben', data: saveOf('Clan Skrittle'), pending: true },
      ],
    });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    // the bottom navigation has a Warbands entry too: the campaign's tab is the one that goes to this campaign's warbands
    const tab = () => document.querySelector<HTMLElement>(`a[href="/campaign/${c.id}/warbands"]`);
    await waitFor(() => expect(tab()).toBeTruthy());
    await user.click(tab()!);
    const playing = await screen.findByRole('list', { name: 'Warbands' });
    const t = totals(anna);
    expect(
      within(playing)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual([
      `The Grey Penitents✓ StartAnna · MercenariesRating${t.rating}Warriors${t.models}Heroes${t.heroes}Gold${t.gold}Fallen${t.fallen}`,
    ]);
    const waiting = screen.getByRole('list', { name: 'Waiting warbands' });
    expect(
      within(waiting)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Clan SkrittleWaiting for a leaderBen · MercenariesNo mark yet – its numbers come with the first one.']);
    await user.click(within(playing).getAllByRole('link')[0]!);
    expect(await screen.findByRole('heading', { level: 1, name: 'The Grey Penitents' })).toBeTruthy();
  });

  it('entering a warband: a copy goes in, the warband stays free; a leader’s own takes part at once', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign' });
    const mine = record();
    await db.warbands.add(mine);
    await syncOnce({ userId: KAI.id, data: async () => data });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    await user.click(await screen.findByRole('button', { name: 'Enter a warband' }));
    const sheet = screen.getByRole('dialog', { name: 'Enter a warband' });
    await user.click(within(sheet).getByRole('radio', { name: /The Silver Caravan/ }));
    // Cancel and the main button keep one line, the sheet's bar; starting a new warband stands under the list, not among them (K10)
    const main = within(sheet).getByRole('button', { name: 'Enter a copy' });
    expect([...main.parentElement!.children].map((x) => x.textContent)).toEqual(['Cancel', 'Enter a copy']);
    const other = within(sheet).getByRole('button', { name: 'New warband for this campaign' });
    expect(main.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    await user.click(main);
    expect(await screen.findByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeTruthy();
    const all = await db.warbands.toArray();
    const copy = all.find((w) => w.id !== mine.id)!;
    expect(copy).toMatchObject({
      campaignId: c.id,
      ownerId: KAI.id,
      serverRev: 1,
      copiedFrom: { id: mine.id, rev: 1 },
    });
    expect(all.find((w) => w.id === mine.id)!.campaignId ?? null).toBeNull();
    expect(srv.state.campaigns.get(c.id)!.enrolments).toMatchObject([
      { warbandId: copy.id, status: 'active', tag: { kind: 'start' } },
    ]);
    // on its roster: where it is entered, and no removing while it is
    expect(await screen.findByRole('link', { name: 'In The Hel Fenn Campaign' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove the warband' })).toBeNull();
    // that this is the campaign's copy is said at once, and its head names the campaign (K10)
    expect((await screen.findByText(/^Entered in The Hel Fenn Campaign\./)).textContent).toBe(
      'Entered in The Hel Fenn Campaign. This is the campaign’s copy.',
    );
    expect(
      within(screen.getByRole('heading', { level: 1 }).closest('header')!)
        .getByRole('link', { name: 'The Hel Fenn Campaign' })
        .getAttribute('href'),
    ).toBe(`/campaign/${c.id}`);
    // the copy is in step with the server: the next sync sends nothing
    expect(await syncOnce({ userId: KAI.id, data: async () => data })).toMatchObject({ pushed: 0, waiting: 0 });
  });

  /* Wish #77: a planner does not enter as it is: it is offered apart, to join late, and the plain entry refuses it. */
  it('a planner is offered apart from the warbands that enter as a copy, and does not enter as it is', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign' });
    const plain = record();
    const planner = {
      ...record(),
      id: 'w-planner',
      name: 'The Late Company',
      state: { ...record().state, planner: true },
    };
    await db.warbands.bulkAdd([plain, planner]);
    await syncOnce({ userId: KAI.id, data: async () => data });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    await user.click(await screen.findByRole('button', { name: 'Enter a warband' }));
    const sheet = screen.getByRole('dialog', { name: 'Enter a warband' });
    // the warbands that enter as a copy are under "Warband"; the planner is under its own heading, to join late
    expect(within(within(sheet).getByRole('group', { name: 'Warband' })).getAllByRole('radio')).toHaveLength(1);
    expect(
      within(within(sheet).getByRole('group', { name: 'Planners, to join late' })).getByRole('radio', {
        name: /The Late Company/,
      }),
    ).toBeTruthy();
    const { enterWarband } = await import('./enter.ts');
    await expect(enterWarband(data, c.id, planner)).rejects.toThrow(/planner/i);
  });

  it('a change this device could not store enters with the warband', async () => {
    const srv = server();
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents'), role: 'leader' }],
    });
    const w = record();
    await db.warbands.add(w);
    await syncOnce({ userId: KAI.id, data: async () => data });
    holdUnsaved(w, { state: { ...w.state, name: 'Held' }, name: 'Held', updatedAt: '2099-01-01T00:00:00.000Z' });
    const { enterWarband } = await import('./enter.ts');
    const { id } = await enterWarband(data, c.id, (await db.warbands.get(w.id))!);
    expect((await db.warbands.get(id))!.state.name).toBe('Held');
    expect((await db.warbands.get(w.id))!.name).toBe('Held');
  });

  /* Wish #77: a planner joins a running campaign late. It is measured against the others (the median of those that have
     fought), enters as an ordinary warband, and the entry keeps a record of why. */
  const planner = (extra?: (s: WarbandState) => WarbandState): StoredWarband => {
    let s: WarbandState = { ...asPlanner(ctxOf(data, newWarband(data, 'merc'))), name: 'The Late Company' };
    for (const id of ['capt', 'champ', 'warr']) s = addUnit(ctxOf(data, s), id);
    if (extra) s = extra(s);
    return { ...record(), name: 'The Late Company', wb: 'merc', state: s };
  };
  const campaignWithFight = () => {
    const srv = server();
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents'), role: 'leader' }],
    });
    srv.addBattle(c.id).status = 'closed';
    return { srv, c };
  };

  it('a planner joins late: measured by the others, entered as an ordinary warband with the record of why', async () => {
    const { srv, c } = campaignWithFight();
    const mine = planner();
    await db.warbands.add(mine);
    await syncOnce({ userId: KAI.id, data: async () => data });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    await user.click(await screen.findByRole('button', { name: 'Enter a warband' }));
    const sheet = screen.getByRole('dialog', { name: 'Enter a warband' });
    await user.click(within(sheet).getByRole('radio', { name: /The Late Company/ }));
    expect(await within(sheet).findByText(/median of 1 warband that has fought/)).toBeTruthy();
    expect(within(sheet).getByRole('list', { name: 'Experience from the catch-up' })).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: 'Enter as a latecomer' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'The Late Company' })).toBeTruthy();
    const all = await db.warbands.toArray();
    const copy = all.find((w) => w.campaignId === c.id)!;
    expect(copy.state.planner).toBeUndefined();
    expect(copy.state.campaign?.catchUp).toMatchObject({ peers: 1, battles: 1, round: c.round });
    // the planner itself stays a planner, free
    expect(all.find((w) => w.id === mine.id)!.state.planner).toBe(true);
    expect(srv.state.campaigns.get(c.id)!.enrolments.some((e) => e.warbandId === copy.id)).toBe(true);
  });

  it('what exceeds the plan is said, and the entry goes on with it for a leader to see', async () => {
    const { c } = campaignWithFight();
    // more advances than the experience of the plan pays for
    const rich = planner((s) => {
      let t = s;
      const champ = t.models.find((m) => m.uid_def === 'champ')!.uid;
      for (let i = 0; i < 24; i++) t = addSkill(ctxOf(data, t), champ, `Skill ${i}`);
      return t;
    });
    await db.warbands.add(rich);
    await syncOnce({ userId: KAI.id, data: async () => data });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    await user.click(await screen.findByRole('button', { name: 'Enter a warband' }));
    const sheet = screen.getByRole('dialog', { name: 'Enter a warband' });
    await user.click(within(sheet).getByRole('radio', { name: /The Late Company/ }));
    expect(await within(sheet).findByText(/needs \d+ exp for its advances; the catch-up gives \d+/)).toBeTruthy();
    expect(within(sheet).getByText(/A leader can still confirm an entry that exceeds the plan/)).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: 'Enter anyway' }));
    await waitFor(async () => expect((await db.warbands.toArray()).find((w) => w.campaignId === c.id)).toBeTruthy());
    const copy = (await db.warbands.toArray()).find((w) => w.campaignId === c.id)!;
    expect((copy.state.campaign?.catchUp as { over?: string[] }).over?.[0]).toMatch(/needs \d+ exp for its advances/);
  });

  it('a new warband for the campaign: made free under Warbands, its copy entered at once and opened (Rob, 05.10.2026)', async () => {
    const srv = server();
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents'), role: 'leader' }],
    });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    await user.click(await screen.findByRole('button', { name: 'Enter a warband' }));
    const sheet = screen.getByRole('dialog', { name: 'Enter a warband' });
    expect(within(sheet).getByText(/None of your warbands is free yet/)).toBeTruthy();
    expect(within(sheet).queryByRole('button', { name: 'Enter a copy' })).toBeNull();
    await user.click(within(sheet).getByRole('button', { name: 'New warband for this campaign' }));
    expect(await screen.findByText(/For The Hel Fenn Campaign: the warband is yours under Warbands/)).toBeTruthy();
    await unfoldGrades(user);
    await user.click(await screen.findByRole('radio', { name: 'Tileans' }));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Sons of Trantio');
    await user.click(screen.getByRole('button', { name: 'Start the warband' }));
    expect(await screen.findByRole('link', { name: 'In The Hel Fenn Campaign' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Sons of Trantio' })).toBeTruthy();
    expect(await screen.findByText(/^Entered in The Hel Fenn Campaign\./)).toBeTruthy();
    const all = await db.warbands.toArray();
    const free = all.find((w) => !w.campaignId)!;
    const copy = all.find((w) => w.campaignId)!;
    expect(all).toHaveLength(2);
    expect(free).toMatchObject({ name: 'Sons of Trantio', ownerId: KAI.id, serverRev: 1 });
    expect(copy).toMatchObject({ name: 'Sons of Trantio', campaignId: c.id, copiedFrom: { id: free.id, rev: 1 } });
    expect(srv.state.warbands.get(free.id)!.campaignId ?? null).toBeNull();
    expect(srv.state.warbands.get(free.id)!.versions.map((v) => v.source)).toEqual(['save']);
    expect(srv.state.campaigns.get(c.id)!.enrolments.map((e) => [e.name, e.status])).toEqual([
      ['The Grey Penitents', 'active'],
      ['Sons of Trantio', 'pending'],
    ]);
    // in step with the server: the next sync sends neither of them again
    expect(await syncOnce({ userId: KAI.id, data: async () => data })).toMatchObject({ pushed: 0, waiting: 0 });
    cleanup();
    at('/warbands');
    await screen.findByRole('link', { name: /in The Hel Fenn Campaign/ });
    expect(screen.getAllByRole('link', { name: /Sons of Trantio/ }).map((a) => a.textContent)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/· in The Hel Fenn Campaign(Created|$)/),
        expect.not.stringMatching(/in The Hel Fenn/),
      ]),
    );
  });

  /* Plan P7: the marks of another player's warband, drawn as the rating over the battles. */
  it('draws the rating of a warband over its marks, with the numbers behind it', async () => {
    const srv = server();
    const anna = saveOf('The Grey Penitents');
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [{ player: 'Anna', data: anna, role: 'leader' }],
    });
    const e = c.enrolments[0]!;
    const start = e.tags![0]!;
    const after = {
      ...start,
      id: 'tag-after-1',
      kind: 'after_battle' as const,
      round: 1,
      createdAt: '2026-10-05T12:00:00.000Z',
      totals: { ...start.totals, rating: start.totals.rating + 14 },
    };
    e.tags = [start, after];
    e.tag = after;
    at(`/campaign/${c.id}/warbands/${e.warbandId}`);
    const fig = await screen.findByRole('figure', { name: /Rating over the battles/ });
    expect(fig.textContent).toContain(`${start.totals.rating} → ${start.totals.rating + 14} rating (+14)`);
    expect(within(fig).getByRole('img').getAttribute('aria-label')).toBe(
      `Rating over the battles: Start ${start.totals.rating}, After battle 1 ${start.totals.rating + 14}.`,
    );
  });

  /* Plan P14: the line on the own roster can show any number the marks carry, not only the rating. */
  it('lets the roster line show another number than the rating', async () => {
    const srv = server();
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents'), role: 'leader' }],
    });
    const e = c.enrolments[0]!;
    const start = { ...e.tags![0]!, metrics: { wealth: 100 } };
    const after = {
      ...start,
      id: 'tag-after-1',
      kind: 'after_battle' as const,
      round: 1,
      createdAt: '2026-10-05T12:00:00.000Z',
      totals: { ...start.totals, rating: start.totals.rating + 14 },
      metrics: { wealth: 160 },
    };
    e.tags = [start, after];
    e.tag = after;
    render(<OwnRatingLine campaignId={c.id} warbandId={e.warbandId} />);
    await screen.findByRole('figure', { name: /Rating over the battles/ });
    await userEvent.setup().selectOptions(screen.getByLabelText('Show over the battles'), 'wealth');
    const fig = await screen.findByRole('figure', { name: /Total gold value incl\. stash over the battles/ });
    expect(fig.textContent).toContain('100 → 160 gc (+60)');
  });

  /* Plan P7, part 2: every warband's line on the overview, and the own warband's line on its roster. */
  it('draws a line for each warband on the overview, the ones with two marks', async () => {
    const srv = server();
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [
        { player: 'Anna', data: saveOf('The Grey Penitents'), role: 'leader' },
        { player: 'Ben', data: saveOf('Clan Skrittle') },
      ],
    });
    const [anna, ben] = c.enrolments as [(typeof c.enrolments)[number], (typeof c.enrolments)[number]];
    const start = anna.tags![0]!;
    const after = {
      ...start,
      id: 'tag-after-1',
      kind: 'after_battle' as const,
      round: 1,
      createdAt: '2026-10-05T12:00:00.000Z',
      totals: { ...start.totals, rating: start.totals.rating + 20 },
    };
    anna.tags = [start, after];
    anna.tag = after;
    expect(ben.tags).toHaveLength(1);
    at(`/campaign/${c.id}`);
    const fig = await screen.findByRole('figure', { name: /The Grey Penitents/ });
    expect(fig.textContent).toContain(`${start.totals.rating} → ${start.totals.rating + 20} rating (+20)`);
    // one mark is no line
    expect(screen.queryByRole('figure', { name: /Clan Skrittle/ })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Rating over the battles' })).toBeTruthy();
  });

  it('a new warband for the campaign without the connection: made, and entered later', async () => {
    const srv = server();
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player' });
    const user = userEvent.setup();
    at(`/warbands/new?campaign=${c.id}`);
    await unfoldGrades(user);
    await user.click(await screen.findByRole('radio', { name: 'Tileans' }));
    srv.state.down = true;
    const fetchNow = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Start the warband' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /Your warband is made and under Warbands, but it could not be entered yet/,
    );
    expect(await db.warbands.count()).toBe(1);
    vi.stubGlobal('fetch', fetchNow);
    await user.click(screen.getByRole('link', { name: 'Open the warband' }));
    expect(await screen.findByRole('button', { name: 'Remove the warband' })).toBeTruthy();
  });

  it('leaving the campaign from the roster: the warband is free again', async () => {
    const srv = server();
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      role: 'player',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents'), role: 'leader' }],
    });
    await db.warbands.add(record());
    await syncOnce({ userId: KAI.id, data: async () => data });
    const user = userEvent.setup();
    at(`/campaign/${c.id}`);
    await user.click(await screen.findByRole('button', { name: 'Enter a warband' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Enter a warband' })).getByRole('radio', {
        name: /The Silver Caravan/,
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Enter a copy' }));
    expect(await screen.findByRole('link', { name: 'In The Hel Fenn Campaign' })).toBeTruthy();
    expect(srv.state.campaigns.get(c.id)!.enrolments.map((e) => e.status)).toEqual(['active', 'pending']);
    await user.click(screen.getByRole('button', { name: 'Leave the campaign…' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Leave The Hel Fenn Campaign?' })).getByRole('button', {
        name: 'Leave the campaign',
      }),
    );
    expect(await screen.findByText('The warband has left the campaign.')).toBeTruthy();
    // the notice can be there before the page has read the changed record
    expect(await screen.findByRole('button', { name: 'Remove the warband' })).toBeTruthy();
    expect(srv.state.campaigns.get(c.id)!.enrolments).toHaveLength(1);
  });
});

describe('Manage', () => {
  it('a leader confirms and declines warbands, adds people, changes roles; the campaign keeps a leader', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [
        { player: 'Anna', data: saveOf('The Grey Penitents'), pending: true },
        { player: 'Ben', data: saveOf('Clan Skrittle'), pending: true },
      ],
    });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/manage`);
    const waiting = await screen.findByRole('heading', { name: 'Waiting for a leader' });
    const box = waiting.parentElement!;
    await user.click(within(within(box).getAllByRole('listitem')[0]!).getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('The Grey Penitents takes part; its start is marked.')).toBeTruthy();
    await user.click(within(box).getByRole('button', { name: 'Decline' }));
    expect(await within(box).findByText('No warband waiting.')).toBeTruthy();
    expect(srv.state.campaigns.get(c.id)!.enrolments.map((e) => [e.name, e.status])).toEqual([
      ['The Grey Penitents', 'active'],
    ]);

    // a name only: the sign-in names of the accounts are nobody's business here
    const who = screen.getByLabelText('Who');
    expect(
      within(who)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toContain('Rob');
    expect(who.textContent).not.toMatch(/\(/);
    await user.selectOptions(who, 'user-rob');
    await user.selectOptions(screen.getByLabelText('As'), 'viewer');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Rob: Viewer.')).toBeTruthy();
    await user.selectOptions(screen.getByLabelText('Role of Anna'), 'leader');
    expect(await screen.findByText('Anna: Leader.')).toBeTruthy();
    expect(srv.state.campaigns.get(c.id)!.members.map((m) => [m.displayName, m.role])).toEqual([
      ['Kai', 'leader'],
      ['Anna', 'leader'],
      ['Ben', 'player'],
      ['Rob', 'viewer'],
    ]);
    await user.click(screen.getByRole('button', { name: 'Take Ben out of the campaign' }));
    expect(await screen.findByText('Ben is no longer part of it.')).toBeTruthy();

    await user.selectOptions(screen.getByLabelText('Role of Anna'), 'player');
    expect(await screen.findByText('Anna: Player.')).toBeTruthy();
    await user.selectOptions(screen.getByLabelText('Role of Kai'), 'player');
    expect((await screen.findByRole('alert')).textContent).toMatch(/keeps at least one leader/);
  });

  /* Rob, 19.10.2026: a leader deletes the campaign, with its name typed to be sure; the warbands in it are free again. */
  it('a leader deletes the campaign by typing its name; it is gone, and the list says so', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents') }],
    });
    srv.addCampaign({ name: 'Summer in Sylvania', role: 'player' });
    const user = userEvent.setup();
    at(`/campaign/${c.id}/manage`);
    await user.click(await screen.findByRole('button', { name: 'Delete the campaign…' }));
    const sheet = screen.getByRole('dialog', { name: /Delete “The Hel Fenn Campaign”/ });
    expect(sheet.textContent).toMatch(/The warband in it goes back to its player, free/);
    const go = within(sheet).getByRole('button', { name: 'Delete it for everyone' });
    expect((go as HTMLButtonElement).disabled).toBe(true);
    await user.type(within(sheet).getByLabelText('Type the name of the campaign'), 'The Hel Fenn');
    expect((go as HTMLButtonElement).disabled).toBe(true);
    await user.type(within(sheet).getByLabelText('Type the name of the campaign'), ' Campaign');
    await user.click(go);
    expect(
      await screen.findByText('“The Hel Fenn Campaign” is deleted. Its warbands are with their players again.'),
    ).toBeTruthy();
    expect(srv.state.campaigns.has(c.id)).toBe(false);
    const list = await screen.findByRole('list', { name: 'Your campaigns' });
    await waitFor(() =>
      expect(
        within(list)
          .getAllByRole('link')
          .map((a) => a.textContent),
      ).toEqual(['Summer in SylvaniaPlayer · Setup · 0 warbands']),
    );
  });

  it('a leader without the authenticator manages the campaign like any other (ADR 0030)', async () => {
    const srv = server();
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign' });
    at(`/campaign/${c.id}/manage`);
    expect(await screen.findByRole('heading', { name: 'Members' })).toBeTruthy();
    expect(screen.queryByText(/needs the authenticator/)).toBeNull();
  });
});

/* "Open for you" on the overview: each entry leads to where its thing is done, also when that is further down or on another tab. */
describe('the entries of “Open for you”', () => {
  it('“Move on” opens Manage at the next round, scrolled into view', async () => {
    const srv = server({ totp: true });
    const c = srv.addCampaign({
      name: 'The Hel Fenn Campaign',
      others: [{ player: 'Anna', data: saveOf('The Grey Penitents') }],
    });
    const b = srv.addBattle(c.id);
    b.status = 'closed';
    const [anna] = c.enrolments;
    anna!.tags = [
      ...(anna!.tags ?? []),
      { ...anna!.tag!, id: 't-after', kind: 'after_battle', round: 1, battleId: b.id },
    ];
    const shown: Element[] = [];
    Element.prototype.scrollIntoView = function () {
      shown.push(this);
    };
    try {
      const user = userEvent.setup();
      at(`/campaign/${c.id}`);
      await user.click(await screen.findByRole('link', { name: /All marked · Move on to After battle 1/ }));
      expect(await screen.findByRole('button', { name: 'Move on to After battle 1' })).toBeTruthy();
      await waitFor(() => expect(shown.some((e) => e.textContent?.startsWith('The next round'))).toBe(true));
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
  });

  it('“Enter a warband” brings the button on the same page into view', async () => {
    const srv = server();
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', role: 'player' });
    const shown: Element[] = [];
    Element.prototype.scrollIntoView = function () {
      shown.push(this);
    };
    try {
      const user = userEvent.setup();
      at(`/campaign/${c.id}`);
      await user.click(await screen.findByRole('link', { name: /Enter a warband · The Hel Fenn Campaign/ }));
      await waitFor(() => expect(document.activeElement?.id).toBe('enter-warband'));
      expect(
        within(document.activeElement as HTMLElement).getByRole('button', { name: 'Enter a warband' }),
      ).toBeTruthy();
      expect(shown).toContain(document.activeElement);
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
  });
});

describe('the sync', () => {
  it('carries where a warband is entered, and when it is free again', async () => {
    const srv = server();
    const w = record();
    await db.warbands.add(w);
    await syncOnce({ userId: KAI.id, data: async () => data });
    const there = srv.state.warbands.get(w.id)!;
    there.campaignId = 'campaign-9';
    there.seq = ++srv.state.seq;
    expect(await syncOnce({ userId: KAI.id, data: async () => data })).toMatchObject({ pulled: 1 });
    expect((await db.warbands.get(w.id))!.campaignId).toBe('campaign-9');
    there.campaignId = null;
    there.seq = ++srv.state.seq;
    await syncOnce({ userId: KAI.id, data: async () => data });
    expect((await db.warbands.get(w.id))!.campaignId).toBeNull();
  });

  it('a removal the server refuses while the warband is entered: it comes back', async () => {
    const srv = server();
    const w = record();
    await db.warbands.add(w);
    await syncOnce({ userId: KAI.id, data: async () => data });
    srv.state.warbands.get(w.id)!.campaignId = 'campaign-9';
    await db.warbands.update(w.id, { removedAt: new Date(0).toISOString() });
    await syncOnce({ userId: KAI.id, data: async () => data, undoMs: 0 });
    expect((await db.warbands.get(w.id))!.removedAt).toBeUndefined();
    expect(srv.state.warbands.get(w.id)!.archivedAt).toBeNull();
  });
});
