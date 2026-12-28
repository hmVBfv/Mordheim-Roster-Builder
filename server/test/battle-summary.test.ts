/* The summary of a battle in the campaign's list: where and what was played,
   how it ended for each warband, who was taken out and by whom, the numbers
   before and after, and the day it was played. */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ctxOf, loadSave, stageTotals } from '@mordheim/core';
import { loadGameData } from '@mordheim/core/node';
import { describe, expect, it } from 'vitest';
import { startAccounts } from './accounts-helpers.ts';

const SAVE = JSON.parse(
  readFileSync(new URL('../../app/e2e/fixtures/silver-caravan.json', import.meta.url), 'utf8'),
) as Record<string, unknown> & { models: Record<string, unknown>[] };
const rules = loadGameData();
/** The three numbers of a version that a summary names. */
const numbers = (save: unknown) => {
  const r = loadSave(rules, save);
  if (!r.ok) throw new Error(r.msg);
  const t = stageTotals(ctxOf(rules, r.state));
  return { rating: t.rating, gold: t.gold, models: t.models };
};
/** The warband after a battle: its first model has more experience, so its rating is higher. */
const grown = () => {
  const s = structuredClone(SAVE);
  s.models[0]!.exp = Number(s.models[0]!.exp) + 3;
  return s;
};

interface Summary {
  id: string;
  status: string;
  district?: { id: string; name: string } | null;
  scenario?: { id: string; title: string } | null;
  outcomes?: Record<string, string>;
  casualties?: Record<string, { suffered: number; inflicted: number }>;
  totals?: Record<string, { before: object | null; after: object | null }>;
  playedAt?: string | null;
  closedAt: string | null;
}

async function world(warbands: number) {
  const s = await startAccounts();
  const anna = await s.user('anna', { totp: true });
  const as = (x: { session: () => string }) => {
    const token = x.session();
    return (method: 'GET' | 'PUT' | 'POST' | 'PATCH', url: string, body?: unknown) =>
      s.call({ method, url: `/api/v1${url}`, body: body ?? (method === 'GET' ? undefined : {}), token });
  };
  const leader = as(anna);
  const id = (
    (await leader('POST', '/campaigns', { name: 'The Hel Fenn Campaign', mapReach: false })).json() as {
      campaign: { id: string };
    }
  ).campaign.id;
  const players: { call: ReturnType<typeof as>; warbandId: string }[] = [];
  for (let i = 0; i < warbands; i++) {
    const user = await s.user(`player${i}`);
    await leader('PUT', `/campaigns/${id}/members/${user.id}`, { role: 'player' });
    const call = as(user);
    const warbandId = randomUUID();
    const e = (
      await call('POST', `/campaigns/${id}/enrolments`, { warbandId, data: { ...SAVE, name: `Warband ${i}` } })
    ).json() as { enrolmentId: string };
    await leader('POST', `/campaigns/${id}/enrolments/${e.enrolmentId}/confirm`);
    players.push({ call, warbandId });
  }
  const ids = players.map((p) => p.warbandId);
  const setUp = async (extra: Record<string, unknown> = {}) => {
    const bid = randomUUID();
    const made = await leader('POST', `/campaigns/${id}/battles`, { id: bid, warbandIds: ids, ...extra });
    expect(made.statusCode).toBe(201);
    return { bid, url: `/campaigns/${id}/battles/${bid}` };
  };
  const list = async () =>
    ((await players[0]!.call('GET', `/campaigns/${id}/battles`)).json() as { battles: Summary[] }).battles;
  const casualty = async (url: string, victim: number, attacker: number | 'env' | null) => {
    const r = await leader('PUT', `${url}/protocol/${randomUUID()}`, {
      turn: 1,
      kind: 'casualty',
      payload: {
        victim: { warbandId: ids[victim], name: 'Somebody' },
        attacker:
          attacker === null
            ? null
            : attacker === 'env'
              ? { name: 'A falling wall', env: true }
              : { warbandId: ids[attacker], name: 'Someone' },
        note: '',
      },
    });
    expect(r.statusCode).toBe(200);
  };
  return { s, id, leader, players, ids, setUp, list, casualty };
}

describe('the summary of a battle', () => {
  it('says where and what was played, how it ended, who fell and the numbers around it (two warbands)', async () => {
    const { id, leader, players, ids, setUp, list, casualty } = await world(2);
    const [a, b] = ids as [string, string];
    const { bid, url } = await setUp({ district: 'artisanquarter' });
    const sid = randomUUID();
    const draft = { title: 'Hold the ferry', body: 'Rules.', npcStatlines: '', npcs: [] };
    expect((await leader('PUT', `/campaigns/${id}/scenarios/${sid}`, draft)).statusCode).toBe(200);
    await leader('POST', `/campaigns/${id}/scenarios/${sid}/release`, { battleId: bid });
    for (const p of players) await p.call('POST', `${url}/confirm`, { warbandId: p.warbandId, rev: 1 });
    await casualty(url, 0, 1);
    await casualty(url, 0, 'env');
    await casualty(url, 1, 0);
    await casualty(url, 1, null);
    await casualty(url, 1, 0);
    await leader('PATCH', url, { outcomes: { [a]: 'victory', [b]: 'routed' } });
    await leader('POST', `${url}/close`);
    const saved = (await players[0]!.call('POST', `/warbands/${a}/versions`, { baseRev: 1, data: grown() })).json() as {
      rev: number;
    };
    expect((await players[0]!.call('POST', `${url}/marks`, { warbandId: a, rev: saved.rev })).statusCode).toBe(200);

    const [summary] = await list();
    expect(summary).toMatchObject({
      district: { id: 'artisanquarter', name: 'Artisan Quarter' },
      scenario: { id: sid, title: 'Hold the ferry' },
    });
    expect(summary!.outcomes).toEqual({ [a]: 'victory', [b]: 'routed' });
    expect(summary!.casualties).toEqual({ [a]: { suffered: 2, inflicted: 2 }, [b]: { suffered: 3, inflicted: 1 } });
    expect(summary!.totals).toEqual({
      [a]: { before: numbers(SAVE), after: numbers(grown()) },
      // not marked yet: nothing after
      [b]: { before: numbers(SAVE), after: null },
    });
    expect(numbers(grown()).rating).toBeGreaterThan(numbers(SAVE).rating);
  });

  it('counts each of four warbands, also the ones nothing happened to', async () => {
    const { leader, ids, setUp, list, casualty } = await world(4);
    const [a, b, c, d] = ids as [string, string, string, string];
    const { url } = await setUp();
    await casualty(url, 1, 0);
    await casualty(url, 2, 0);
    await casualty(url, 0, 2);
    await leader('PATCH', url, { outcomes: { [a]: 'victory', [b]: 'routed', [c]: 'routed', [d]: 'draw' } });
    await leader('POST', `${url}/close`);

    const [summary] = await list();
    expect(summary).toMatchObject({ district: null, scenario: null });
    expect(summary!.outcomes).toEqual({ [a]: 'victory', [b]: 'routed', [c]: 'routed', [d]: 'draw' });
    expect(summary!.casualties).toEqual({
      [a]: { suffered: 1, inflicted: 2 },
      [b]: { suffered: 1, inflicted: 0 },
      [c]: { suffered: 1, inflicted: 1 },
      [d]: { suffered: 0, inflicted: 0 },
    });
    // nobody confirmed or marked: the numbers are not known
    expect(summary!.totals).toEqual(Object.fromEntries(ids.map((w) => [w, { before: null, after: null }])));
  });

  it('an open battle has no numbers and no day', async () => {
    const { players, ids, setUp, list, casualty } = await world(2);
    const { url } = await setUp();
    await players[0]!.call('POST', `${url}/confirm`, { warbandId: ids[0], rev: 1 });
    await casualty(url, 0, 1);
    const [summary] = await list();
    expect(summary).toMatchObject({ status: 'open', casualties: {}, totals: {}, playedAt: null });
    expect(summary!.outcomes).toEqual({ [ids[0]!]: '', [ids[1]!]: '' });
  });

  it('names no scenario the members may not read, and no free name', async () => {
    const { id, leader, setUp, list } = await world(2);
    const sid = randomUUID();
    await leader('PUT', `/campaigns/${id}/scenarios/${sid}`, {
      title: 'ZEBRA draft',
      body: 'Rules.',
      npcStatlines: '',
      npcs: [],
    });
    const { url } = await setUp();
    for (const scenario of [sid, 'Ambush']) {
      await leader('PATCH', url, { scenario });
      expect((await list())[0]!.scenario).toBeNull();
    }
    expect(JSON.stringify(await list())).not.toContain('ZEBRA');
  });
});

describe('the day a battle was played', () => {
  it('is the day it was closed, until a leader gives another one, also afterwards', async () => {
    const { leader, players, setUp, list } = await world(2);
    const { url } = await setUp();
    const day = async () => (await list())[0]!.playedAt;
    const view = async () =>
      ((await players[0]!.call('GET', url)).json() as { battle: { playedAt: string | null } }).battle.playedAt;

    await leader('POST', `${url}/close`);
    const closedAt = (await list())[0]!.closedAt;
    expect(await day()).toBe(closedAt);
    expect(await view()).toBe(closedAt);

    expect((await players[0]!.call('PATCH', url, { playedAt: '2026-06-12' })).statusCode).toBe(403);
    expect((await leader('PATCH', url, { playedAt: 'last week' })).statusCode).toBe(400);
    const changed = await leader('PATCH', url, { playedAt: '2026-06-12' });
    expect(changed.statusCode).toBe(200);
    expect(await day()).toBe('2026-06-12');
    expect(await view()).toBe('2026-06-12');
    // back to the day of closing
    await leader('PATCH', url, { playedAt: null });
    expect(await day()).toBe(closedAt);
    // nothing else of a closed battle changes
    expect((await leader('PATCH', url, { playedAt: '2026-06-12', title: 'Late' })).json()).toEqual({ error: 'closed' });
    expect(await day()).toBe(closedAt);
  });

  it('may be given while the battle is still open', async () => {
    const { leader, setUp, list } = await world(2);
    const { url } = await setUp();
    await leader('PATCH', url, { playedAt: '2026-06-12' });
    expect((await list())[0]!.playedAt).toBe('2026-06-12');
    await leader('POST', `${url}/close`);
    expect((await list())[0]!.playedAt).toBe('2026-06-12');
  });

  it('of a battle of the history stays with the history', async () => {
    const { id, leader, ids, list } = await world(2);
    const bid = randomUUID();
    const past = { round: 1, playedOn: '2026-06-12', outcomes: { [ids[0]!]: 'victory', [ids[1]!]: 'defeat' } };
    expect((await leader('PUT', `/campaigns/${id}/history/${bid}`, past)).statusCode).toBe(200);
    const [summary] = await list();
    expect(summary).toMatchObject({ playedAt: '2026-06-12', casualties: {}, totals: {} });
    expect(summary!.outcomes).toEqual(past.outcomes);
    expect((await leader('PATCH', `/campaigns/${id}/battles/${bid}`, { playedAt: null })).statusCode).toBe(409);
  });
});
