/* The post-battle sequence and selling wyrdstone (legacy app.js PB_LINK …
   pbExploreDice, WYRD_PRICE … wyrdPrice, pbSetStepDone, pbSellWyrd,
   pbClearWyrd). A guided checklist, not a dice roller: the steps unlock in
   the rulebook's order; the wyrdstone sale only reads a price from a table. */
import type { CampaignState, Model, RareHolding, WarbandState, LastingEffect, HireRecord } from '../state/types.ts';
import type { Ctx } from '../rules/context.ts';
import type { GameData } from '../data/types.ts';
import { goldTreasury, isHeroModel } from '../rules/costs.ts';
import { bookOn } from '../trade/ledger.ts';
import { unitDef } from '../rules/lookup.ts';
import { houseRules } from '../state/house.ts';
import { campState, logEvent } from '../warband/log.ts';
import { update, type WarbandDraft } from '../warband/update.ts';

const camp = (ctx: Ctx): CampaignState => ctx.s.campaign ?? {};

/* ---- the post-battle sequence ---- */

/** Deep links to the relevant section on mordheimer.net. */
export const PB_LINK = {
  injuries: 'https://mordheimer.net/docs/campaigns#serious-injuries',
  experience: 'https://mordheimer.net/docs/tools#2-allocate-experience',
  exploration: 'https://mordheimer.net/docs/campaigns/income#exploration-chart',
  wyrdstone: 'https://mordheimer.net/docs/tools#4-sell-wyrdstone',
  veterans: 'https://mordheimer.net/docs/tools#5-check-available-veterans',
  rare: 'https://mordheimer.net/docs/tools#6-make-rarity-rolls-and-buy-rare-items',
  dramatis: 'https://mordheimer.net/docs/tools#7-look-for-dramatis-personae',
  recruits: 'https://mordheimer.net/docs/tools#8-hire-new-recruits--buy-common-items',
  equipment: 'https://mordheimer.net/docs/tools#9-reallocate-equipment',
  rating: 'https://mordheimer.net/docs/tools',
} as const;

/** The rulebook's steps in their fixed order: [key, title, link]. */
export const PB_STEPS: readonly (readonly [string, string, string])[] = [
  ['injuries', 'Injuries', PB_LINK.injuries],
  ['experience', 'Experience', PB_LINK.experience],
  ['exploration', 'Exploration', PB_LINK.exploration],
  ['wyrdstone', 'Sell wyrdstone', PB_LINK.wyrdstone],
  ['veterans', 'Available veterans', PB_LINK.veterans],
  ['rare', 'Rare items', PB_LINK.rare],
  ['dramatis', 'Dramatis Personae', PB_LINK.dramatis],
  ['recruits', 'Recruits & common items', PB_LINK.recruits],
  ['equipment', 'Reallocate equipment', PB_LINK.equipment],
  ['rating', 'Warband rating', PB_LINK.rating],
];
export const PB_ORDER: readonly string[] = PB_STEPS.map((s) => s[0]);

export interface WyrdSale {
  done: boolean;
  shards: number;
  gc: number;
  size: number;
  /** The price band used (0 = 1–3 warriors …), where it was lowered (N9). */ band?: number;
  /** What a Hired Sword changed the price by (the Cathayan Merchant). */ adjust?: number;
}
/** A roll made for a step, with where it came from (ADR 0032): typed in from
    the table, or rolled in the app. `value` holds one number per die. */
export interface Rolled {
  value: number[];
  by: 'entered' | 'app';
}

/** One thing a step brought in or cost, with its origin (ADR 0032): the
    statistics and the round's balance are made from these. */
export interface Find {
  /** Unique within the round's `finds`; never reused. */
  id: number;
  kind: 'gold' | 'wyrd' | 'item' | 'exp' | 'note';
  /** Where it came from: 'explore', 'location:<key>', 'scenario', 'wyrdstone', 'upkeep', … */
  source: string;
  /** Gold, shards or experience; negative when it cost something. */
  amount?: number;
  /** The stash key of an item (as StashItem.key) and how many. */
  item?: string;
  qty?: number;
  /** List price of one piece in gc, for the value of what was found. */
  worth?: number;
  /** The warrior concerned (model uid, or a Hired Sword's uid). */
  uid?: number | string;
  /** The held experience entry (xp ledger id) a find of kind 'exp' made, so it can be taken back. */
  xpId?: number;
  /** A place did something to a Hero: he misses the next game, or is lost for good. */
  act?: 'miss' | 'lose';
  text: string;
}

/** What a round's post-battle sequence has recorded. Every field but `done` and `wyrd` is new in ADR 0032 and optional:
    older rounds hold only those two and are never recalculated. */
export interface EffectRoll {
  /** `effect:<id>`, `drug:<drug>:<who>`, `supply:…`, `wound:…`, `tarot:…` or `rune:<uid>#<n>`. */
  id: string;
  text: string;
  roll?: Rolled;
  /** The effect as it was before (null: it did not exist) and where it sits. */
  before?: LastingEffect | null;
  /** Where it sits (core EffectTarget). */
  target?: unknown;
  /** The effect the roll changed or added. */
  effectId?: number;
  /** An effect passed on to another warrior. */
  passed?: number;
  /** Somebody died or left: only the editor's Undo brings him back. */
  gone?: boolean;
  /** Rolled before the next battle, or after this one (absent in older records: read from the id and the effect). */
  when?: 'before' | 'after';
  /** Outside a campaign: the roll was for a battle that is over, so it is open again (nextFreeBattle). */
  past?: boolean;
  /** The game to miss the roll gave him, and why he was missing games before. */
  miss?: { uid: number; why?: string };
  /** What came of the Tarot cards: only a passed test helps in the exploration after that battle. */
  tarot?: 'none' | 'passed' | 'failed';
  /** A rune fumbled: the item it destroyed, to give back with the roll. */
  broken?: { uid: number; item: string; rare?: RareHolding };
}

export interface PostBattleState {
  done: Record<string, boolean>;
  wyrd: WyrdSale | null;
  explore?: { rolled: Rolled; kept: number[]; total: number; shards: number; location: string | null; used?: string[] };
  xp?: { underdog?: number; scenario?: { uid: number | string; amount: number; reason: string }[] };
  upkeep?: {
    paid: { uid: string; gc: number }[];
    dismissed: string[];
    /** Whom the upkeep step sent away, as he was, so that he can be taken back. */
    dismissedRecords?: { kind: 'hs' | 'dp'; record: HireRecord }[];
  };
  finds?: Find[];
  /** The duties of the warband settled this round (Always Hungry …) and whether the phase is done. */
  duties?: {
    resolved: { id: string; option: string; gc: number }[];
    done?: boolean;
    /** Rules that ask for a roll (Eye of the Gods, Slick Operator): the dice, the total and what came of it. */ rolled?: {
      id: string;
      rolls: Rolled[];
      total: number;
      outcome: string;
      text: string;
      /** The model it concerned, and the Mark the warband had before. */ uid?: number;
      prevMark?: string;
    }[];
  };
  /** Who sat the round's battle out because of games to miss (uids), written when the battle is counted (countBattle): the games are served by
      then and no longer say it. */
  satOut?: number[];
  /** Of those, who sat out for games to miss alone (not a captive, not kept away): the campaign's two choices are about them. */
  satOutGames?: number[];
  /** Of those, who may do nothing at all while he recovers (`DOES_NOTHING`). */
  satOutLaidUp?: number[];
  /** The rolls for lasting effects and drugs settled this round, with what they changed so that they can be taken back. */
  effects?: EffectRoll[];
  /** The place of the Exploration chart taken this round (N8) and the answers it was resolved with. */
  location?: { key: string; answers: Record<string, number | number[] | boolean | string> };
  [key: string]: unknown;
}

/** The round the sequence belongs to: the latest battle's, else the current stage. */
export function pbRound(ctx: Ctx): number {
  const c = camp(ctx);
  const rs = (c.battles ?? []).map((b) => Number(b.round) || 0);
  const latest = rs.length ? Math.max(...rs) : 0;
  return Math.max(latest, Number(c.round) || 0);
}

/** Progress of one round's sequence (empty if not started). */
export function postbattleState(ctx: Ctx, round?: number | null): PostBattleState {
  const r = round == null ? pbRound(ctx) : round;
  const st = (camp(ctx).postbattle as Record<string, PostBattleState> | undefined)?.[r];
  return st ? { ...st, done: st.done ?? {} } : { done: {}, wyrd: null };
}

export function pbStepDone(ctx: Ctx, step: string, round?: number | null): boolean {
  return !!postbattleState(ctx, round).done[step];
}

/** Steps completed from the top without a gap — the one after is active. */
export function pbActiveStep(ctx: Ctx, round?: number | null): number {
  const d = postbattleState(ctx, round).done;
  let i = 0;
  while (i < PB_ORDER.length && d[PB_ORDER[i] as string]) i++;
  return i;
}

/** The warband as it went into the round's battle; undefined in doubt – that stage was never closed, or the round has more than one
    battle. */
export function stageBeforeBattle(ctx: Ctx, round: number): Partial<WarbandState> | undefined {
  const c = camp(ctx);
  if ((c.battles ?? []).filter((b) => Number(b.round) === round).length > 1) return undefined;
  return (c.snapshots?.[String(round - 1)] as { state?: Partial<WarbandState> } | undefined)?.state;
}

/** Who joined only after the round's battle and so owes nothing for it (mordheimer.net: the upkeep is paid after each battle he fights): not on
    the roster of the stage closed when the battle was taken over. In doubt – that stage was never closed, or the round has more than one
    battle – nobody did. `key`: a hireling's, as his uid may be given again after he was sent away. */
export function joinedAfterBattle(ctx: Ctx, round: number): (uid: number | string, key?: string) => boolean {
  const before = stageBeforeBattle(ctx, round);
  if (!before) return () => false;
  const models = new Set((before.models ?? []).map((m) => m.uid));
  const hires = new Set([...(before.hired ?? []), ...(before.dp ?? [])].map((h) => `${h.uid}:${h.key}`));
  const dismissed = new Set(postbattleState(ctx, round).upkeep?.dismissed ?? []);
  return (uid, key) => (typeof uid === 'number' ? !models.has(uid) : !hires.has(`${uid}:${key}`) || dismissed.has(uid));
}

/** Did we win a battle this round? Our side (key 'me'), else the old single outcome. */
export function pbWonThisRound(ctx: Ctx, round?: number | null): boolean {
  const r = round == null ? pbRound(ctx) : round;
  return (camp(ctx).battles ?? [])
    .filter((b) => Number(b.round) === r)
    .some((b) => {
      const sides = b.sides as { key?: string; outcome?: string }[] | undefined;
      if (Array.isArray(sides) && sides.length) {
        const me = sides.find((s) => s.key === 'me');
        if (me) return /victor/i.test(me.outcome || '');
      }
      return /victor/i.test((b.outcome as string) || '');
    });
}

/** Our warriors taken out of action this round (whatever the injury roll said). */
export function pbHeroesOOA(ctx: Ctx, round?: number | null): Set<number> {
  const r = round == null ? pbRound(ctx) : round;
  const s = new Set<number>();
  for (const x of camp(ctx).casualties ?? [])
    if (x.round === r && x.victim && x.victim.uid != null) s.add(x.victim.uid);
  return s;
}

/** Did the protocol of this round's battle show him in it, going down or putting someone down? */
const inBattle = (s: WarbandState, uid: number, round: number): boolean =>
  (s.campaign?.casualties ?? []).some((c) => c.round === round && (c.victim?.uid === uid || c.attacker?.uid === uid));

/** Did he sit out the battle of this round? Once the battle is counted its record says who was out. Before that: a captive since an earlier
    round did (who was captured after this battle fought in it), as did one kept away until switched back whom the protocol does not show in it,
    and one with games to miss from an earlier round. "Misses the next game" means the next battle of his own warband: an injury of battle N
    keeps him out of the ones after it, never out of N itself. Games without a round came up in the current stage, so not before this battle. */
export function satOutBattle(s: WarbandState, m: Model, round: number): boolean {
  const recorded = (s.campaign?.postbattle as Record<string, PostBattleState> | undefined)?.[round]?.satOut;
  if (recorded) return recorded.includes(m.uid);
  if (m.captive && Number(m.captive.round) < round) return true;
  if (m.sitsOut && !inBattle(s, m.uid, round)) return true;
  return (Number(m.miss) || 0) > 0 && m.missFrom != null && Number(m.missFrom) < round;
}

/* What a Hero who sat a battle out may still do after it. The wording leaves it open ("survives without going out of action";
   "warriors taken out of action during the last battle may not look for rare items"), so each campaign chooses (Rob, 28.12.2026):
   the house rules `satOutExplores` and `satOutNoSearch`. As played without them: no exploration die, but he may search. */

/** The injuries whose own text forbids everything while he recovers, whatever the campaign chose. 35, Deep Wound: "He may do
    nothing at all while recovering." */
const DOES_NOTHING: readonly string[] = ['35'];

/** Is he recovering from one of them, or did he sit this round's battle out because of one? */
export function pbLaidUp(ctx: Ctx, m: Model, round: number): boolean {
  if (postbattleState(ctx, round).satOutLaidUp?.includes(m.uid)) return true;
  return (Number(m.miss) || 0) > 0 && DOES_NOTHING.some((code) => m.missWhy === ctx.data.INJEN[code]);
}

/** Did he sit out this round's battle for games to miss alone? A captive and one kept away until switched back are not asked about. */
function satOutForGames(s: WarbandState, m: Model, round: number): boolean {
  if (!satOutBattle(s, m, round)) return false;
  const games = (s.campaign?.postbattle as Record<string, PostBattleState> | undefined)?.[round]?.satOutGames;
  // not counted yet (or counted before this was kept): what keeps him away now tells
  return games ? games.includes(m.uid) : !m.captive && !m.sitsOut;
}

/** Does this Hero stay out of the round's exploration for a battle he sat out, or because he may do nothing? (Out of action is
    asked separately, `pbHeroesOOA`.) */
export function pbStaysHome(ctx: Ctx, m: Model, round: number): boolean {
  if (pbLaidUp(ctx, m, round)) return true;
  if (!satOutBattle(ctx.s, m, round)) return false;
  return !(houseRules(ctx.s).satOutExplores && satOutForGames(ctx.s, m, round));
}

/** Why a Hero may not search for rare items in this round for what kept him away, or null. */
export function satOutSearchBlock(ctx: Ctx, m: Model, round: number): string | null {
  if (pbLaidUp(ctx, m, round)) return 'Deep Wound: he may do nothing while recovering';
  if (!houseRules(ctx.s).satOutNoSearch) return null;
  // a stage without a battle yet: nothing has been sat out
  if (!(camp(ctx).battles ?? []).some((b) => Number(b.round) === round)) return null;
  return satOutForGames(ctx.s, m, round) ? 'sat the battle out' : null;
}

/** The Heroes who may search for wyrdstone, by name: who was not taken out of action and did not stay at home (`pbStaysHome`). */
export function pbSearchingHeroes(ctx: Ctx, round?: number | null): string[] {
  const r = round == null ? pbRound(ctx) : round;
  const ooa = pbHeroesOOA(ctx, r);
  return ctx.s.models
    .filter((m) => isHeroModel(ctx, m) && !ooa.has(m.uid) && !pbStaysHome(ctx, m, r))
    .map((m) => (m.name || unitDef(ctx, m.uid_def)?.name) as string);
}

/** Exploration dice from the roster: one per searching Hero, one for a win,
    at most six (dice from skills and equipment come on top). */
export function pbExploreDice(
  ctx: Ctx,
  round?: number | null,
): { survivors: number; winDie: number; base: number; capped: number } {
  const survivors = pbSearchingHeroes(ctx, round).length;
  const winDie = pbWonThisRound(ctx, round) ? 1 : 0;
  const base = survivors + winDie;
  return { survivors, winDie, base, capped: Math.min(6, base) };
}

/* ---- wyrdstone (mordheimer, Income) ----
   The TOTAL gold for selling that many shards at once (1..8, the last row
   covering 8 or more), by warband size band. */
export const WYRD_PRICE: readonly (readonly number[])[] = [
  [45, 40, 35, 30, 30, 25],
  [60, 55, 50, 45, 40, 35],
  [75, 70, 65, 60, 55, 50],
  [90, 80, 70, 65, 60, 55],
  [110, 100, 90, 80, 70, 65],
  [120, 110, 100, 90, 80, 70],
  [145, 130, 120, 110, 100, 90],
  [155, 140, 130, 120, 110, 100],
];
export const WYRD_BANDS: readonly (readonly [number, string])[] = [
  [3, '1–3'],
  [6, '4–6'],
  [9, '7–9'],
  [12, '10–12'],
  [15, '13–15'],
  [99, '16+'],
];

export function wyrdSizeBand(n: unknown): number {
  const v = Number(n) || 0;
  for (let i = 0; i < WYRD_BANDS.length; i++) if (v <= (WYRD_BANDS[i] as readonly [number, string])[0]) return i;
  return WYRD_BANDS.length - 1;
}

/** The experience a warrior earns for fighting a warband that rates this much higher than his own (Campaigns: Experience, Underdogs);
    nothing when the enemy is not higher. */
export function underdogBonus(data: GameData, difference: number): number {
  const d = Number(difference) || 0;
  if (d <= 0) return 0;
  for (const [from, to, bonus] of data.PB_UNDERDOG) if (d >= from && (to == null || d <= to)) return bonus;
  return 0;
}

/** The bonus of one warband against several (Rob, 13.11.2026): each opponent is compared on its own, and the warband takes the largest
    gap to a higher-rated one. `own` and `others` are warband ratings. */
export function underdogAgainst(data: GameData, own: number, others: readonly number[]): number {
  let best = 0;
  for (const r of others) best = Math.max(best, underdogBonus(data, (Number(r) || 0) - (Number(own) || 0)));
  return best;
}

/** The size wyrdstone is sold for. A Hired Sword does not count, unless he stands in a Hero's place (Priest of Morr, Wolf Priest). */
export function warbandSize(ctx: Ctx): number {
  let n = ctx.s.models.reduce((s, m) => {
    const d = unitDef(ctx, m.uid_def);
    return s + (d && d.t === 'hen' ? Number(m.qty) || 1 : 1);
  }, 0);
  n += (ctx.s.hired ?? []).filter((h) => ctx.data.HIREDSWORDS[h.key]?.slot).length + (ctx.s.dp ?? []).length;
  return n;
}

/** The price of selling `shards` at a given size: the models counted and the band of the price chart (which may be lower than the models give). */
export function priceAt(_ctx: Ctx, shards: unknown, size: { models: number; band: number }): number {
  const n = Math.max(1, Math.min(8, Number(shards) || 1));
  const band = Math.max(0, Math.min(WYRD_BANDS.length - 1, size.band));
  return (WYRD_PRICE[n - 1] as readonly number[])[band] as number;
}

export function wyrdPrice(ctx: Ctx, shards: unknown, size?: number | null): number {
  const n = Math.max(1, Math.min(8, Number(shards) || 1));
  const band = wyrdSizeBand(size == null ? warbandSize(ctx) : size);
  return (WYRD_PRICE[n - 1] as readonly number[])[band] as number;
}

/* ---- the post-battle sequence ---- */

/** The round's record on a draft, made if it is not there yet. */
export function postbattleOn(d: WarbandDraft, c: Ctx, round?: number | null): PostBattleState {
  const camp = campState(d) as CampaignState & { postbattle?: Record<string, PostBattleState> };
  if (!camp.postbattle) camp.postbattle = {};
  const r = round == null ? pbRound(c) : round;
  if (!camp.postbattle[r]) camp.postbattle[r] = { done: {}, wyrd: null };
  const s = camp.postbattle[r] as PostBattleState;
  if (!s.done) s.done = {};
  return s;
}

/** Ticks a step off (only when every step before it is done) or back (only
    when nothing after it is done), so the order holds both ways. */
export function setPostBattleStep(ctx: Ctx, step: string, on: boolean, round?: number | null): WarbandState {
  const idx = PB_ORDER.indexOf(step);
  if (idx < 0) return ctx.s;
  const r = round == null ? pbRound(ctx) : round;
  const done =
    (ctx.s.campaign as { postbattle?: Record<string, PostBattleState> } | undefined)?.postbattle?.[r]?.done ?? {};
  if (on) {
    for (let k = 0; k < idx; k++) if (!done[PB_ORDER[k] as string]) return ctx.s;
  } else {
    for (let k = idx + 1; k < PB_ORDER.length; k++) if (done[PB_ORDER[k] as string]) return ctx.s;
  }
  return update(ctx, (d, c) => {
    const st = postbattleOn(d, c, r);
    if (on) st.done[step] = true;
    else delete st.done[step];
  });
}

export interface SellOptions {
  /** The size to sell at (N9): the models counted and the price band, which special rules may lower. */
  size?: { models: number; band: number };
  /** A Hired Sword's change of the price (the Cathayan Merchant), in gc, with the words for the record. */
  adjust?: { gc: number; text: string };
}

/** Sells wyrdstone once per sequence: the gold goes to the treasury (a booking naming its origin when the ledger is kept), the shards leave
    the stash, and the sale is recorded – with a find – so it can be undone. */
export function sellWyrdstone(
  ctx: Ctx,
  round: number | null | undefined,
  shards: unknown,
  opts: SellOptions = {},
): WarbandState {
  const r = round == null ? pbRound(ctx) : round;
  const sold = (ctx.s.campaign as { postbattle?: Record<string, PostBattleState> } | undefined)?.postbattle?.[r]?.wyrd;
  if (sold && sold.done) return ctx.s;
  const have = Number((ctx.s.stash || {}).wyrd) || 0;
  const n = Math.max(1, Math.min(have, Number(shards) || 0));
  if (have < 1 || n < 1) return ctx.s;
  return update(ctx, (d, c) => {
    const st = postbattleOn(d, c, r);
    const models = opts.size?.models ?? warbandSize(c);
    const base = opts.size ? priceAt(c, n, opts.size) : wyrdPrice(c, n, models);
    const adj = opts.adjust ? Math.round(opts.adjust.gc) : 0;
    const gc = Math.max(0, base + adj);
    d.stash = d.stash || { wyrd: 0, gold: null, items: [] };
    const text = `Sold ${n} wyrdstone shard${n === 1 ? '' : 's'} for ${gc} gc${adj ? ` (${opts.adjust!.text})` : ''}.`;
    if (Array.isArray(d.ledger)) {
      const e = bookOn(d, c, 'adjust', gc, { text });
      if (e) e.source = 'wyrdstone';
    } else d.stash.gold = goldTreasury(c) + gc;
    d.stash.wyrd = have - n;
    st.wyrd = {
      done: true,
      shards: n,
      gc,
      size: models,
      ...(opts.size ? { band: opts.size.band } : {}),
      ...(adj ? { adjust: adj } : {}),
    };
    st.finds = [
      ...(st.finds ?? []).filter((f) => f.source !== 'wyrdstone'),
      {
        id: (st.finds ?? []).reduce((m, f) => Math.max(m, f.id), 0) + 1,
        kind: 'gold',
        source: 'wyrdstone',
        amount: gc,
        text,
      },
    ];
    logEvent(d, 'income', text, { round });
  });
}

/** Takes a sale back: the gold leaves the treasury (a booking that cancels it, with the ledger), the shards return, the find goes. */
export function undoWyrdstoneSale(ctx: Ctx, round?: number | null): WarbandState {
  const r = round == null ? pbRound(ctx) : round;
  const w = (ctx.s.campaign as { postbattle?: Record<string, PostBattleState> } | undefined)?.postbattle?.[r]?.wyrd;
  if (!w || !w.done) return ctx.s;
  return update(ctx, (d, c) => {
    const st = postbattleOn(d, c, r);
    d.stash = d.stash || { wyrd: 0, gold: null, items: [] };
    if (Array.isArray(d.ledger)) {
      const e = bookOn(d, c, 'adjust', -(Number(w.gc) || 0), { text: 'Wyrdstone sale taken back' });
      if (e) e.source = 'wyrdstone';
    } else d.stash.gold = Math.max(0, goldTreasury(c) - (Number(w.gc) || 0));
    d.stash.wyrd = (Number(d.stash.wyrd) || 0) + (Number(w.shards) || 0);
    st.wyrd = null;
    st.finds = (st.finds ?? []).filter((f) => f.source !== 'wyrdstone');
  });
}
