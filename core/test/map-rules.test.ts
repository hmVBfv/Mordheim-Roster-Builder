/* The rules of the campaign map (core/src/campaign/mapRules.ts), on the five battles of an invented test campaign:
   four warbands, three rounds, fought at the Market Square and The Cemetery. */
import { describe, expect, it } from 'vitest';
import {
  battlefields,
  control,
  explored,
  fees,
  holders,
  neighbours,
  reach,
  scenarioHint,
  type MapBattle,
  type MapCorrection,
} from '../src/campaign/mapRules.ts';
import { applyBattleTerritory, cfControlAt, cfFootholdsAt } from '../src/campaign/territory.ts';
import { ctxOf, newWarband, type CampaignFile } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const RAVENS = 'ravens',
  CLAW = 'claw',
  DRAK = 'drak',
  TROUPE = 'troupe';
const GATES = ['westgate', 'rivergate', 'eastgate', 'southgate'];

const battle = (id: string, round: number, district: string, sides: Record<string, string>): MapBattle => ({
  id,
  round,
  district,
  closedAt: `2026-12-27T1${id.slice(1)}:00:00.000Z`,
  sides: Object.entries(sides).map(([warbandId, outcome]) => ({ warbandId, outcome })),
});
const battles: MapBattle[] = [
  battle('b1', 1, 'marketsquare', { [RAVENS]: 'victory', [CLAW]: 'routed' }),
  battle('b2', 1, 'cemetery', { [TROUPE]: 'victory', [DRAK]: 'routed' }),
  battle('b3', 2, 'cemetery', { [RAVENS]: 'victory', [DRAK]: 'routed' }),
  battle('b4', 2, 'marketsquare', { [TROUPE]: 'victory', [CLAW]: 'routed' }),
  battle('b5', 3, 'marketsquare', { [TROUPE]: 'victory', [RAVENS]: 'routed', [CLAW]: 'routed', [DRAK]: 'defeat' }),
];
/** A correction by the leaders, at a time of the same day. */
const byHand = (district: string, warbandId: string, foothold: boolean, time: string): MapCorrection => ({
  district,
  warbandId,
  foothold,
  at: `2026-12-27T${time}:00.000Z`,
});
const won = (warbandId: string, battleId: string, round: number) => ({ warbandId, by: 'battle', battleId, round });
const hand = (warbandId: string) => ({ warbandId, by: 'hand' });
const sorted = (x: string[]) => [...x].sort();

describe('neighbours', () => {
  it('follows the paths in both directions', () => {
    expect(sorted(neighbours(data, 'marketsquare'))).toEqual(
      sorted(['fencealley', 'cityhall', 'merchantsquarter', 'amphitheatre', 'thepit']),
    );
    for (const d of data.DISTRICTS)
      for (const n of neighbours(data, d.id)) expect(neighbours(data, n), `${n} – ${d.id}`).toContain(d.id);
    expect(data.DISTRICTS.reduce((n, d) => n + neighbours(data, d.id).length, 0)).toBe(2 * 63);
  });

  it('has none for a district that does not exist', () => {
    expect(neighbours(data, 'nowhere')).toEqual([]);
    expect(neighbours(data, '')).toEqual([]);
  });
});

describe('holders and control', () => {
  it('gives the footholds of the test campaign, each with the battle it dates from', () => {
    expect(holders(battles, [])).toEqual({
      marketsquare: [won(TROUPE, 'b4', 2)],
      cemetery: [won(TROUPE, 'b2', 1), won(RAVENS, 'b3', 2)],
    });
  });

  it('makes the only foothold control: the Market Square goes to the Troupe with battle 3, The Cemetery to nobody', () => {
    const before = holders(battles.slice(0, 4), []);
    expect(before.marketsquare).toEqual([won(RAVENS, 'b1', 1), won(TROUPE, 'b4', 2)]);
    expect(control(before.marketsquare)).toBeNull();

    const after = holders(battles, []);
    expect(control(after.marketsquare)).toBe(TROUPE);
    expect(control(after.cemetery)).toBeNull();
    expect(control(after.poorquarter)).toBeNull();
    expect(control([])).toBeNull();
  });

  it('goes by the time a battle was closed, not by the order of the list', () => {
    expect(holders([...battles].reverse(), [])).toEqual(holders(battles, []));
  });

  it('takes a foothold for a defeat and for a rout, and leaves it for a draw or no outcome', () => {
    const after = (outcome: string) =>
      holders([battles[0]!, battle('b9', 2, 'marketsquare', { [RAVENS]: outcome })], []).marketsquare;
    expect(after('defeat')).toBeUndefined();
    expect(after('routed')).toBeUndefined();
    expect(after('draw')).toEqual([won(RAVENS, 'b1', 1)]);
    expect(after('')).toEqual([won(RAVENS, 'b1', 1)]);
  });

  it('keeps the first battle when the same warband wins there again', () => {
    const again = battle('b9', 4, 'marketsquare', { [TROUPE]: 'victory' });
    expect(holders([...battles, again], []).marketsquare).toEqual([won(TROUPE, 'b4', 2)]);
  });

  it('ignores battles fought at no district', () => {
    expect(holders([battle('b1', 1, '', { [RAVENS]: 'victory' })], [])).toEqual({});
  });

  it('marks a foothold set by hand, and it can be control', () => {
    const map = holders(battles, [byHand('poorquarter', CLAW, true, '18:00')]);
    expect(map.poorquarter).toEqual([hand(CLAW)]);
    expect(control(map.poorquarter)).toBe(CLAW);
  });

  it('takes a foothold away by hand', () => {
    const map = holders(battles, [byHand('cemetery', TROUPE, false, '18:00')]);
    expect(map.cemetery).toEqual([won(RAVENS, 'b3', 2)]);
    expect(control(map.cemetery)).toBe(RAVENS);
    expect(holders([], [byHand('cemetery', TROUPE, false, '18:00')])).toEqual({});
  });

  it('puts a correction between the battles closed before and after it', () => {
    // set before battle 3 (b5), where the Claw is routed: the foothold is gone again
    expect(holders(battles, [byHand('marketsquare', CLAW, true, '14:30')]).marketsquare).toEqual([
      won(TROUPE, 'b4', 2),
    ]);
    // set after it: it stays, and nobody controls the place
    const later = holders(battles, [byHand('marketsquare', CLAW, true, '15:30')]);
    expect(later.marketsquare).toEqual([won(TROUPE, 'b4', 2), hand(CLAW)]);
    expect(control(later.marketsquare)).toBeNull();
    // taken away between two victories: it dates from the second
    expect(holders(battles, [byHand('marketsquare', TROUPE, false, '14:30')]).marketsquare).toEqual([
      won(TROUPE, 'b5', 3),
    ]);
  });

  it('lets a victory stand behind a foothold set by hand, but not the other way round', () => {
    const early = byHand('cemetery', RAVENS, true, '10:30');
    expect(holders(battles, [early]).cemetery).toEqual([won(RAVENS, 'b3', 2), won(TROUPE, 'b2', 1)]);
    const late = byHand('cemetery', RAVENS, true, '18:00');
    expect(holders(battles, [late]).cemetery).toEqual([won(TROUPE, 'b2', 1), won(RAVENS, 'b3', 2)]);
  });

  it('agrees with applyBattleTerritory, the rule of the campaign file, after every battle', () => {
    const ids = [RAVENS, CLAW, DRAK, TROUPE];
    const s = { ...newWarband(data, 'skaven'), name: 'Onlooker' };
    let cf = {
      warbands: ids.map((name, i) => ({ id: i + 1, name, wb: 'skaven', roster: { campaign: { districts: {} } } })),
    } as unknown as CampaignFile;
    const ctx = ctxOf(data, s);
    battles.forEach((b, i) => {
      const sides = b.sides.map((x) => ({ key: `cf${ids.indexOf(x.warbandId) + 1}`, outcome: x.outcome }));
      cf = applyBattleTerritory(ctx, cf, sides, b.district).cf!;
      const map = holders(battles.slice(0, i + 1), []);
      for (const d of data.DISTRICTS) {
        expect(sorted((map[d.id] ?? []).map((h) => h.warbandId)), `${b.id} ${d.id}`).toEqual(
          sorted(cfFootholdsAt(ctx, cf, d.id).map((h) => h.name)),
        );
        expect(control(map[d.id]), `${b.id} ${d.id}`).toBe(cfControlAt(ctx, cf, d.id)?.name ?? null);
      }
    });
  });
});

describe('explored and reach', () => {
  it('explores every district a warband fought in, won or lost, once', () => {
    expect(explored(battles, RAVENS)).toEqual(['marketsquare', 'cemetery']);
    expect(explored(battles, CLAW)).toEqual(['marketsquare']);
    expect(explored(battles, 'nobody')).toEqual([]);
    expect(explored([battle('b1', 1, '', { [CLAW]: 'victory' })], CLAW)).toEqual([]);
  });

  it('reaches ten districts with the Claw: the gates, the Market Square and its neighbours', () => {
    expect(sorted(reach(data, battles, CLAW))).toEqual(
      sorted([...GATES, 'marketsquare', 'fencealley', 'cityhall', 'merchantsquarter', 'amphitheatre', 'thepit']),
    );
  });

  it('reaches the four gates before the first battle', () => {
    expect(sorted(reach(data, [], CLAW))).toEqual(sorted(GATES));
  });
});

describe('battlefields', () => {
  const open = (warbands: string[], mapReach: boolean, from = battles) =>
    battlefields(data, from, warbands, { mapReach }).filter((f) => f.open);

  it('opens 14 districts to the Ravens against the Troupe, and all 30 with the reach rule off', () => {
    expect(battlefields(data, battles, [RAVENS, TROUPE], { mapReach: true })).toHaveLength(30);
    expect(open([RAVENS, TROUPE], true)).toHaveLength(14);
    expect(open([RAVENS, TROUPE], false)).toHaveLength(30);
  });

  it('is open when one of them reaches it, and says who does, whether the rule is on or off', () => {
    for (const mapReach of [true, false]) {
      const at = Object.fromEntries(
        battlefields(data, battles, [CLAW, DRAK, RAVENS], { mapReach }).map((f) => [f.district, f]),
      );
      expect(at.gaol).toEqual({ district: 'gaol', open: true, reachableBy: [DRAK, RAVENS] });
      expect(at.southgate).toEqual({ district: 'southgate', open: true, reachableBy: [CLAW, DRAK, RAVENS] });
      expect(at.quayside).toEqual({ district: 'quayside', open: !mapReach, reachableBy: [] });
    }
  });

  it('starts at the gates', () => {
    expect(sorted(open([CLAW, DRAK], true, []).map((f) => f.district))).toEqual(sorted(GATES));
  });
});

describe('scenarioHint', () => {
  const map = holders(battles, []);

  it('is a surprise attack on the one who controls the district, whoever is named first', () => {
    const hint = { kind: 'surprise', attacker: RAVENS, defender: TROUPE };
    expect(scenarioHint(map, RAVENS, TROUPE, 'marketsquare')).toEqual(hint);
    expect(scenarioHint(map, TROUPE, RAVENS, 'marketsquare')).toEqual(hint);
  });

  it('is Defend the Find where both have a foothold', () => {
    expect(scenarioHint(map, RAVENS, TROUPE, 'cemetery')).toEqual({ kind: 'defend' });
  });

  it('is nothing otherwise', () => {
    expect(scenarioHint(map, RAVENS, CLAW, 'marketsquare')).toBeNull(); // controlled by a third
    expect(scenarioHint(map, RAVENS, CLAW, 'cemetery')).toBeNull(); // only one of them has a foothold
    expect(scenarioHint(map, RAVENS, TROUPE, 'thepit')).toBeNull(); // nobody holds it
    expect(scenarioHint(map, TROUPE, TROUPE, 'marketsquare')).toBeNull();
  });
});

describe('fees', () => {
  it('asks the gate fee beyond the gates from a warband without a foothold at any gate', () => {
    expect(fees(data, {}, CLAW, 'marketsquare')).toEqual({ gateFee: true, tollTo: null });
    for (const gate of GATES) expect(fees(data, {}, CLAW, gate), gate).toEqual({ gateFee: false, tollTo: null });
    const map = holders([], [byHand('eastgate', CLAW, true, '18:00')]);
    expect(fees(data, map, CLAW, 'marketsquare').gateFee).toBe(false);
    expect(fees(data, map, DRAK, 'marketsquare').gateFee).toBe(true);
  });

  it('names who takes the toll of the Middle Bridge: only its controller, and never from itself', () => {
    const map = holders([battle('b1', 1, 'middlebridge', { [DRAK]: 'victory', [CLAW]: 'defeat' })], []);
    expect(fees(data, map, CLAW, 'marketsquare').tollTo).toBe(DRAK);
    expect(fees(data, map, DRAK, 'marketsquare').tollTo).toBeNull();
    const shared = holders(
      [
        battle('b1', 1, 'middlebridge', { [DRAK]: 'victory' }),
        battle('b2', 1, 'middlebridge', { [TROUPE]: 'victory' }),
      ],
      [],
    );
    expect(fees(data, shared, CLAW, 'marketsquare').tollTo).toBeNull();
  });

  it('asks no toll for a battle at the bridge itself or at a gate', () => {
    const map = holders([battle('b1', 1, 'middlebridge', { [DRAK]: 'victory' })], []);
    expect(fees(data, map, CLAW, 'middlebridge')).toEqual({ gateFee: true, tollTo: null });
    expect(fees(data, map, CLAW, 'westgate')).toEqual({ gateFee: false, tollTo: null });
  });

  it('asks nothing for a district that does not exist', () => {
    expect(fees(data, {}, CLAW, 'nowhere')).toEqual({ gateFee: false, tollTo: null });
  });
});

it('changes nothing it is given', () => {
  const freeze = <T>(x: T): T => {
    if (x && typeof x === 'object') Object.values(Object.freeze(x)).forEach(freeze);
    return x;
  };
  const given = freeze(structuredClone(battles).reverse());
  const corrections = freeze([byHand('cemetery', CLAW, true, '18:00'), byHand('cemetery', RAVENS, false, '17:00')]);
  const map = freeze(holders(given, corrections));
  expect(map.cemetery).toEqual([won(TROUPE, 'b2', 1), hand(CLAW)]);
  expect(battlefields(data, given, [RAVENS], { mapReach: true })).toHaveLength(30);
  expect(scenarioHint(map, CLAW, TROUPE, 'cemetery')).toEqual({ kind: 'defend' });
  expect(fees(data, map, CLAW, 'cemetery').gateFee).toBe(true);
});
