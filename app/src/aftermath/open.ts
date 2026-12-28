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

/** Advances earned and not rolled yet: of Heroes, Henchman groups and Hired Swords (Dramatis Personae gain none). */
export function advancesNotRolled(ctx: core.Ctx): number {
  const due = (a: { earned: number; applied: number } | null) => (a ? Math.max(0, a.earned - a.applied) : 0);
  const men = ctx.s.models.reduce((n, m) => {
    const a = core.advanceStatus(ctx, m);
    return n + (a?.noxp ? 0 : due(a));
  }, 0);
  return (ctx.s.hired ?? []).reduce((n, rec) => {
    const e = ctx.data.HIREDSWORDS[rec.key];
    return n + (e ? due(core.hsAdvanceStatus(ctx, rec, e)) : 0);
  }, men);
}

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
  // an advance is rolled on the roster, so it can stay open long after the experience was granted: it is named with that step
  const advances = advancesNotRolled(ctx);
  const due = [
    !o.xpAwarded ? 'not granted' : held ? `${held} not on the roster yet` : null,
    advances ? `Advances: ${advances} not rolled` : null,
  ]
    .filter(Boolean)
    .join('; ');

  const duties = [...core.dutiesDue(ctx, round), ...core.rollDutiesDue(ctx, round).filter((d) => !d.blocked)];
  // the drugs and curses that ask right after the battle belong to the injuries
  const effects = core.effectTestsDue(ctx, round).filter((l) => l.when === 'after').length;
  const dutiesOpen = duties.filter((d) => !d.resolved).length;
  const upkeep = core.upkeepDue(ctx, round);
  const upkeepOpen = upkeep.filter((u) => !u.paid).length;
  const settled = duties.some((d) => d.resolved) || upkeep.some((u) => u.paid) || !!pb.upkeep?.dismissed.length;

  // the shards of a won battle at a rich district are rolled in the exploration step, beside its own dice
  const shards = core.winShardsDue(ctx, round);
  const shardsOf = [...new Set(shards.filter((l) => !l.taken).map((l) => l.name))];
  const exploring = [
    !pb.explore
      ? o.heroes > 0
        ? 'not rolled'
        : null
      : pb.explore.location && !pb.location
        ? 'the unusual place is not settled'
        : null,
    shardsOf.length ? `shards for ${shardsOf.join(' and ')} not rolled` : null,
  ]
    .filter(Boolean)
    .join(', ');

  const injuries = [
    o.toRoll > 0 ? `${plural(o.toRoll, 'injury', 'injuries')} to roll` : null,
    // lasting effects and drugs ask for dice
    effects ? `${plural(effects, 'roll')} to make` : null,
  ]
    .filter(Boolean)
    .join(', ');

  return {
    injuries: injuries
      ? {
          text: injuries,
          begun: o.rolled > 0 || core.effectRolls(ctx, round).some((r) => core.effectRollWhen(ctx.data, r) === 'after'),
        }
      : null,
    experience: due ? { text: due, begun: o.xpAwarded } : null,
    exploration: exploring ? { text: exploring, begun: !!pb.explore || shards.some((l) => l.taken) } : null,
    duties:
      dutiesOpen + upkeepOpen > 0
        ? {
            text: [
              upkeepOpen ? `${upkeepOpen} not paid` : null,
              dutiesOpen ? `${plural(dutiesOpen, 'duty', 'duties')} to settle` : null,
            ]
              .filter(Boolean)
              .join(', '),
            begun: settled,
          }
        : null,
  };
}
