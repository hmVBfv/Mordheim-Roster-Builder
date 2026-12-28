/* Lasting effects that end by themselves (Rob, 28.12.2026): one that came for the next battle, or for a number of them, goes when the last of these
   battles is counted. An effect knows the round it came in, so its time is read from the battles the warband has fought since and
   nothing has to be ticked down. Outside a campaign no battle is counted: there the player takes it off himself. */
import type { Ctx } from '../rules/context.ts';
import { effectLasts, effectName } from '../rules/effects.ts';
import type { LastingEffect, WarbandState } from '../state/types.ts';
import { logEventAt } from '../warband/log.ts';
import type { WarbandDraft } from '../warband/update.ts';
import { allEffects, hireList, targetName, type Holder } from './effectTargets.ts';
import { postbattleOn, type Find, type PostBattleState } from './postbattle.ts';

/** The battles an effect still lasts, by those fought up to `round` (absent: all that are recorded): 0 from its last battle on, until that is
    counted. Null for one that stays until it is removed. */
export function effectBattlesLeft(ctx: Ctx, e: LastingEffect, round = Infinity): number | null {
  const lasts = effectLasts(ctx.data, e);
  if (lasts == null) return null;
  const since = Number(e.round) || 0;
  const fought = (ctx.s.campaign?.battles ?? []).filter((b) => {
    const r = Number(b.round) || 0;
    return r > since && r <= round;
  });
  return Math.max(0, lasts - fought.length);
}

/** Takes an effect off whoever has it. */
export function removeOn(d: WarbandDraft, id: number): void {
  const holders: Holder[] = [d as Holder, ...(d.models as Holder[]), ...hireList(d)];
  for (const h of holders) {
    if (!h.effects?.some((e) => e.id === id)) continue;
    const rest = h.effects.filter((e) => e.id !== id);
    if (rest.length) h.effects = rest;
    else delete h.effects;
  }
}

/** The origin of the note an ended effect leaves in the round's record. */
const END = 'effect-end:';

/** The numbers of the effects that have ended by themselves, in any round. */
export function endedIds(s: WarbandState): number[] {
  const rounds = (s.campaign as { postbattle?: Record<string, PostBattleState> } | undefined)?.postbattle ?? {};
  return Object.values(rounds)
    .flatMap((r) => r.finds ?? [])
    .filter((f) => f.source.startsWith(END))
    .map((f) => Number(f.source.slice(END.length)));
}

/** The battle of this round is counted (draft level): the effects that lasted up to it go, each with a note in the round's record and a
    line in the chronicle, by which the list of changes knows why it is gone. Both hold the effect's key, so that a player's own words are
    found in them when a save is cleaned (sanitizeSave). */
export function endEffectsOn(d: WarbandDraft, c: Ctx, round: number): void {
  const over = allEffects(c.s).filter((x) => effectBattlesLeft(c, x.effect, round) === 0);
  if (!over.length) return;
  const pb = postbattleOn(d, c, round);
  const finds = pb.finds ?? [];
  for (const { effect: e, target } of over) {
    const text = `${targetName(c, target)}: ${effectName(c.data, e)} is over.`;
    const note: Find & { key: string } = {
      id: finds.reduce((n, f) => Math.max(n, f.id), 0) + 1,
      kind: 'note',
      source: `${END}${e.id}`,
      text,
      key: e.key,
    };
    finds.push(note);
    const uid = target.kind === 'warband' ? null : target.uid;
    const line = logEventAt(d, round, 'effect-end', text, { uid, effect: e.id });
    if (line) line.key = e.key;
    removeOn(d, e.id);
  }
  pb.finds = finds;
}
