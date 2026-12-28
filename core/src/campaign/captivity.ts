/* A captive (Serious Injuries, 61 "Captured"; the rule is in captives.ts): what is read of him without changing anything.

   Apart from captives.ts because Home asks it as the app starts ("Open for you"): what books a dealing brings the trade, the injuries and the
   recruiting along, and they are loaded later. So import nothing here that changes a warband. */
import type { Ctx } from '../rules/context.ts';
import { unitDef } from '../rules/lookup.ts';
import type { StashItem, WarbandState } from '../state/types.ts';
import { findModel } from '../warband/update.ts';

/** `ransom` and `exchange` need his warband's yes; the rest his captors decide alone. */
export type CaptiveWay = 'ransom' | 'exchange' | 'sold' | 'zombie' | 'sacrificed';
export const CAPTIVE_OFFERS: readonly CaptiveWay[] = ['ransom', 'exchange'];

/** What slavers pay: the D6 times this, in gc. */
export const SLAVER_GC = 5;

/** What was agreed or done, as the server keeps it. `gear`: what the captors keep of him. */
export interface CaptiveDealing {
  id: string;
  kind: CaptiveWay;
  /** The ransom, or what the slavers paid; 0 for the rest. */
  gold: number;
  gear: StashItem[];
  /** The captive, and the warband he is of. */
  name: string;
  from: string;
}

/** One of a warband's own men held captive: who he is and the server's battle he was taken in (null: none it knows). */
export interface HeldCaptive {
  uid: number;
  name: string;
  battleId: string | null;
}

/** The server's battle one of ours is held captive since: null when he is free, '' when it is none the server knows. */
export function captiveSince(s: WarbandState, uid: number): string | null {
  const held = findModel(s, uid)?.captive;
  if (!held) return null;
  const taken = (s.campaign?.casualties ?? []).find((c) => c.id === held.casualtyId);
  const battle = taken
    ? ((s.campaign?.battles ?? []) as { id?: unknown; serverId?: unknown }[]).find((b) => b.id === taken.battleId)
    : undefined;
  return typeof battle?.serverId === 'string' ? battle.serverId : '';
}

export function heldCaptives(ctx: Ctx): HeldCaptive[] {
  return ctx.s.models
    .filter((m) => m.captive)
    .map((m) => ({
      uid: m.uid,
      name: m.name || unitDef(ctx, m.uid_def)?.name || 'a warrior',
      battleId: captiveSince(ctx.s, m.uid) || null,
    }));
}

/** Has the captors' side of this dealing been written into the save? */
export const captiveBooked = (s: WarbandState, id: string): boolean =>
  (s.campaign?.log ?? []).some((e) => e.data?.deal === id);

const NEVER: Partial<Record<CaptiveWay, string>> = {
  sold: 'sold to slavers',
  zombie: 'killed and raised as a Zombie',
  sacrificed: 'sacrificed',
};
/** How a captive was lost, in words: "sold to slavers by Clan Skrittle"; '' for a way that brings him home. */
export const captiveLossText = (way: CaptiveWay, by: string): string => (NEVER[way] ? `${NEVER[way]} by ${by}` : '');
