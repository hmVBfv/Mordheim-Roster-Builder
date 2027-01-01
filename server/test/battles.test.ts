/* Battles (phase 4a2): a leader sets one up and writes its protocol, every
   member reads it live, players send corrections – with the device's ids,
   so what was gathered offline and sent twice is there once (ADR 0010). */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { startAccounts } from './accounts-helpers.ts';

const SAVE = JSON.parse(
  readFileSync(new URL('../../app/e2e/fixtures/silver-caravan.json', import.meta.url), 'utf8'),
) as Record<string, unknown>;

interface View {
  battle: { id: string; round: number; title: string; turn: number; district: string; status: string };
  seq: number;
  participants: { warbandId: string; name: string; player: string; outcome: string; revBefore: number }[];
  entries: { id: string; turn: number; kind: string; payload: Record<string, unknown>; author: string }[];
  proposals: { id: string; targetId: string; status: string; author: string; payload: { text: string } }[];
}

/** Anna leads, Kai and Ben play, Vic watches, Rob (the admin) is outside; Kai's and Ben's warbands entered and confirmed. */
async function world() {
  const s = await startAccounts();
  const users = {
    rob: await s.user('rob', { admin: true, totp: true }),
    anna: await s.user('anna', { totp: true }),
    kai: await s.user('kai'),
    ben: await s.user('ben'),
    vic: await s.user('vic'),
  };
  const as = (u: { session: () => string }) => {
    const token = u.session();
    return (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: unknown) =>
      s.call({ method, url: `/api/v1${url}`, body: body ?? (method === 'GET' ? undefined : {}), token });
  };
  const anna = as(users.anna),
    kai = as(users.kai),
    ben = as(users.ben),
    vic = as(users.vic),
    rob = as(users.rob);
  // without the map's reach rule: these battles are set wherever the story goes (battle-reach.test.ts has the rule)
  const id = (
    (await anna('POST', '/campaigns', { name: 'The Hel Fenn Campaign', mapReach: false })).json() as {
      campaign: { id: string };
    }
  ).campaign.id;
  await anna('PUT', `/campaigns/${id}/members/${users.kai.id}`, { role: 'player' });
  await anna('PUT', `/campaigns/${id}/members/${users.ben.id}`, { role: 'player' });
  await anna('PUT', `/campaigns/${id}/members/${users.vic.id}`, { role: 'viewer' });
  const enter = async (who: typeof kai, name: string) => {
    const w = randomUUID();
    const e = (await who('POST', `/campaigns/${id}/enrolments`, { warbandId: w, data: { ...SAVE, name } })).json() as {
      enrolmentId: string;
    };
    return { w, e: e.enrolmentId };
  };
  const caravan = await enter(kai, 'The Silver Caravan');
  const skrittle = await enter(ben, 'Clan Skrittle');
  await anna('POST', `/campaigns/${id}/enrolments/${caravan.e}/confirm`);
  await anna('POST', `/campaigns/${id}/enrolments/${skrittle.e}/confirm`);
  return { s, users, id, anna, kai, ben, vic, rob, caravan: caravan.w, skrittle: skrittle.w, enter };
}

async function battle() {
  const w = await world();
  const bid = randomUUID();
  const made = await w.anna('POST', `/campaigns/${w.id}/battles`, {
    id: bid,
    title: ' Hel Fenn ferry ',
    district: 'artisanquarter',
    warbandIds: [w.caravan, w.skrittle],
  });
  expect(made.statusCode).toBe(201);
  return { ...w, bid, url: `/campaigns/${w.id}/battles/${bid}` };
}

const casualty = (
  victim: { warbandId: string; name: string; uid?: number },
  attacker: { warbandId?: string; name: string; env?: true } | null,
  note = '',
) => ({ victim, attacker, note });

describe('how somebody went out of action', () => {
  it('is kept with the casualty, up to three of the known ways; an entry without it reads as before', async () => {
    const { anna, kai, skrittle, caravan, url } = await battle();
    const a = randomUUID(),
      old = randomUUID();
    const plain = casualty({ warbandId: skrittle, uid: 3, name: 'Tik' }, { warbandId: caravan, name: 'Lukas' });
    const put = (id: string, payload: unknown) =>
      anna('PUT', `${url}/protocol/${id}`, { turn: 2, kind: 'casualty', payload });
    expect((await put(a, { ...plain, how: ['melee', 'crit'] })).statusCode).toBe(200);
    expect((await put(old, plain)).statusCode).toBe(200);
    const seen = (await kai('GET', url)).json() as View;
    expect(seen.entries.find((e) => e.id === a)!.payload).toEqual({ ...plain, how: ['melee', 'crit'] });
    expect(seen.entries.find((e) => e.id === old)!.payload).toEqual(plain);
    for (const how of [['boredom'], ['melee', 'shot', 'spell', 'fall'], ['crit', 'crit'], 'melee'])
      expect((await put(randomUUID(), { ...plain, how })).statusCode).toBe(400);
  });

  it('can be what a correction says; taken over, it stands in the entry', async () => {
    const { anna, kai, skrittle, url } = await battle();
    const a = randomUUID(),
      p = randomUUID();
    const plain = casualty({ warbandId: skrittle, uid: 3, name: 'Tik' }, null);
    await anna('PUT', `${url}/protocol/${a}`, { turn: 2, kind: 'casualty', payload: plain });
    const said = await kai('PUT', `${url}/proposals/${p}`, {
      entryId: a,
      text: 'He fell off the bridge.',
      change: { kind: 'casualty', payload: { ...plain, how: ['fall'] } },
    });
    expect(said.statusCode).toBe(200);
    expect((await anna('POST', `${url}/proposals/${p}/accept`)).statusCode).toBe(200);
    const seen = (await kai('GET', url)).json() as View;
    expect(seen.entries).toMatchObject([{ id: a, payload: { how: ['fall'] } }]);
  });
});

describe('setting up a battle', () => {
  it('a leader sets it up from confirmed warbands; every member sees it, nobody outside', async () => {
    const { id, anna, kai, vic, rob, caravan, skrittle, bid, url } = await battle();
    const v = (await kai('GET', url)).json() as View;
    expect(v.battle).toMatchObject({
      id: bid,
      round: 1,
      title: 'Hel Fenn ferry',
      turn: 1,
      district: 'artisanquarter',
      status: 'open',
    });
    expect(v.participants.map((p) => [p.name, p.player, p.outcome, p.revBefore])).toEqual([
      ['Clan Skrittle', 'ben', '', 1],
      ['The Silver Caravan', 'kai', '', 1],
    ]);
    expect((await vic('GET', `/campaigns/${id}/battles`)).json()).toMatchObject({
      battles: [
        {
          id: bid,
          round: 1,
          title: 'Hel Fenn ferry',
          status: 'open',
          warbands: ['Clan Skrittle', 'The Silver Caravan'],
        },
      ],
    });
    expect((await kai('GET', `/campaigns/${id}`)).json()).toMatchObject({ battles: [{ id: bid }] });
    expect((await rob('GET', url)).statusCode).toBe(404);
    // only a leader sets one up
    expect((await kai('POST', `/campaigns/${id}/battles`, { id: randomUUID(), warbandIds: [caravan] })).json()).toEqual(
      { error: 'forbidden' },
    );
    // sent twice: one battle
    expect(
      (await anna('POST', `/campaigns/${id}/battles`, { id: bid, warbandIds: [caravan, skrittle] })).statusCode,
    ).toBe(200);
    expect(((await anna('GET', `/campaigns/${id}/battles`)).json() as { battles: unknown[] }).battles).toHaveLength(1);
  });

  it('only warbands confirmed in the campaign fight; a district is one of the map’s', async () => {
    const { id, anna, kai, caravan, enter } = await world();
    const waiting = await enter(kai, 'Waiting');
    for (const [ws, district, problem] of [
      [[], '', /needs a warband/],
      [[waiting.w], '', /entered and confirmed/],
      [[randomUUID()], '', /entered and confirmed/],
      [[caravan], 'atlantis', /district/],
    ] as const) {
      const r = await anna('POST', `/campaigns/${id}/battles`, { id: randomUUID(), warbandIds: ws, district });
      expect(r.statusCode).toBe(400);
      expect((r.json() as { problem: string }).problem).toMatch(problem);
    }
  });

  it('a leader sets the turn, the outcomes and who fought; never an outcome for someone who did not', async () => {
    const { anna, kai, caravan, skrittle, url } = await battle();
    const v = (
      await anna('PATCH', url, { turn: 4, outcomes: { [caravan]: 'victory', [skrittle]: 'routed' } })
    ).json() as View;
    expect(v.battle.turn).toBe(4);
    expect(Object.fromEntries(v.participants.map((p) => [p.warbandId, p.outcome]))).toEqual({
      [caravan]: 'victory',
      [skrittle]: 'routed',
    });
    expect((await anna('PATCH', url, { outcomes: { [randomUUID()]: 'victory' } })).statusCode).toBe(400);
    expect((await anna('PATCH', url, { outcomes: { [caravan]: 'triumph' } })).statusCode).toBe(400);
    expect((await kai('PATCH', url, { turn: 5 })).statusCode).toBe(403);
    // taking a warband out takes its outcome with it
    expect(
      ((await anna('PATCH', url, { warbandIds: [caravan] })).json() as View).participants.map((p) => p.outcome),
    ).toEqual(['victory']);
  });
});

describe('the scenario and the attacker (C5)', () => {
  const said = (v: View) => {
    const b = v.battle as unknown as Record<string, string>;
    return [b.scenario, b.scenarioName, b.attackerId];
  };
  it('a battle is set up with them; everybody reads them, in the list too', async () => {
    const { id, anna, vic, caravan, skrittle } = await world();
    const bid = randomUUID();
    const r = await anna('POST', `/campaigns/${id}/battles`, {
      id: bid,
      warbandIds: [caravan, skrittle],
      scenarioName: ' Surprise Attack ',
      attackerId: skrittle.toUpperCase(),
    });
    expect(r.statusCode).toBe(201);
    expect(said(r.json() as View)).toEqual(['', 'Surprise Attack', skrittle]);
    expect((await vic('GET', `/campaigns/${id}/battles`)).json()).toMatchObject({
      battles: [{ id: bid, scenario: null, scenarioName: 'Surprise Attack', attackerId: skrittle }],
    });
  });

  it('a battle set up without says nothing; a scenario of the campaign wins over a name', async () => {
    const { id, anna, caravan, skrittle, url } = await battle();
    expect(said((await anna('GET', url)).json() as View)).toEqual(['', '', '']);
    const both = {
      id: randomUUID(),
      title: 'Both',
      warbandIds: [caravan, skrittle],
      scenario: 'x1',
      scenarioName: 'Y',
    };
    expect(said((await anna('POST', `/campaigns/${id}/battles`, both)).json() as View)).toEqual(['x1', '', '']);
    expect(said((await anna('PATCH', url, { scenarioName: 'Skirmish' })).json() as View)).toEqual(['', 'Skirmish', '']);
    expect(said((await anna('PATCH', url, { scenario: 'x1' })).json() as View)).toEqual(['x1', '', '']);
    expect(said((await anna('PATCH', url, { scenarioName: 'Occupy' })).json() as View)).toEqual(['', 'Occupy', '']);
    expect(said((await anna('PATCH', url, { scenarioName: '' })).json() as View)).toEqual(['', '', '']);
  });

  it('the attacker is one who fights: another is refused, and one taken out of the battle attacks no more', async () => {
    const { id, anna, caravan, skrittle, url } = await battle();
    const stranger = randomUUID();
    expect((await anna('PATCH', url, { attackerId: stranger })).json()).toMatchObject({
      error: 'invalid',
      problem: 'the attacker is one of the warbands that fight',
    });
    const made = { id: randomUUID(), title: 'Two', warbandIds: [caravan], attackerId: skrittle };
    expect((await anna('POST', `/campaigns/${id}/battles`, made)).statusCode).toBe(400);
    expect((await anna('PATCH', url, { scenarioName: 'x'.repeat(81) })).statusCode).toBe(400);
    expect(said((await anna('PATCH', url, { attackerId: skrittle })).json() as View)[2]).toBe(skrittle);
    expect(said((await anna('PATCH', url, { warbandIds: [caravan] })).json() as View)[2]).toBe('');
  });

  it('only a leader says so, and may do so after closing; the rest of a closed battle stays as it is', async () => {
    const { anna, kai, caravan, url } = await battle();
    expect((await kai('PATCH', url, { scenarioName: 'Skirmish' })).statusCode).toBe(403);
    expect((await anna('POST', `${url}/close`)).statusCode).toBe(200);
    const late = { scenarioName: 'Skirmish', attackerId: caravan };
    expect(said((await anna('PATCH', url, late)).json() as View)).toEqual(['', 'Skirmish', caravan]);
    expect((await anna('PATCH', url, { ...late, turn: 4 })).json()).toEqual({ error: 'closed' });
    expect((await anna('PATCH', url, {})).json()).toEqual({ error: 'closed' });
  });

  it('an event may say whose rout it tells of – one who fought', async () => {
    const { anna, kai, skrittle, url } = await battle();
    const write = (routOf: string) =>
      anna('PUT', `${url}/protocol/${randomUUID()}`, {
        turn: 3,
        kind: 'event',
        payload: { text: 'Clan Skrittle routed in turn 3', routOf },
      });
    expect((await write(skrittle)).statusCode).toBe(200);
    expect((await write(randomUUID())).statusCode).toBe(400);
    expect(((await kai('GET', url)).json() as View).entries).toMatchObject([
      { turn: 3, payload: { routOf: skrittle } },
    ]);
  });
});

describe('the protocol', () => {
  it('a leader writes it under the device’s ids – sent twice, there once; corrected; taken out', async () => {
    const { s, anna, kai, ben, caravan, skrittle, url } = await battle();
    const a = randomUUID();
    const entry = {
      turn: 2,
      kind: 'casualty',
      payload: casualty({ warbandId: skrittle, uid: 3, name: 'Tik' }, { warbandId: caravan, name: 'Lukas' }),
    };
    expect((await anna('PUT', `${url}/protocol/${a}`, entry)).json()).toMatchObject({
      entry: { id: a, turn: 2, kind: 'casualty', author: 'anna', payload: { victim: { name: 'Tik' }, note: '' } },
    });
    await anna('PUT', `${url}/protocol/${a}`, entry);
    const seen = (await kai('GET', url)).json() as View;
    expect(seen.entries).toHaveLength(1);
    // a device that has it learns that nothing changed
    expect((await ben('GET', `${url}?since=${seen.seq}`)).json()).toEqual({ unchanged: true, seq: seen.seq });
    // corrected: the same id, the earlier wording in the log
    await anna('PUT', `${url}/protocol/${a}`, { ...entry, turn: 3 });
    expect(((await ben('GET', `${url}?since=${seen.seq}`)).json() as View).entries).toMatchObject([{ id: a, turn: 3 }]);
    const e = randomUUID();
    await anna('PUT', `${url}/protocol/${e}`, { turn: 3, kind: 'event', payload: { text: 'The ferry drifts.' } });
    expect((await anna('DELETE', `${url}/protocol/${e}`)).json()).toMatchObject({ removed: true });
    expect(((await kai('GET', url)).json() as View).entries.map((x) => x.id)).toEqual([a]);
    // a removed entry stays removed, even when a slow device sends it again
    expect(
      (
        await anna('PUT', `${url}/protocol/${e}`, { turn: 3, kind: 'event', payload: { text: 'The ferry drifts.' } })
      ).json(),
    ).toEqual({ error: 'removed' });
    expect(s.db.prepare("SELECT action FROM audit_log WHERE action LIKE 'protocol.%' ORDER BY seq").all()).toEqual([
      { action: 'protocol.add' },
      { action: 'protocol.correct' },
      { action: 'protocol.add' },
      { action: 'protocol.remove' },
    ]);
  });

  it('only a leader writes; what an entry says is checked', async () => {
    const { anna, kai, caravan, url } = await battle();
    expect(
      (
        await kai('PUT', `${url}/protocol/${randomUUID()}`, { turn: 1, kind: 'event', payload: { text: 'Mine now' } })
      ).json(),
    ).toEqual({ error: 'forbidden' });
    for (const bad of [
      { kind: 'event', payload: { text: '' } },
      { kind: 'event', payload: { text: 'x', more: 1 } },
      { kind: 'casualty', payload: casualty({ warbandId: randomUUID(), name: 'Nobody here' }, null) },
      { kind: 'casualty', payload: { victim: { name: 'Tik' } } },
    ])
      expect((await anna('PUT', `${url}/protocol/${randomUUID()}`, { turn: 1, ...bad })).statusCode).toBe(400);
    // the surroundings, or someone outside the rosters, may take a warrior out
    expect(
      (
        await anna('PUT', `${url}/protocol/${randomUUID()}`, {
          turn: 1,
          kind: 'casualty',
          payload: casualty({ warbandId: caravan, uid: 1, name: 'Ulrich' }, { name: 'The surroundings', env: true }),
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (await anna('PUT', `${url}/protocol/not-an-id`, { turn: 1, kind: 'event', payload: { text: 'x' } })).statusCode,
    ).toBe(400);
  });
});

describe('corrections', () => {
  it('a player proposes, the leader accepts – the entry reads as proposed – or rejects', async () => {
    const { anna, kai, ben, caravan, skrittle, url } = await battle();
    const a = randomUUID();
    await anna('PUT', `${url}/protocol/${a}`, {
      turn: 4,
      kind: 'casualty',
      payload: casualty({ warbandId: caravan, uid: 2, name: 'Magda' }, { warbandId: skrittle, name: 'Skritch' }),
    });
    const p = randomUUID();
    const change = {
      turn: 3,
      kind: 'casualty',
      payload: casualty({ warbandId: caravan, uid: 2, name: 'Magda' }, { warbandId: skrittle, name: 'Tik' }),
    };
    expect(
      (await kai('PUT', `${url}/proposals/${p}`, { entryId: a, text: 'It was Tik, in turn 3.', change })).json(),
    ).toMatchObject({ ok: true });
    // sent twice, reworded while open
    await kai('PUT', `${url}/proposals/${p}`, { entryId: a, text: 'It was Tik, in turn 3 – I am sure.', change });
    let v = (await ben('GET', url)).json() as View;
    expect(v.proposals).toMatchObject([
      { id: p, targetId: a, status: 'open', author: 'kai', payload: { text: 'It was Tik, in turn 3 – I am sure.' } },
    ]);
    // someone else's proposal is not theirs to reword
    expect((await ben('PUT', `${url}/proposals/${p}`, { text: 'Mine' })).statusCode).toBe(409);
    expect((await kai('POST', `${url}/proposals/${p}/accept`)).statusCode).toBe(403);
    v = (await anna('POST', `${url}/proposals/${p}/accept`)).json() as View;
    expect(v.entries).toMatchObject([{ id: a, turn: 3, payload: { attacker: { name: 'Tik' } } }]);
    expect(v.proposals).toMatchObject([{ status: 'accepted' }]);
    expect((await anna('POST', `${url}/proposals/${p}/reject`)).json()).toEqual({ error: 'decided' });
    expect((await kai('PUT', `${url}/proposals/${p}`, { text: 'again' })).json()).toEqual({ error: 'decided' });

    const q = randomUUID();
    await ben('PUT', `${url}/proposals/${q}`, { text: 'Skrittle did not rout, we held.' });
    expect(
      ((await anna('POST', `${url}/proposals/${q}/reject`)).json() as View).proposals.map((x) => x.status),
    ).toEqual(['accepted', 'rejected']);
  });

  it('a viewer only reads; a change must be one for an entry, and a valid one', async () => {
    const { anna, kai, vic, caravan, url } = await battle();
    const a = randomUUID();
    await anna('PUT', `${url}/protocol/${a}`, { turn: 1, kind: 'event', payload: { text: 'Rain.' } });
    expect((await vic('GET', url)).statusCode).toBe(200);
    expect((await vic('PUT', `${url}/proposals/${randomUUID()}`, { text: 'Snow.' })).json()).toEqual({
      error: 'forbidden',
    });
    expect(
      (
        await kai('PUT', `${url}/proposals/${randomUUID()}`, {
          text: 'Snow.',
          change: { kind: 'event', payload: { text: 'Snow.' } },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await kai('PUT', `${url}/proposals/${randomUUID()}`, {
          entryId: a,
          text: 'x',
          change: { kind: 'casualty', payload: casualty({ warbandId: randomUUID(), name: 'x' }, null) },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (await kai('PUT', `${url}/proposals/${randomUUID()}`, { entryId: randomUUID(), text: 'x' })).json(),
    ).toMatchObject({ error: 'invalid' });
    expect(
      (
        await kai('PUT', `${url}/proposals/${randomUUID()}`, {
          entryId: a,
          text: 'Snow.',
          change: { kind: 'event', payload: { text: 'Snow.' } },
        })
      ).statusCode,
    ).toBe(200);
    expect(caravan).toBeTruthy();
  });
});
