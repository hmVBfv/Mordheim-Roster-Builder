/* What his captors may do with a captive (Serious Injuries, 61 "Captured", mordheimer.net) and what each side books: package S8. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { CaptiveDealing, Model, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);
const gold = (s: WarbandState) => core.goldCurrent(ctx(s));
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

/** A warband after its first battle, the ledger open. */
function band(wb: string, ...units: string[]): WarbandState {
  let s = core.newWarband(data, wb);
  for (const u of units) s = core.addUnit(ctx(s), u);
  s = structuredClone(s);
  s.campaign = { ...s.campaign, on: true, round: 1, districts: {} };
  return core.openLedger(ctx(s));
}
/** Mercenaries whose Champion, with sword, light armour and his free dagger, was taken by the Undead in battle B. */
function held(): { s: WarbandState; uid: number } {
  let s = core.newWarband(data, 'merc');
  for (const u of ['capt', 'champ']) s = core.addUnit(ctx(s), u);
  const uid = s.models.find((m) => m.uid_def === 'champ')!.uid;
  s = core.setModelName(ctx(s), uid, 'Greta');
  s = core.toggleEq(ctx(s), uid, 'Schwert', true);
  s = core.toggleEq(ctx(s), uid, 'Leichte Rüstung', true);
  s = structuredClone(s);
  s.campaign = { ...s.campaign, on: true, round: 1, districts: {}, battles: [{ id: 900, round: 1, serverId: B }] };
  s = core.addCasualty(ctx(s), { victim: { uid, name: 'Greta' }, attacker: { name: 'Vlad', wb: 'undead' } });
  s = structuredClone(s);
  s.campaign!.casualties!.at(-1)!.battleId = 900;
  s = core.openLedger(ctx(s));
  s = core.injure(ctx(s), uid, { hero: { code: '61', captured: { fate: 'held', by: 'the Undead' } } });
  return { s, uid };
}
const deal = (kind: CaptiveDealing['kind'], more: Partial<CaptiveDealing> = {}): CaptiveDealing => ({
  id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  kind,
  gold: 0,
  gear: [],
  name: 'Greta',
  from: 'The Iron Ravens',
  ...more,
});
const stash = (s: WarbandState) => (s.stash?.items ?? []).map((i) => `${i.name} ×${i.qty}`).sort();

describe('who is held', () => {
  it('names the man and the battle he was taken in, as the server knows it', () => {
    const { s, uid } = held();
    expect(core.heldCaptives(ctx(s))).toEqual([{ uid, name: 'Greta', battleId: B }]);
    expect(core.heldCaptives(ctx(band('merc', 'capt')))).toEqual([]);
  });

  it('a captive does not take part in the next battle, whatever else is marked on him', () => {
    const { s, uid } = held();
    const m = s.models.find((x) => x.uid === uid)!;
    expect(core.participation(ctx(s), m)).toEqual({ takesPart: false, text: 'Held captive', own: true });
    expect(core.participation(ctx(s), { ...m, miss: 2 } as Model).text).toBe('Held captive');
  });
});

describe('the ways of the captors', () => {
  it('every warband may ask a ransom, exchange or sell him', () => {
    expect(core.captiveWays(ctx(band('merc', 'capt')))).toEqual(['ransom', 'exchange', 'sold']);
  });
  it('warbands with Zombies may kill him for one, the Possessed may sacrifice him', () => {
    for (const wb of ['undead', 'restless', 'necrarchs', 'mastersofhorror'])
      expect(core.captiveWays(ctx(band(wb)))).toEqual(['ransom', 'exchange', 'sold', 'zombie']);
    expect(core.captiveWays(ctx(band('possessed')))).toEqual(['ransom', 'exchange', 'sold', 'sacrificed']);
  });
  it('says why one is closed: no room for a Zombie, no leader, not this warband', () => {
    const full = structuredClone(band('undead', 'vamp', 'dreg', 'zombie')) as WarbandState;
    expect(core.captiveWayProblem(ctx(full), 'zombie')).toBe('');
    full.models.at(-1)!.qty = 40;
    expect(core.captiveWayProblem(ctx(full), 'zombie')).toMatch(/maximum/);
    expect(core.captiveWayProblem(ctx(band('possessed')), 'sacrificed')).toMatch(/no leader/);
    expect(core.captiveWayProblem(ctx(band('merc', 'capt')), 'zombie')).not.toBe('');
  });
});

describe('what the captors book', () => {
  it('a ransom: the gold comes in as income, with its entry, and only once', () => {
    const s = band('skaven', 'assassin');
    const n = core.bookCaptive(ctx(s), deal('ransom', { gold: 30 }));
    expect(gold(n)).toBe(gold(s) + 30);
    expect(n.ledger!.at(-1)).toMatchObject({ kind: 'adjust', amount: 30, text: 'Ransom for Greta' });
    expect(n.campaign!.log!.at(-1)!.text).toBe('The Iron Ravens paid 30 gc for Greta, who goes home.');
    expect(core.captiveBooked(s, deal('ransom').id)).toBe(false);
    expect(core.captiveBooked(n, deal('ransom').id)).toBe(true);
    expect(core.bookCaptive(ctx(n), deal('ransom', { gold: 30 }))).toBe(n);
  });

  it('sold: the slavers’ gold and all he carried but his free dagger', () => {
    const { s: theirs, uid } = held();
    const gear = core.captiveGear(ctx(theirs), uid);
    expect(gear.map((g) => g.key).sort()).toEqual(['Leichte Rüstung', 'Schwert']);
    const s = band('skaven', 'assassin');
    const n = core.bookCaptive(ctx(s), deal('sold', { gold: 20, gear }));
    expect(gold(n)).toBe(gold(s) + 20);
    expect(stash(n)).toEqual(['Light armour ×1', 'Sword ×1']);
    // what he carried is theirs still until his owner has it written down
    expect(theirs.models.find((m) => m.uid === uid)!.eq).toHaveProperty('Schwert');
  });

  it('killed by the Undead: a Zombie joins, at no price', () => {
    const s = band('undead', 'vamp');
    const n = core.bookCaptive(ctx(s), deal('zombie'));
    const z = n.models.at(-1)!;
    expect(z.uid_def).toBe('zombie');
    expect(gold(n)).toBe(gold(s));
    const mine = n.campaign!.log!.find((e) => e.type === 'recruit' && e.data?.uid === z.uid)!;
    expect(mine.text).toBe('Greta (The Iron Ravens) joins as a Zombie.');
    // the list of changes knows where he came from
    const change = core.changesSinceMark(data, { before: s, after: n }, 1).find((c) => c.kind === 'recruited')!;
    expect(change).toMatchObject({ eventRef: `evt:${mine.id}`, unexplained: false });
  });

  it('sacrificed by the Possessed: one experience held for the leader', () => {
    const s = band('possessed', data.WARBANDS.possessed!.units[0]!.id);
    const n = core.bookCaptive(ctx(s), deal('sacrificed'));
    expect(core.pendingXp(ctx(n))).toEqual([
      expect.objectContaining({ uid: s.models[0]!.uid, amount: 1, reason: 'sacrificed Greta' }),
    ]);
  });

  it('a way that is not theirs changes nothing', () => {
    const s = band('merc', 'capt');
    expect(core.bookCaptive(ctx(s), deal('zombie'))).toBe(s);
  });
});

describe('what his own warband books', () => {
  it('ransomed: the gold goes and he is free, with all he had', () => {
    const { s, uid } = held();
    const n = core.endCaptivity(ctx(s), uid, 'ransom', 30, 'The Undead');
    expect(gold(n)).toBe(gold(s) - 30);
    expect(n.models.find((m) => m.uid === uid)!.captive).toBeUndefined();
    expect(n.models.find((m) => m.uid === uid)!.eq).toHaveProperty('Schwert');
  });

  it('exchanged: free, no gold', () => {
    const { s, uid } = held();
    const n = core.endCaptivity(ctx(s), uid, 'exchange', 0, 'The Undead');
    expect(gold(n)).toBe(gold(s));
    expect(core.heldCaptives(ctx(n))).toEqual([]);
  });

  it('sold: among the Fallen, and the change says what became of him', () => {
    const { s, uid } = held();
    const n = core.endCaptivity(ctx(s), uid, 'sold', 20, 'Night Watch');
    expect(gold(n)).toBe(gold(s));
    expect(n.models.some((m) => m.uid === uid)).toBe(false);
    expect(n.campaign!.casualties!.at(-1)).toMatchObject({
      result: 'dead',
      detail: 'Captured and never returned: sold to slavers by Night Watch',
    });
    expect(n.campaign!.log!.some((e) => /never returned: sold to slavers by Night Watch\./.test(e.text))).toBe(true);
    const died = core.changesSinceMark(data, { before: s, after: n }, 1).find((c) => c.kind === 'died')!;
    expect(died.unexplained).toBe(false);
  });

  it('changes nothing for a man who is free', () => {
    const { s, uid } = held();
    const free = core.endCaptivity(ctx(s), uid, 'exchange', 0, 'X');
    expect(core.endCaptivity(ctx(free), uid, 'sold', 0, 'X')).toBe(free);
  });
});

describe('an exchange in one warband’s book', () => {
  it('its own man comes home and the other goes, each with an entry, once', () => {
    const { s, uid } = held();
    const deal = { id: 'swap-1', uid, captors: 'Night Watch', given: 'Morkar' };
    const n = core.bookExchange(ctx(s), deal);
    expect(core.captiveSince(s, uid)).not.toBeNull();
    expect(core.captiveSince(n, uid)).toBeNull();
    expect(core.captiveBooked(n, 'swap-1')).toBe(true);
    expect(gold(n)).toBe(gold(s));
    const told = n.campaign!.log!.slice(s.campaign!.log!.length).map((e) => e.text);
    expect(told).toHaveLength(2);
    expect(told[1]).toBe('Morkar (Night Watch) was exchanged.');
    expect(core.bookExchange(ctx(n), deal)).toBe(n);
  });
});

describe('a captive and the search for rare items', () => {
  it('does not search while he is held, also after a later battle; once home he may', () => {
    const { s, uid } = held();
    const capt = s.models.find((m) => m.uid_def === 'capt')!.uid;
    const later = structuredClone(s);
    later.campaign!.round = 2;
    const it = data.CATALOG.find((x) => /Rare/.test(x.rare) && core.searchBlockFor(ctx(later), capt, x.de) === null)!;
    for (const now of [s, later]) {
      expect(core.searchBlock(ctx(now), uid)).toBe('held captive');
      expect(core.recordSearch(ctx(now), uid, it.de, { found: true, paid: 10 })).toMatchObject({
        state: now,
        ok: false,
        reason: 'held captive',
      });
      expect(core.searchBlock(ctx(now), capt)).toBeNull();
    }
    const home = core.endCaptivity(ctx(later), uid, 'ransom', 0, 'Night Watch');
    expect(core.searchBlock(ctx(home), uid)).toBeNull();
  });
});
