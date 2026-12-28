/* What a step of the post-battle sequence still waits for (ADR 0034): read from what the round recorded, never stored. "Done" only says that the
   player went on; a step that was gone past with nothing entered is skipped, and the mark names what is open. Only the steps with something to
   enter can be open: injuries, experience, exploration, upkeep and duties. Not to sell, search, hire or buy is a choice, not a gap. */
import * as core from '@mordheim/core';

/** What is missing, in a few words; `begun`: something of the step was entered already. */
export interface StepOpen {
  text: string;
  begun: boolean;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function openSteps(
  ctx: core.Ctx,
  round: number,
  o: { rolled: number; toRoll: number; xpAwarded: boolean; pendingXp: number; deaths: number; heroes: number },
): Record<string, StepOpen | null> {
  const pb = core.postbattleState(ctx, round);

  const held = [
    o.pendingXp > 0 ? `${plural(o.pendingXp, 'point')} of experience` : null,
    o.deaths > 0 ? plural(o.deaths, 'death') : null,
  ]
    .filter(Boolean)
    .join(' and ');

  const duties = [...core.dutiesDue(ctx, round), ...core.rollDutiesDue(ctx, round).filter((d) => !d.blocked)];
  const effects = core.effectTestsDue(ctx, round).length;
  const dutiesOpen = duties.filter((d) => !d.resolved).length;
  const upkeep = core.upkeepDue(ctx, round);
  const upkeepOpen = upkeep.filter((u) => !u.paid).length;
  const settled =
    duties.some((d) => d.resolved) ||
    core.effectRolls(ctx, round).length > 0 ||
    upkeep.some((u) => u.paid) ||
    !!pb.upkeep?.dismissed.length;

  return {
    injuries: o.toRoll > 0 ? { text: `${plural(o.toRoll, 'injury', 'injuries')} to roll`, begun: o.rolled > 0 } : null,
    experience: !o.xpAwarded
      ? { text: 'not granted', begun: false }
      : held
        ? { text: `${held} not on the roster yet`, begun: true }
        : null,
    exploration: !pb.explore
      ? o.heroes > 0
        ? { text: 'not rolled', begun: false }
        : null
      : pb.explore.location && !pb.location
        ? { text: 'the unusual place is not settled', begun: true }
        : null,
    duties:
      dutiesOpen + upkeepOpen + effects > 0
        ? {
            text: [
              upkeepOpen ? `${upkeepOpen} not paid` : null,
              dutiesOpen ? `${plural(dutiesOpen, 'duty', 'duties')} to settle` : null,
              // lasting effects and drugs ask for dice, not for a choice
              effects ? `${plural(effects, 'roll')} to make` : null,
            ]
              .filter(Boolean)
              .join(', '),
            begun: settled,
          }
        : null,
  };
}
