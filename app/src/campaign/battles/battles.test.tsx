/* The "Battles" tab of a campaign: the standing of each warband, the battles newest first with their filters, who has met whom, and the last
   three on the overview. The five battles are those of an invented group of four (three rounds, the last one with all four). */
import { ctxOf, stageTotals, writeSave } from '@mordheim/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSession, signedIn } from '../../account/session.ts';
import { ME as KAI } from '../../account/testServer.ts';
import { AppRoutes } from '../../app/App.tsx';
import { db } from '../../db/db.ts';
import { readSave } from '../../sync/engine.ts';
import { createFakeSync, type FakeBattle, type FakeRole } from '../../sync/fakeSync.ts';
import { stopSync } from '../../sync/runner.ts';
import { data, sampleSave } from '../../test/data.ts';
import { polyfillDialog } from '../../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../../test/screens.ts';

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
beforeEach(async () => {
  await db.meta.clear();
});
afterEach(async () => {
  cleanup();
  stopSync();
  resetSession();
  localStorage.clear();
  await db.meta.clear();
});

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );

function server() {
  const srv = createFakeSync({
    me: { id: KAI.id, username: KAI.username, displayName: KAI.displayName },
    totals: (save) => stageTotals(ctxOf(data, readSave(data, save)!)),
    wbName: (wb) => data.WARBANDS[wb]?.name ?? wb,
    districtName: (id) => data.DISTRICTS.find((d) => d.id === id)?.name ?? id,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost/');
      const path = url.pathname.replace(/^\/api\/v1/, '');
      if (path === '/auth/me')
        return new Response(JSON.stringify({ user: KAI, pending: false }), {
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
  signedIn({ stage: 'full', user: KAI });
  return srv;
}

const NAMES = ['The Iron Ravens', 'Clan Rikkit’s Claw', 'The Von Drak Retinue', 'The Festering Troupe'];
type Who = 'ravens' | 'claw' | 'drak' | 'troupe';
/** outcome, own taken out, rating before and after */
type Row = [Who, 'victory' | 'defeat' | 'routed', number, number];
interface Fought {
  round: number;
  title: string;
  district: string;
  rows: Row[];
  /** who took out whom: [victim, attacker, how often] */
  casualties: [Who, Who, number][];
}

const FIVE: Fought[] = [
  {
    round: 1,
    title: 'Skirmish at the Market Square',
    district: 'marketsquare',
    rows: [
      ['ravens', 'victory', 96, 104],
      ['claw', 'routed', 119, 126],
    ],
    casualties: [
      ['ravens', 'claw', 3],
      ['claw', 'ravens', 4],
    ],
  },
  {
    round: 1,
    title: 'Among the graves',
    district: 'cemetery',
    rows: [
      ['troupe', 'victory', 91, 98],
      ['drak', 'routed', 98, 107],
    ],
    casualties: [
      ['troupe', 'drak', 3],
      ['drak', 'troupe', 5],
    ],
  },
  {
    round: 2,
    title: 'The road to the Temple',
    district: 'cemetery',
    rows: [
      ['ravens', 'victory', 104, 109],
      ['drak', 'routed', 107, 111],
    ],
    casualties: [
      ['ravens', 'drak', 2],
      ['drak', 'ravens', 3],
    ],
  },
  {
    round: 2,
    title: 'Rats in the market',
    district: 'marketsquare',
    rows: [
      ['troupe', 'victory', 98, 109],
      ['claw', 'routed', 126, 110],
    ],
    casualties: [
      ['troupe', 'claw', 4],
      ['claw', 'troupe', 2],
    ],
  },
  {
    round: 3,
    title: 'The Comet’s Shard',
    district: 'marketsquare',
    rows: [
      ['troupe', 'victory', 109, 115],
      ['ravens', 'routed', 109, 101],
      ['claw', 'routed', 110, 113],
      ['drak', 'defeat', 111, 120],
    ],
    casualties: [
      ['troupe', 'ravens', 1],
      ['ravens', 'claw', 2],
      ['claw', 'drak', 1],
      ['drak', 'troupe', 2],
    ],
  },
];

/** The campaign with its five closed battles, every warband marked after each. */
function campaign(role: FakeRole = 'player', fought: Fought[] = FIVE) {
  const srv = server();
  const c = srv.addCampaign({
    name: 'Ashes over the Stir',
    role,
    round: 3,
    others: NAMES.map((name, i) => ({
      player: ['Anna', 'Bernd', 'Clara', 'Dmitri'][i]!,
      data: writeSave(ctxOf(data, { ...sampleSave(), name })),
      role: i === 0 && role !== 'leader' ? ('leader' as const) : ('player' as const),
    })),
  });
  const ids = {
    ravens: c.enrolments[0]!.warbandId,
    claw: c.enrolments[1]!.warbandId,
    drak: c.enrolments[2]!.warbandId,
    troupe: c.enrolments[3]!.warbandId,
  };
  const totals = (rating: number) => ({ rating, spent: 0, models: 10, heroes: 3, gold: 0, fallen: 0 });
  const battles = fought.map((f, n) => {
    const b: FakeBattle = srv.addBattle(c.id, {
      title: f.title,
      round: f.round,
      warbandIds: f.rows.map((r) => ids[r[0]]),
    });
    b.district = f.district;
    b.status = 'closed';
    b.closedAt = `2026-12-${String(20 + n).padStart(2, '0')}T12:00:00.000Z`;
    for (const [who, outcome, before, after] of f.rows) {
      const p = b.participants.find((x) => x.warbandId === ids[who])!;
      p.outcome = outcome;
      p.confirm = { rev: 1, by: 'Anna', at: b.createdAt, totals: totals(before) };
      const e = c.enrolments.find((x) => x.warbandId === ids[who])!;
      const tag = {
        id: `t-${n}-${who}`,
        kind: 'after_battle' as const,
        rev: 1,
        round: f.round,
        battleId: b.id,
        totals: totals(after),
        createdBy: 'Anna',
        createdAt: b.createdAt,
      };
      e.tags = [...(e.tags ?? []), tag];
      e.tag = tag;
    }
    for (const [victim, attacker, count] of f.casualties)
      for (let k = 0; k < count; k++)
        b.entries.push({
          id: `${b.id}-${victim}-${k}`,
          turn: 1,
          kind: 'casualty',
          payload: {
            victim: { warbandId: ids[victim], name: 'someone' },
            attacker: { warbandId: ids[attacker], name: 'somebody' },
            note: '',
          },
          author: KAI.id,
          createdAt: b.createdAt,
          updatedAt: b.createdAt,
        });
    return b;
  });
  return { srv, c, ids, battles };
}

const entries = () => within(screen.getByRole('list', { name: 'Battles' })).getAllByRole('listitem');
/** The warbands of one battle's card as words: "name | outcome | out of action | rating". */
const sides = (entry: HTMLElement) =>
  within(within(entry).getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((r) =>
      [...r.querySelectorAll('th, td')]
        .map((cell) => cell.textContent!.replace(/^(rating|Outcome|Out of action|Rating) */i, '').trim())
        .join(' | '),
    );

describe('the Battles tab', () => {
  it('lists the battles newest first, with who won where, the casualties and the rating before and after', async () => {
    const { c, battles } = campaign();
    at(`/campaign/${c.id}/battles`);
    await screen.findByText('Battle 3 · The Comet’s Shard');
    const list = entries();
    expect(list).toHaveLength(5);
    expect(list.map((li) => within(li).getAllByRole('link')[0]!.textContent)).toEqual([
      expect.stringContaining('The Comet’s Shard'),
      expect.stringContaining('Rats in the market'),
      expect.stringContaining('The road to the Temple'),
      expect.stringContaining('Among the graves'),
      expect.stringContaining('Skirmish at the Market Square'),
    ]);
    const last = list[0]!;
    // the battle, and its district on the map
    expect(
      within(last)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual([`/campaign/${c.id}/battles/${battles[4]!.id}`, `/campaign/${c.id}/map?district=marketsquare`]);
    expect(within(last).getByText('24 December 2026')).toBeTruthy();
    expect(within(last).getByText(data.DISTRICTS.find((d) => d.id === 'marketsquare')!.name)).toBeTruthy();
    // the winner comes first; its own losses, then what it took out; rating before and after
    expect(sides(last)).toEqual([
      'The Festering Troupe | Victory | 1 lost · 2 taken | 109 → 115',
      'Clan Rikkit’s Claw | Routed | 1 lost · 2 taken | 110 → 113',
      'The Iron Ravens | Routed | 2 lost · 1 taken | 109 → 101',
      'The Von Drak Retinue | Defeat | 2 lost · 1 taken | 111 → 120',
    ]);
    expect(sides(list[4]!)).toEqual([
      'The Iron Ravens | Victory | 3 lost · 4 taken | 96 → 104',
      'Clan Rikkit’s Claw | Routed | 4 lost · 3 taken | 119 → 126',
    ]);
    // the header cells are there for a screen reader, whatever the eye sees
    expect(
      within(within(last).getByRole('table'))
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Warband', 'Outcome', 'Out of action', 'Rating']);
    expect(within(last).getAllByRole('rowheader')).toHaveLength(4);
  });

  it('names the released scenario, and marks a battle still open and a mark still missing', async () => {
    const { srv, c, ids, battles } = campaign();
    const open = srv.addBattle(c.id, { title: 'The mill', round: 4, warbandIds: [ids.ravens, ids.claw] });
    const e = c.enrolments.find((x) => x.warbandId === ids.claw)!;
    e.tags = e.tags!.filter((t) => t.battleId !== battles[0]!.id);
    srv.state.scenarios.set('s1', {
      id: 's1',
      campaignId: c.id,
      title: 'The Comet’s Shard',
      visibility: 'public',
    } as never);
    battles[4]!.scenario = 's1';
    at(`/campaign/${c.id}/battles`);
    await screen.findByText('Battle 4 · The mill');
    const list = entries();
    const first = within(list[0]!);
    expect(first.getByRole('link').getAttribute('href')).toBe(`/campaign/${c.id}/battles/${open.id}`);
    expect(first.getByText('live · 0/2 confirmed')).toBeTruthy();
    // nothing to count while it is fought
    expect(sides(list[0]!)).toEqual(['Clan Rikkit’s Claw | – | – | –', 'The Iron Ravens | – | – | –']);
    expect(within(list[1]!).getByText(/scenario: The Comet’s Shard/)).toBeTruthy();
    expect(within(list[5]!).getByText('closed · 1/2 marked')).toBeTruthy();
    expect(sides(list[5]!)[1]).toBe('Clan Rikkit’s Claw | Routed | 4 lost · 3 taken | 119 → –');
  });

  it('filters by warband, round and district', async () => {
    const user = userEvent.setup();
    const { c } = campaign();
    at(`/campaign/${c.id}/battles`);
    await screen.findByText('Battle 3 · The Comet’s Shard');
    await user.selectOptions(screen.getByLabelText('Warband'), 'The Von Drak Retinue');
    expect(entries()).toHaveLength(3);
    await user.selectOptions(screen.getByLabelText('Round'), 'Round 2');
    expect(entries()).toHaveLength(1);
    expect(screen.getByText('Battle 2 · The road to the Temple')).toBeTruthy();
    await user.selectOptions(
      screen.getByLabelText('District'),
      data.DISTRICTS.find((d) => d.id === 'marketsquare')!.name,
    );
    expect(screen.queryByRole('list', { name: 'Battles' })).toBeNull();
    expect(screen.getByText('No battle matches.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Show all battles' }));
    expect(entries()).toHaveLength(5);
  });

  it('heads with the standing of each warband', async () => {
    const { c } = campaign();
    at(`/campaign/${c.id}/battles`);
    const table = await screen.findByRole('table', { name: 'Standing' });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(5));
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Warband', 'Played', 'Won', 'Lost or routed', 'Drawn', 'Models lost', 'Foes taken out', 'Rating']);
    const row = (name: string) =>
      within(table)
        .getByRole('rowheader', { name: new RegExp(name) })
        .closest('tr')!;
    const numbers = (name: string) => [...row(name).querySelectorAll('td')].map((td) => td.lastChild!.textContent);
    expect(numbers('The Iron Ravens')).toEqual(['3', '2', '1', '0', '7', '8', '101']);
    expect(numbers('The Festering Troupe')).toEqual(['3', '3', '0', '0', '8', '9', '115']);
  });

  it('shows who met whom, the larger battle counted apart', async () => {
    const { c } = campaign();
    at(`/campaign/${c.id}/battles`);
    const table = await screen.findByRole('table', { name: 'Who met whom' });
    const cell = (row: string, col: string) => {
      const heads = within(table).getAllByRole('columnheader');
      // a column goes by its number and, for a screen reader, its warband's name
      const i = heads.findIndex((h) => h.textContent!.endsWith(col));
      const tr = within(table)
        .getByRole('rowheader', { name: new RegExp(row) })
        .closest('tr')!;
      return tr.children[i]!.textContent;
    };
    expect(cell('The Iron Ravens', 'Clan Rikkit’s Claw')).toBe('1 met, 1 won+1 larger');
    expect(cell('Clan Rikkit’s Claw', 'The Iron Ravens')).toBe('1 met, 0 won+1 larger');
    expect(cell('The Iron Ravens', 'The Festering Troupe')).toBe('+1 larger');
    expect(cell('The Iron Ravens', 'The Iron Ravens')).toBe('–');
  });

  it('a campaign without battles says so', async () => {
    const { c } = campaign('player', []);
    at(`/campaign/${c.id}/battles`);
    expect(await screen.findByText('No battles yet.')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Who met whom' })).toBeNull();
    expect(screen.queryByLabelText('Warband')).toBeNull();
  });
});

describe('the battles on the overview', () => {
  it('are the last three, newest first, with the way to all of them', async () => {
    const user = userEvent.setup();
    const { c } = campaign();
    at(`/campaign/${c.id}`);
    await screen.findByText('Battle 3 · The Comet’s Shard');
    expect(entries()).toHaveLength(3);
    expect(screen.queryByText('Battle 1 · Among the graves')).toBeNull();
    await user.click(screen.getByRole('link', { name: 'All battles' }));
    expect(await screen.findByRole('table', { name: 'Standing' })).toBeTruthy();
    expect(entries()).toHaveLength(5);
  });
});
