/* Lasting effects (data/effects.json; Rob, 27.12.2026): what changes a warrior for good and is neither gear, an advance nor an injury –
   Nurgle's Rot, a drug's side effect, a curse, or one the player writes himself. Reading only; the changes are in campaign/effects.ts.
   In a henchman group an effect may sit on one man: the group's profile stays, his own differs. */
import type { EffectTrait, GameData, LastingEffectDef, StatKey } from '../data/types.ts';
import type { LastingEffect, Model } from '../state/types.ts';

export type Mods = Partial<Record<StatKey, number>>;

const EFFECT_STATS: StatKey[] = ['M', 'WS', 'BS', 'S', 'T', 'W', 'I', 'A', 'Ld'];

export function effectDef(data: GameData, key: string): LastingEffectDef | undefined {
  return data.LASTING_EFFECTS.find((d) => d.key === key);
}

export function effectName(data: GameData, e: LastingEffect): string {
  return effectDef(data, e.key)?.name ?? (e.name || 'Effect');
}

export function effectText(data: GameData, e: LastingEffect): string {
  return effectDef(data, e.key)?.text ?? e.text ?? '';
}

/** The special rules an effect can bring, in the order they are written. */
export const EFFECT_TRAITS: readonly EffectTrait[] = ['Frenzy', 'Stupidity', 'Fear', 'Hatred'];

export function effectTraits(data: GameData, e: LastingEffect): EffectTrait[] {
  const def = effectDef(data, e.key);
  const has = (def ? def.traits : e.traits) ?? [];
  return EFFECT_TRAITS.filter((t) => has.includes(t));
}

/** The number of battles an effect lasts from the one after it came; null for one that stays until it is removed. */
export function effectLasts(data: GameData, e: LastingEffect): number | null {
  const def = effectDef(data, e.key);
  const n = Number(def ? def.lasts : e.lasts);
  return n > 0 ? n : null;
}

/** Two sets of changes added up; zeros dropped. */
export function addMods(a: Mods | undefined, b: Mods | undefined): Mods {
  const o: Mods = {};
  for (const k of EFFECT_STATS) {
    const v = (Number(a?.[k]) || 0) + (Number(b?.[k]) || 0);
    if (v) o[k] = v;
  }
  return o;
}

export function sumEffects(effects: readonly LastingEffect[]): Mods {
  return effects.reduce<Mods>((o, e) => addMods(o, e.mod), {});
}

/** The changes as the card names them: "T −1, I +1". */
export function modText(mod: Mods | undefined): string {
  return EFFECT_STATS.filter((k) => mod?.[k])
    .map((k) => `${k} ${mod![k]! > 0 ? '+' : '−'}${Math.abs(mod![k]!)}`)
    .join(', ');
}

/** What an effect does to a warrior in a few words: "T −1, Stupidity"; "" for one that has only its rule. */
export function effectChange(data: GameData, e: LastingEffect): string {
  return [modText(e.mod), ...effectTraits(data, e)].filter(Boolean).join(', ');
}

const men = (m: Model) => Math.max(1, Number(m.qty) || 1);

/** What his effects change in the profile of the whole entry: all of them for one warrior, only those on the whole group for henchmen. */
export function effectMods(m: Model): Mods {
  return sumEffects((m.effects ?? []).filter((e) => e.man == null || men(m) <= 1));
}

/** The effects that sit on one man of a group, when the group is more than him. */
export function manEffects(m: Model): LastingEffect[] {
  return men(m) <= 1 ? [] : (m.effects ?? []).filter((e) => e.man != null);
}

function keep(m: Model, effects: LastingEffect[]): void {
  if (effects.length) m.effects = effects;
  else delete m.effects;
}

/** Man `i` leaves the group: his effects go with him, those of the men behind him move up. Gives the ones that left. */
export function takeManEffects(m: Model, i: number): LastingEffect[] {
  const all = m.effects ?? [];
  const gone = all.filter((e) => e.man === i);
  if (!all.length) return gone;
  keep(
    m,
    all.filter((e) => e.man !== i).map((e) => (e.man != null && e.man > i ? { ...e, man: e.man - 1 } : e)),
  );
  return gone.map((e) => {
    const own = { ...e };
    delete own.man;
    return own;
  });
}

/** A man comes back into the group at place `i`, with what he carried. */
export function putManEffects(m: Model, i: number, own: readonly LastingEffect[]): void {
  const all = (m.effects ?? []).map((e) => (e.man != null && e.man >= i ? { ...e, man: e.man + 1 } : e));
  keep(m, [...all, ...own.map((e) => ({ ...e, man: i }))]);
}

/** The group shrinks to `q` men: the effects of the men who are gone go with them. */
export function trimManEffects(m: Model, q: number): void {
  if (!m.effects) return;
  keep(
    m,
    m.effects.filter((e) => e.man == null || e.man < q),
  );
}
