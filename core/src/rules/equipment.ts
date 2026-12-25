/* Equipment, mutations, rare items and weapon upgrades of a model
   (legacy engine.js eqCost … rareEligibleItems, app.js catalogEligible). */
import type { CatalogItem, UnitDef, UpgradeDef } from '../data/types.ts';
import type { Model, RareHolding } from '../state/types.ts';
import { houseRules } from '../state/house.ts';
import type { Ctx } from './context.ts';
import { itemHalfActive } from './districts.ts';
import { eqListFor, isUpgrade, itemFamily, stripParen, unitDef, unitFamilies, unitGear } from './lookup.ts';
import { adjPrice } from './pricing.ts';
import { casterLore } from './profile.ts';
import { diceItemCost, dicePrice } from './dicePrice.ts';

const qtyOf = (m: Model, nm: string): number => Number((m.eq ?? {})[nm]) || 0;

/** Close-combat weapons beyond the free dagger, and missile weapons (a brace
    of pistols counts once) a model carries — for the weapon limit. */
export function eqWeaponLimit(ctx: Ctx, m: Model): { cc: number; missile: number } {
  const def = unitDef(ctx, m.uid_def);
  const list = def ? eqListFor(ctx, def) : undefined;
  if (!list) return { cc: 0, missile: 0 };
  let cc = 0,
    missile = 0;
  (list.Nahkampf ?? []).forEach(([nm]) => {
    const q = qtyOf(m, nm);
    if (!q) return;
    cc += nm.indexOf('1. gratis') >= 0 ? Math.max(0, q - 1) : q;
  });
  (list.Fernkampf ?? []).forEach(([nm]) => {
    const q = qtyOf(m, nm);
    if (!q) return;
    missile += ctx.data.BRACE_PLURAL[nm] && q >= 2 ? 1 : q;
  });
  return { cc, missile };
}

/** What a model's equipment cost: the first dagger is free (house rule: all
    daggers), a brace is priced as a pair where the source gives it a price
    of its own (the Gunnery School, the Halfling Thief). */
export function eqCost(ctx: Ctx, m: Model): number {
  const def = unitDef(ctx, m.uid_def);
  if (!def || !def.eq) return 0;
  let c = 0;
  const list = eqListFor(ctx, def) ?? {};
  const h = houseRules(ctx.s);
  for (const cat of Object.keys(list))
    for (const [nm, pr, flags] of list[cat] ?? []) {
      const qty = qtyOf(m, nm);
      if (!qty) continue;
      const price = adjPrice(ctx, nm, pr);
      // a price with dice: each piece at what was entered for it, else at its base
      if (dicePrice(pr, flags)) {
        c += diceItemCost(m, nm, price, qty);
        continue;
      }
      const brace = flags?.brace ?? (ctx.s.wb === 'gunnery' ? ctx.data.GSN_BRACE[nm] : undefined);
      if (nm.startsWith('Dolch')) {
        if (!h.freeDagger) c += Math.max(0, qty - 1) * price;
      } else if (brace && qty >= 2) {
        const pairs = Math.floor(qty / 2);
        c += pairs * adjPrice(ctx, nm, brace) + (qty % 2) * price;
      } else c += qty * price;
    }
  return c;
}

/** The dagger item a unit may take, if any. Units without a dagger in their
    list (flagellants, animals, …) get no free one — RAW. */
export function daggerNameFor(ctx: Ctx, def: UnitDef | undefined): string | null {
  if (!def || !def.eq) return null;
  const list = eqListFor(ctx, def);
  if (!list) return null;
  for (const cat of Object.keys(list)) for (const it of list[cat] ?? []) if (/^Dolch/i.test(it[0])) return it[0];
  return null;
}

/** The model with its free dagger added, if it may have one and has none.
    Returns the same object when nothing changes. */
export function withFreeDagger(ctx: Ctx, m: Model): Model {
  const nm = daggerNameFor(ctx, unitDef(ctx, m.uid_def));
  if (!nm || m._noDagger) return m;
  if (m.eq && m.eq[nm]) return m;
  return { ...m, eq: { ...(m.eq ?? {}), [nm]: 1 } };
}

export function mutKindFor(ctx: Ctx, m: Model): string | null {
  const def = unitDef(ctx, m.uid_def);
  if (def?.mut) return def.mut;
  if ((m.skills || []).some((sk) => /^mutant\b/i.test(String(sk)))) return 'chaos';
  return null;
}

/** Mutations: the most expensive at its price, every further one doubled. */
export function mutCost(ctx: Ctx, m: Model): number {
  const kind = mutKindFor(ctx, m);
  if (!kind || !m.mut || !m.mut.length) return 0;
  const set = ctx.data.MUTSETS[kind] || ctx.data.MUTATIONS;
  const prices = m.mut
    .map((nm) => {
      const e = set.find((x) => x[0] === nm);
      return e ? e[1] : 0;
    })
    .sort((a, b) => b - a);
  let c = prices[0] || 0;
  for (let i = 1; i < prices.length; i++) c += (prices[i] ?? 0) * 2;
  return c;
}

/** Kislev: the Captain's heirloom is bought at half price. */
export function heirloomDiscount(ctx: Ctx, m: Model): number {
  if (ctx.s.wb !== 'kislev') return 0;
  const def = unitDef(ctx, m.uid_def);
  if (!def || def.id !== 'capt') return 0;
  const nm = m.heirloom;
  if (!nm || !(m.eq && Number(m.eq[nm]) > 0)) return 0;
  const L = eqListFor(ctx, def) ?? {};
  for (const c of Object.keys(L)) {
    const it = (L[c] ?? []).find((x) => x[0] === nm);
    if (it) return Math.floor(it[1] / 2);
  }
  return 0;
}

/** What one rare holding cost: pieces times the price, or – an upgrade on several weapons – each piece at its own. */
export function rareEntryCost(r: RareHolding | undefined): number {
  if (!r) return 0;
  if (r.also?.length) return (Number(r.paid) || 0) + r.also.reduce((n, x) => n + (Number(x.paid) || 0), 0);
  return (Number(r.q) || 0) * (Number(r.paid) || 0);
}

export function rareCost(m: Model): number {
  const r = m.rare || {};
  let c = 0;
  for (const de of Object.keys(r)) c += rareEntryCost(r[de]);
  return c;
}

/** The copies of a weapon upgrade a model has, each on its weapon (reports #109, #110): the first, then `also`. */
export function upgradeSlots(m: Model, de: string): { on: string | null; paid: number }[] {
  const r = m.rare?.[de];
  if (!r) return [];
  return [
    { on: r.on ?? null, paid: Number(r.paid) || 0 },
    ...(r.also ?? []).map((x) => ({ on: x.on, paid: Number(x.paid) || 0 })),
  ];
}

/** Weapons of this model that could still take one more copy of the upgrade: one per weapon he carries, the free dagger
    never (Rob, 28.10.2026, #115) – a second dagger may. */
export function upgradeFree(ctx: Ctx, m: Model, de: string): WeaponRef[] {
  const used = new Map<string, number>();
  for (const s of upgradeSlots(m, de)) if (s.on) used.set(s.on, (used.get(s.on) ?? 0) + 1);
  return upgradeTargets(ctx, m, de).filter((w) => (used.get(w.nm) ?? 0) < upgradeRoom(ctx, m, w.nm));
}

/** The group the price chart sets an item in ("Poisons and Drugs"), if it names one. */
export const itemGroup = (ctx: Ctx, key: string): string | null =>
  ctx.data.CATALOG.find((x) => x.de === key)?.group ?? null;

/** Poisons and drugs last one battle: the sheet says "Used" for taking one away, and the Trading Post lets it go for no gold. */
export const isConsumable = (ctx: Ctx, key: string): boolean => itemGroup(ctx, key) === 'Poisons and Drugs';

export interface WeaponRef {
  nm: string;
  price: number;
  fam: string | null;
}

/** Close-combat weapons a model carries (for upgrades). */
export function eqWeaponsOf(ctx: Ctx, m: Model): WeaponRef[] {
  const def = unitDef(ctx, m.uid_def);
  if (!def) return [];
  const out: WeaponRef[] = [];
  const list = def.eq ? eqListFor(ctx, def) : undefined;
  if (list?.Nahkampf)
    for (const [nm, pr] of list.Nahkampf)
      if (qtyOf(m, nm) > 0) out.push({ nm, price: pr, fam: itemFamily(ctx.data, nm) });
  // his fixed weapons (the Slayer's swords) take an upgrade as well; they are named as the unit's gear names them
  for (const g of new Set(unitGear(ctx, m))) {
    const fam = itemFamily(ctx.data, g);
    if (fam && ctx.data._CCFAM.includes(fam) && !out.some((w) => w.nm === g)) out.push({ nm: g, price: 0, fam });
  }
  return out;
}

export function upgradeTargets(ctx: Ctx, m: Model, de: string): WeaponRef[] {
  const u = ctx.data.UPGRADES[de];
  if (!u) return [];
  return eqWeaponsOf(ctx, m).filter((w) => w.fam != null && u.fams.includes(w.fam));
}

/** How many copies of an upgrade a weapon of this name can take: one per weapon carried, the free dagger not counted. */
export function upgradeRoom(ctx: Ctx, m: Model, nm: string): number {
  return Math.max(
    0,
    qtyOf(m, nm) + unitGear(ctx, m).filter((g) => g === nm).length - (nm.indexOf('1. gratis') >= 0 ? 1 : 0),
  );
}

/* ---- founding prices ---- */

/** Whether the warband has fought its first battle: in the campaign, from the
    stage after battle 1. Until then it is being founded and buys at the
    founding prices of its list (docs/rules-audit.md, C2/C3/C7). */
export function warbandHasFought(ctx: Ctx): boolean {
  // a planner with its Trading Post open trades as one that has (wish #89)
  if (ctx.s.planner === true && ctx.s.plannerTrade === true) return true;
  const c = ctx.s.campaign;
  if (!c || !c.on) return false;
  const rounds = (c.battles ?? []).map((b) => Number(b.round) || 0);
  return Math.max(Number(c.round) || 0, 0, ...rounds) >= 1;
}

/** Does this warband still buy at the founding: before its first battle, and always as a planner – it never plays
    one, and its open Trading Post is only there to simulate earlier play (#107, Rob, 27.10.2026). */
export function isFounding(ctx: Ctx): boolean {
  return ctx.s.planner === true || !warbandHasFought(ctx);
}

/** The founding price of an upgrade, while it applies to this warband. */
export function upgradeStart(ctx: Ctx, de: string): UpgradeDef['start'] | null {
  const st = ctx.data.UPGRADES[de]?.start;
  if (!st || !isFounding(ctx)) return null;
  if (st.wb && st.wb.indexOf(ctx.s.wb ?? '') < 0) return null;
  return st;
}

/** A price that holds for some units at any time (the Pit Fighters' Troll
    Slayer buys gromril weapons at three times the price). */
export function upgradeAlways(ctx: Ctx, de: string, m: Model | undefined): UpgradeDef['always'] | null {
  const al = ctx.data.UPGRADES[de]?.always;
  if (!al) return null;
  if (al.wb && al.wb.indexOf(ctx.s.wb ?? '') < 0) return null;
  if (al.units && (!m || al.units.indexOf(m.uid_def) < 0)) return null;
  return al;
}

/** The price of a flat upgrade (Dark Elf blade: +15 at the founding, +20 later). */
export function upgradeBase(ctx: Ctx, de: string): number {
  const u = ctx.data.UPGRADES[de];
  if (!u) return 0;
  const st = upgradeStart(ctx, de);
  return st && st.base != null ? st.base : (u.base ?? 0);
}

export interface StartRow {
  start: true;
  later: CatalogItem | null;
}

/** A list row whose price holds only at the founding, with the catalogue
    item it is found as later; null for an ordinary row. */
export function startOnlyRow(ctx: Ctx, def: UnitDef | undefined, nm: string): StartRow | null {
  const list = def && def.eq ? eqListFor(ctx, def) : undefined;
  if (!list) return null;
  for (const cat of Object.keys(list))
    for (const row of list[cat] ?? []) {
      if (row[0] !== nm || !row[2]?.start) continue;
      const later = row[2].later ?? nm;
      return { start: true, later: ctx.data.CATALOG.find((x) => x.de === later) ?? null };
    }
  return null;
}

/** Price of an upgrade on a given weapon: material upgrades multiply the
    weapon's price (Gromril ×3 for Dwarfs at the founding), flat ones have a
    base price. */
export function upgradePaid(ctx: Ctx, m: Model, de: string, targetNm: string): number {
  const u = ctx.data.UPGRADES[de];
  if (!u) return 0;
  let paid: number;
  if (u.mult) {
    const w = eqWeaponsOf(ctx, m).find((x) => x.nm === targetNm);
    const mu = upgradeStart(ctx, de)?.mult ?? upgradeAlways(ctx, de, m)?.mult ?? u.mult;
    paid = w ? mu * w.price : 0;
  } else paid = upgradeBase(ctx, de);
  if (paid > 0 && itemHalfActive(ctx, de)) paid = Math.floor(paid * 0.5);
  return paid;
}

/** Flat upgrades of the current warband are offered next to the weapon. */
export function inlineUpgradeActive(ctx: Ctx, de: string): boolean {
  const u = ctx.data.UPGRADES[de];
  return !!(u && !u.mult && (!u.wb || u.wb.indexOf(ctx.s.wb ?? '') >= 0));
}

export function weaponUpgradesFor(ctx: Ctx, m: Model, nm: string): { de: string; u: UpgradeDef }[] {
  const def = unitDef(ctx, m.uid_def);
  if (!def) return [];
  const isHero = def.t === 'hero' || !!m.promoted;
  const fam = itemFamily(ctx.data, nm);
  const out: { de: string; u: UpgradeDef }[] = [];
  for (const de of Object.keys(ctx.data.UPGRADES)) {
    const u = ctx.data.UPGRADES[de] as UpgradeDef;
    if (u.mult) continue;
    if (u.heroesOnly && !isHero) continue;
    if (u.wb && u.wb.indexOf(ctx.s.wb ?? '') < 0) continue;
    if (u.fams.indexOf(fam as string) < 0) continue;
    // an upgrade the catalogue keeps for one unit (the Slayer's Lizardman Sword) is offered to that unit only
    const item = ctx.data.CATALOG.find((x) => x.de === de);
    if (item && !catalogAllowed(ctx, item, m)) continue;
    out.push({ de, u });
  }
  return out;
}

export interface Eligibility {
  ok: boolean;
  reason: string;
}

/** The catalogue rule: a unit may only take an item whose category appears
    in its starting equipment. Miscellaneous items are free for heroes. */
export function catalogEligible(
  ctx: Ctx,
  def: UnitDef | undefined,
  item: CatalogItem | undefined,
  held: readonly string[] = [],
): Eligibility {
  if (!item) return { ok: false, reason: 'unbekannter Gegenstand' };
  if (item.cat === 'misc')
    return { ok: true, reason: 'Sonstige Ausrüstung – für Helden frei kaufbar (keine Kategorie-Schranke)' };
  const fam = itemFamily(ctx.data, item.de);
  const have = unitFamilies(ctx, def, held);
  if (fam === 'upgrade') {
    const ok = ctx.data._CCFAM.some((f) => have.has(f));
    return ok
      ? { ok: true, reason: 'Aufwertung einer vorhandenen Nahkampfwaffe' }
      : { ok: false, reason: 'keine aufwertbare Nahkampfwaffe in der Startliste' };
  }
  if (fam === 'gromrilarmour' || fam === 'ithilmararmour' || fam === 'chaosarmour') {
    const ok = have.has('lightarmour') || have.has('heavyarmour');
    return ok
      ? { ok: true, reason: 'Spezialrüstung – Einheit darf Körperrüstung tragen' }
      : { ok: false, reason: 'Einheit darf keine Körperrüstung tragen' };
  }
  if (!fam) {
    const list = def && def.eq ? eqListFor(ctx, def) : undefined;
    let found = false;
    if (list)
      for (const cat of Object.keys(list))
        for (const [nm] of list[cat] ?? [])
          if (nm === item.de || nm.includes(item.de) || item.de.includes(nm)) found = true;
    return found
      ? { ok: true, reason: 'bereits Bestandteil der Startliste' }
      : { ok: false, reason: 'einzigartige Kategorie – nicht in der Startausrüstung dieser Einheit' };
  }
  return have.has(fam)
    ? { ok: true, reason: 'Kategorie in der Startausrüstung vorhanden' }
    : { ok: false, reason: 'Kategorie nicht in der Startausrüstung' };
}

/** Catalogue items this model may buy in the Rare / Trading Post section. */
/** Items the catalogue keeps for some warbands or warriors (`only`, the text
    in `wb` as data): warbands (with a variant after ':' and units after
    '/'), warbands that may not have it, Heroes only, human warbands,
    spellcasters (legacy catalogAllowed). */
export function catalogAllowed(ctx: Ctx, it: CatalogItem, m: Model): boolean {
  const o = it.only;
  if (!o) return true;
  const def = unitDef(ctx, m.uid_def);
  const isHero = def?.t === 'hero' || !!m.promoted;
  const wb = ctx.s.wb ?? '';
  if (o.notWb && o.notWb.includes(wb)) return false;
  if (
    o.wb &&
    !o.wb.some((e) => {
      const [w = '', units] = e.split('/');
      const [k, sub] = w.split(':');
      return k === wb && (!sub || ctx.s.subtype === sub) && (!units || units.split(',').includes(m.uid_def));
    })
  )
    return false;
  if (o.heroes && !isHero) return false;
  if (o.human && !ctx.data.WBHIRE[wb]?.human) return false;
  // a caster is who casts from a spell list (casterLore), not only who has a `magic` key
  if (o.casters && !(def?.magic || m.magic || casterLore(ctx, m))) return false;
  return true;
}

export function rareEligibleItems(ctx: Ctx, m: Model): CatalogItem[] {
  const def = unitDef(ctx, m.uid_def);
  if (!def || !def.eq) return [];
  const list = eqListFor(ctx, def);
  const have = new Set<string>();
  const h = houseRules(ctx.s);
  // rows with a founding price stay on offer: later the item is found here
  if (list)
    for (const cat of Object.keys(list))
      for (const [nm, , fl] of list[cat] ?? []) if (!fl?.start) have.add(stripParen(nm).toLowerCase());
  const isHero = def.t === 'hero' || !!m.promoted;
  return ctx.data.CATALOG.filter((it) => {
    if (!catalogAllowed(ctx, it, m)) return false; // kept for other warbands or warriors
    if (it.startOnly) return false; // bought from the list at the founding, not found later
    if (def.noArmour && it.cat === 'armour') return false;
    if (def.noMissile && (it.cat === 'missile' || it.cat === 'bp')) return false;
    if (def.noHeavy && itemFamily(ctx.data, it.de) === 'heavyarmour') return false;
    if (isUpgrade(ctx.data, it.de)) {
      const u = ctx.data.UPGRADES[it.de] as UpgradeDef;
      // flat upgrades of this warband are shown inline next to the weapon
      if (!u.mult && inlineUpgradeActive(ctx, it.de)) {
        if ((!u.heroesOnly || isHero) && upgradeTargets(ctx, m, it.de).length > 0) return false;
      }
      if (u.heroesOnly && !isHero) return false;
      return upgradeTargets(ctx, m, it.de).length > 0;
    }
    if (it.cat === 'misc' && !isHero && !h.miscHench && !h.freeMarket) return false;
    if (h.freeMarket) return true;
    if (have.has(stripParen(it.de).toLowerCase())) return false;
    return catalogEligible(ctx, def, it, m.gearHeld).ok;
  });
}
