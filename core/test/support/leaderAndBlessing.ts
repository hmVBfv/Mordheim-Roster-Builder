/* Two places where core's warnings differ from the legacy app on purpose (docs/behaviour-changes.md): the D6 for a successor, and the
   Tainted One's hint that names the Blessing of Nurgle instead of a mutation. */
import { leaderTie, type Ctx } from '../../src/index.ts';

const TIE =
  /^Leader slain: .+ are equal in Leadership and experience – roll a D6 and choose who takes command \(“Make leader”\)\.$/;
const BLESSING = /: needs at least 1 Blessing of Nurgle\.$/;

export function withLegacyLeaderWarnings(ctx: Ctx, warnings: string[]): string[] {
  const tied = leaderTie(ctx).length > 0;
  return warnings
    .filter((w) => !(tied && TIE.test(w)))
    .map((w) => (ctx.s.wb === 'carnival' ? w.replace(BLESSING, ': Mutant needs at least 1 mutation.') : w));
}
