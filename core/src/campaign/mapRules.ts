/* The rules of the campaign map: who holds a district and who controls it,
   where a warband has fought and how far it reaches, where a battle may be
   set, and what the place suggests (scenario, gate fee, toll). Everything is
   worked out from the closed battles of a campaign and the corrections its
   leaders made by hand; nothing here is stored. The paths come from
   DISTRICT_LINKS, the rules from the Mordheim Campaign Map (MAP_SOURCE). */
import type { GameData } from '../data/types.ts';

type MapData = Pick<GameData, 'DISTRICTS' | 'DISTRICT_LINKS'>;

/** A closed battle, as far as the map needs it. */
export interface MapBattle {
  id: string;
  round: number;
  /** Where it was fought ('' if at no district). */
  district: string;
  /** When it was closed (ISO time): the order in which battles change the map. */
  closedAt: string;
  sides: { warbandId: string; outcome: string }[];
}

/** A foothold the leaders gave to a warband or took from it by hand. */
export interface MapCorrection {
  district: string;
  warbandId: string;
  /** false takes the foothold away. */
  foothold: boolean;
  /** When it was made (ISO time): battles closed later count on top of it. */
  at: string;
}

/** A warband with a foothold: since which battle, or set by hand with no battle behind it. */
export type DistrictHolder =
  { warbandId: string; by: 'battle'; battleId: string; round: number } | { warbandId: string; by: 'hand' };

/** The holders by district id, the longest-standing foothold first. A district nobody holds is left out. */
export type DistrictHolders = Record<string, DistrictHolder[]>;

const MIDDLE_BRIDGE = 'middlebridge';

/** The districts a path leads to from here. */
export function neighbours(data: MapData, district: string): string[] {
  return data.DISTRICT_LINKS.flatMap(([a, b]) => (a === district ? [b] : b === district ? [a] : []));
}

/* ---- footholds and control ---- */

/** Who has a foothold where, after every battle and correction in the order
    they happened. Victory gives a foothold, defeat and rout take it, as in
    applyBattleTerritory; a draw changes nothing. A foothold keeps the battle it
    was won in; one set by hand dates from the first victory that follows. */
export function holders(battles: readonly MapBattle[], corrections: readonly MapCorrection[]): DistrictHolders {
  const map = new Map<string, DistrictHolder[]>();
  const give = (district: string, holder: DistrictHolder) => {
    const here = map.get(district) ?? [];
    const i = here.findIndex((h) => h.warbandId === holder.warbandId);
    if (i < 0) here.push(holder);
    else if (here[i]!.by === 'hand') here[i] = holder;
    map.set(district, here);
  };
  const take = (district: string, warbandId: string) =>
    map.set(
      district,
      (map.get(district) ?? []).filter((h) => h.warbandId !== warbandId),
    );

  const steps = [
    ...battles.map((b) => ({
      at: b.closedAt,
      apply: () => {
        for (const { warbandId, outcome } of b.sides) {
          if (/victor/i.test(outcome)) give(b.district, { warbandId, by: 'battle', battleId: b.id, round: b.round });
          else if (/defeat|routed/i.test(outcome)) take(b.district, warbandId);
        }
      },
    })),
    ...corrections.map((c) => ({
      at: c.at,
      apply: () =>
        c.foothold ? give(c.district, { warbandId: c.warbandId, by: 'hand' }) : take(c.district, c.warbandId),
    })),
  ];
  // the sort is stable: at the same moment a battle comes before a correction
  steps.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).forEach((s) => s.apply());
  return Object.fromEntries([...map].filter(([district, here]) => district && here.length));
}

/** Who controls a district: the warband with the only foothold there, otherwise nobody. */
export function control(holdersOfDistrict: readonly DistrictHolder[] | undefined): string | null {
  return holdersOfDistrict?.length === 1 ? holdersOfDistrict[0]!.warbandId : null;
}

/* ---- the reach rule ---- */

/** The districts a warband has fought in, whatever the outcome. */
export function explored(battles: readonly MapBattle[], warband: string): string[] {
  const fought = battles.filter((b) => b.district && b.sides.some((s) => s.warbandId === warband));
  return [...new Set(fought.map((b) => b.district))];
}

/** Where a warband can go: the four gates, the districts it has explored and their neighbours. */
export function reach(data: MapData, battles: readonly MapBattle[], warband: string): string[] {
  const own = explored(battles, warband);
  const near = new Set([...own, ...own.flatMap((d) => neighbours(data, d))]);
  return data.DISTRICTS.filter((d) => d.gate || near.has(d.id)).map((d) => d.id);
}

export interface Battlefield {
  district: string;
  /** May these warbands fight here? */
  open: boolean;
  /** Which of them reach it – also told when the reach rule is off. */
  reachableBy: string[];
}

/** Every district as a battlefield for these warbands: open when at least one
    of them reaches it, or everywhere when the campaign plays without the reach
    rule (`mapReach`). */
export function battlefields(
  data: MapData,
  battles: readonly MapBattle[],
  warbands: readonly string[],
  settings: { mapReach: boolean },
): Battlefield[] {
  const reaches = warbands.map((id) => ({ id, to: new Set(reach(data, battles, id)) }));
  return data.DISTRICTS.map((d) => {
    const reachableBy = reaches.filter((r) => r.to.has(d.id)).map((r) => r.id);
    return { district: d.id, open: !settings.mapReach || reachableBy.length > 0, reachableBy };
  });
}

/* ---- what the place suggests ---- */

/** 'surprise': scenario 9, Surprise Attack, on the one who controls the
    district; 'defend': scenario 1, Defend the Find, both have a foothold. */
export type ScenarioHint = { kind: 'surprise'; attacker: string; defender: string } | { kind: 'defend' };

/** The scenario the map suggests for a battle of two warbands at a district, or null. */
export function scenarioHint(map: DistrictHolders, a: string, b: string, district: string): ScenarioHint | null {
  if (a === b) return null;
  const here = map[district] ?? [];
  const defender = control(here);
  if (defender === a || defender === b) return { kind: 'surprise', attacker: defender === a ? b : a, defender };
  const holds = (id: string) => here.some((h) => h.warbandId === id);
  return holds(a) && holds(b) ? { kind: 'defend' } : null;
}

export interface MapFees {
  /** The gate fee is due: the battle lies beyond the gates and the warband has a foothold at none of them. */
  gateFee: boolean;
  /** Who takes the toll if the warband crosses the Middle Bridge on its way, or null. */
  tollTo: string | null;
}

/** What the way to a battle at this district may cost a warband. Only a hint:
    the map does not know which way it takes, so the toll is named wherever the
    way could lead over the bridge – not at a gate, nor at the bridge itself. */
export function fees(data: MapData, map: DistrictHolders, warband: string, district: string): MapFees {
  const place = data.DISTRICTS.find((d) => d.id === district);
  if (!place || place.gate) return { gateFee: false, tollTo: null };
  const ownGate = data.DISTRICTS.some((d) => d.gate && map[d.id]?.some((h) => h.warbandId === warband));
  const keeper = district === MIDDLE_BRIDGE ? null : control(map[MIDDLE_BRIDGE]);
  return { gateFee: !ownGate, tollTo: keeper === warband ? null : keeper };
}
