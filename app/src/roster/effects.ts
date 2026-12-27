/* Lasting effects on the card (Rob, 27.12.2026): each effect with what it has changed, its rule, what happened and when its roll is due;
   and, as a short line each, the mutations, blessings and Mark that changed his profile, so that every change that is not gear, an advance
   or an injury is written down once. */
import * as core from '@mordheim/core';
import type { LastingEffect, Model } from '@mordheim/core';

export interface EffectView {
  id: number;
  /** The name; in a group with the man it sits on in front. */
  title: string;
  /** "T −1", or "" when it changes no number. */
  change: string;
  /** How often it was put on him: a side effect taken twice stands once, with its changes added up. */
  times: number;
  /** Something of it is worse. */
  bad: boolean;
  text: string;
  /** What happened, oldest first, as "Battle 4: …". */
  history: string[];
  /** The roll that is due, by its id; null when none. */
  due: string | null;
  /** Where its returning test stands; "" for an effect without one. */
  status: string;
}

/** A change to the profile that stands elsewhere on the card with its rule: "Bloated Foulness: M −1, T +1, W +1". */
export interface GiftLine {
  label: string;
  change: string;
}

const worse = (mod: core.Mods | undefined) => Object.values(mod ?? {}).some((v) => v! < 0);

/** An effect with a fixed change grows by it each time it is added. */
function timesOn(def: core.LastingEffectDef | undefined, e: LastingEffect): number {
  const [stat, step] = Object.entries(def?.mod ?? {})[0] ?? [];
  return step ? Math.max(1, Math.round((e.mod?.[stat as core.StatKey] ?? 0) / step)) : 1;
}

/** A test is made once a round: it is due, or it says when the next one is. */
function testStatus(ctx: core.Ctx, e: LastingEffect, when: 'before' | 'after', due: boolean, round: number): string {
  if (due) return when === 'before' ? 'Test due before the next battle' : 'Test due after the battle';
  const now = round > 0 ? `after battle ${round}` : 'before the first battle';
  const next = `after battle ${round + 1}`;
  if (e.history?.some((h) => h.round === round && h.passedIn)) return `Caught ${now} · first roll ${next}`;
  // "No" to "Did he take it?" or "Did he turn?" settles the round without a die
  const rec = core.effectRolls(ctx, round).find((r) => r.id === `effect:${e.id}`);
  return rec && !rec.roll ? `No roll ${now} · next one ${next}` : `Rolled ${now} · next roll ${next}`;
}

export function effectViews(ctx: core.Ctx, holder: { effects?: LastingEffect[] } | undefined, m?: Model): EffectView[] {
  const list = holder?.effects ?? [];
  if (!list.length) return [];
  const round = core.pbRound(ctx);
  const due = new Set(core.effectTestsDue(ctx, round).map((l) => l.id));
  return list.map((e) => {
    const def = core.effectDef(ctx.data, e.key);
    const isDue = due.has(`effect:${e.id}`);
    const man = m && e.man != null && core.memberCount(m) > 1 ? `${core.memberName(ctx, m, e.man)}: ` : '';
    return {
      id: e.id,
      title: man + core.effectName(ctx.data, e),
      change: core.modText(e.mod),
      times: timesOn(def, e),
      bad: worse(e.mod) || (!e.mod && e.key !== 'custom'),
      text: core.effectText(ctx.data, e),
      // "Added." alone says nothing the card does not show
      history: (e.history ?? [])
        .filter((h) => h.text !== 'Added.')
        .map((h) => `${h.round > 0 ? `Battle ${h.round}` : 'Before the first battle'}: ${h.text}`),
      due: isDue ? `effect:${e.id}` : null,
      status: def?.test ? testStatus(ctx, e, def.test.when, isDue, round) : '',
    };
  });
}

/** His mutations, blessings and the Mark's gift that change a number, one line a kind. */
export function giftLines(ctx: core.Ctx, m: Model): GiftLine[] {
  const out: GiftLine[] = [];
  const mut = m.mut ?? [];
  for (const nm of [...new Set(mut)]) {
    const n = mut.filter((x) => x === nm).length;
    const mods = core.giftMods(ctx, { ...m, mut: Array<string>(n).fill(nm), caster: false });
    const change = core.modText(mods);
    if (change) out.push({ label: `${core.mutEN(ctx.data, nm)}${n > 1 ? ` ×${n}` : ''}`, change });
  }
  const mark = core.modText(core.giftMods(ctx, { ...m, mut: [] }));
  if (mark) out.push({ label: 'Mark of Chaos', change: mark });
  return out;
}
