/* Name and definition lookups (legacy: engine.js unitDef/eqListFor,
   app.js itemFamily/unitFamilies/spellLabel, info.js itemInfo). */
import type { EquipmentEntry, EquipmentList, GameData, ItemInfo, UnitDef, WarbandDef } from '../data/types.ts';
import type { Model } from '../state/types.ts';
import type { Ctx } from './context.ts';

export function warbandDef(ctx: Ctx): WarbandDef | undefined {
  return ctx.s.wb ? ctx.data.WARBANDS[ctx.s.wb] : undefined;
}

export function unitDef(ctx: Ctx, id: string): UnitDef | undefined {
  return warbandDef(ctx)?.units.find((u) => u.id === id);
}

/** The equipment list a unit buys from. Kurgan marauders may also take a
    bow; rows marked for other variants (`sub`) are left out. */
export function eqListFor(ctx: Ctx, def: UnitDef | undefined): EquipmentList | undefined {
  if (!def || def.eq == null) return undefined;
  let list = ctx.data.LISTS[def.eq];
  if (!list) return list;
  if (
    ctx.s.wb === 'maraudersofchaos' &&
    ctx.s.subtype === 'kurgan' &&
    (def.eq === 'marChaosHero' || def.eq === 'marChaosHench')
  ) {
    const copy: EquipmentList = {};
    for (const cat of Object.keys(list)) copy[cat] = (list[cat] ?? []).map((e): EquipmentEntry => [...e]);
    copy.Fernkampf = copy.Fernkampf ?? [];
    if (!copy.Fernkampf.some((x) => x[0] === 'Bogen')) copy.Fernkampf.push(['Bogen', 10]);
    list = copy;
  }
  // rows for one variant only (Middenheim's Wolfcloak, the Hung's warhorses)
  const other = (r: EquipmentEntry): boolean => !!r[2]?.sub && r[2].sub.indexOf(ctx.s.subtype ?? '') < 0;
  const src = list;
  if (Object.keys(src).some((c) => (src[c] ?? []).some(other))) {
    const out: EquipmentList = {};
    for (const c of Object.keys(src)) {
      const rs = (src[c] ?? []).filter((r) => !other(r));
      if (rs.length) out[c] = rs;
    }
    list = out;
  }
  return list;
}

/** Weapon/armour family of an item name (specific patterns before generic). */
export function itemFamily(data: GameData, name: string): string | null {
  const s = String(name);
  for (const [re, f] of data._FAM) if (re.test(s)) return f;
  return null;
}

/** The starting gear a man still carries: his unit's `gear` less the pieces he sold (one entry of `gearSold` for each piece). */
export function unitGear(ctx: Ctx, m: Model | null | undefined): string[] {
  const def = m ? unitDef(ctx, m.uid_def) : undefined;
  const sold = [...(m?.gearSold ?? [])];
  // a Hero made a Wizard starts without a piece of it (the Jungle Shadow's Light Armour)
  const drop = m?.caster ? def?.wizardOption?.drop : undefined;
  const fixed = [...(def?.gear ?? [])];
  if (drop && fixed.includes(drop)) fixed.splice(fixed.indexOf(drop), 1);
  return [...fixed, ...(m?.gearHeld ?? [])].filter((g) => {
    const i = sold.indexOf(g);
    if (i < 0) return true;
    sold.splice(i, 1);
    return false;
  });
}

/** Families present in a unit's starting equipment list and fixed gear. */
export function unitFamilies(ctx: Ctx, def: UnitDef | undefined, held: readonly string[] = []): Set<string> {
  const set = new Set<string>();
  const list = def && def.eq ? eqListFor(ctx, def) : undefined;
  if (list)
    for (const cat of Object.keys(list))
      for (const [nm] of list[cat] ?? []) {
        const f = itemFamily(ctx.data, nm);
        if (f) set.add(f);
      }
  for (const nm of [...(def?.gear ?? []), ...held]) {
    const f = itemFamily(ctx.data, nm);
    if (f) set.add(f);
  }
  return set;
}

export function itemInfo(data: GameData, nm: string): ItemInfo | null {
  const s = String(nm);
  for (const [re, info] of data.ITEMINFO) if (re.test(s)) return info;
  return null;
}

/** A spell name without its difficulty suffix: "Word of Pain (7)" → "Word of Pain". */
export function spellLabel(name: string): string {
  return String(name)
    .replace(/\s*\((\d+|auto)\)\s*$/i, '')
    .trim();
}

export function isUpgrade(data: GameData, de: string): boolean {
  return !!data.UPGRADES[de];
}

/** Removes bracketed parts: "Dolch (1. gratis)" → "Dolch". */
export function stripParen(s: string): string {
  return String(s)
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .trim();
}

/** The unit a man is counted as: his own, but the Young'un who became a Black Orc with Proven Warrior "still retains the title of Young'un", so he counts
    and is named as one. (A Prospect who took a fallen Hero's place is the Hero: `uid_def`.) */
export const titleOf = (m: Model): string => (m.upgraded && m.statsOf ? m.statsOf : m.uid_def);
