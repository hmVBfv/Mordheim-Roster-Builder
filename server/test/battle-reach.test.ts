/* "New battle" and the reach rule of the campaign map: with the rule on, a battle is set only where one of its warbands
   reaches – a gate, a district it has fought in or one next to that – unless the leader says it is their call, which the
   battle's protocol then notes. Warbands and battles are invented. */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { startAccounts } from './accounts-helpers.ts';

const SAVE = JSON.parse(
  readFileSync(new URL('../../app/e2e/fixtures/silver-caravan.json', import.meta.url), 'utf8'),
) as Record<string, unknown>;

interface View {
  battle: { id: string; district: string };
  entries: { turn: number; kind: string; payload: { text?: string }; author: string }[];
}

async function world(create: Record<string, unknown> = {}) {
  const s = await startAccounts();
  const users = { anna: await s.user('anna'), kai: await s.user('kai') };
  const as = (u: { session: () => string }) => {
    const token = u.session();
    return (method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, body?: unknown) =>
      s.call({ method, url: `/api/v1${url}`, body: body ?? (method === 'GET' ? undefined : {}), token });
  };
  const anna = as(users.anna),
    kai = as(users.kai);
  const id = ((await anna('POST', '/campaigns', { name: 'The Map', ...create })).json() as { campaign: { id: string } })
    .campaign.id;
  await anna('PUT', `/campaigns/${id}/members/${users.kai.id}`, { role: 'player' });
  const enter = async (name: string) => {
    const w = randomUUID();
    const e = (await kai('POST', `/campaigns/${id}/enrolments`, { warbandId: w, data: { ...SAVE, name } })).json() as {
      enrolmentId: string;
    };
    await anna('POST', `/campaigns/${id}/enrolments/${e.enrolmentId}/confirm`);
    return w;
  };
  const ravens = await enter('The Ravens'),
    claw = await enter('The Claw'),
    troupe = await enter('The Troupe');
  const setUp = (district: string, warbandIds: string[], more: Record<string, unknown> = {}) =>
    anna('POST', `/campaigns/${id}/battles`, {
      id: randomUUID(),
      title: randomUUID(),
      district,
      warbandIds,
      ...more,
    });
  /** A battle of the history of the campaign: the two have fought there. */
  const fought = (district: string, warbandIds: [string, string]) =>
    anna('PUT', `/campaigns/${id}/history/${randomUUID()}`, {
      round: 1,
      title: 'Before',
      district,
      playedOn: null,
      outcomes: { [warbandIds[0]]: 'victory', [warbandIds[1]]: 'defeat' },
    });
  return { s, id, anna, kai, ravens, claw, troupe, setUp, fought };
}

const problem = (r: { json(): unknown }) => (r.json() as { problem: string }).problem;

describe('the reach rule when a battle is set up', () => {
  it('opens the gates to warbands that have not fought, and no district beyond them', async () => {
    const { setUp, ravens, claw } = await world();
    const r = await setUp('gaol', [ravens, claw]);
    expect(r.statusCode).toBe(400);
    expect(problem(r)).toMatch(/The Gaol is out of reach/);
    expect((await setUp('westgate', [ravens, claw])).statusCode).toBe(201);
    expect((await setUp('', [ravens, claw])).statusCode).toBe(201);
  });

  it('opens what one of the warbands reaches from where it has fought', async () => {
    const { setUp, fought, ravens, claw, troupe } = await world();
    expect((await fought('gaol', [ravens, claw])).statusCode).toBeLessThan(300);
    // the Cemetery lies next to the Gaol; the Troupe was never there
    expect((await setUp('cemetery', [ravens, troupe])).statusCode).toBe(201);
    expect((await setUp('cemetery', [troupe])).statusCode).toBe(400);
    expect((await setUp('marketsquare', [ravens, claw, troupe])).statusCode).toBe(400);
  });

  it('lets a leader set it anywhere as their call, and the protocol says so', async () => {
    const { setUp, anna, id, ravens, claw } = await world();
    const bid = randomUUID();
    const body = { id: bid, district: 'gaol', warbandIds: [ravens, claw], outsideReach: true };
    const made = await anna('POST', `/campaigns/${id}/battles`, body);
    expect(made.statusCode).toBe(201);
    const note = {
      turn: 1,
      kind: 'event',
      payload: { text: 'Set at The Gaol outside the reach rule (leaders’ call).' },
      author: 'anna',
    };
    expect((made.json() as View).entries).toEqual([expect.objectContaining(note)]);
    // sent twice it is one battle with one note
    expect(((await anna('POST', `/campaigns/${id}/battles`, body)).json() as View).entries).toHaveLength(1);
    // no note where the rule allows the place anyway
    const gate = await setUp('westgate', [ravens, claw], { outsideReach: true });
    expect((gate.json() as View).entries).toEqual([]);
  });

  it('asks nothing when the campaign plays without it', async () => {
    const { setUp, ravens, claw } = await world({ mapReach: false });
    const r = await setUp('gaol', [ravens, claw]);
    expect(r.statusCode).toBe(201);
    expect((r.json() as View).entries).toEqual([]);
  });

  it('only a leader makes the call', async () => {
    const { kai, id, ravens } = await world();
    const r = await kai('POST', `/campaigns/${id}/battles`, {
      id: randomUUID(),
      district: 'gaol',
      warbandIds: [ravens],
      outsideReach: true,
    });
    expect(r.statusCode).toBe(403);
  });
});
