/* A warband's file follows the map of its campaign. On the campaign server
   the map is worked out once, from the closed battles and the leaders'
   corrections (mapRules.ts); prices and injuries still read the districts of
   the warband's own file (ADR 0016), so the app writes what the map says
   into it. Every district that changes leaves its line in the chronicle,
   with the cause, so the comparison of two marks can tell why. */
import type { DistrictHold, WarbandState } from '../state/types.ts';
import { ctxOf, type Ctx } from '../rules/context.ts';
import { logEventAt } from '../warband/log.ts';
import { update } from '../warband/update.ts';
import { setCampaignOn } from './chronicle.ts';
import { control, holders, type DistrictHolders, type MapBattle, type MapCorrection } from './mapRules.ts';
import { districtName } from './territory.ts';

/** What the map is worked out from, with the leaders' reasons. */
export interface CampaignMapSource {
  battles: readonly MapBattle[];
  corrections: readonly (MapCorrection & { reason: string })[];
}

/** What one warband has on the map, by district: control where nobody else stands. */
export function districtsOnMap(map: DistrictHolders, warbandId: string): Record<string, 'foothold' | 'control'> {
  const out: Record<string, 'foothold' | 'control'> = {};
  for (const [district, here] of Object.entries(map))
    if (here.some((h) => h.warbandId === warbandId))
      out[district] = control(here) === warbandId ? 'control' : 'foothold';
  return out;
}

/** What decided a district last, in words: a battle, or the leaders with their reason. */
function causeAt(map: CampaignMapSource, district: string): string {
  const last = <T>(list: T[], at: (x: T) => string): T | undefined =>
    list.reduce<T | undefined>((a, b) => (a && at(a) > at(b) ? a : b), undefined);
  const battle = last(
    map.battles.filter((b) => b.district === district && b.sides.some((s) => /victor|defeat|routed/i.test(s.outcome))),
    (b) => b.closedAt,
  );
  const hand = last(
    map.corrections.filter((c) => c.district === district),
    (c) => c.at,
  );
  // at the same moment the battle came first, as in holders()
  if (hand && (!battle || hand.at >= battle.closedAt)) return `the leaders corrected the map: ${hand.reason}`;
  return battle ? `after battle ${battle.round}` : 'the campaign’s map';
}

const WORDS: Record<DistrictHold, (name: string, had: DistrictHold) => string> = {
  none: (name) => `Lost the foothold at ${name}`,
  foothold: (name, had) => (had === 'control' ? `No longer the only one at ${name}` : `Gained a foothold at ${name}`),
  control: (name, had) =>
    had === 'foothold' ? `Controls ${name}, alone there now` : `Gained control of ${name}, alone there`,
};

/** The file with the districts the map gives this warband, the same file when
    they agree already. `round`: the battle round the changes count for – the
    one the warband is marked after next. */
export function followMap(ctx: Ctx, map: CampaignMapSource, warbandId: string, round: number): WarbandState {
  const now = districtsOnMap(holders(map.battles, map.corrections), warbandId);
  const file = ctx.s.campaign?.districts ?? {};
  const changed = [...new Set([...Object.keys(file), ...Object.keys(now)])].filter(
    (id) => (file[id] || 'none') !== (now[id] ?? 'none'),
  );
  if (!changed.length) return ctx.s;
  // the chronicle, and the districts' part in injuries, need the campaign layer on
  const s = ctx.s.campaign?.on ? ctx.s : setCampaignOn(ctx, true);
  return update(ctxOf(ctx.data, s), (d, c) => {
    const districts = (d.campaign!.districts ??= {});
    for (const id of changed) {
      const before = districts[id] || 'none',
        after = now[id] ?? 'none';
      districts[id] = after;
      logEventAt(
        d,
        round,
        'district',
        `${WORDS[after](districtName(c, id), before)} – ${causeAt(map, id)}.`.replace(/([.!?…])\.$/, '$1'),
        { district: id, before, after },
      );
    }
  });
}
