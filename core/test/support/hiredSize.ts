/* Intended difference (docs/behaviour-changes.md, "Hired Swords beim Verkauf von Wyrdstone"): legacy counts every Hired Sword in the size the
   price is read from, core only one who stands in a Hero's place. For the comparison core gets the others added back, so the rest of the size,
   the price and the sale is still compared. What core does is tested in core/test/hired-size.test.ts. */
import * as core from '../../src/index.ts';
import type { Ctx, WarbandState } from '../../src/index.ts';

export function sizeWithHires(ctx: Ctx): number {
  return core.warbandSize(ctx) + (ctx.s.hired ?? []).filter((h) => !ctx.data.HIREDSWORDS[h.key]?.slot).length;
}

export function priceWithHires(ctx: Ctx, shards: unknown, size?: number | null): number {
  return core.wyrdPrice(ctx, shards, size ?? sizeWithHires(ctx));
}

export function sellWithHires(ctx: Ctx, round: number | null | undefined, shards: unknown): WarbandState {
  const models = sizeWithHires(ctx);
  const sold = core.sellWyrdstone(ctx, round, shards, { size: { models, band: core.wyrdSizeBand(models) } });
  if (sold === ctx.s) return sold;
  // given a size, core records its band too; legacy does not
  const s = structuredClone(sold) as WarbandState;
  const camp = s.campaign as unknown as { postbattle: Record<string, { wyrd: { band?: number } }> };
  delete camp.postbattle[round ?? core.pbRound(ctx)]!.wyrd.band;
  return s;
}
