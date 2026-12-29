/* Lasting effects on the card (Rob, 27.12.2026): each effect with what it has changed, its rule, what happened and when its roll is due;
   and, as a short line each, the mutations, blessings and Mark that changed his profile, so that every change that is not gear, an advance
   or an injury is written down once. */
import * as core from '@mordheim/core';
import type { LastingEffect, Model } from '@mordheim/core';
import type { Tip } from './tips.ts';

export interface EffectView {
  id: number;
  /** The name; in a group with the man it sits on in front. */
  title: string;
  /** "T −1, Stupidity": the numbers it changes and the traits it brings; "" for neither. */
  change: string;
  /** How often it was put on him: a side effect taken twice stands once, with its changes added up. */
  times: number;
  /** Something of it is worse. */
  bad: boolean;
  text: string;
  /** Behind its name: its rule, and those of its traits. */
  tips: Tip[];
  /** What happened, oldest first, as "Battle 4: …"; outside a campaign the rolls of its test as "Roll 2: …". */
  history: string[];
  /** The roll that is due, by its id; null when none. */
  due: string | null;
  /** Its test was rolled before and is due again: only outside a campaign. */
  again: boolean;
  /** How long it lasts and where its returning test stands; "" for an effect that has neither. */
  status: string;
  /** It has a time and no battle is counted (outside a campaign): the player says himself that it has ended. */
  ownEnd: boolean;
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

/** Outside a campaign no battle is counted: a test is due until it is rolled, and again once the player says the next battle comes (#296). */
function freeStatus(ctx: core.Ctx, e: LastingEffect, when: 'before' | 'after', due: boolean, rolls: number): string {
  if (due) {
    const test = when === 'before' ? 'due before the next battle' : 'due after the battle';
    return rolls > 0 ? `Rolled ${rolls === 1 ? 'once' : `${rolls} times`} · ${test}` : `Test ${test}`;
  }
  if (e.history?.some((h) => h.passedIn && !h.past)) return 'Caught · first roll after the next battle';
  // an answer without a die names the effect only in its id
  const own = new RegExp(`^effect:${e.id}(:\\d+)?$`);
  const rec = core.effectRolls(ctx, core.pbRound(ctx)).find((r) => !r.past && own.test(r.id));
  return rec && !rec.roll ? '✓ No roll for this battle' : '✓ Rolled for this battle';
}

/** How long it still lasts; "" for one that stays until it is removed. Outside a campaign nothing is counted, so it only says for how long. */
function timeLeft(ctx: core.Ctx, e: LastingEffect, free: boolean): string {
  if (free) {
    const lasts = core.effectLasts(ctx.data, e);
    if (lasts == null) return '';
    return lasts === 1 ? 'For the next battle only' : `For ${lasts} battles`;
  }
  const left = core.effectBattlesLeft(ctx, e);
  if (left == null) return '';
  if (left === 0) return 'Ends when the experience for this battle is granted';
  return left === 1 ? 'Ends after the next battle' : `Ends after ${left} more battles`;
}

/** The rule of an effect and of each trait it brings. */
function effectTips(ctx: core.Ctx, e: LastingEffect): Tip[] {
  const rules = [
    { name: core.effectName(ctx.data, e), text: core.effectText(ctx.data, e) },
    ...core.effectTraits(ctx.data, e).map((t) => ({ name: t, text: core.abilityInfo(ctx.data, t)?.text ?? '' })),
  ];
  return rules.filter((r) => r.text).map((r) => ({ ...r, line: '' }));
}

/** What happened to an effect. Outside a campaign the rolls of a returning test are counted, as no battle moves on between them. */
function historyLines(e: LastingEffect, counted: boolean): string[] {
  let rolls = 0;
  // "Added." alone says nothing the card does not show
  return (e.history ?? [])
    .filter((h) => h.text !== 'Added.')
    .map((h) => {
      const at = h.round > 0 ? `Battle ${h.round}` : 'Before the first battle';
      return `${counted && core.isTestEvent(h) ? `Roll ${++rolls}` : at}: ${h.text}`;
    });
}

/** `free`: the warband is in no campaign, so the player says when the next battle comes (core effectTestsDue, nextFreeBattle). */
export function effectViews(
  ctx: core.Ctx,
  holder: { effects?: LastingEffect[] } | undefined,
  m?: Model,
  free = false,
): EffectView[] {
  const list = holder?.effects ?? [];
  if (!list.length) return [];
  const round = core.pbRound(ctx);
  const due = new Map(core.effectTestsDue(ctx, round, free).map((l) => [l.effectId, l.id]));
  return list.map((e) => {
    const def = core.effectDef(ctx.data, e.key);
    const rolls = def?.test ? (e.history ?? []).filter(core.isTestEvent).length : 0;
    const man = m && e.man != null && core.memberCount(m) > 1 ? `${core.memberName(ctx, m, e.man)}: ` : '';
    const test = !def?.test
      ? ''
      : free
        ? freeStatus(ctx, e, def.test.when, due.has(e.id), rolls)
        : testStatus(ctx, e, def.test.when, due.has(e.id), round);
    return {
      id: e.id,
      title: man + core.effectName(ctx.data, e),
      change: core.effectChange(ctx.data, e),
      times: timesOn(def, e),
      bad: worse(e.mod) || (!e.mod && e.key !== 'custom') || core.effectTraits(ctx.data, e).includes('Stupidity'),
      text: core.effectText(ctx.data, e),
      tips: effectTips(ctx, e),
      history: historyLines(e, free && !!def?.test),
      due: due.get(e.id) ?? null,
      again: free && rolls > 0,
      status: [timeLeft(ctx, e, free), test].filter(Boolean).join(' · '),
      ownEnd: free && core.effectLasts(ctx.data, e) != null,
    };
  });
}

/** His mutations, blessings, the Mark's gift and what a district gives the leader that change a number, one line a kind. */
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
  for (const b of core.leaderBoons(ctx, m)) out.push({ label: b.district, change: core.modText({ Ld: b.by }) });
  return out;
}
