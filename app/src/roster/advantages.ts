/* The standing advantages of a warband (`campaign.perks`, N8): what it won at a place of the Exploration chart and keeps until it is used, or
   for good. Read here for the roster and the card of the Hero who has one; how they come and go is core's (locationApply.ts, explore.ts). */
import * as core from '@mordheim/core';

export interface AdvantageView {
  name: string;
  text: string;
  used: boolean;
  /** "Combat manual", "The straggler's insight (used)". */
  label: string;
  /** Where it comes from: "Fighting arena, battle 3"; "" when nothing is known. */
  from: string;
  /** The Hero it belongs to, by his name now; null for one of the whole warband. */
  hero: string | null;
  /** It belonged to a Hero who is no longer in the warband. */
  heroGone: boolean;
}

/* The saved advantage has its rule but no name. One that is not listed here goes by the place it was found at. */
const NAMES: Record<string, string> = {
  straggler: "The straggler's insight",
  favour: 'A favour returned',
  'blessed-weapon': 'Blessed weapon',
  'graveyard-hate': 'Hatred for the graveyard',
  'catacombs-battle': 'Through the catacombs',
  'alchemist-notebook': "Alchemist's notebook",
  freetrader: 'Symbol of the Freetraders',
  'catacombs-entrance': 'Entrance to the Catacombs',
  'combat-manual': 'Combat manual',
};

/** The place is left out where the advantage is called by it. */
function origin(place: string | undefined, round: number): string {
  if (round <= 0) return place ?? '';
  return place ? `${place}, battle ${round}` : `Battle ${round}`;
}

/** Those still to be used first, each part in the order they were won. With `uid` only those of that Hero. */
export function advantageViews(ctx: core.Ctx, uid?: number): AdvantageView[] {
  const perks = (ctx.s.campaign?.perks ?? []).filter((p) => uid == null || p.uid === uid);
  return [...perks.filter((p) => !p.used), ...perks.filter((p) => p.used)].map((p) => {
    const place = ctx.data.PB_LOCATIONS.find((l) => l[0] === p.key)?.[1];
    const name = (Object.hasOwn(NAMES, p.id) ? NAMES[p.id] : undefined) ?? place ?? 'Standing advantage';
    const hero = p.uid != null ? ctx.s.models.find((m) => m.uid === p.uid) : undefined;
    return {
      name,
      text: p.text,
      used: !!p.used,
      label: p.used ? `${name} (used)` : name,
      from: origin(place?.toLowerCase() === name.toLowerCase() ? undefined : place, p.round),
      hero: hero ? core.modelLabel(ctx, hero) : null,
      heroGone: p.uid != null && !hero,
    };
  });
}
