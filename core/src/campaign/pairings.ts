/* Who could fight whom in the next battle: warbands that have met rarely, with
   ratings close together, at places the map allows. A suggestion only, worked
   out from the closed battles and the map; nothing is stored and nothing set
   up. */
import type { GameData } from '../data/types.ts';
import { battlefields, control, explored, neighbours, type DistrictHolders, type MapBattle } from './mapRules.ts';
import { underdogBonus } from './postbattle.ts';

export interface PairingWarband {
  id: string;
  /** Of its latest mark; null when it has none. */
  rating: number | null;
  /** The campaign's round when it joined: rounds after it in which it fought nothing were sat out. */
  since?: number;
}

/** What the map says of a campaign, as far as the pairings need it. */
export interface PairingMap {
  battles: readonly MapBattle[];
  holders: DistrictHolders;
  mapReach: boolean;
}

export interface PairingsInput {
  /** The warbands taking part now, in the order they were confirmed. */
  warbands: readonly PairingWarband[];
  /** Every closed battle, with all who fought it, whether they are still in or not. */
  battles: readonly { round: number; warbandIds: readonly string[] }[];
  /** Without it no places are named. */
  map?: PairingMap;
}

export interface Pairing {
  a: string;
  b: string;
  ratings: [number | null, number | null];
  /** Battles of the two alone. */
  duels: number;
  /** The sizes of the larger battles both were in. */
  larger: number[];
  /** Encounters: a battle of the two alone counts 1, one of n warbands 1 / (n - 1). */
  met: number;
  /** The bonus the weaker of the two would earn, or null. */
  underdog: { warbandId: string; bonus: number } | null;
  /** Districts open to the two, the most contested first. */
  places: string[];
}

export interface PairingSuggestion {
  pairs: Pairing[];
  /** With an odd number of warbands, the one left over. */
  bye: string | null;
  /** Instead of sitting out: the one left over joins a pair in a battle of three. */
  three: [string, string, string] | null;
}

/** From this many warbands on, not every way to split them is tried. */
const GREEDY_FROM = 10;
const SHOWN = 3;

/* ---- places ---- */

/** The districts of the two in the order they came to know them: where each has fought, then next to it. Breaks ties. */
function familiar(data: GameData, battles: readonly MapBattle[], a: string, b: string): string[] {
  return [a, b].flatMap((id) => {
    const own = explored(battles, id);
    return [...own, ...own.flatMap((d) => neighbours(data, d))];
  });
}

function placesFor(data: GameData, map: PairingMap, a: string, b: string): string[] {
  const known = familiar(data, map.battles, a, b);
  const rank = (d: string) => {
    const i = known.indexOf(d);
    return i < 0 ? known.length : i;
  };
  return battlefields(data, map.battles, [a, b], map)
    .filter((f) => f.open)
    .map((f) => {
      const place = data.DISTRICTS.find((d) => d.id === f.district)!;
      const here = map.holders[f.district] ?? [];
      const holds = (id: string) => here.some((h) => h.warbandId === id);
      const keeper = control(here);
      let score = 0;
      if (keeper === a || keeper === b) score += 50;
      if (holds(a) && holds(b)) score += 40;
      if (holds(a) || holds(b)) score += 12;
      if (!here.length) score += place.abundance ? 14 : 4;
      if (place.gate) score -= 6;
      return { id: f.district, score, rank: rank(f.district) };
    })
    .sort((x, y) => y.score - x.score || x.rank - y.rank)
    .map((x) => x.id);
}

/* ---- pairs ---- */

interface Met {
  duels: number;
  larger: number[];
  met: number;
  /** The two fought each other alone in the last round played. */
  justNow: boolean;
}

/** Every split of an even number of warbands into pairs. */
function splits(ids: readonly string[]): [string, string][][] {
  if (!ids.length) return [[]];
  const [first, ...rest] = ids;
  return rest.flatMap((other) =>
    splits(rest.filter((x) => x !== other)).map((s) => [[first!, other] as [string, string], ...s]),
  );
}

/** Pairs picked one after the other, the cheapest of those left first. */
function greedy(ids: readonly string[], cost: (a: string, b: string) => number): [string, string][] {
  const all = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => [a, b] as [string, string]));
  const taken = new Set<string>();
  const out: [string, string][] = [];
  for (const [a, b] of all.sort((x, y) => cost(...x) - cost(...y))) {
    if (taken.has(a) || taken.has(b)) continue;
    taken.add(a).add(b);
    out.push([a, b]);
  }
  return out;
}

/** Who may sit out: the most battles, and among those the fewest rounds sat out. */
function byes(input: PairingsInput): string[] {
  const rounds = [...new Set(input.battles.map((b) => b.round))];
  const record = input.warbands.map((w) => {
    const own = input.battles.filter((b) => b.warbandIds.includes(w.id));
    const played = new Set(own.map((b) => b.round));
    return {
      id: w.id,
      battles: own.length,
      satOut: rounds.filter((r) => r > (w.since ?? 0) && !played.has(r)).length,
    };
  });
  const most = Math.max(...record.map((r) => r.battles));
  const busiest = record.filter((r) => r.battles === most);
  const fewest = Math.min(...busiest.map((r) => r.satOut));
  return busiest.filter((r) => r.satOut === fewest).map((r) => r.id);
}

/** Up to three ways to set the next battles, the cheapest first: each pair costs 10 per encounter, 5 if the two fought
    each other alone in the last round played, and a tenth of the gap between their ratings. */
export function suggestPairings(data: GameData, input: PairingsInput): PairingSuggestion[] {
  if (input.warbands.length < 2) return [];
  const rating = new Map(input.warbands.map((w) => [w.id, w.rating]));
  const lastRound = Math.max(0, ...input.battles.map((b) => b.round));
  const met = (a: string, b: string): Met => {
    const out: Met = { duels: 0, larger: [], met: 0, justNow: false };
    for (const battle of input.battles) {
      const n = battle.warbandIds.length;
      if (!battle.warbandIds.includes(a) || !battle.warbandIds.includes(b)) continue;
      out.met += 1 / (n - 1);
      if (n === 2) {
        out.duels++;
        if (battle.round === lastRound) out.justNow = true;
      } else out.larger.push(n);
    }
    return out;
  };
  const gap = (a: string, b: string) => {
    const x = rating.get(a),
      y = rating.get(b);
    return x == null || y == null ? 0 : Math.abs(x - y);
  };
  const cost = (a: string, b: string) => {
    const m = met(a, b);
    return 10 * m.met + (m.justNow ? 5 : 0) + gap(a, b) / 10;
  };
  const pairing = ([a, b]: [string, string]): Pairing => {
    const { duels, larger, met: total } = met(a, b);
    const x = rating.get(a) ?? null,
      y = rating.get(b) ?? null;
    const bonus = x == null || y == null ? 0 : underdogBonus(data, gap(a, b));
    return {
      a,
      b,
      ratings: [x, y],
      duels,
      larger,
      met: total,
      underdog: bonus ? { warbandId: x! < y! ? a : b, bonus } : null,
      places: input.map ? placesFor(data, input.map, a, b) : [],
    };
  };

  const ids = input.warbands.map((w) => w.id);
  const out: (string | null)[] = ids.length % 2 ? byes(input) : [null];
  const options = out.flatMap((bye) => {
    const rest = ids.filter((id) => id !== bye);
    const tried = ids.length >= GREEDY_FROM ? [greedy(rest, cost)] : splits(rest);
    return tried.map((split) => ({ bye, split, total: split.reduce((sum, [a, b]) => sum + cost(a, b), 0) }));
  });
  // the sort is stable: at the same cost, the order the warbands joined decides
  options.sort((x, y) => x.total - y.total);
  return options.slice(0, ids.length >= GREEDY_FROM ? 1 : SHOWN).map(({ bye, split }) => {
    let three: PairingSuggestion['three'] = null;
    if (bye !== null) {
      const joined = (p: [string, string]) => cost(bye, p[0]) + cost(bye, p[1]);
      const pair = split.reduce((best, p) => (joined(p) < joined(best) ? p : best));
      three = [...pair, bye];
    }
    return { pairs: split.map(pairing), bye, three };
  });
}
