/* The gate fee of a battle beyond the gates (K7: district `gateFee`). It is due before the battle; the app names it afterwards and books it
   only when the player says so – some pay it at the table. Booked, it is a find of the round like an upkeep, and can be taken back. */
import type { Ctx } from '../rules/context.ts';
import type { WarbandState } from '../state/types.ts';
import { gateFeeHint } from '../rules/districts.ts';
import { update } from '../warband/update.ts';
import { bookGoldOn } from './locationApply.ts';
import { postbattleOn, postbattleState, type Find } from './postbattle.ts';

const SOURCE = 'gatefee';

/** What was booked as the round's gate fee, null while nothing is. */
export function gateFeePaid(ctx: Ctx, round: number): number | null {
  const find = (postbattleState(ctx, round).finds ?? []).find((f) => f.source === SOURCE);
  return find ? 0 - (find.amount ?? 0) : null;
}

/** Books the round's gate fee; the state as it was where none is due or it is booked already. */
export function payGateFee(ctx: Ctx, round: number): WarbandState {
  const fee = gateFeeHint(ctx, round);
  if (!fee || gateFeePaid(ctx, round) != null) return ctx.s;
  const text = `Gate fee: ${fee.gc} gc for the fight at ${fee.places.join(' and ')}.`;
  return update(ctx, (d, c) => {
    const rec = postbattleOn(d, c, round);
    bookGoldOn(d, c, -fee.gc, text, SOURCE);
    const finds = rec.finds ?? [];
    finds.push({
      id: finds.reduce((n, f) => Math.max(n, f.id), 0) + 1,
      kind: 'gold',
      source: SOURCE,
      amount: -fee.gc,
      text,
    } satisfies Find);
    rec.finds = finds;
  });
}

/** Takes the booked gate fee back. */
export function undoGateFee(ctx: Ctx, round: number): WarbandState {
  const gc = gateFeePaid(ctx, round);
  if (gc == null) return ctx.s;
  return update(ctx, (d, c) => {
    const rec = postbattleOn(d, c, round);
    bookGoldOn(d, c, gc, 'Gate fee taken back', SOURCE);
    rec.finds = (rec.finds ?? []).filter((f) => f.source !== SOURCE);
  });
}
