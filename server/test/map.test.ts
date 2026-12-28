/* The campaign's map (server/src/map.ts): who holds which district follows from the closed battles; the leaders correct it by hand with a
   reason, the players suggest; what stood in the files of a running campaign is carried over. Warbands and battles are invented. */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MapView } from '../src/map.ts';
import { startAccounts } from './accounts-helpers.ts';

const SAVE = JSON.parse(
  readFileSync(new URL('../../app/e2e/fixtures/silver-caravan.json', import.meta.url), 'utf8'),
) as Record<string, unknown> & { campaign: Record<string, unknown> };

interface View {
  campaign: { round: number; houseRules: Record<string, unknown> };
  enrolments: { id: string; warbandId: string; houseDiffers: string[]; districts: { id: string; hold: string }[] }[];
  map: MapView;
}
type Call = (method: 'GET' | 'PUT' | 'POST' | 'PATCH' | 'DELETE', url: string, body?: unknown) => Promise<Answer>;
interface Answer {
  statusCode: number;
  json(): unknown;
}

async function world(create: Record<string, unknown> = {}) {
  const s = await startAccounts();
  const u = {
    anna: await s.user('anna'),
    kai: await s.user('kai'),
    ben: await s.user('ben'),
    vic: await s.user('vic'),
    out: await s.user('out'),
  };
  const as = (x: { session: () => string }): Call => {
    const token = x.session();
    return (method, url, body) =>
      s.call({ method, url: `/api/v1${url}`, body: body ?? (method === 'GET' ? undefined : {}), token });
  };
  const anna = as(u.anna),
    kai = as(u.kai),
    ben = as(u.ben),
    vic = as(u.vic),
    out = as(u.out);
  const id = ((await anna('POST', '/campaigns', { name: 'The Map', ...create })).json() as { campaign: { id: string } })
    .campaign.id;
  for (const [x, role] of [
    [u.kai, 'player'],
    [u.ben, 'player'],
    [u.vic, 'viewer'],
  ] as const)
    await anna('PUT', `/campaigns/${id}/members/${x.id}`, { role });
  const enter = async (who: Call, name: string, districts: Record<string, string> = {}, confirm = true) => {
    const w = randomUUID();
    const data = { ...SAVE, name, campaign: { ...SAVE.campaign, districts } };
    const e = (await who('POST', `/campaigns/${id}/enrolments`, { warbandId: w, data })).json() as {
      enrolmentId: string;
    };
    if (confirm) await anna('POST', `/campaigns/${id}/enrolments/${e.enrolmentId}/confirm`);
    return w;
  };
  const view = async (who: Call = vic) => {
    const r = await who('GET', `/campaigns/${id}`);
    expect(r.statusCode).toBe(200);
    return r.json() as View;
  };
  /** A battle fought, decided and closed, and the campaign moved on. */
  const fight = async (round: number, district: string, outcomes: Record<string, string>) => {
    s.clock.advance(3_600_000);
    const bid = randomUUID();
    const url = `/campaigns/${id}/battles/${bid}`;
    const warbandIds = Object.keys(outcomes);
    const made = await anna('POST', `/campaigns/${id}/battles`, {
      id: bid,
      title: `Battle ${round}`,
      district,
      warbandIds,
      // the map is what these tests are about, not the reach rule of setting a battle up (battle-reach.test.ts)
      outsideReach: true,
    });
    expect(made.statusCode).toBeLessThan(300);
    await anna('PATCH', url, { outcomes });
    expect((await anna('POST', `${url}/close`)).statusCode).toBe(200);
    await anna('POST', `/campaigns/${id}/rounds/advance`);
    s.clock.advance(3_600_000);
    return bid;
  };
  const correct = (who: Call, body: Record<string, unknown>, cid: string = randomUUID()) =>
    who('PUT', `/campaigns/${id}/map/corrections/${cid}`, body);
  const suggest = (who: Call, body: Record<string, unknown>, cid: string = randomUUID()) =>
    who('PUT', `/campaigns/${id}/map/suggestions/${cid}`, body);
  const holds = (v: View, w: string) =>
    Object.fromEntries(v.enrolments.find((e) => e.warbandId === w)!.districts.map((d) => [d.id, d.hold]));
  return { s, u, id, anna, kai, ben, vic, out, enter, view, fight, correct, suggest, holds };
}

describe('the map of a campaign', () => {
  it('follows from the closed battles, for every member and nobody else', async () => {
    const { id, kai, ben, vic, out, enter, view, fight, holds } = await world();
    const k = await enter(kai, 'The Ravens'),
      b = await enter(ben, 'The Claw');
    expect((await view()).map).toMatchObject({
      holders: {},
      battles: [],
      corrections: [],
      suggestions: [],
      history: [],
    });
    const first = await fight(1, 'gaol', { [k]: 'victory', [b]: 'routed' });
    for (const who of [kai, vic]) {
      const v = await view(who);
      expect(v.map.holders).toEqual({ gaol: [{ warbandId: k, by: 'battle', battleId: first, round: 1 }] });
      expect(v.map.explored).toEqual({ [k]: ['gaol'], [b]: ['gaol'] });
      expect(holds(v, k)).toEqual({ gaol: 'control' });
      expect(holds(v, b)).toEqual({});
    }
    expect((await out('GET', `/campaigns/${id}`)).statusCode).toBe(404);
  });

  it('control goes when a second warband wins at the same place', async () => {
    const { kai, ben, anna, enter, view, fight, holds } = await world();
    const k = await enter(kai, 'The Ravens'),
      b = await enter(ben, 'The Claw'),
      a = await enter(anna, 'The Troupe');
    await fight(1, 'gaol', { [k]: 'victory', [a]: 'routed' });
    await fight(2, 'gaol', { [b]: 'victory', [a]: 'defeat' });
    let v = await view();
    expect([holds(v, k), holds(v, b)]).toEqual([{ gaol: 'foothold' }, { gaol: 'foothold' }]);
    await fight(3, 'gaol', { [b]: 'victory', [k]: 'routed' });
    v = await view();
    expect([holds(v, k), holds(v, b)]).toEqual([{}, { gaol: 'control' }]);
  });

  it('an open battle changes nothing, and one of the history counts by its round, whenever it was written down', async () => {
    const { id, anna, kai, ben, enter, view, holds } = await world();
    const k = await enter(kai, 'The Ravens'),
      b = await enter(ben, 'The Claw');
    const past = (round: number, outcomes: Record<string, string>) =>
      anna('PUT', `/campaigns/${id}/history/${randomUUID()}`, {
        round,
        title: `Past ${round}`,
        district: 'gaol',
        playedOn: null,
        outcomes,
      });
    // the later battle is written down first
    expect((await past(2, { [b]: 'victory', [k]: 'defeat' })).statusCode).toBeLessThan(300);
    expect((await past(1, { [k]: 'victory', [b]: 'defeat' })).statusCode).toBeLessThan(300);
    expect(holds(await view(), b)).toEqual({ gaol: 'control' });
    expect(holds(await view(), k)).toEqual({});
    await anna('POST', `/campaigns/${id}/battles`, {
      id: randomUUID(),
      title: 'Now',
      district: 'gaol',
      warbandIds: [k, b],
    });
    expect(holds(await view(), b)).toEqual({ gaol: 'control' });
  });
});

describe('corrections by hand', () => {
  it('only a leader corrects, with a reason; it counts at once, and a later battle on top of it', async () => {
    const { s, kai, ben, vic, out, anna, enter, view, fight, correct, holds } = await world();
    const k = await enter(kai, 'The Ravens'),
      b = await enter(ben, 'The Claw');
    const body = { district: 'gaol', warbandId: k, foothold: true, reason: '  Won it   at the table. ' };
    for (const who of [kai, vic]) expect((await correct(who, body)).statusCode).toBe(403);
    expect((await correct(out, body)).statusCode).toBe(404);
    expect((await view()).map.holders).toEqual({});

    const cid = randomUUID();
    const v = (await correct(anna, body, cid)).json() as View;
    expect(v.map.holders).toEqual({ gaol: [{ warbandId: k, by: 'hand' }] });
    expect(holds(v, k)).toEqual({ gaol: 'control' });
    expect(v.map.corrections).toEqual([
      expect.objectContaining({
        id: cid,
        district: 'gaol',
        foothold: true,
        reason: 'Won it at the table.',
        by: 'anna',
        round: 0,
      }),
    ]);
    expect(v.map.history).toEqual([
      expect.objectContaining({
        kind: 'correction',
        warband: 'The Ravens',
        reason: 'Won it at the table.',
        by: 'anna',
      }),
    ]);
    // sent twice it is one; another thing under the same id is refused
    expect((await correct(anna, body, cid)).statusCode).toBe(200);
    expect((await view()).map.history).toHaveLength(1);
    expect((await correct(anna, { ...body, foothold: false }, cid)).statusCode).toBe(409);
    // every member hears of it: the log is public
    expect(s.db.prepare("SELECT visibility, target_id FROM audit_log WHERE action = 'map.correct'").all()).toEqual([
      { visibility: 'public', target_id: k },
    ]);
    await fight(1, 'gaol', { [b]: 'victory', [k]: 'routed' });
    expect(holds(await view(), k)).toEqual({});
  });

  it('refuses what makes no sense, with the reason', async () => {
    const { kai, anna, enter, correct } = await world();
    const k = await enter(kai, 'The Ravens');
    const waiting = await enter(kai, 'Not yet in', {}, false);
    const ok = { district: 'gaol', warbandId: k, foothold: true, reason: 'So it was.' };
    for (const [body, why] of [
      [{ ...ok, district: 'atlantis' }, /no such district/],
      [{ ...ok, warbandId: waiting }, /of the campaign/],
      [{ ...ok, warbandId: randomUUID() }, /of the campaign/],
      [{ ...ok, reason: '   ' }, /reason/],
      [{ ...ok, foothold: false }, /no foothold there/],
    ] as const) {
      const r = await correct(anna, body);
      expect(r.statusCode).toBe(400);
      expect((r.json() as { problem: string }).problem).toMatch(why);
    }
    expect((await correct(anna, { ...ok, reason: 'x'.repeat(301) })).statusCode).toBe(400);
    expect((await correct(anna, ok, 'not-an-id')).statusCode).toBe(400);
    expect((await correct(anna, ok)).statusCode).toBe(200);
    expect((await correct(anna, ok)).statusCode).toBe(400);
  });

  it('a player suggests, a leader accepts or declines', async () => {
    const { id, kai, ben, vic, anna, enter, view, suggest, holds } = await world();
    const k = await enter(kai, 'The Ravens');
    const body = { district: 'gaol', warbandId: k, foothold: true, reason: 'We won there.' };
    const one = randomUUID(),
      two = randomUUID();
    expect((await suggest(vic, body)).statusCode).toBe(403);
    let v = (await suggest(kai, body, one)).json() as View;
    expect(v.map.holders).toEqual({});
    expect(v.map.suggestions).toEqual([
      expect.objectContaining({ id: one, status: 'open', author: 'kai', reason: 'We won there.', foothold: true }),
    ]);
    // its author words it anew, nobody else does
    expect((await suggest(kai, { ...body, reason: 'We won there twice.' }, one)).statusCode).toBe(200);
    expect((await suggest(ben, { ...body, reason: 'Never.' }, one)).statusCode).toBe(409);
    await suggest(ben, { ...body, district: 'cemetery' }, two);
    const decide = (who: Call, cid: string, verb: string) =>
      who('POST', `/campaigns/${id}/map/suggestions/${cid}/${verb}`);
    expect((await decide(kai, one, 'accept')).statusCode).toBe(403);
    v = (await decide(anna, one, 'accept')).json() as View;
    expect(holds(v, k)).toEqual({ gaol: 'control' });
    expect(v.map.corrections[0]).toMatchObject({
      id: one,
      reason: 'We won there twice.',
      by: 'anna',
      suggestedBy: 'kai',
    });
    v = (await decide(anna, two, 'reject')).json() as View;
    expect(v.map.suggestions).toEqual([expect.objectContaining({ id: two, status: 'rejected', decidedBy: 'anna' })]);
    expect((await decide(anna, two, 'accept')).statusCode).toBe(409);
    expect((await decide(anna, randomUUID(), 'accept')).statusCode).toBe(404);
    expect(Object.keys((await view()).map.holders)).toEqual(['gaol']);
  });

  it('a member may have twenty suggestions waiting', async () => {
    const { s, id, u, kai, enter, suggest } = await world();
    const k = await enter(kai, 'The Ravens');
    const put = s.db.prepare(
      "INSERT INTO district_corrections (id, campaign_id, district, warband_id, foothold, reason, status, round, author_id, created_at) VALUES (?, ?, 'gaol', ?, 1, 'x', 'open', 0, ?, '2026-09-30')",
    );
    for (let i = 0; i < 20; i++) put.run(randomUUID(), id, k, u.kai.id);
    const r = await suggest(kai, { district: 'gaol', warbandId: k, foothold: true, reason: 'One more.' });
    expect(r.statusCode).toBe(400);
    expect((r.json() as { problem: string }).problem).toMatch(/waiting/);
  });

  it('a warband that left is off the map, and its history keeps the name it had', async () => {
    const { s, id, kai, ben, anna, enter, view, correct, holds } = await world();
    const k = await enter(kai, 'The Ravens'),
      b = await enter(ben, 'The Claw');
    for (const w of [k, b])
      await correct(anna, { district: 'gaol', warbandId: w, foothold: true, reason: 'Both there.' });
    expect(holds(await view(), b)).toEqual({ gaol: 'foothold' });
    const e = (await view()).enrolments.find((x) => x.warbandId === k)!;
    await kai('DELETE', `/campaigns/${id}/enrolments/${e.id}`);
    s.db.prepare("UPDATE warbands SET name = 'A Private Name' WHERE id = ?").run(k);
    const v = await view();
    expect(holds(v, b)).toEqual({ gaol: 'control' });
    expect(v.map.corrections.map((c) => c.warbandId)).toEqual([b]);
    expect(v.map.history.map((h) => (h.kind === 'correction' ? h.warband : ''))).toEqual(['The Ravens', 'The Claw']);
  });
});

describe('footholds from before the map', () => {
  /** As the campaign was before migration 50. */
  const before = (s: Awaited<ReturnType<typeof world>>['s'], id: string) => {
    s.db.prepare('DELETE FROM district_corrections WHERE campaign_id = ?').run(id);
    s.db.prepare("UPDATE campaigns SET map_since = NULL, house_rules = '{}' WHERE id = ?").run(id);
  };

  it('a running campaign keeps what no battle explains, once, as corrections "carried over"', async () => {
    const { s, id, kai, ben, enter, view, fight, holds } = await world();
    const k = await enter(kai, 'The Ravens', { cemetery: 'control', gaol: 'foothold', atlantis: 'foothold' }),
      b = await enter(ben, 'The Claw', { cemetery: 'foothold', richquarter: 'none' });
    const won = await fight(1, 'gaol', { [k]: 'victory', [b]: 'routed' });
    before(s, id);
    const v = await view();
    // the Gaol was won in a battle; at The Cemetery both had written down a foothold, so nobody controls it
    expect(v.map.holders.gaol).toEqual([{ warbandId: k, by: 'battle', battleId: won, round: 1 }]);
    expect(holds(v, k)).toEqual({ gaol: 'control', cemetery: 'foothold' });
    expect(holds(v, b)).toEqual({ cemetery: 'foothold' });
    expect(v.map.corrections.map((c) => [c.warbandId, c.district, c.reason, c.by])).toEqual([
      [k, 'cemetery', 'carried over', null],
      [b, 'cemetery', 'carried over', null],
    ]);
    // the reach rule stays off in a campaign that ran before it
    expect(v.map.mapReach).toBe(false);
    expect((await view()).map.history).toHaveLength(2);
  });

  it('a foothold just lost, whose aftermath the file has not been through, is not carried over', async () => {
    const { s, id, kai, ben, enter, view, fight, holds } = await world();
    const k = await enter(kai, 'The Ravens', { gaol: 'foothold' }),
      b = await enter(ben, 'The Claw');
    const bid = await fight(1, 'gaol', { [k]: 'routed', [b]: 'victory' });
    before(s, id);
    expect(holds(await view(), k)).toEqual({});
    // once the battle is in the file and the foothold still there, somebody put it back by hand
    before(s, id);
    const data = {
      ...SAVE,
      name: 'The Ravens',
      campaign: {
        ...SAVE.campaign,
        districts: { gaol: 'foothold' },
        battles: [{ id: 1, round: 1, serverId: bid, sides: [] }],
      },
    };
    expect((await kai('POST', `/warbands/${k}/versions`, { baseRev: 1, data })).statusCode).toBeLessThan(300);
    expect(holds(await view(), k)).toEqual({ gaol: 'foothold' });
  });

  it('a warband confirmed later brings its footholds along, by the word of the leader', async () => {
    const { anna, kai, id, enter, view, holds } = await world();
    const k = await enter(kai, 'The Ravens', { cemetery: 'foothold' }, false);
    // while it waits its own file shows, and it is not on the map
    let v = await view();
    expect(holds(v, k)).toEqual({ cemetery: 'foothold' });
    expect(v.map.holders).toEqual({});
    await anna('POST', `/campaigns/${id}/enrolments/${v.enrolments[0]!.id}/confirm`);
    v = await view();
    expect(holds(v, k)).toEqual({ cemetery: 'control' });
    expect(v.map.corrections[0]).toMatchObject({ reason: 'carried over', by: 'anna' });
  });
});

describe('the map’s two switches', () => {
  it('a new campaign plays with the reach rule unless it is started without', async () => {
    const a = await world(),
      b = await world({ mapReach: false });
    expect((await a.view()).map).toMatchObject({ mapReach: true, districtBenefits: true });
    expect((await b.view()).map.mapReach).toBe(false);
  });

  it('a change is in the history with who made it; the reach rule makes no warband differ, the benefits do', async () => {
    const { id, anna, kai, enter, view } = await world();
    await enter(kai, 'The Ravens');
    const rules = (r: Record<string, unknown>) => anna('PUT', `/campaigns/${id}/house-rules`, { rules: r });
    let v = (await rules({ mapReach: false })).json() as View;
    expect(v.map.mapReach).toBe(false);
    expect(v.enrolments[0]!.houseDiffers).toEqual([]);
    v = (await rules({ mapReach: false, districtBenefits: false })).json() as View;
    expect(v.map.districtBenefits).toBe(false);
    expect(v.enrolments[0]!.houseDiffers).toEqual(['districtBenefits']);
    expect(v.map.history).toEqual([
      expect.objectContaining({ kind: 'switch', key: 'mapReach', on: false, by: 'anna', round: 0 }),
      expect.objectContaining({ kind: 'switch', key: 'districtBenefits', on: false, by: 'anna' }),
    ]);
    // an app from before the switches sends the rules without them: they stay
    v = (await rules({ freeDagger: true })).json() as View;
    expect(v.map).toMatchObject({ mapReach: false, districtBenefits: false });
    expect(v.map.history).toHaveLength(2);
    expect((await kai('PUT', `/campaigns/${id}/house-rules`, { rules: { mapReach: true } })).statusCode).toBe(403);
    expect((await view()).map.mapReach).toBe(false);
  });
});
