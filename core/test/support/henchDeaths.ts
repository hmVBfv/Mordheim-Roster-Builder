/* Intended difference (docs/behaviour-changes.md, "Tod eines Henchman nur einmal"). Legacy does not mark the death of a henchman written off on
   his card as carried out, and the results of the battle take a second man for it. Legacy runs as it is; the mark is taken off core's
   record, and for the results of the battle the link to the Fallen core would recognise him by, so everything else is still compared.
   What core does without this is tested in core/test/henchman-death-once.test.ts. */
import * as core from '../../src/index.ts';
import type { Casualty, Ctx, FallenRecord, WarbandState } from '../../src/index.ts';

/** What core made of a death on the card, with the marks of the casualty records as they were before it. */
export function withoutMark(before: WarbandState, after: WarbandState): WarbandState {
  const s = structuredClone(after);
  const was = new Map((before.campaign?.casualties ?? []).map((r) => [r.id, r.applied]));
  for (const r of (s.campaign?.casualties ?? []) as Casualty[]) {
    const old = was.get(r.id);
    if (old === undefined) delete r.applied;
    else r.applied = old;
  }
  return s;
}

/** The deaths of henchmen that are not marked, without their link to the Fallen: legacy carries them out again. */
export function deathsUnlinked(ctx: Ctx): Ctx {
  const s = structuredClone(ctx.s);
  const open = new Set(core.outstandingCasualties(ctx).map((r) => r.id));
  for (const r of (s.campaign?.casualties ?? []) as Casualty[]) {
    const f = r.fallenId != null ? (s.fallen as FallenRecord[] | undefined)?.[r.fallenId] : undefined;
    if (!open.has(r.id) || !f) continue;
    r.fallenId = null;
    delete r.fallenRef;
  }
  return core.ctxOf(ctx.data, s);
}
