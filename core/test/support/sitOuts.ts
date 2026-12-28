/* Intended difference (docs/behaviour-changes.md, "Aussetzer zählen zur richtigen Schlacht"). Legacy does not know which battle games to miss
   come from: whoever has one sits out, and the game is served when the stage closes. Legacy runs as it is; core gets the state under which
   its rule comes to the same – hurt in an earlier battle, and the battle counted just before the stage closes – so everything else these
   actions do is still compared. Legacy's exploration dice do not know games to miss at all: they are compared for a warband that has none.
   What core does otherwise is tested in core/test/sit-outs.test.ts. */
import * as core from '../../src/index.ts';
import type { Ctx, WarbandState } from '../../src/index.ts';

const withState = (ctx: Ctx, s: WarbandState): Ctx => core.ctxOf(ctx.data, s);

/** The current round has no record of who sat out, and every game to miss comes from an earlier battle. */
export function gamesFromEarlier(ctx: Ctx): Ctx {
  const s = structuredClone(ctx.s);
  const round = Number(s.campaign?.round) || 0;
  const rec = (s.campaign?.postbattle as Record<string, core.PostBattleState> | undefined)?.[round];
  if (rec) delete rec.satOut;
  for (const m of s.models) if ((Number(m.miss) || 0) > 0) m.missFrom = round - 1;
  return withState(ctx, s);
}

/** A stage closed as legacy does it: the games to miss served, then the stage. */
export const serveAndAdvance = (ctx: Ctx, today: string): WarbandState =>
  core.advanceRound(
    withState(ctx, core.serveSitOuts(gamesFromEarlier(ctx), Number(ctx.s.campaign?.round) || 0)),
    today,
  );

/** The warband with nobody missing a game, for the exploration dice. */
export function noGamesToMiss(ctx: Ctx): Ctx {
  const s = structuredClone(ctx.s);
  for (const rec of Object.values((s.campaign?.postbattle ?? {}) as Record<string, core.PostBattleState>))
    delete rec.satOut;
  for (const m of s.models) m.miss = 0;
  return withState(ctx, s);
}
