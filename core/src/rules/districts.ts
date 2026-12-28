/* Campaign map effects on prices (legacy app.js activeDistrictEffects,
   priceMod, itemHalfActive). A foothold unlocks a district's foothold
   effects; control also unlocks its control effects. Below them what core
   adds (K7): the bonuses on rolls and the hints about gate fee and toll. */
import type { District, DistrictEffect, DistrictGift } from '../data/types.ts';
import { houseRules } from '../state/house.ts';
import type { Ctx } from './context.ts';

export type ActiveDistrictEffect = DistrictEffect & { district: string };

/** The district effects in force: none when the house rules switch "District benefits" off. */
export function activeDistrictEffects(ctx: Ctx): ActiveDistrictEffect[] {
  if (!houseRules(ctx.s).districtBenefits) return [];
  const cd = ctx.s.campaign?.districts ?? {};
  const out: ActiveDistrictEffect[] = [];
  for (const d of ctx.data.DISTRICTS) {
    const st = cd[d.id] || 'none';
    if (st === 'none') continue;
    for (const eff of d.effects) {
      if (eff.tier === 'control' && st !== 'control') continue;
      out.push({ district: d.name, ...eff });
    }
  }
  return out;
}

/** Price multiplier for hiring ('hire', key = Hired Sword/Dramatis key) or an
    item ('item', key = item name). Effects stack by taking the lowest. */
export function priceMod(ctx: Ctx, kind: 'hire' | 'item', key: string): number {
  let mult = 1;
  for (const eff of activeDistrictEffects(ctx)) {
    if (kind === 'hire' && eff.kind === 'hireHalf' && (eff.keys ?? []).includes(key)) mult = Math.min(mult, 0.5);
    if (kind === 'item' && eff.kind === 'itemHalf' && (eff.keys ?? []).includes(key)) mult = Math.min(mult, 0.5);
  }
  return mult;
}

/** Is an item (by English name, compared loosely) at half price here? */
export function itemHalfActive(ctx: Ctx, en: string | undefined | null): boolean {
  if (!en) return false;
  const nz = (x: string) =>
    String(x)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const t = nz(en);
  for (const eff of activeDistrictEffects(ctx)) {
    if (eff.kind === 'itemHalf') for (const k of eff.keys ?? []) if (nz(k) === t) return true;
  }
  return false;
}

/** Is this Hired Sword or Dramatis Persona at half price here? */
export function hireDiscounted(ctx: Ctx, key: string): boolean {
  const anyTab = ctx.data.HIREDSWORDS[key] || ctx.data.DRAMATIS[key];
  return !!anyTab && priceMod(ctx, 'hire', key) < 1;
}

/* ---- what the legacy app shows only as text (K7) ---- */

/** The effects in force that give this. */
const inForce = (ctx: Ctx, gives: DistrictGift): ActiveDistrictEffect[] =>
  activeDistrictEffects(ctx).filter((e) => e.gives === gives);

/** A bonus on a roll or a characteristic, and the district it comes from. */
export interface DistrictBonus {
  district: string;
  by: number;
}
const bonuses = (ctx: Ctx, gives: DistrictGift): DistrictBonus[] =>
  inForce(ctx, gives).map((e) => ({ district: e.district, by: e.by ?? 0 }));

/** What the warband adds to its rolls for rare items (Market Square). */
export const rareRollBonuses = (ctx: Ctx): DistrictBonus[] => bonuses(ctx, 'rareRoll');

/** What the warband's leader gains in Leadership (Statue of Count Gotthard). */
export const leaderLdBonuses = (ctx: Ctx): DistrictBonus[] => bonuses(ctx, 'leaderLd');

/** The battles of a round, as far as the map asks about them. */
export function districtBattles(ctx: Ctx, round: number): { id: number; district: District; won: boolean }[] {
  return (ctx.s.campaign?.battles ?? []).flatMap((b) => {
    const district = ctx.data.DISTRICTS.find((d) => d.id === b.district);
    if (!district || (Number(b.round) || 0) !== round) return [];
    const me = (b.sides as { key?: string; outcome?: string }[] | undefined)?.find((x) => x.key === 'me');
    return [{ id: b.id, district, won: /victor/i.test(String((me ? me.outcome : b.outcome) ?? '')) }];
  });
}

/** The gate fee of a round's battles, a hint and never booked: a warband with a foothold at none of the gates pays to fight in a district
    beyond them. Null where nothing was due. */
export function gateFeeHint(ctx: Ctx, round: number): { gc: number; places: string[] } | null {
  if (!houseRules(ctx.s).districtBenefits || inForce(ctx, 'gateFee').length) return null;
  const places = districtBattles(ctx, round).filter((b) => !b.district.gate);
  const each = ctx.data.DISTRICTS.flatMap((d) => d.effects).find((e) => e.gives === 'gateFee')?.gc ?? 0;
  return places.length && each ? { gc: each * places.length, places: places.map((b) => b.district.name) } : null;
}

/** The toll of the warband that controls the Middle Bridge, a hint too: only the players know who crossed it. */
export function tollHint(ctx: Ctx): { district: string; dice: string } | null {
  const toll = inForce(ctx, 'toll')[0];
  return toll?.dice ? { district: toll.district, dice: toll.dice } : null;
}
