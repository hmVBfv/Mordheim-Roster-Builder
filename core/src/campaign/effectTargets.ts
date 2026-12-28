/* Where a lasting effect can sit – a warrior, one man of a group, a hired one, the warband – and how to find and name him. */
import type { Ctx } from '../rules/context.ts';
import { modelLabel } from '../rules/casualties.ts';
import { memberCount, memberName } from '../rules/profile.ts';
import type { HireRecord, LastingEffect, Model, WarbandState } from '../state/types.ts';
import type { WarbandDraft } from '../warband/update.ts';

/** Where an effect sits: a warrior (or one man of a group), a Hired Sword or Dramatis Persona, or the whole warband. */
export type EffectTarget =
  { kind: 'model'; uid: number; man?: number } | { kind: 'hire'; uid: string } | { kind: 'warband' };

/** `m:4`, `m:4:1` (man 2 of group 4), `h:<uid>`, `w`. */
export function targetKey(t: EffectTarget): string {
  if (t.kind === 'warband') return 'w';
  if (t.kind === 'hire') return `h:${t.uid}`;
  return t.man == null ? `m:${t.uid}` : `m:${t.uid}:${t.man}`;
}

export type Holder = { effects?: LastingEffect[] };

export const hireList = (s: WarbandState | WarbandDraft): HireRecord[] => [
  ...((s.hired as HireRecord[] | undefined) ?? []),
  ...((s.dp as HireRecord[] | undefined) ?? []),
];

export function holderOf(s: WarbandState | WarbandDraft, t: EffectTarget): Holder | undefined {
  if (t.kind === 'warband') return s as Holder;
  if (t.kind === 'hire') return hireList(s).find((h) => h.uid === t.uid);
  return (s.models as Model[]).find((m) => m.uid === t.uid);
}

/** Every effect of the warband with where it sits. */
export function allEffects(s: WarbandState): { effect: LastingEffect; target: EffectTarget }[] {
  const out: { effect: LastingEffect; target: EffectTarget }[] = [];
  for (const m of s.models)
    for (const e of m.effects ?? [])
      out.push({
        effect: e,
        target: { kind: 'model', uid: m.uid, ...(e.man != null && memberCount(m) > 1 ? { man: e.man } : {}) },
      });
  for (const h of hireList(s))
    for (const e of h.effects ?? []) out.push({ effect: e, target: { kind: 'hire', uid: h.uid } });
  for (const e of s.effects ?? []) out.push({ effect: e, target: { kind: 'warband' } });
  return out;
}

/** Who it is, as the player reads it. */
export function targetName(ctx: Ctx, t: EffectTarget): string {
  if (t.kind === 'warband') return ctx.s.name || 'The warband';
  if (t.kind === 'hire') {
    const h = hireList(ctx.s).find((x) => x.uid === t.uid);
    const e = h && (ctx.data.HIREDSWORDS[h.key] ?? ctx.data.DRAMATIS[h.key]);
    return h?.name || e?.name || 'Hired Sword';
  }
  const m = ctx.s.models.find((x) => x.uid === t.uid);
  if (!m) return 'Warrior';
  return t.man != null && memberCount(m) > 1 ? memberName(ctx, m, t.man) : modelLabel(ctx, m);
}
