/* Intended difference (docs/behaviour-changes.md, "Mutationen auf der Karte", reports #279/#280): core's Tabletop Simulator card names a
   warrior's mutations with their rules among his special rules; legacy's does not. Exactly those lines are taken out of core's card before
   the two are compared – the rest of the card must read the same. */
import * as core from '../../src/index.ts';
import type { Ctx, Model } from '../../src/index.ts';

export function legacyTtsText(ctx: Ctx, m: Model): string {
  let text = core.ttsText(ctx, m);
  for (const [n, t] of core.mutationRulesFor(ctx, m)) text = text.replace(`• ${t ? `${n}: ${t}` : n}\n`, '');
  // a card with no other rule says so
  return text.replace('Special Rules:[-]\n[5ACFFF]Equipment', 'Special Rules:[-]\nNone\n[5ACFFF]Equipment');
}
