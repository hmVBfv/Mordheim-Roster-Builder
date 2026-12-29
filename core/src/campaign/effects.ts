/* Lasting effects (Rob, 27.12.2026): adding and removing them, and the rolls a warband makes around a battle. When a roll is due follows the
   rule that asks for it (Rob, 28.12.2026). Before the next battle: the supplies a warrior cannot fight without, the tests that come back before
   every battle (Nurgle's Rot, the Chaos Icon), then the Old Battle Wound and the Tarot cards (campaign/before.ts) and the runes
   (campaign/runes.ts). Right after a battle: the drugs taken for it (Mandrake Root …) and the curses that ask then (Lycanthropy). Every roll
   is typed from the table or rolled in the app and recorded in the round it is made in with what it changed, so that it can be taken back; the
   round of a roll before battle N + 1 is N, the last one fought. A warrior who died or left comes back only through the editor's Undo. Outside
   a campaign no round moves on: there the player says when the next battle comes (nextFreeBattle), which marks everything settled as past, so
   that it is due again (#296). The caller says that the warband is in no campaign with `free`, as a save does not know it. A drug can be used once (FAQ, "Single use items"), so its roll takes the dose
   out of his gear, unless the player says to keep it. */
import type { CreatureKind, DrugTestDef, EffectTrait, GameData, LastingEffectDef } from '../data/types.ts';
import { ctxOf, type Ctx } from '../rules/context.ts';
import { addMods, EFFECT_TRAITS, effectDef, modText, sumEffects, type Mods } from '../rules/effects.ts';
import { isHeroModel } from '../rules/costs.ts';
import { effProfile, hsEffProfile, memberCount } from '../rules/profile.ts';
import { statNum } from '../rules/saves.ts';
import type { EffectEvent, LastingEffect, Model, RareHolding, WarbandState } from '../state/types.ts';
import { dismissHire } from '../trade/market.ts';
import { killHenchMember, killHero } from '../warband/casualties.ts';
import { update, type WarbandDraft } from '../warband/update.ts';
import { missServed, serveRollMiss, settleBefore, supplyLines, undoMiss, wargearLines } from './before.ts';
import { endedIds, removeOn } from './effectEnd.ts';
import { effectIsFor, immuneAs } from './locations.ts';
import { undoBroken } from './runes.ts';
import { allEffects, hireList, holderOf, targetKey, targetName, type EffectTarget } from './effectTargets.ts';
import {
  joinedAfterBattle,
  pbRound,
  postbattleOn,
  satOutBattle,
  type EffectRoll,
  type Find,
  type PostBattleState,
  type Rolled,
} from './postbattle.ts';

export { effectBattlesLeft } from './effectEnd.ts';
export { allEffects, targetKey, targetName, type EffectTarget } from './effectTargets.ts';

export interface EffectInput {
  /** A key of LASTING_EFFECTS, or 'custom'. */
  key: string;
  /** A custom effect's name, words and changes; for a catalogue entry with `pick`, `mod` is the value the player chose. */
  name?: string;
  text?: string;
  mod?: Mods;
  /** A custom effect's time, in battles from the next one on (absent: until it is removed), and the special rules it brings. */
  lasts?: number;
  traits?: readonly EffectTrait[];
}

export const EFFECT_NAME_MAX = 60;
export const EFFECT_TEXT_MAX = 500;
export const EFFECT_LASTS_MAX = 20;

/** What the history says of an effect the player entered. */
const ADDED = 'Added.';

/** The id of a returning test: `effect:4`, and from the second roll of a round on `effect:4:2`. */
const testId = (effectId: number, nth: number) => (nth > 1 ? `effect:${effectId}:${nth}` : `effect:${effectId}`);

/** The effect a returning test's id names, and which roll of the round it is. Null for a drug's. */
function parseTestId(id: string): { effectId: number; nth: number } | null {
  const m = /^effect:(\d+)(?::(\d+))?$/.exec(id);
  return m && { effectId: Number(m[1]), nth: Number(m[2] ?? 1) };
}

/** Of an effect with a returning test: whether this is one of its rolls, not how he came by it. */
export function isTestEvent(h: EffectEvent): boolean {
  return !h.passedIn && h.text !== ADDED;
}

/** The numbers the settled rolls of any round name. */
function rolledIds(s: WarbandState): number[] {
  const rounds = (s.campaign as { postbattle?: Record<string, PostBattleState> } | undefined)?.postbattle ?? {};
  return Object.values(rounds)
    .flatMap((r) => r.effects ?? [])
    .flatMap((r) => [
      r.effectId ?? 0,
      r.passed ?? 0,
      // a test answered with no names its effect only here
      parseTestId(r.id)?.effectId ?? 0,
    ]);
}

/** A number no effect has and no roll or note names: an effect taken off leaves its rolls behind, and a new one must not inherit them. */
function nextEffectId(s: WarbandState | WarbandDraft): number {
  const fallen = ((s as WarbandState).fallen ?? []).flatMap((f) => f.m.effects ?? []);
  const held = [...allEffects(s as WarbandState).map((x) => x.effect), ...fallen].map((e) => e.id);
  return (
    [...held, ...rolledIds(s as WarbandState), ...endedIds(s as WarbandState)].reduce((n, id) => Math.max(n, id), 0) + 1
  );
}

/** The lowest a profile value can turn out: "—" counts as 0, dice as their lowest roll. Null if it cannot be told. */
function lowestOf(v: unknown): number | null {
  if (typeof v === 'number') return v;
  const s = String(v ?? '');
  if (s.startsWith('—')) return 0;
  const m = /^(?:(\d*)D\d+|(\d+)(?:\(\d+\))?)((?:[+-]\d+)*)$/.exec(s);
  if (!m) return null;
  const base = m[2] != null ? Number(m[2]) : Number(m[1] || 1);
  return (m[3]!.match(/[+-]\d+/g) ?? []).reduce((n, x) => n + Number(x), base);
}

/** The first value of the effective profile these changes would lower below 0, or below what `least` says for it; for a whole group the weakest
    man counts. */
function belowZero(ctx: Ctx, t: EffectTarget, changes: Mods | undefined, least: Mods = {}): keyof Mods | undefined {
  const mod = addMods(changes, undefined);
  let profile: Record<string, unknown> | null | undefined;
  let own: Mods[] = [{}];
  if (t.kind === 'model') {
    const m = ctx.s.models.find((x) => x.uid === t.uid);
    profile = m && effProfile(ctx, m);
    const n = m ? memberCount(m) : 1;
    if (m && n > 1)
      own = (t.man != null ? [t.man] : [...Array(n).keys()]).map((i) =>
        sumEffects((m.effects ?? []).filter((e) => e.man === i)),
      );
  } else if (t.kind === 'hire') {
    const h = hireList(ctx.s).find((x) => x.uid === t.uid);
    profile = h && hsEffProfile(h, ctx.data.HIREDSWORDS[h.key] ?? ctx.data.DRAMATIS[h.key]);
  }
  return (Object.keys(mod) as (keyof Mods)[]).find((k) => {
    const value = lowestOf(profile?.[k]);
    return value != null && mod[k]! < 0 && own.some((o) => value + (o[k] ?? 0) + mod[k]! < (least[k] ?? 0));
  });
}

const NOT_MAN_SIZED = 'Only a man-sized creature can get it.';
const IMMUNE: Record<CreatureKind, string> = {
  large: NOT_MAN_SIZED,
  small: NOT_MAN_SIZED,
  mutant: 'A mutant cannot get it.',
  undead: 'The Undead are immune.',
  daemon: 'Daemons are immune.',
  possessed: 'The Possessed are immune.',
};

/** Why the effect cannot be added (null if it can). */
export function addEffectProblem(ctx: Ctx, t: EffectTarget, input: EffectInput): string | null {
  const def = effectDef(ctx.data, input.key);
  if (!def && input.key !== 'custom') return 'There is no such effect.';
  if (input.key === 'custom' && !String(input.name ?? '').trim()) return 'Give it a name.';
  if (!holderOf(ctx.s, t)) return 'He is not on the roster.';
  if (t.kind === 'model') {
    const m = ctx.s.models.find((x) => x.uid === t.uid)!;
    const n = memberCount(m);
    if (t.man != null && (!Number.isInteger(t.man) || t.man < 0 || t.man >= n)) return 'There is no such man.';
    // a test can take a man's life: it needs to know whose
    if (def?.test && n > 1 && t.man == null) return 'Say which man of the group.';
  }
  if (def && !effectIsFor(ctx, t, def)) return 'This effect does not fit here.';
  const immune = def && immuneAs(ctx, t, def);
  if (immune) return IMMUNE[immune];
  if (def && !def.mod && !def.pick && existing(ctx, t, input.key)) return 'He has it already.';
  if (def?.pick) {
    const [k, ...more] = Object.keys(input.mod ?? {}) as (keyof Mods)[];
    if (!k || more.length || !def.pick.of.includes(k) || input.mod![k] !== def.pick.by) return 'Say which value.';
  }
  const low = input.key === 'custom' || def?.pick ? belowZero(ctx, t, input.mod) : undefined;
  if (low) return `${low} cannot go below 0.`;
  if (input.key === 'custom') {
    const n = input.lasts;
    if (n != null && !(Number.isInteger(n) && n >= 1 && n <= EFFECT_LASTS_MAX))
      return `Say for how many battles, 1 to ${EFFECT_LASTS_MAX}.`;
    if (input.traits?.some((t) => !EFFECT_TRAITS.includes(t))) return 'There is no such trait.';
  }
  return null;
}

function existing(ctx: Ctx, t: EffectTarget, key: string): LastingEffect | undefined {
  if (key === 'custom') return undefined;
  const man = t.kind === 'model' ? t.man : undefined;
  return (holderOf(ctx.s, t)?.effects ?? []).find((e) => e.key === key && (e.man ?? undefined) === man);
}

/** Writes an effect onto its holder in a draft; one that adds up (Mandrake Root twice) grows the one there, unless each goes in its own time.
    Gives its id. */
function addOn(
  d: WarbandDraft,
  c: Ctx,
  t: EffectTarget,
  input: EffectInput,
  round: number,
  note: string,
): number | null {
  const holder = holderOf(d, t);
  if (!holder) return null;
  const def = effectDef(c.data, input.key);
  const mod = addMods(def && !def.pick ? def.mod : input.mod, undefined);
  // a value that stands at its lowest already stays there
  for (const k of Object.keys(def?.least ?? {}) as (keyof Mods)[])
    if (belowZero(c, t, { [k]: mod[k] }, def!.least)) delete mod[k];
  const man = t.kind === 'model' ? t.man : undefined;
  const there =
    input.key === 'custom' || def?.lasts
      ? undefined
      : (holder.effects ?? []).find((e) => e.key === input.key && (e.man ?? undefined) === man);
  const traits = EFFECT_TRAITS.filter((x) => input.traits?.includes(x));
  const event = { round, text: note, ...(Object.keys(mod).length ? { delta: mod } : {}) };
  if (there) {
    const sum = addMods(there.mod, mod);
    there.mod = sum;
    there.history = [...(there.history ?? []), event];
    return there.id;
  }
  const e: LastingEffect = {
    id: nextEffectId(d),
    key: input.key,
    ...(input.key === 'custom'
      ? {
          name: String(input.name).trim().slice(0, EFFECT_NAME_MAX),
          ...(input.text?.trim() ? { text: input.text.trim().slice(0, EFFECT_TEXT_MAX) } : {}),
          ...(input.lasts ? { lasts: input.lasts } : {}),
          ...(traits.length ? { traits } : {}),
        }
      : {}),
    ...(Object.keys(mod).length ? { mod } : {}),
    ...(man != null ? { man } : {}),
    round,
    history: [event],
  };
  holder.effects = [...(holder.effects ?? []), e];
  return e.id;
}

/** Adds a lasting effect. A refused one leaves the state as it was. */
export function addEffect(ctx: Ctx, t: EffectTarget, input: EffectInput, round: number = pbRound(ctx)): WarbandState {
  if (addEffectProblem(ctx, t, input)) return ctx.s;
  return update(ctx, (d, c) => {
    addOn(d, c, t, input, round, ADDED);
  });
}

/** Takes an effect off (a curse lifted, or entered by mistake). */
export function removeEffect(ctx: Ctx, id: number): WarbandState {
  if (!allEffects(ctx.s).some((x) => x.effect.id === id)) return ctx.s;
  return update(ctx, (d) => removeOn(d, id));
}

/** The Toughness he tests on. */
function toughness(ctx: Ctx, t: EffectTarget): number {
  if (t.kind === 'hire') {
    const h = hireList(ctx.s).find((x) => x.uid === t.uid);
    const e = h && (ctx.data.HIREDSWORDS[h.key] ?? ctx.data.DRAMATIS[h.key]);
    return h ? Number(statNum(hsEffProfile(h, e).T)) || 0 : 0;
  }
  if (t.kind !== 'model') return 0;
  const m = ctx.s.models.find((x) => x.uid === t.uid);
  const p = m && effProfile(ctx, m);
  if (!m || !p) return 0;
  const own = t.man != null && memberCount(m) > 1 ? (m.effects ?? []).filter((e) => e.man === t.man) : [];
  return (Number(statNum(p.T)) || 0) + (sumEffects(own).T ?? 0);
}

/** A roll or a check that is due: a returning test of an effect, the drug a warrior took for this battle, a supply he lacks, his Old Battle
    Wound or his Tarot cards. */
export interface EffectLine {
  id: string;
  kind: 'effect' | 'drug' | 'supply' | 'wound' | 'tarot';
  /** Before the next battle, or after the one just fought. */
  when: 'before' | 'after';
  title: string;
  text: string;
  who: string;
  target: EffectTarget;
  /** 0: nothing is rolled, the line only says what happens. */
  dice: 0 | 1 | 2;
  /** Answer "no" and nothing is rolled: did he take it, did he turn. */
  ask?: string;
  /** What the button says where nothing is rolled. */
  act?: string;
  /** For a Toughness test: the value he tests on. */
  toughness?: number;
  /** For a Leadership test: the value he tests on. */
  ld?: number;
  effectId?: number;
  /** A drug he still has a dose of: settling the roll uses it up. */
  dose?: boolean;
}

const roundRec = (s: WarbandState, round: number): PostBattleState | undefined =>
  (s.campaign as { postbattle?: Record<string, PostBattleState> } | undefined)?.postbattle?.[round];

/** The rolls of this round that are settled, newest last. */
export function effectRolls(ctx: Ctx, round: number): EffectRoll[] {
  return roundRec(ctx.s, round)?.effects ?? [];
}

type Gear = Pick<Model, 'eq' | 'rare'>;

/** A drug's roll as the round keeps it: whether it uses up a dose, and the dose it took out of the gear (with what was paid for it). */
type DrugRoll = EffectRoll & { useDose?: boolean; dose?: { item: string; rare?: RareHolding } };

const hasDose = (x: Gear | undefined, item: string) => Number(x?.eq?.[item]) > 0 || Number(x?.rare?.[item]?.q) > 0;

/** Takes one dose out of the gear – in a group one for each man, as its equipment is counted per man. */
function takeDose(x: Gear, item: string): DrugRoll['dose'] {
  const r = x.rare?.[item];
  if (r && Number(r.q) > 0) {
    const was = { ...r };
    if (Number(r.q) > 1) r.q = Number(r.q) - 1;
    else delete x.rare![item];
    return { item, rare: was };
  }
  const q = Number(x.eq?.[item]) || 0;
  if (q <= 0) return undefined;
  if (q > 1) x.eq![item] = q - 1;
  else delete x.eq![item];
  return { item };
}

function giveDose(x: Gear, { item, rare }: NonNullable<DrugRoll['dose']>): void {
  if (rare) {
    x.rare = x.rare ?? {};
    const r = x.rare[item];
    x.rare[item] = r ? { ...r, q: (Number(r.q) || 0) + 1 } : { ...rare, q: 1 };
    return;
  }
  x.eq = x.eq ?? {};
  x.eq[item] = (Number(x.eq[item]) || 0) + 1;
}

/** Whether a settled roll is of the same drug and the same warrior or group as `id`. */
function sameDose(id: string, drug: string, t: EffectTarget): (other: string) => boolean {
  if (t.kind === 'warband') return () => false;
  const own = `drug:${drug}:${targetKey(t.kind === 'model' ? { kind: 'model', uid: t.uid } : t)}`;
  return (other) => other === id || other === own || other.startsWith(`${own}:`);
}

/** Uses up the dose once nobody of the warrior's entry has a roll for this drug left: a group's men hold theirs alike, so it goes when
    the last of them is settled. */
function useUpDose(ctx: Ctx, round: number, id: string, drug: DrugTestDef, t: EffectTarget): WarbandState {
  const mine = sameDose(id, drug.id, t);
  const settled = (effectRolls(ctx, round) as DrugRoll[]).filter((r) => mine(r.id));
  if (effectTestsDue(ctx, round).some((l) => mine(l.id))) return ctx.s;
  if (!settled.some((r) => r.useDose) || settled.some((r) => r.dose)) return ctx.s;
  return update(ctx, (d, c) => {
    const holder = holderOf(d, t) as Gear | undefined;
    const rec = (postbattleOn(d, c, round).effects as DrugRoll[] | undefined)?.find((r) => r.id === id);
    const dose = holder && rec && takeDose(holder, drug.item);
    if (dose) rec.dose = dose;
  });
}

/** Who carried the drug into the round's battle: by the roster closed before it, else the roster as it stands. */
function carriers(ctx: Ctx, d: DrugTestDef, round: number): EffectTarget[] {
  const before = (ctx.s.campaign?.snapshots?.[String(round - 1)] as { state?: Partial<WarbandState> } | undefined)
    ?.state;
  const held = (x: { eq?: Record<string, unknown>; rare?: Record<string, unknown> } | undefined) =>
    Number(x?.eq?.[d.item]) > 0 || x?.rare?.[d.item] != null;
  const joined = joinedAfterBattle(ctx, round);
  const out: EffectTarget[] = [];
  for (const m of ctx.s.models) {
    // whoever sat the battle out took nothing for it
    if (joined(m.uid) || satOutBattle(ctx.s, m, round)) continue;
    const then = before?.models?.find((x) => x.uid === m.uid) ?? m;
    const always = d.units?.some((u) => u.wb === ctx.s.wb && u.unit === m.uid_def);
    if (!always && !held(then)) continue;
    const n = memberCount(m);
    for (let i = 0; i < n; i++) out.push({ kind: 'model', uid: m.uid, ...(n > 1 ? { man: i } : {}) });
  }
  for (const h of hireList(ctx.s)) {
    if (joined(h.uid, h.key)) continue;
    const then = [...(before?.hired ?? []), ...(before?.dp ?? [])].find((x) => x.uid === h.uid) ?? h;
    if (held(then)) out.push({ kind: 'hire', uid: h.uid });
  }
  return out;
}

/** The rolls still to be made this round. `free`: the warband is in no campaign, so nobody has sat a battle out. */
export function effectTestsDue(ctx: Ctx, round: number, free = false): EffectLine[] {
  const settled = effectRolls(ctx, round);
  const done = new Set(settled.map((r) => r.id));
  const out: EffectLine[] = supplyLines(ctx, round, settled);
  for (const { effect: e, target } of allEffects(ctx.s)) {
    const def = effectDef(ctx.data, e.key);
    const test = def?.test;
    const mine = settled.filter((r) => parseTestId(r.id)?.effectId === e.id);
    const last = mine.reduce((n, r) => Math.max(n, parseTestId(r.id)!.nth), 0);
    if (!def || !test || mine.some((r) => !r.past)) continue;
    // passed on to him in this round's test: his own first test comes before the battle after the next one
    if (e.history?.some((h) => h.round === round && h.passedIn && !h.past)) continue;
    // a test after the battle is not for who sat it out
    if (test.when === 'after' && target.kind === 'model') {
      const m = ctx.s.models.find((x) => x.uid === target.uid);
      if (m && !free && satOutBattle(ctx.s, m, round)) continue;
    }
    const who = targetName(ctx, target);
    out.push({
      id: testId(e.id, last + 1),
      kind: 'effect',
      when: test.when,
      title: `${def.name}: ${who}`,
      text: def.text,
      who,
      target,
      dice: 1,
      effectId: e.id,
      ...(test.ask ? { ask: test.ask } : {}),
      ...(test.kind === 'toughness' ? { toughness: toughness(ctx, target) } : {}),
    });
  }
  if (round > 0)
    for (const d of ctx.data.DRUG_TESTS)
      for (const target of carriers(ctx, d, round)) {
        // a drug does nothing to some (the Undead, the Possessed): no side effect to roll for
        if (d.results.every((r) => immuneAs(ctx, target, effectDef(ctx.data, r.give)!))) continue;
        const id = `drug:${d.id}:${targetKey(target)}`;
        if (done.has(id)) continue;
        const who = targetName(ctx, target);
        out.push({
          id,
          kind: 'drug',
          when: 'after',
          ...(hasDose(holderOf(ctx.s, target) as Gear | undefined, d.item) ? { dose: true } : {}),
          title: `${d.name}: ${who}`,
          text: d.text,
          who,
          target,
          dice: d.dice,
          ask: 'Did he take it for this battle?',
        });
      }
  return [...out, ...wargearLines(ctx, round, settled)];
}

/** Whether a settled roll belongs before the next battle or after the one fought: what it says, else (older records) what it was. */
export function effectRollWhen(data: GameData, r: EffectRoll): 'before' | 'after' {
  if (r.when) return r.when;
  if (r.id.startsWith('drug:')) return 'after';
  return (r.before && effectDef(data, r.before.key)?.test?.when) || 'before';
}

/** Who can catch what is passed on: every other warrior and man who does not have it and is not immune. Nobody, where a 6 passes nothing on. */
export function passCandidates(ctx: Ctx, effectId: number): { key: string; label: string; target: EffectTarget }[] {
  const from = allEffects(ctx.s).find((x) => x.effect.id === effectId);
  const def = from && effectDef(ctx.data, from.effect.key);
  if (!def?.test?.passes) return [];
  const targets: EffectTarget[] = [];
  for (const m of ctx.s.models) {
    const n = memberCount(m);
    for (let i = 0; i < n; i++) targets.push({ kind: 'model', uid: m.uid, ...(n > 1 ? { man: i } : {}) });
  }
  for (const h of hireList(ctx.s)) targets.push({ kind: 'hire', uid: h.uid });
  return targets
    .filter((t) => targetKey(t) !== targetKey(from!.target) && !existing(ctx, t, def.key) && !immuneAs(ctx, t, def))
    .map((t) => ({ key: targetKey(t), label: targetName(ctx, t), target: t }));
}

export interface EffectRollInput {
  roll?: Rolled;
  /** The answer to the line's question is no. */
  no?: boolean;
  /** A 6 passes the effect on: to whom (a key of passCandidates). */
  passTo?: string;
  /** A drug's dose stays in his gear; without this the roll uses it up. */
  keepDose?: boolean;
}

const diceOk = (r: Rolled | undefined, n: number) =>
  !!r && r.value.length === n && r.value.every((v) => Number.isInteger(v) && v >= 1 && v <= 6);

/** Why this roll cannot be settled with this input (null if it can). `free` as in effectTestsDue. */
export function effectRollProblem(
  ctx: Ctx,
  round: number,
  id: string,
  input: EffectRollInput,
  free = false,
): string | null {
  const line = effectTestsDue(ctx, round, free).find((x) => x.id === id);
  if (!line) return 'There is nothing to roll.';
  if (input.no) return line.ask ? null : 'This test cannot be left out.';
  if (line.dice === 0) return null;
  if (!diceOk(input.roll, line.dice)) return line.dice === 1 ? 'Enter the D6.' : 'Enter the two dice.';
  if (line.toughness != null && input.roll!.value[0] === 6 && line.effectId != null) {
    const to = passCandidates(ctx, line.effectId);
    if (to.length && !to.some((c) => c.key === input.passTo)) return 'A 6 passes it on: say to whom.';
  }
  return null;
}

/** Outside a campaign: the player moves on to the next battle (#296). Every roll of the round is past, so what comes back before every battle is
    due again, and he who caught an effect takes his first test. A game to miss that a roll gave was the battle that is over. */
export function nextFreeBattle(ctx: Ctx, round: number): WarbandState {
  const rolls = effectRolls(ctx, round);
  const caught = (h: EffectEvent) => h.round === round && !!h.passedIn && !h.past;
  if (!rolls.some((r) => !r.past) && !allEffects(ctx.s).some((x) => x.effect.history?.some(caught))) return ctx.s;
  return update(ctx, (d, c) => {
    for (const { effect } of allEffects(d as unknown as WarbandState))
      for (const h of effect.history ?? []) if (caught(h)) h.past = true;
    for (const r of postbattleOn(d, c, round).effects ?? []) {
      if (r.past) continue;
      r.past = true;
      serveRollMiss(d, r);
    }
  });
}

/** Takes a warrior off the roster: dead, or gone for good. */
function lose(ctx: Ctx, t: EffectTarget, message: string): WarbandState {
  if (t.kind === 'hire') {
    const hs = (ctx.s.hired ?? []).some((h) => h.uid === t.uid);
    return dismissHire(ctx, t.uid, hs ? 'hs' : 'dp');
  }
  if (t.kind !== 'model') return ctx.s;
  const m = ctx.s.models.find((x) => x.uid === t.uid);
  if (!m) return ctx.s;
  if (isHeroModel(ctx, m)) return killHero(ctx, t.uid, message);
  return killHenchMember(ctx, t.uid, t.man ?? 0);
}

/** Settles a roll and applies what it brings. A refused input leaves the state as it was. `free` as in effectTestsDue. */
export function resolveEffectRoll(
  ctx: Ctx,
  round: number,
  id: string,
  input: EffectRollInput,
  free = false,
): WarbandState {
  if (effectRollProblem(ctx, round, id, input, free)) return ctx.s;
  const line = effectTestsDue(ctx, round, free).find((x) => x.id === id)!;
  const rolled = input.no || !line.dice ? 0 : input.roll!.value.reduce((a, b) => a + b, 0);
  const found = allEffects(ctx.s).find((x) => x.effect.id === line.effectId);
  const copy = (e: LastingEffect) => JSON.parse(JSON.stringify(e)) as LastingEffect;
  const drug = line.kind === 'drug' ? ctx.data.DRUG_TESTS.find((d) => id.startsWith(`drug:${d.id}:`))! : undefined;
  const rec: DrugRoll = {
    id,
    text: '',
    when: line.when,
    target: line.target,
    ...(input.no || !line.dice ? {} : { roll: input.roll }),
  };
  let change: (d: WarbandDraft, c: Ctx) => void = () => {};
  let gone: string | null = null;

  if (line.kind === 'supply' || line.kind === 'wound' || line.kind === 'tarot') {
    const done = settleBefore(ctx, line, rec, rolled, input);
    rec.text = done.text;
    if (done.change) change = done.change;
    gone = done.gone ?? null;
  } else if (input.no) {
    rec.text = `${line.title} – no, nothing to roll.`;
  } else if (drug) {
    if (!input.keepDose) rec.useDose = true;
    const hit = drug.results.find((r) => r.on.includes(rolled));
    if (!hit) rec.text = `${line.title} – rolled ${rolled}: no lasting effect.`;
    else {
      const def = effectDef(ctx.data, hit.give) as LastingEffectDef;
      const there = existing(ctx, line.target, hit.give);
      rec.before = there ? copy(there) : null;
      rec.text = `${line.title} – rolled ${rolled}: ${def.name}${def.mod ? ` (${modText(def.mod)})` : ''}.`;
      change = (d, c) => {
        const made = addOn(d, c, line.target, { key: hit.give }, round, `After the battle: rolled ${rolled}.`);
        if (made != null) rec.effectId = made;
      };
    }
  } else {
    const e = found!.effect;
    const def = effectDef(ctx.data, e.key)!;
    const test = def.test!;
    rec.before = copy(e);
    rec.effectId = e.id;
    const note = (text: string, delta?: Mods) => (d: WarbandDraft) => {
      const h = holderOf(d, line.target)?.effects?.find((x) => x.id === e.id);
      if (!h) return;
      if (delta) h.mod = addMods(h.mod, delta);
      h.history = [...(h.history ?? []), { round, text, ...(delta ? { delta } : {}) }];
    };
    if (test.kind === 'toughness') {
      const value = line.toughness!;
      if (rolled <= value && rolled !== 6) {
        rec.text = `${line.title} – Toughness test passed (rolled ${rolled}).`;
        change = note(`Test passed (rolled ${rolled}).`);
      } else {
        const to = rolled === 6 ? passCandidates(ctx, e.id).find((x) => x.key === input.passTo) : undefined;
        const step = test.step ?? {};
        const dies = step.T != null && value + step.T <= 0;
        const what = modText(step) || test.fails;
        rec.text = `${line.title} – Toughness test failed (rolled ${rolled}): ${what}.${dies ? ` ${line.who} dies.` : ''}${to ? ` The effect passes on to ${to.label}.` : ''}`;
        const failed = note(`Test failed (rolled ${rolled}): ${what}.`, test.step);
        change = (d, c) => {
          failed(d);
          if (!to) return;
          const made = addOn(d, c, to.target, { key: e.key }, round, `Caught from ${line.who}.`);
          if (made == null) return;
          rec.passed = made;
          const got = holderOf(d, to.target)?.effects?.find((x) => x.id === made);
          const last = got?.history?.[got.history.length - 1];
          if (last) last.passedIn = true;
        };
        if (dies) gone = `${line.who} succumbed to ${def.name}.`;
      }
    } else if (test.leaves?.includes(rolled)) {
      rec.text = `${line.title} – rolled ${rolled}: ${line.who} is lost to the warband.`;
      gone = `${line.who} left the warband (${def.name}).`;
    } else if (test.ends?.includes(rolled)) {
      rec.text = `${line.title} – rolled ${rolled}: it is over.`;
      change = (d) => removeOn(d, e.id);
    } else {
      rec.text = `${line.title} – rolled ${rolled}: nothing happens.`;
      change = note(`Rolled ${rolled}: nothing happens.`);
    }
  }

  let s = update(ctx, (d, c) => change(d, c));
  if (gone) {
    rec.gone = true;
    s = lose(ctxOf(ctx.data, s), line.target, gone);
  }
  s = update(ctxOf(ctx.data, s), (d, c) => {
    const pb = postbattleOn(d, c, round);
    pb.effects = [...(pb.effects ?? []), rec];
    const finds = pb.finds ?? [];
    finds.push({
      id: finds.reduce((n, f) => Math.max(n, f.id), 0) + 1,
      kind: 'note',
      source: `effect-roll:${id}`,
      text: rec.text,
    } satisfies Find);
    pb.finds = finds;
  });
  return drug ? useUpDose(ctxOf(ctx.data, s), round, id, drug, line.target) : s;
}

/** Whether a later roll of the round was made for the same effect, or for the one this roll passed on: it stands on what this one did. */
function rolledSince(rolls: EffectRoll[], r: EffectRoll): boolean {
  const own = parseTestId(r.id);
  if (!own) return false;
  return rolls.slice(rolls.indexOf(r) + 1).some((x) => {
    const of = parseTestId(x.id)?.effectId;
    return of != null && (of === own.effectId || of === r.passed);
  });
}

/** Takes a roll back: the effect as it was, nobody infected by it, a used dose back in his gear. Not for one that took a warrior (the editor's
    Undo does that), and of several rolls for one effect the last goes first. */
export function undoEffectRoll(ctx: Ctx, round: number, id: string): WarbandState {
  const rolls = effectRolls(ctx, round);
  const r = rolls.find((x) => x.id === id);
  if (!r || r.gone || rolledSince(rolls, r) || missServed(ctx, round, r)) return ctx.s;
  const ended = endedIds(ctx.s);
  return update(ctx, (d, c) => {
    undoMiss(d, r);
    undoBroken(d, r);
    if (r.passed != null) removeOn(d, r.passed);
    if (r.effectId != null) {
      removeOn(d, r.effectId);
      // one whose time was up since does not come back with its roll
      const back = r.before && !ended.includes(r.effectId);
      const holder = back ? holderOf(d, r.target as EffectTarget) : undefined;
      if (holder && r.before) holder.effects = [...(holder.effects ?? []), { ...r.before }];
    }
    const pb = postbattleOn(d, c, round);
    // a roll of his is open again, so a dose taken for the entry goes back, whichever roll took it
    const drug = c.data.DRUG_TESTS.find((x) => id.startsWith(`drug:${x.id}:`));
    const t = r.target as EffectTarget;
    if (drug) {
      const mine = sameDose(id, drug.id, t);
      for (const x of (pb.effects ?? []) as DrugRoll[]) {
        const holder = mine(x.id) && x.dose ? (holderOf(d, t) as Gear | undefined) : undefined;
        if (!holder) continue;
        giveDose(holder, x.dose!);
        delete x.dose;
      }
    }
    pb.effects = (pb.effects ?? []).filter((x) => x.id !== id);
    pb.finds = (pb.finds ?? []).filter((f) => f.source !== `effect-roll:${id}`);
  });
}
