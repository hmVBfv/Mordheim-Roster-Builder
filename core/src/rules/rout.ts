/* Who counts for a Rout test, and how (rulebook p. 105; docs/rules-audit.md, L). A warband tests when a quarter of it is out of action: everyone
   who was set up is in it, Hired Swords and attack animals included. Some count otherwise by their own rules (`RoutRule` in the data), and a
   wagon is equipment, no warrior. */
import type { RoutRule } from '../data/types.ts';
import type { Model } from '../state/types.ts';
import type { Ctx } from './context.ts';
import { modelLabel } from './casualties.ts';
import { unitDef } from './lookup.ts';

/** How a unit counts for the Rout test; `undefined`: each man as one. */
export function routRuleOf(ctx: Ctx, m: Model): RoutRule | undefined {
  const def = unitDef(ctx, m.uid_def);
  return def?.vehicle ? 'never' : def?.rout;
}

export interface AttackAnimal {
  /** The Hero who bought it: it goes into battle with him. */
  owner: number;
  name: string;
}

/** The animals that fight as models of their own though they are somebody's equipment: "Otto's Wardog". */
export function attackAnimalsOf(ctx: Ctx): AttackAnimal[] {
  const out: AttackAnimal[] = [];
  const beasts = ctx.data.BESTIARY.filter((b) => b.boughtAs);
  const used = new Map<string, number>();
  for (const m of ctx.s.models)
    for (const b of beasts)
      for (const item of b.boughtAs!) {
        const n = (Number(m.eq?.[item]) || 0) + (Number(m.rare?.[item]?.q) || 0);
        for (let i = 0; i < n; i++) {
          const name = `${modelLabel(ctx, m)}’s ${item === 'Warhound' ? item : b.name}`;
          const nth = (used.get(name) ?? 0) + 1;
          used.set(name, nth);
          out.push({ owner: m.uid, name: nth > 1 ? `${name} ${nth}` : name });
        }
      }
  return out;
}

export interface HiredFighter {
  /** What the protocol calls him. */
  name: string;
  /** The name on the roster: the same, but for the two of a pair hired as one (Ulli & Marquand). */
  hire: string;
  rout?: RoutRule;
}

/** The Hired Swords and Dramatis Personae man by man. */
export function hiredFightersOf(ctx: Ctx): HiredFighter[] {
  const of = (list: typeof ctx.s.hired, table: typeof ctx.data.HIREDSWORDS): HiredFighter[] =>
    (list ?? []).flatMap((h) => {
      const e = table[h.key];
      const hire = h.name || e?.name || h.key;
      const rout = e?.rout && { rout: e.rout };
      const second = (e?.profile2 as { name?: string } | undefined)?.name;
      const names = e?.pair && e.profileName && second ? [e.profileName, second] : [hire];
      return names.map((name) => ({ name, hire, ...rout }));
    });
  return [...of(ctx.s.hired, ctx.data.HIREDSWORDS), ...of(ctx.s.dp, ctx.data.DRAMATIS)];
}
