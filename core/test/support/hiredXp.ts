/* Intended difference (docs/behaviour-changes.md, "Erfahrung für Hired Swords"): legacy gives Hired Swords none. For the award core gets the
   state without them, and they are put back, so everything else the award does is still compared. What core does with them is tested in
   core/test/hired-xp.test.ts. */
import * as core from '../../src/index.ts';
import type { Ctx, WarbandState } from '../../src/index.ts';

export function awardWithoutHires(ctx: Ctx, award: (c: Ctx) => WarbandState): WarbandState {
  if (!ctx.s.hired?.length) return award(ctx);
  return { ...award(core.ctxOf(ctx.data, { ...ctx.s, hired: [] })), hired: ctx.s.hired };
}
