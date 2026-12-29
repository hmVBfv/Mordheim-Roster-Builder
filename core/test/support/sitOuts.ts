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

/* Intended difference (docs/behaviour-changes.md, "Grund fürs Aussetzen wird nicht geraten"). A warrior who has games to miss and no reason:
   legacy takes an Old Battle Wound among his injuries for it, else it names none; core writes "not taking part". Only the lines of this serving
   for such a warrior are put back the way legacy words them. */
function asLegacyWords(before: WarbandState, after: WarbandState): WarbandState {
  const silent = before.models.filter((m) => (Number(m.miss) || 0) > 0 && !m.missWhy);
  if (!silent.length) return after;
  const s = structuredClone(after);
  const had = new Set((before.campaign?.log ?? []).map((e) => e.id));
  for (const e of s.campaign?.log ?? []) {
    const m = e.type === 'missed' && !had.has(e.id) ? silent.find((x) => x.uid === e.data?.uid) : undefined;
    if (!m || !e.text.includes(' sat out the battle (not taking part).') || e.data?.remaining === undefined) continue;
    const why = (m.inj ?? []).map((j) => (j.name || j.code) as string).find((x) => /old battle wound/i.test(x));
    e.text = e.text.replace(' (not taking part)', why ? ` (${why})` : '');
  }
  return s;
}

/** A stage closed as legacy does it: the games to miss served, then the stage. */
export const serveAndAdvance = (ctx: Ctx, today: string): WarbandState => {
  const before = gamesFromEarlier(ctx);
  const served = core.serveSitOuts(before, Number(ctx.s.campaign?.round) || 0);
  return core.advanceRound(withState(ctx, asLegacyWords(before.s, served)), today);
};

/** The warband with nobody missing a game, for the exploration dice. */
export function noGamesToMiss(ctx: Ctx): Ctx {
  const s = structuredClone(ctx.s);
  for (const rec of Object.values((s.campaign?.postbattle ?? {}) as Record<string, core.PostBattleState>))
    delete rec.satOut;
  for (const m of s.models) m.miss = 0;
  return withState(ctx, s);
}
