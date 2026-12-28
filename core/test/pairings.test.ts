/* Pairing suggestions (core/src/campaign/pairings.ts), on the five battles of an invented test campaign: four warbands,
   three rounds, the last battle with all four. The Claw holds the Poor Quarter by hand. */
import { describe, expect, it } from 'vitest';
import { holders, type MapBattle } from '../src/campaign/mapRules.ts';
import { suggestPairings, type PairingsInput, type PairingSuggestion } from '../src/campaign/pairings.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const RAVENS = 'ravens',
  CLAW = 'claw',
  DRAK = 'drak',
  TROUPE = 'troupe';

const fought = (id: string, round: number, district: string, sides: Record<string, string>): MapBattle => ({
  id,
  round,
  district,
  closedAt: `2026-12-27T1${id.slice(1)}:00:00.000Z`,
  sides: Object.entries(sides).map(([warbandId, outcome]) => ({ warbandId, outcome })),
});
const FIVE = [
  fought('b1', 1, 'marketsquare', { [RAVENS]: 'victory', [CLAW]: 'routed' }),
  fought('b2', 1, 'cemetery', { [TROUPE]: 'victory', [DRAK]: 'routed' }),
  fought('b3', 2, 'cemetery', { [RAVENS]: 'victory', [DRAK]: 'routed' }),
  fought('b4', 2, 'marketsquare', { [TROUPE]: 'victory', [CLAW]: 'routed' }),
  fought('b5', 3, 'marketsquare', { [TROUPE]: 'victory', [RAVENS]: 'routed', [CLAW]: 'routed', [DRAK]: 'defeat' }),
];
const RATINGS: Record<string, number> = { [RAVENS]: 101, [CLAW]: 113, [DRAK]: 120, [TROUPE]: 115 };

/** The battles as the pairings count them, and as the map reads them. */
function input(battles: MapBattle[] = FIVE, warbands = [RAVENS, CLAW, DRAK, TROUPE], mapReach = true): PairingsInput {
  return {
    warbands: warbands.map((id) => ({ id, rating: RATINGS[id] ?? 100, since: 0 })),
    battles: battles.map((b) => ({ round: b.round, warbandIds: b.sides.map((s) => s.warbandId) })),
    map: {
      battles,
      holders: holders(battles, [
        { district: 'poorquarter', warbandId: CLAW, foothold: true, at: '2026-12-27T18:00:00.000Z' },
      ]),
      mapReach,
    },
  };
}

const name = (id: string) => data.DISTRICTS.find((d) => d.id === id)!.name;
const pairs = (s: PairingSuggestion) => s.pairs.map((p) => `${p.a} ${p.b}`);
const top = (s: PairingSuggestion) => s.pairs.map((p) => p.places.slice(0, 3).map(name));

describe('suggestPairings', () => {
  const [first, second, third, ...more] = suggestPairings(data, input());

  it('offers the three cheapest ways to split four warbands', () => {
    expect(more).toEqual([]);
    expect(pairs(first!)).toEqual([`${RAVENS} ${TROUPE}`, `${CLAW} ${DRAK}`]);
    expect(pairs(second!)).toEqual([`${RAVENS} ${CLAW}`, `${DRAK} ${TROUPE}`]);
    expect(pairs(third!)).toEqual([`${RAVENS} ${DRAK}`, `${CLAW} ${TROUPE}`]);
  });

  it('says why: how often the two have met, their ratings and the underdog bonus', () => {
    expect(first!.pairs.map((p) => [p.duels, p.larger, p.underdog])).toEqual([
      [0, [4], null],
      [0, [4], null],
    ]);
    expect(first!.pairs.map((p) => p.ratings)).toEqual([
      [101, 115],
      [113, 120],
    ]);
    expect(first!.pairs[0]!.met).toBeCloseTo(1 / 3);
    for (const p of [...second!.pairs, ...third!.pairs]) {
      expect([p.duels, p.larger]).toEqual([1, [4]]);
      expect(p.met).toBeCloseTo(4 / 3);
    }
    expect(first!.bye).toBeNull();
    expect(first!.three).toBeNull();
  });

  it('names the places of each pair, the most contested first', () => {
    expect(top(first!)).toEqual([
      ['Market Square', 'The Cemetery', "Merchants' Quarter"],
      ["Merchants' Quarter", 'The Pit', "Executioner's Square"],
    ]);
    expect(top(second!)).toEqual([
      ["Merchants' Quarter", 'The Pit', "Executioner's Square"],
      ['Market Square', "Executioner's Square", 'The Gaol'],
    ]);
    expect(top(third!)).toEqual([
      ["Merchants' Quarter", 'The Pit', "Executioner's Square"],
      ['Market Square', "Merchants' Quarter", 'The Pit'],
    ]);
  });

  it('gives the underdog bonus by the table of the rulebook, from 51 points apart', () => {
    const [s] = suggestPairings(data, {
      warbands: [
        { id: 'a', rating: 100 },
        { id: 'b', rating: 151 },
      ],
      battles: [],
    });
    expect(s!.pairs[0]!.underdog).toEqual({ warbandId: 'a', bonus: 1 });
  });

  it('keeps apart two who fought each other one on one in the last round', () => {
    const last = [
      fought('b1', 1, '', { a: 'victory', c: 'routed' }),
      fought('b2', 1, '', { b: 'victory', d: 'routed' }),
      fought('b3', 2, '', { a: 'victory', b: 'routed' }),
      fought('b4', 2, '', { c: 'victory', d: 'routed' }),
    ];
    const got = suggestPairings(data, input(last, ['a', 'b', 'c', 'd']));
    // never met: a and d, b and c
    expect(pairs(got[0]!)).toEqual(['a d', 'b c']);
    // met once each, but in round 1 rather than in the round just played
    expect(pairs(got[1]!)).toEqual(['a c', 'b d']);
    expect(pairs(got[2]!)).toEqual(['a b', 'c d']);
  });

  it('with five warbands, the one with the most battles sits out, or makes a battle of three', () => {
    const got = suggestPairings(
      data,
      input(FIVE.concat(fought('b6', 3, '', { [TROUPE]: 'victory', x: 'routed' })), [RAVENS, CLAW, DRAK, TROUPE, 'x']),
    );
    expect(got).toHaveLength(3);
    for (const s of got) {
      // the Troupe has fought four battles, the others three or one
      expect(s.bye).toBe(TROUPE);
      expect(s.pairs.flatMap((p) => [p.a, p.b]).sort()).toEqual([CLAW, DRAK, RAVENS, 'x'].sort());
      expect(s.three).toContain(TROUPE);
      expect(s.three).toHaveLength(3);
    }
  });

  it('with a tie on battles, the one that has never sat out does so', () => {
    const played = [
      fought('b1', 1, '', { a: 'victory', b: 'routed' }),
      fought('b2', 2, '', { a: 'victory', c: 'routed' }),
      fought('b3', 3, '', { b: 'victory', c: 'routed' }),
    ];
    // a, b and c have two battles each; c sat round 1 out, a round 3, b round 2
    const three = suggestPairings(data, input(played, ['a', 'b', 'c']));
    expect(three.map((s) => s.bye).sort()).toEqual(['a', 'b', 'c']);
    // had c joined after round 1, it would be the only one that never sat out
    const late = input(played, ['a', 'b', 'c']);
    const [best] = suggestPairings(data, {
      ...late,
      warbands: [...late.warbands.map((w) => (w.id === 'c' ? { ...w, since: 1 } : w))],
    });
    expect(best!.bye).toBe('c');
  });

  it('with three warbands one pair fights and the third waits, or all three do', () => {
    const [s] = suggestPairings(data, input([], [RAVENS, CLAW, DRAK]));
    expect(s!.pairs).toHaveLength(1);
    expect(s!.three!.slice().sort()).toEqual([CLAW, DRAK, RAVENS].sort());
    expect(s!.pairs[0]!.duels).toBe(0);
  });

  it('from ten warbands on, pairs them off cheapest first, once', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `w${i}`);
    const got = suggestPairings(data, {
      warbands: ids.map((id, i) => ({ id, rating: 100 + i * 20 })),
      battles: [],
    });
    expect(got).toHaveLength(1);
    expect(pairs(got[0]!)).toEqual(['w0 w1', 'w2 w3', 'w4 w5', 'w6 w7', 'w8 w9']);
  });

  it('takes every district when the reach rule is off', () => {
    const [s] = suggestPairings(data, input(FIVE, undefined, false));
    expect(s!.pairs[0]!.places).toHaveLength(30);
    expect(s!.pairs[0]!.places.slice(0, 2).map(name)).toEqual(['Market Square', 'The Cemetery']);
    const [on] = suggestPairings(data, input());
    expect(on!.pairs[1]!.places.length).toBeLessThan(30);
  });

  it('leaves out a warband that has withdrawn, though its battles still count for the others', () => {
    const got = suggestPairings(data, input(FIVE, [RAVENS, CLAW, TROUPE]));
    expect(got.length).toBeGreaterThan(0);
    for (const s of got) {
      expect(s.pairs.flatMap((p) => [p.a, p.b])).not.toContain(DRAK);
      expect(s.bye).not.toBe(DRAK);
    }
    // the battle of four still counts a third for each pair in it
    const p = got.flatMap((s) => s.pairs).find((x) => x.a === RAVENS && x.b === TROUPE)!;
    expect(p.met).toBeCloseTo(1 / 3);
  });

  it('suggests nothing for fewer than two warbands, and no places without a map', () => {
    expect(suggestPairings(data, { warbands: [{ id: 'a', rating: 1 }], battles: [] })).toEqual([]);
    const [s] = suggestPairings(data, {
      warbands: [
        { id: 'a', rating: null },
        { id: 'b', rating: 200 },
      ],
      battles: [],
    });
    expect(s!.pairs[0]!.places).toEqual([]);
    expect(s!.pairs[0]!.underdog).toBeNull();
  });
});
