/* Armour saves (legacy engine.js statNum … svLabel). */
import type { HireEntry } from '../data/types.ts';
import type { HireRecord, Model } from '../state/types.ts';
import type { Ctx } from './context.ts';
import { hsChosenEq, hsEqParts, hsEquipOn } from './hire.ts';
import { unitDef, unitGear } from './lookup.ts';

/** Numeric value of a profile entry: "3(4)" → 4 (the bracket is effective),
    "D6" → 6, "—" → null. */
export function statNum(v: unknown): number | null {
  if (v == null) return null;
  const s = String(v);
  const par = s.match(/\((\d+)\)/);
  if (par) return Number(par[1]);
  const m = s.match(/\d+/);
  return m ? Number(m[0]) : null;
}

const ARMOUR_IN_TEXT: [RegExp, number][] = [
  [/gromril\s*armour/i, 4],
  [/chaos\s*armour/i, 4],
  [/ithilmar\s*armour/i, 5],
  [/heavy\s*armour/i, 5],
  [/light\s*armour/i, 6],
  [/toughened\s*leathers|hardened\s*leathers/i, 6],
];
const SAVE_PATTERNS = [
  /\b([2-6])\+\s*(?:armour\s*)?save\b/i,
  /\bsave\s*(?:of\s*)?([2-6])\+/i,
  /\bscaly(?:\s*skin)?\s*([2-6])\+/i,
  /\bhide[^.]{0,20}?([2-6])\+\s*save/i,
];

/** The best armour save named in a text: armour pieces, natural armour or an
    explicit save. Ignores saves against being stunned and injury effects. */
export function svFromText(t: string | null | undefined): number | null {
  if (!t) return null;
  let best: number | null = null;
  ARMOUR_IN_TEXT.forEach(([re, v]) => {
    if (re.test(t) && (best == null || v < best)) best = v;
  });
  const clean = String(t).replace(
    /[^.]*?(?:avoid being stunned|against being stunned|to avoid|out of action on)[^.]*\.?/gi,
    ' ',
  );
  SAVE_PATTERNS.forEach((re) => {
    const m = re.exec(clean);
    if (m) {
      const v = Number(m[1]);
      if (best == null || v < best) best = v;
    }
  });
  return best;
}

const ARMOUR_NAMES = /(?:gromril|chaos|ithilmar|heavy|light)\s*armour|toughened\s*leathers|hardened\s*leathers/gi;

/** The save a special rule states outright ("Scaly 4+", "a 5+ save"). A piece of armour a rule only names – to forbid it, to sell
    it, in a table – is not worn; what a unit starts with stands in its gear. */
export function svFromRule(t: string | null | undefined): number | null {
  return svFromText(t?.replace(ARMOUR_NAMES, ''));
}

/** Combines two saves that stack: the better one improved by one, 2+ at best. */
export function svCombine(a: number | null, b: number | null): number | null {
  if (a == null) return b;
  if (b == null) return a;
  return Math.max(2, Math.min(a, b) - 1);
}

/** The permanent armour save of a model: armour, natural armour, and learned
    skills (Well 'Ard +1, Shaggy Hide 6+ combinable). Shields excluded. */
export function svOfModel(ctx: Ctx, m: Model): number | null {
  const def = unitDef(ctx, m.uid_def);
  let eqSv: number | null = null;
  const eq = m.eq || {};
  for (const nm of Object.keys(eq)) {
    if (!eq[nm]) continue;
    const v = ctx.data.ARMOUR_SV[nm];
    if (v != null && (eqSv == null || v < eqSv)) eqSv = v;
  }
  // the armour his unit starts with and he still has (the Reavers' Heroes)
  const worn = svFromText(unitGear(ctx, m).join(', '));
  if (worn != null && (eqSv == null || worn < eqSv)) eqSv = worn;
  // a save that holds only under a condition is not his (`svAlways`)
  const innate = def && def.svAlways !== undefined ? def.svAlways : svFromRule(def && def.sp);
  const combinable = /combines?\s*with\s*armour|combined with o/i.test((def && def.sp) || '');
  let best = combinable
    ? svCombine(eqSv, innate)
    : eqSv == null
      ? innate
      : innate == null
        ? eqSv
        : Math.min(eqSv, innate);
  // `svWith`: the unit's own save is that of a piece of his gear (the Conqueror's masterwork armour, 4+): sold, it goes
  if (
    def &&
    def.sv != null &&
    (!def.svWith || unitGear(ctx, m).includes(def.svWith)) &&
    (best == null || def.sv < best)
  )
    best = def.sv;
  // the masterwork armour gives 4+ to whoever wears it, also a Prospect who took over a fallen Hero's gear
  if ((m.gearHeld ?? []).includes('Masterwork Heavy Armour') && (best == null || 4 < best)) best = 4;
  const sk = (m && m.skills) || [];
  let bonus = 0,
    base: number | null = null;
  sk.forEach((n) => {
    const b = ctx.data.SV_SKILL_BONUS[n];
    if (b) bonus += b;
    const bs = ctx.data.SV_SKILL_BASE[n];
    if (bs != null && (base == null || bs < base)) base = bs;
  });
  if (base != null) best = svCombine(best, base);
  if (best != null && bonus) best = Math.max(2, best - bonus);
  return best;
}

/** Does the model carry a Sea dragon cloak? It is a rare item under either spelling of its German name. */
const hasSeaDragonCloak = (ctx: Ctx, m: Model): boolean =>
  Object.entries(m.rare ?? {}).some(
    ([de, r]) => (Number(r?.q) || 0) > 0 && String(ctx.data.EQEN[de] ?? de).toLowerCase() === 'sea dragon cloak',
  );

const isShield = (ctx: Ctx, nm: string): boolean => {
  const en = String(ctx.data.EQEN[nm] ?? nm);
  return /shield|schild/i.test(en) && !/buckler/i.test(en);
};

/** Does the model carry a shield, from his list, as a rare item or as part of what his unit starts with? */
const hasShield = (ctx: Ctx, m: Model): boolean =>
  Object.entries(m.eq ?? {}).some(([nm, q]) => (Number(q) || 0) > 0 && isShield(ctx, nm)) ||
  Object.entries(m.rare ?? {}).some(([nm, r]) => (Number(r?.q) || 0) > 0 && isShield(ctx, nm)) ||
  unitGear(ctx, m).some((nm) => isShield(ctx, nm));

/** The asterisk behind the save of a unit or hireling whose text also states a save that holds only under a condition
    (Rob, 25.12.2026). */
export const svMark = (x: { svAlways?: number | null } | null | undefined): '*' | '' =>
  x && x.svAlways !== undefined ? '*' : '';

/** The save a card shows (report #137, Rob, 29.10.2026): the Sea dragon cloak gives +2 against shooting and +1 in close
    combat on top of armour; the card counts the worse one, +1, and marks it with an asterisk. A model without armour has 6+
    with it, as with any one-point modifier. A shield is not counted at all, so it is marked too: the figure is not the whole of
    his save. `svOfModel` itself stays as legacy has it (exports, parity). */
export function svShown(ctx: Ctx, m: Model): { value: number | null; starred: boolean } {
  const base = svOfModel(ctx, m);
  if (!hasSeaDragonCloak(ctx, m))
    return { value: base, starred: !!svMark(unitDef(ctx, m.uid_def)) || hasShield(ctx, m) };
  return { value: base == null ? 6 : Math.max(2, base - 1), starred: true };
}

export function svShownLabel(ctx: Ctx, m: Model): string {
  const { value, starred } = svShown(ctx, m);
  return svLabel(value) + (starred ? '*' : '');
}

/** The save an entry's equipment line and special rules give; `svAlways` stands for both where they state a condition. */
export function entrySave(e: HireEntry | null | undefined, eq: string | null | undefined): number | null {
  if (e && e.svAlways !== undefined) return e.svAlways;
  const worn = svFromText(eq),
    rule = svFromRule(e && e.sp);
  return worn == null ? rule : rule == null ? worn : Math.min(worn, rule);
}

/** The armour save of a Hired Sword or Dramatis Personae entry. */
export function svOfEntry(ctx: Ctx, e: HireEntry | null | undefined, rec?: HireRecord | null): number | null {
  let best = entrySave(e, rec ? hsChosenEq(ctx, rec, e) : e && e.eq);
  if (rec && hsEquipOn(ctx)) {
    const ex = svFromText(hsEqParts(ctx, rec).join(', '));
    if (ex != null && (best == null || ex < best)) best = ex;
  }
  const sk = (rec && rec.skills) || [];
  let bonus = 0;
  sk.forEach((n) => {
    const b = ctx.data.SV_SKILL_BONUS[n];
    if (b) bonus += b;
  });
  if (best != null && bonus) best = Math.max(2, best - bonus);
  return best;
}

export function svLabel(v: number | null | undefined): string {
  return v == null ? '—' : v + '+';
}
