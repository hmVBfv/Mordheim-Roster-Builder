/* Captives: the side of the captors (package S8). His warband's save says who is held, the protocol by whom; what was asked, answered or done
   is kept once with the battle and shown to both. */
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { CaptiveView } from '../src/captives.ts';
import { startAccounts } from './accounts-helpers.ts';
import { save } from './captives-helpers.ts';

/** Anna leads and plays the Undead; Ben plays the Mercenaries, whose Greta the Undead took in the battle; Kai's Possessed fought too. */
async function world() {
  const s = await startAccounts();
  const u = { anna: await s.user('anna'), ben: await s.user('ben'), kai: await s.user('kai') };
  const as = (x: { session: () => string }) => (method: 'GET' | 'PUT' | 'POST', url: string, body?: unknown) =>
    s.call({ method, url: `/api/v1${url}`, body: body ?? (method === 'GET' ? undefined : {}), token: x.session() });
  const anna = as(u.anna),
    ben = as(u.ben),
    kai = as(u.kai);
  const id = ((await anna('POST', '/campaigns', { name: 'Hel Fenn' })).json() as { campaign: { id: string } }).campaign
    .id;
  for (const x of [u.ben, u.kai]) await anna('PUT', `/campaigns/${id}/members/${x.id}`, { role: 'player' });
  const bid = randomUUID();
  const enter = async (who: typeof anna, wb: string, name: string, hero: string) => {
    const w = randomUUID();
    const made = save(wb, name, hero, null);
    const e = (await who('POST', `/campaigns/${id}/enrolments`, { warbandId: w, data: made.data })).json() as {
      enrolmentId: string;
    };
    await anna('POST', `/campaigns/${id}/enrolments/${e.enrolmentId}/confirm`);
    return { id: w, uid: made.uid };
  };
  const undead = await enter(anna, 'undead', 'Night Watch', 'Morkar');
  const merc = await enter(ben, 'merc', 'The Iron Ravens', 'Greta');
  const cult = await enter(kai, 'possessed', 'The Cult', 'Ulf');
  const url = `/campaigns/${id}/battles/${bid}`;
  await anna('POST', `/campaigns/${id}/battles`, { id: bid, warbandIds: [undead.id, merc.id, cult.id] });
  const casualty = (victim: { id: string; uid: number }, by: string) =>
    anna('PUT', `${url}/protocol/${randomUUID()}`, {
      turn: 1,
      kind: 'casualty',
      payload: { victim: { warbandId: victim.id, uid: victim.uid, name: 'x' }, attacker: { warbandId: by, name: 'y' } },
    });
  await casualty(merc, undead.id);
  await casualty(undead, merc.id);
  /** Their injury roll said Captured: the next version of the warband has him held. */
  const capture = async (who: typeof anna, w: string, wb: string, name: string, hero: string) => {
    const r = await who('POST', `/warbands/${w}/versions`, {
      baseRev: 1,
      data: save(wb, name, hero, bid).data,
      source: 'save',
    });
    expect(r.statusCode).toBeLessThan(300);
  };
  const close = () => anna('POST', `${url}/close`);
  const captives = async (who = kai) =>
    ((await who('GET', url)).json() as { captives: CaptiveView[] }).captives.map((c) => c);
  const ask = (
    who: typeof anna,
    by: string,
    m: { id: string; uid: number },
    more: object,
    did: string = randomUUID(),
  ) => who('PUT', `${url}/captives/${did}`, { by, warbandId: m.id, uid: m.uid, ...more });
  const takeGreta = async () => {
    await close();
    await capture(ben, merc.id, 'merc', 'The Iron Ravens', 'Greta');
  };
  const takeMorkar = () => capture(anna, undead.id, 'undead', 'Night Watch', 'Morkar');
  return { s, id, bid, url, anna, ben, kai, undead, merc, cult, close, captives, ask, takeGreta, takeMorkar };
}

describe('who is held by whom', () => {
  it('every member sees the captive and his captors, with the battle and in the list of battles', async () => {
    const w = await world();
    expect(await w.captives()).toEqual([]);
    await w.takeGreta();
    const greta = {
      battleId: w.bid,
      warbandId: w.merc.id,
      warband: 'The Iron Ravens',
      uid: w.merc.uid,
      name: 'Greta',
      captorId: w.undead.id,
      captor: 'Night Watch',
      held: true,
      deal: null,
    };
    expect(await w.captives()).toEqual([greta]);
    const list = (await w.kai('GET', `/campaigns/${w.id}`)).json() as { battles: { captives: CaptiveView[] }[] };
    expect(list.battles[0]!.captives).toEqual([greta]);
  });

  it('a work in progress counts as the members see it: the draft since the last version', async () => {
    const w = await world();
    await w.close();
    const r = await w.ben('PUT', `/warbands/${w.merc.id}/autosave`, {
      baseRev: 1,
      data: save('merc', 'The Iron Ravens', 'Greta', w.bid).data,
      device: 'phone',
    });
    expect(r.statusCode).toBe(200);
    expect(await w.captives()).toHaveLength(1);
  });
});

describe('a ransom', () => {
  it('asked by the captors, accepted by his player: kept once, for both', async () => {
    const w = await world();
    await w.takeGreta();
    const did = randomUUID();
    expect((await w.ask(w.anna, w.undead.id, w.merc, { kind: 'ransom', gold: 30 }, did)).statusCode).toBe(200);
    expect((await w.captives())[0]!.deal).toMatchObject({
      id: did,
      kind: 'ransom',
      gold: 30,
      status: 'open',
      gear: [],
    });
    // sent twice: one offer
    expect((await w.ask(w.anna, w.undead.id, w.merc, { kind: 'ransom', gold: 30 }, did)).statusCode).toBe(200);
    // the captors cannot say yes for him, nor can anybody else
    expect((await w.anna('POST', `${w.url}/captives/${did}/accept`)).statusCode).toBe(403);
    expect((await w.kai('POST', `${w.url}/captives/${did}/accept`)).statusCode).toBe(403);
    expect((await w.ben('POST', `${w.url}/captives/${did}/accept`)).statusCode).toBe(200);
    expect((await w.captives())[0]).toMatchObject({ held: true, deal: { status: 'accepted', gold: 30 } });
    // it is settled: no second answer and no other way
    expect((await w.ben('POST', `${w.url}/captives/${did}/reject`)).statusCode).toBe(409);
    expect((await w.ask(w.anna, w.undead.id, w.merc, { kind: 'sold', d6: 3 })).statusCode).toBe(409);
    // his player has it written down: he is free, and the dealing stays for the captors to book
    await w.ben('POST', `/warbands/${w.merc.id}/versions`, {
      baseRev: 2,
      data: save('merc', 'The Iron Ravens', 'Greta', null).data,
      source: 'save',
    });
    expect((await w.captives())[0]).toMatchObject({ held: false, name: 'Greta', deal: { status: 'accepted' } });
  });

  it('rejected: nothing changes, and the captors may ask again; a new offer takes the place of an open one', async () => {
    const w = await world();
    await w.takeGreta();
    const [first, second, third] = [randomUUID(), randomUUID(), randomUUID()];
    await w.ask(w.anna, w.undead.id, w.merc, { kind: 'ransom', gold: 90 }, first);
    expect((await w.ben('POST', `${w.url}/captives/${first}/reject`)).statusCode).toBe(200);
    expect((await w.captives())[0]).toMatchObject({ held: true, deal: { id: first, status: 'rejected' } });
    await w.ask(w.anna, w.undead.id, w.merc, { kind: 'ransom', gold: 50 }, second);
    await w.ask(w.anna, w.undead.id, w.merc, { kind: 'ransom', gold: 40 }, third);
    expect((await w.captives())[0]!.deal).toMatchObject({ id: third, gold: 40, status: 'open' });
    expect((await w.ben('POST', `${w.url}/captives/${second}/accept`)).statusCode).toBe(409);
  });

  it('an offer for a man his player has freed by hand is over', async () => {
    const w = await world();
    await w.takeGreta();
    const did = randomUUID();
    await w.ask(w.anna, w.undead.id, w.merc, { kind: 'ransom', gold: 30 }, did);
    await w.ben('POST', `/warbands/${w.merc.id}/versions`, {
      baseRev: 2,
      data: save('merc', 'The Iron Ravens', 'Greta', null).data,
      source: 'save',
    });
    expect(await w.captives()).toEqual([]);
    const r = await w.ben('POST', `${w.url}/captives/${did}/accept`);
    expect([r.statusCode, (r.json() as { error: string }).error]).toEqual([409, 'not_held']);
  });
});

describe('what the captors do without asking', () => {
  it('sold: D6 × 5 gc and his equipment, settled at once', async () => {
    const w = await world();
    await w.takeGreta();
    expect((await w.ask(w.anna, w.undead.id, w.merc, { kind: 'sold', d6: 4 })).statusCode).toBe(200);
    const [c] = await w.captives(w.ben);
    expect(c).toMatchObject({ held: true, deal: { kind: 'sold', gold: 20, status: 'accepted' } });
    expect(c!.deal!.gear).toEqual([expect.objectContaining({ key: 'Schwert', qty: 1 })]);
  });

  it('only the Undead raise him, only the Possessed sacrifice him; prices are named', async () => {
    const w = await world();
    await w.takeGreta();
    expect((await w.ask(w.anna, w.undead.id, w.merc, { kind: 'sacrificed' })).statusCode).toBe(400);
    expect((await w.ask(w.anna, w.undead.id, w.merc, { kind: 'ransom' })).statusCode).toBe(400);
    expect((await w.ask(w.anna, w.undead.id, w.merc, { kind: 'sold' })).statusCode).toBe(400);
    expect((await w.ask(w.anna, w.undead.id, w.merc, { kind: 'zombie' })).statusCode).toBe(200);
  });
});

describe('an exchange of two captives', () => {
  it('needs one of theirs held by his warband; accepted, it ends both captivities', async () => {
    const w = await world();
    await w.takeGreta();
    const swap = { battleId: w.bid, uid: w.undead.uid };
    // Morkar is not held yet
    expect((await w.ask(w.anna, w.undead.id, w.merc, { kind: 'exchange', swap })).statusCode).toBe(400);
    await w.takeMorkar();
    const [ransom, did] = [randomUUID(), randomUUID()];
    // Ben asks gold for Morkar; the exchange makes that moot
    expect((await w.ask(w.ben, w.merc.id, w.undead, { kind: 'ransom', gold: 10 }, ransom)).statusCode).toBe(200);
    expect((await w.ask(w.anna, w.undead.id, w.merc, { kind: 'exchange', swap }, did)).statusCode).toBe(200);
    expect((await w.ben('POST', `${w.url}/captives/${did}/accept`)).statusCode).toBe(200);
    const all = await w.captives();
    expect(all.find((c) => c.name === 'Greta')!.deal).toMatchObject({
      id: did,
      status: 'accepted',
      swap: { warbandId: w.undead.id, uid: w.undead.uid, name: 'Morkar' },
    });
    expect(all.find((c) => c.name === 'Morkar')).toMatchObject({
      captorId: w.merc.id,
      deal: { id: did, status: 'accepted', swap: { warbandId: w.merc.id, name: 'Greta' } },
    });
    expect((await w.anna('POST', `${w.url}/captives/${ransom}/accept`)).statusCode).toBe(409);
  });
});

describe('who may', () => {
  it('only the player of the warband that holds him, once the battle is closed', async () => {
    const w = await world();
    expect((await w.ask(w.anna, w.undead.id, w.merc, { kind: 'ransom', gold: 30 })).statusCode).toBe(409);
    await w.takeGreta();
    // Kai's warband fought too, but does not hold him
    expect((await w.ask(w.kai, w.cult.id, w.merc, { kind: 'ransom', gold: 30 })).statusCode).toBe(409);
    expect((await w.ask(w.kai, w.undead.id, w.merc, { kind: 'ransom', gold: 30 })).statusCode).toBe(403);
    expect((await w.ask(w.ben, w.undead.id, w.merc, { kind: 'ransom', gold: 1 })).statusCode).toBe(403);
    expect((await w.captives())[0]!.deal).toBeNull();
  });
});
