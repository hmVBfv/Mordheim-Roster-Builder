/* What the map shows, read from the campaign's view (server/src/map.ts): who stands where, and how it is said in words. Which district
   may be a battlefield is core's to say (mapRules.ts). Kept apart from the drawing, so the list, the sheet and the map say the same. */
import {
  battlefields,
  control,
  reach,
  type DistrictHolders,
  type District,
  type GameData,
  type MapBattle,
} from '@mordheim/core';
import type { CampaignView } from '../api.ts';

export interface MapWarband {
  id: string;
  name: string;
  wb: string;
  subtype: string | null;
  /** One of the reader's own. */
  mine: boolean;
}
export interface MapModel {
  /** The warbands taking part: only they stand on the map. */
  warbands: MapWarband[];
  holders: DistrictHolders;
  battles: MapBattle[];
  mapReach: boolean;
  districtBenefits: boolean;
}

/** The footholds of a view kept from before the campaign had its map: who stands where is known, since when is not. */
function holdersOfOld(view: CampaignView): DistrictHolders {
  const out: DistrictHolders = {};
  for (const e of view.enrolments.filter((x) => x.status === 'active'))
    for (const d of e.districts ?? [])
      (out[d.id] ??= []).push({ warbandId: e.warbandId, by: 'battle', battleId: '', round: 0 });
  return out;
}

export function mapModel(view: CampaignView, me: string | null): MapModel {
  const { map } = view;
  return {
    warbands: view.enrolments
      .filter((e) => e.status === 'active')
      .map((e) => ({
        id: e.warbandId,
        name: e.name || e.wbName,
        wb: e.wbType,
        subtype: e.subtype ?? null,
        mine: e.playerId === me,
      })),
    holders: map?.holders ?? holdersOfOld(view),
    battles: map?.battles ?? [],
    mapReach: map?.mapReach ?? false,
    districtBenefits: map?.districtBenefits ?? true,
  };
}

export const warbandOf = (m: MapModel, id: string): MapWarband =>
  m.warbands.find((w) => w.id === id) ?? { id, name: 'A warband', wb: '', subtype: null, mine: false };

/** "The Iron Ravens and The Festering Troupe" */
export const both = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;

/** Who holds a district, in words. */
export function holdText(m: MapModel, district: string): string {
  const here = m.holders[district] ?? [];
  const keeper = control(here);
  if (keeper) return `controlled by ${warbandOf(m, keeper).name}`;
  return here.length ? `footholds of ${both(here.map((h) => warbandOf(m, h.warbandId).name))}` : 'held by nobody';
}

/** A district as a button says it: "Market Square, The East, controlled by The Festering Troupe, within reach". `open`: where the reach
    is shown, the districts within it. */
export const districtLabel = (m: MapModel, d: District, open: ReadonlySet<string> | null) =>
  [d.name, d.area, holdText(m, d.id), open ? (open.has(d.id) ? 'within reach' : 'out of reach') : '']
    .filter(Boolean)
    .join(', ');

/** The districts to mark as within reach: of one warband, or where two could fight. Null: nothing to mark – nobody is chosen, or the
    campaign plays without the reach rule and every district is open. */
export function openDistricts(
  data: GameData,
  m: MapModel,
  who: { one: string; pair: readonly [string, string] | null },
): ReadonlySet<string> | null {
  if (!m.mapReach) return null;
  if (who.one) return new Set(reach(data, m.battles, who.one));
  if (!who.pair) return null;
  return new Set(
    battlefields(data, m.battles, who.pair, m)
      .filter((f) => f.open)
      .map((f) => f.district),
  );
}

/** Where the last battle was fought: the district the map opens with. */
export function lastBattlefield(m: MapModel): string {
  const last = m.battles
    .filter((b) => b.district)
    .reduce<MapBattle | null>((a, b) => (a && a.closedAt > b.closedAt ? a : b), null);
  return last?.district ?? '';
}
