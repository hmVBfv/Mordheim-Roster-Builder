/* A captive taken in a battle (Serious Injuries, 61 "Captured"): what his captors may do with him and what it does to each side's roster.

   "He may be ransomed at a price set by the captor or exchanged for one of their warband who is being held captive. Captives may be sold to
   slavers at a price of D6x5 gc. Undead may kill their captive and gain a new Zombie. The Possessed may sacrifice the prisoner. The leader of
   the warband will gain +1 Experience if they do so. Captives who are exchanged or ransomed retain all their weapons, armour and equipment; if
   captives are sold, killed or turned to Zombies, their weaponry, etc, is retained by their captors." (mordheimer.net, Campaigns)

   What was agreed lives on the server, once, with the battle; each player's app books its own side here. That a side was booked is read from
   its own save (`captiveBooked`; the owner's man is free or gone), so it is done once, on whichever device. */
import type { UnitDef } from '../data/types.ts';
import { totalModels, warbandMax } from '../rules/costs.ts';
import type { Ctx } from '../rules/context.ts';
import { ctxOf } from '../rules/context.ts';
import { leaderUid } from '../rules/profile.ts';
import type { Casualty, FallenRecord, LogEntry, StashItem, WarbandState } from '../state/types.ts';
import { bookOn, ensureLedger, syncTreasury } from '../trade/ledger.ts';
import { dismissWarrior } from '../trade/market.ts';
import { retypeCasualty } from '../warband/casualties.ts';
import { releaseCaptive } from '../warband/injury.ts';
import { campState, logEvent } from '../warband/log.ts';
import { recruitUnit } from '../warband/recruits.ts';
import { recruitStatus } from '../rules/validation.ts';
import { findModel, update } from '../warband/update.ts';
import { grantXpOn } from '../warband/xp.ts';
import { captiveBooked, captiveLossText, type CaptiveDealing, type CaptiveWay } from './captivity.ts';

/** The Zombie of a warband that has them (the Undead and their kin). */
function zombieOf(ctx: Ctx): UnitDef | undefined {
  return ctx.data.WARBANDS[ctx.s.wb as string]?.units.find((u) => u.name === 'Zombie');
}

/** The ways this warband has with a captive, in the order of the rule. */
export function captiveWays(ctx: Ctx): CaptiveWay[] {
  return [
    'ransom',
    'exchange',
    'sold',
    ...(zombieOf(ctx) ? (['zombie'] as const) : []),
    ...(ctx.s.wb === 'possessed' ? (['sacrificed'] as const) : []),
  ];
}

/** Why this way is not open to the warband now, or ''. */
export function captiveWayProblem(ctx: Ctx, way: CaptiveWay): string {
  if (!captiveWays(ctx).includes(way)) return 'not for this warband';
  if (way === 'zombie') {
    if (totalModels(ctx) >= warbandMax(ctx)) return `the warband is at its maximum of ${warbandMax(ctx)}`;
    if (recruitStatus(ctx, zombieOf(ctx)!.id)?.atMax) return 'the warband has all the Zombies it may have';
  }
  if (way === 'sacrificed' && leaderUid(ctx) == null) return 'the warband has no leader';
  return '';
}

/** Everything one of ours carries, as pieces in a stash: what his captors keep once he is sold or killed. The free dagger is nobody's gain. */
export function captiveGear(ctx: Ctx, uid: number): StashItem[] {
  if (!findModel(ctx.s, uid)) return [];
  const bare = { ...ctx.s, stash: { ...ctx.s.stash, items: [] } } as WarbandState;
  return dismissWarrior(ctxOf(ctx.data, bare), uid).stash?.items ?? [];
}

const DONE: Record<CaptiveWay, (d: CaptiveDealing) => string> = {
  ransom: (d) => `${d.from} paid ${d.gold} gc for ${d.name}, who goes home.`,
  exchange: (d) => `${d.name} (${d.from}) was exchanged.`,
  sold: (d) => `${d.name} (${d.from}) was sold to slavers for ${d.gold} gc.`,
  zombie: (d) => `${d.name} (${d.from}) was killed and rose as a Zombie.`,
  sacrificed: (d) => `${d.name} (${d.from}) was sacrificed.`,
};

/** The captors' side: gold, his equipment, the Zombie or the leader's experience, and the entry in the chronicle. Once: a dealing already
    booked, or a way not open to the warband, changes nothing. (An exchange also frees their own man: `releaseCaptive`.) */
export function bookCaptive(ctx: Ctx, deal: CaptiveDealing): WarbandState {
  if (captiveBooked(ctx.s, deal.id) || captiveWayProblem(ctx, deal.kind)) return ctx.s;
  const s0 = ensureLedger(ctx);
  let s = update(ctxOf(ctx.data, s0), (d, c) => {
    // ordinary income: the balance counts what has no other source
    if (deal.gold > 0)
      bookOn(d, c, 'adjust', deal.gold, {
        text: deal.kind === 'ransom' ? `Ransom for ${deal.name}` : `${deal.name} sold to slavers`,
      });
    if (deal.gear.length) {
      d.stash = d.stash ?? { wyrd: 0, gold: null, items: [] };
      d.stash.items = [...(d.stash.items ?? []), ...deal.gear.map((g) => ({ ...g, source: 'captive' }))];
    }
    if (deal.kind === 'sacrificed') grantXpOn(d, c, leaderUid(c), 1, `sacrificed ${deal.name}`);
    logEvent(d, 'captive', DONE[deal.kind](deal), { deal: deal.id, name: deal.name, gold: deal.gold });
    syncTreasury(d, c);
  });
  if (deal.kind === 'zombie') {
    const known = new Set((s.campaign?.log ?? []).map((e) => e.id));
    s = recruitUnit(ctxOf(ctx.data, s), zombieOf(ctx)!.id);
    // nobody was paid for him
    s = update(ctxOf(ctx.data, s), (d, c) => {
      const e = (campState(d).log as LogEntry[]).find((x) => !known.has(x.id) && x.type === 'recruit');
      if (e) {
        e.text = `${deal.name} (${deal.from}) joins as a Zombie.`;
        e.data = { ...e.data, cost: 0 };
      }
      syncTreasury(d, c);
    });
  }
  return s;
}

/** The owner's side of a dealing: he comes home, his ransom paid, or he is among the Fallen, with what became of him. `by`: his captors. */
export function endCaptivity(ctx: Ctx, uid: number, way: CaptiveWay, gold: number, by: string): WarbandState {
  if (way === 'ransom') return releaseCaptive(ctx, uid, { fate: 'ransomed', gold });
  if (way === 'exchange') return releaseCaptive(ctx, uid, { fate: 'exchanged' });
  const next = releaseCaptive(ctx, uid, { fate: 'lost' });
  if (next === ctx.s) return next;
  const why = captiveLossText(way, by);
  return update(ctxOf(ctx.data, next), (d, c) => {
    const fallen = (d.fallen as FallenRecord[]).at(-1);
    const cas = (campState(d).casualties as Casualty[]).find((x) => x.fallenRef != null && x.fallenRef === fallen?.id);
    if (cas) {
      cas.detail = `Captured and never returned: ${why}`;
      retypeCasualty(d, c, cas);
    }
    const told = (campState(d).log as LogEntry[]).findLast((e) => e.type === 'death' && e.data?.uid === uid);
    if (told) told.text = told.text.replace('never returned.', `never returned: ${why}.`);
  });
}

/** Both ends of an exchange in one warband's book: its own man comes home, the other's goes. */
export function bookExchange(
  ctx: Ctx,
  deal: { id: string; uid: number; captors: string; given: string },
): WarbandState {
  const home = endCaptivity(ctx, deal.uid, 'exchange', 0, deal.captors);
  return bookCaptive(ctxOf(ctx.data, home), {
    id: deal.id,
    kind: 'exchange',
    gold: 0,
    gear: [],
    name: deal.given,
    from: deal.captors,
  });
}
