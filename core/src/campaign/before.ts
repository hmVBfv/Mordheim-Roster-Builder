/* What is checked before a battle apart from the returning tests of lasting effects (Rob, 28.12.2026): the supplies a warrior cannot fight
   without (an addict's Crimson Shade, a Night Goblin Fanatic's Mad Cap Mushrooms), then – once nobody else leaves the warband, so that its
   rating is settled – the Old Battle Wound and the Tarot cards, which keep a warrior out of the battle but not out of the warband. Outside a
   campaign no battle is counted: the player says when the next one comes (nextFreeBattle in campaign/effects.ts), which makes the rolls past
   and takes back the games to miss they gave. */
import type { Ctx } from '../rules/context.ts';
import { itemInfo, unitDef } from '../rules/lookup.ts';
import { isHeroModel } from '../rules/costs.ts';
import { effProfile } from '../rules/profile.ts';
import { statNum } from '../rules/saves.ts';
import type { Model, WarbandState } from '../state/types.ts';
import type { WarbandDraft } from '../warband/update.ts';
import type { EffectLine } from './effects.ts';
import { allEffects, holderOf, targetKey, targetName, type EffectTarget } from './effectTargets.ts';
import { carried } from './explore.ts';
import { satOutBattle, type EffectRoll, type PostBattleState, type Rolled } from './postbattle.ts';

const CRIMSON = { item: 'Purpurschatten', effect: 'crimson-addiction' };
const MUSHROOMS = 'mad-cap';
const WOUND = '32';
/** Why a roll before a battle makes him miss it. */
const ROLL_MISS = {
  mushrooms: 'no Mad Cap Mushrooms',
  wound: 'Old Battle Wound',
  tarot: 'a portent in the Tarot cards',
};

type Gear = Pick<Model, 'eq' | 'rare'>;

/** Under the Curse of the faeries every warrior out of action rolls twice for his injury and the lower result counts. */
export const faerieCursed = (s: WarbandState): boolean => (s.effects ?? []).some((e) => e.key === 'faerie-curse');

export const hasItem = (x: Gear | undefined, item: string) =>
  Number(x?.eq?.[item]) > 0 || Number(x?.rare?.[item]?.q) > 0;

const rounds = (s: WarbandState) =>
  (s.campaign as { postbattle?: Record<string, PostBattleState> } | undefined)?.postbattle;

/** Whether he will not be in the next battle anyway. While this round's battle is not counted yet, one who sat it out still carries the game it
    costs him: that one is his no longer. */
export function missesNext(ctx: Ctx, m: Model, round: number): boolean {
  if (m.sitsOut) return true;
  const spent = !rounds(ctx.s)?.[round]?.satOut && satOutBattle(ctx.s, m, round) ? 1 : 0;
  return (Number(m.miss) || 0) - spent > 0;
}

/** The id of a roll, numbered from the second time on: `wound:m:4`, `wound:m:4#2`. Null when it is settled for this battle. */
function idFor(settled: readonly EffectRoll[], base: string): string | null {
  const mine = settled.filter((r) => r.id === base || r.id.startsWith(`${base}#`));
  if (mine.some((r) => !r.past)) return null;
  const last = mine.reduce((n, r) => Math.max(n, Number(r.id.slice(base.length + 1)) || 1), 0);
  return last ? `${base}#${last + 1}` : base;
}

/** The supplies that are missing: whoever lacks them leaves the warband or stays at home. */
export function supplyLines(ctx: Ctx, round: number, settled: readonly EffectRoll[]): EffectLine[] {
  const out: EffectLine[] = [];
  const add = (base: string, target: EffectTarget, line: Pick<EffectLine, 'title' | 'text' | 'act'>) => {
    const id = idFor(settled, base);
    if (id) out.push({ id, kind: 'supply', when: 'before', dice: 0, who: targetName(ctx, target), target, ...line });
  };
  for (const { effect: e, target } of allEffects(ctx.s)) {
    if (e.key !== CRIMSON.effect || target.kind === 'warband') continue;
    const holder = holderOf(ctx.s, target) as (Model & Gear) | undefined;
    if (!holder || hasItem(holder, CRIMSON.item)) continue;
    if (target.kind === 'model' && missesNext(ctx, holder, round)) continue;
    add(`supply:crimson:${targetKey(target)}`, target, {
      title: `Crimson Shade: ${targetName(ctx, target)}`,
      text: `${ctx.data.LASTING_EFFECTS.find((d) => d.key === CRIMSON.effect)!.text} He has none: give him a dose before the battle, or he leaves.`,
      act: 'He leaves',
    });
  }
  const mushrooms = ctx.data.DRUG_TESTS.find((d) => d.id === MUSHROOMS);
  for (const m of ctx.s.models) {
    if (!mushrooms?.units?.some((u) => u.wb === ctx.s.wb && u.unit === m.uid_def)) continue;
    if (hasItem(m, mushrooms.item) || missesNext(ctx, m, round)) continue;
    const target: EffectTarget = { kind: 'model', uid: m.uid };
    add(`supply:mushrooms:${targetKey(target)}`, target, {
      title: `Mad Cap Mushrooms: ${targetName(ctx, target)}`,
      text: unitDef(ctx, m.uid_def)?.sp ?? mushrooms.text,
      act: 'He stays at home',
    });
  }
  return out;
}

/** Old Battle Wounds (one roll for each) and Tarot cards, of those who would take part. */
export function wargearLines(ctx: Ctx, round: number, settled: readonly EffectRoll[]): EffectLine[] {
  const out: EffectLine[] = [];
  const injury = ctx.data.INJURIES.find((x) => x.code === WOUND)!;
  for (const m of ctx.s.models) {
    if (missesNext(ctx, m, round)) continue;
    const target: EffectTarget = { kind: 'model', uid: m.uid };
    const wounds = (m.inj ?? []).filter((j) => j.code === WOUND).length;
    for (let i = 0; i < wounds; i++) {
      const who = targetName(ctx, target);
      const id = idFor(settled, `wound:${targetKey(target)}${i ? `~${i + 1}` : ''}`);
      if (id)
        out.push({
          id,
          kind: 'wound',
          when: 'before',
          dice: 1,
          title: `${injury.name}: ${who}`,
          text: injury.text,
          who,
          target,
        });
    }
  }
  for (const m of ctx.s.models) {
    if (!isHeroModel(ctx, m) || !carried(ctx, m, 'Tarot cards') || missesNext(ctx, m, round)) continue;
    const target: EffectTarget = { kind: 'model', uid: m.uid };
    const who = targetName(ctx, target);
    const id = idFor(settled, `tarot:${targetKey(target)}`);
    if (id)
      out.push({
        id,
        kind: 'tarot',
        when: 'before',
        dice: 2,
        title: `Tarot cards: ${who}`,
        text: itemInfo(ctx.data, 'Tarotkarten')?.text ?? '',
        who,
        target,
        ask: 'Does he consult the cards?',
        ld: Number(statNum(effProfile(ctx, m)?.Ld ?? 0)) || 0,
      });
  }
  return out;
}

export interface Settled {
  text: string;
  /** What it does to the warband, at draft level. */
  change?: (d: WarbandDraft) => void;
  /** He leaves the warband, with these words. */
  gone?: string;
}

/** A warrior misses the next battle: one game more to miss, noted on the roll so that it can be taken back. */
function sitOut(rec: EffectRoll, t: EffectTarget, why: string): (d: WarbandDraft) => void {
  return (d) => {
    const m = holderOf(d, t) as Model | undefined;
    if (!m) return;
    rec.miss = { uid: m.uid, ...(m.missWhy ? { why: m.missWhy } : {}) };
    m.miss = (Number(m.miss) || 0) + 1;
    m.missWhy = why;
  };
}

/** What a settled check of one of these kinds does. */
export function settleBefore(
  ctx: Ctx,
  line: EffectLine,
  rec: EffectRoll,
  rolled: number,
  input: { no?: boolean; roll?: Rolled },
): Settled {
  if (line.kind === 'supply') {
    if (line.id.startsWith('supply:crimson:'))
      return {
        text: `${line.title} – no dose: ${line.who} leaves the warband.`,
        gone: `${line.who} left (no Crimson Shade).`,
      };
    return {
      text: `${line.title} – none: ${line.who} stays at home.`,
      change: sitOut(rec, line.target, ROLL_MISS.mushrooms),
    };
  }
  if (line.kind === 'wound')
    return rolled === 1
      ? {
          text: `${line.title} – rolled 1: ${line.who} cannot fight in this battle.`,
          change: sitOut(rec, line.target, ROLL_MISS.wound),
        }
      : { text: `${line.title} – rolled ${rolled}: ${line.who} fights.` };
  if (input.no) {
    rec.tarot = 'none';
    return { text: `${line.title} – not consulted.` };
  }
  const ld = line.ld ?? 0;
  if (rolled <= ld) {
    rec.tarot = 'passed';
    return {
      text: `${line.title} – Leadership test passed (rolled ${rolled}): one exploration die may be changed by 1.`,
    };
  }
  rec.tarot = 'failed';
  return rolled - ld >= 3
    ? {
        text: `${line.title} – Leadership test failed by ${rolled - ld} (rolled ${rolled}): ${line.who} refuses to fight and misses this battle.`,
        change: sitOut(rec, line.target, ROLL_MISS.tarot),
      }
    : { text: `${line.title} – Leadership test failed (rolled ${rolled}): nothing happens.` };
}

/** Whether the game he was made to miss has been served: then it cannot be taken back with the roll. */
export function missServed(ctx: Ctx, round: number, r: EffectRoll): boolean {
  return !!r.miss && !!rounds(ctx.s)?.[round + 1]?.satOut?.includes(r.miss.uid);
}

/** The battle he was made to miss is over, outside a campaign. A game set by hand since, with another reason, stays. */
export function serveRollMiss(d: WarbandDraft, r: EffectRoll): void {
  const m = r.miss && (d.models as Model[]).find((x) => x.uid === r.miss!.uid);
  if (m?.missWhy && Object.values(ROLL_MISS).includes(m.missWhy)) undoMiss(d, r);
}

/** Takes the game to miss back (draft level). */
export function undoMiss(d: WarbandDraft, r: EffectRoll): void {
  if (!r.miss) return;
  const m = (d.models as Model[]).find((x) => x.uid === r.miss!.uid);
  if (!m) return;
  const n = Math.max(0, (Number(m.miss) || 0) - 1);
  m.miss = n;
  if (n && r.miss.why) m.missWhy = r.miss.why;
  if (!n) {
    delete m.missWhy;
    delete m.missFrom;
  }
}
