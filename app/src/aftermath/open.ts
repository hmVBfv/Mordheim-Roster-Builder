/* What a step of the post-battle sequence still waits for (ADR 0034): read from what the round recorded, never stored. "Done" only says that the
   player went on; a step that was gone past with nothing entered is skipped, and the mark names what is open. Only the steps with something to
   enter can be open: injuries, experience, exploration, upkeep and duties. Not to sell, search, hire or buy is a choice, not a gap. */
import * as core from '@mordheim/core';
import type { WarbandState } from '@mordheim/core';

/** What is missing, in a few words; `begun`: something of the step was entered already. */
export interface StepOpen { text: string; begun: boolean }

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Whether a warrior or hireling was with the warband when the battle was taken over: the stage closed then holds the roster of that moment.
    Without it everyone counts. One who joined since owes nothing for this battle. */
function wasThere(s: WarbandState, round: number): (uid: number | string, key?: string) => boolean {
  const before = (s.campaign?.snapshots?.[String(round - 1)] as { state?: Partial<WarbandState> } | undefined)?.state;
  if (!before) return () => true;
  const hires = [...(before.hired ?? []), ...(before.dp ?? [])];
  return (uid, key) => (typeof uid === 'number' ? (before.models ?? []).some((m) => m.uid === uid) : hires.some((h) => h.uid === uid && h.key === key));
}

export function openSteps(ctx: core.Ctx, round: number, o: { rolled: number; toRoll: number; xpAwarded: boolean; pendingXp: number; deaths: number; heroes: number }): Record<string, StepOpen | null> {
  const pb = core.postbattleState(ctx, round);
  const there = wasThere(ctx.s, round);

  const held = [
    o.pendingXp > 0 ? `${plural(o.pendingXp, 'point')} of experience` : null,
    o.deaths > 0 ? plural(o.deaths, 'death') : null,
  ].filter(Boolean).join(' and ');

  const duties = [...core.dutiesDue(ctx, round), ...core.rollDutiesDue(ctx, round).filter((d) => !d.blocked)];
  const dutiesOpen = duties.filter((d) => !d.resolved && there(d.uid)).length;
  const upkeep = core.upkeepDue(ctx, round);
  const upkeepOpen = upkeep.filter((u) => !u.paid && there(u.uid, u.key)).length;
  const settled = duties.some((d) => d.resolved) || upkeep.some((u) => u.paid) || !!pb.upkeep?.dismissed.length;

  return {
    injuries: o.toRoll > 0 ? { text: `${plural(o.toRoll, 'injury', 'injuries')} to roll`, begun: o.rolled > 0 } : null,
    experience: !o.xpAwarded ? { text: 'not granted', begun: false } : held ? { text: `${held} not on the roster yet`, begun: true } : null,
    exploration: !pb.explore
      ? (o.heroes > 0 ? { text: 'not rolled', begun: false } : null)
      : pb.explore.location && !pb.location ? { text: 'the unusual place is not settled', begun: true } : null,
    duties: dutiesOpen + upkeepOpen > 0
      ? { text: [upkeepOpen ? `${upkeepOpen} not paid` : null, dutiesOpen ? `${plural(dutiesOpen, 'duty', 'duties')} to settle` : null].filter(Boolean).join(', '), begun: settled }
      : null,
  };
}
