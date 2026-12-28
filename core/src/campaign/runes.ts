/* The minor runes of a Dwarf Rangers Runesmith (Rob, 28.12.2026): before each battle he may inscribe one known rune on an item carried by a
   member of the warband, two while there is an Apprentice. 2D6 against the rune's difficulty: passed, the item has it for that battle; a 2 is
   a fumble that destroys the item; anything else does nothing. The attempts are recorded with the round's rolls (campaign/effects.ts), and a
   destroyed item comes back when the roll is taken back. */
import type { Ctx } from '../rules/context.ts';
import { itemInfo } from '../rules/lookup.ts';
import { modelLabel } from '../rules/casualties.ts';
import { memberCount } from '../rules/profile.ts';
import type { Model } from '../state/types.ts';
import { update, type WarbandDraft } from '../warband/update.ts';
import { missesNext } from './before.ts';
import { postbattleOn, type EffectRoll, type Find, type PostBattleState, type Rolled } from './postbattle.ts';

const SCHOOL = 'dwarfRunes';

export interface Rune {
  /** As the school lists it, with the difficulty: "Rune of Speed (7)". */
  full: string;
  name: string;
  difficulty: number;
  text: string;
}

export interface Runesmith {
  uid: number;
  name: string;
  /** The runes he knows; all of them where none is noted on him. */
  known: Rune[];
  /** The attempts he has left before this battle (Infinity outside a campaign). */
  left: number;
}

export interface RuneBearer {
  uid: number;
  name: string;
  items: { key: string; name: string }[];
}

export interface RuneInput {
  smith: number;
  rune: string;
  uid: number;
  item: string;
  roll?: Rolled;
}

export function runes(ctx: Ctx): Rune[] {
  return (ctx.data.SPELLS[SCHOOL]?.spells ?? []).map(([full, text]) => {
    const m = /^(.*?)\s*\((\d+)\)\s*$/.exec(full);
    return { full, name: m ? m[1]! : full, difficulty: m ? Number(m[2]) : 0, text };
  });
}

const records = (ctx: Ctx, round: number): EffectRoll[] =>
  (ctx.s.campaign as { postbattle?: Record<string, PostBattleState> } | undefined)?.postbattle?.[round]?.effects ?? [];
const smithPrefix = (uid: number) => `rune:${uid}#`;

/** The Runesmiths who take part in the next battle. */
export function runesmiths(ctx: Ctx, round: number, free = false): Runesmith[] {
  if (ctx.s.wb !== 'dwarfrangers') return [];
  const apprentice = ctx.s.models.some((m) => m.uid_def === 'apprentice');
  return ctx.s.models
    .filter((m) => m.uid_def === 'runesmith' && !missesNext(ctx, m, round))
    .map((m) => {
      const noted = runes(ctx).filter((r) => (m.spells ?? []).some((s) => s.name === r.full || s.name === r.name));
      const tried = records(ctx, round).filter((r) => r.id.startsWith(smithPrefix(m.uid))).length;
      return {
        uid: m.uid,
        name: modelLabel(ctx, m),
        known: noted.length ? noted : runes(ctx),
        left: free ? Infinity : Math.max(0, (apprentice ? 2 : 1) - tried),
      };
    });
}

const held = (m: Model): string[] => [
  ...new Set(
    [...Object.entries(m.eq ?? {}), ...Object.entries(m.rare ?? {}).map(([k, r]) => [k, r.q] as const)]
      .filter(([, q]) => Number(q) > 0)
      .map(([k]) => k),
  ),
];

/** Whose items a rune can go on: every warrior who takes part, with what he carries. */
export function runeBearers(ctx: Ctx, round: number): RuneBearer[] {
  return ctx.s.models
    .filter((m) => !missesNext(ctx, m, round))
    .map((m) => ({
      uid: m.uid,
      name: modelLabel(ctx, m),
      items: held(m).map((key) => ({
        key,
        name: itemInfo(ctx.data, key)?.name ?? ctx.data.CATALOG.find((x) => x.de === key)?.en ?? key,
      })),
    }))
    .filter((b) => b.items.length);
}

export function runeProblem(ctx: Ctx, round: number, input: RuneInput, free = false): string | null {
  const smith = runesmiths(ctx, round, free).find((s) => s.uid === input.smith);
  if (!smith) return 'There is no Runesmith for this battle.';
  if (!smith.left) return 'He has made his attempts before this battle.';
  if (!smith.known.some((r) => r.full === input.rune)) return 'Choose a rune.';
  const bearer = runeBearers(ctx, round).find((b) => b.uid === input.uid);
  if (!bearer?.items.some((i) => i.key === input.item)) return 'Choose an item.';
  const d = input.roll?.value;
  if (!d || d.length !== 2 || !d.every((v) => Number.isInteger(v) && v >= 1 && v <= 6)) return 'Enter the two dice.';
  return null;
}

/** Takes one of the item out of his gear. A group's equipment is counted per man, so it cannot lose a single piece: it stays as it is. */
function breakItem(m: Model, item: string): EffectRoll['broken'] {
  const r = m.rare?.[item];
  if (r && Number(r.q) > 0) {
    const was = { ...r };
    if (Number(r.q) > 1) r.q = Number(r.q) - 1;
    else delete m.rare![item];
    return { uid: m.uid, item, rare: was };
  }
  const q = Number(m.eq?.[item]) || 0;
  if (q <= 0) return undefined;
  if (q > 1) m.eq![item] = q - 1;
  else delete m.eq![item];
  return { uid: m.uid, item };
}

/** Gives back the item a fumble destroyed (draft level). */
export function undoBroken(d: WarbandDraft, r: EffectRoll): void {
  if (!r.broken) return;
  const { uid, item, rare } = r.broken;
  const m = (d.models as Model[]).find((x) => x.uid === uid);
  if (!m) return;
  if (rare) {
    m.rare = m.rare ?? {};
    const there = m.rare[item];
    m.rare[item] = there ? { ...there, q: (Number(there.q) || 0) + 1 } : { ...rare, q: 1 };
    return;
  }
  m.eq = m.eq ?? {};
  m.eq[item] = (Number(m.eq[item]) || 0) + 1;
}

/** Makes an attempt and applies what it brings. A refused input leaves the state as it was. */
export function inscribeRune(ctx: Ctx, round: number, input: RuneInput, free = false) {
  if (runeProblem(ctx, round, input, free)) return ctx.s;
  const smith = runesmiths(ctx, round, free).find((s) => s.uid === input.smith)!;
  const rune = smith.known.find((r) => r.full === input.rune)!;
  const bearer = runeBearers(ctx, round).find((b) => b.uid === input.uid)!;
  const item = bearer.items.find((i) => i.key === input.item)!;
  const rolled = input.roll!.value[0]! + input.roll!.value[1]!;
  const nth = records(ctx, round).reduce((n, r) => {
    if (!r.id.startsWith(smithPrefix(smith.uid))) return n;
    return Math.max(n, Number(r.id.slice(smithPrefix(smith.uid).length)) || 0);
  }, 0);
  const what = `${rune.name} on ${bearer.name}’s ${item.name}`;
  const rec: EffectRoll = {
    id: `${smithPrefix(smith.uid)}${nth + 1}`,
    when: 'before',
    text: '',
    target: { kind: 'model', uid: bearer.uid },
    roll: input.roll,
  };
  return update(ctx, (d, c) => {
    const m = (d.models as Model[]).find((x) => x.uid === bearer.uid)!;
    if (rolled === 2) {
      const group = memberCount(m) > 1;
      if (!group) rec.broken = breakItem(m, item.key);
      rec.text = `${what} – rolled 2, a fumble: the ${item.name} is destroyed${
        group ? '; replace it for one man, as a group is equipped alike' : ''
      }.`;
    } else if (rolled >= rune.difficulty)
      rec.text = `${what} – rolled ${rolled}: it holds for this battle. ${rune.text}`;
    else rec.text = `${what} – rolled ${rolled}: the inscription fails.`;
    const pb = postbattleOn(d, c, round);
    pb.effects = [...(pb.effects ?? []), rec];
    const finds = pb.finds ?? [];
    finds.push({
      id: finds.reduce((n, f) => Math.max(n, f.id), 0) + 1,
      kind: 'note',
      source: `effect-roll:${rec.id}`,
      text: rec.text,
    } satisfies Find);
    pb.finds = finds;
  });
}
