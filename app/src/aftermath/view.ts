/* What the aftermath screen shows of one battle (phase 4a4; concept.md 4.2,
   docs/mockups/changes.html): the Roster Builder's post-battle sequence on
   the save, read by core for the battle's round – who still rolls an
   injury, the experience held, the exploration dice, the wyrdstone sale.
   Kept apart from React so it can be tested. */
import * as core from '@mordheim/core';
import type { Casualty, GameData, WarbandState } from '@mordheim/core';
import { rosterView } from '../roster/view.ts';
import { openSteps, type StepOpen } from './open.ts';
import { localBattle, type LocalBattle } from './takeover.ts';

export interface StepView {
  key: string;
  title: string;
  link: string;
  done: boolean;
  active: boolean;
  locked: boolean;
  /** What the step has brought so far, in a few words; null while there is nothing to say. */
  summary: string | null;
  /** What it still waits for, null when nothing: a done step with something open was skipped, or left unfinished (ADR 0034). */
  open: StepOpen | null;
}

/** How a step stands, in one word for the eye and the screen reader. */
export const stepStateOf = (s: StepView): '' | 'done' | 'skipped' | 'not finished' =>
  !s.done ? '' : !s.open ? 'done' : s.open.begun ? 'not finished' : 'skipped';
export interface CasualtyView {
  id: number;
  text: string;
  result: string;
  ours: boolean;
  uid: number | null;
  hero: boolean;
  open: boolean;
  /** The victim's name, the roll as it was made ('' while pending) and what it means (core's wording of the result). */
  name: string;
  roll: string;
  meaning: string;
  /** Who put him out of action, with his warband ('' if unknown). */
  by: string;
  /** Set for one of our Hired Swords or Dramatis Personae, who have no model uid. */
  hireUid?: string;
  /** A Dramatis Persona goes by rules of his own: no roll is offered. */
  noRoll?: boolean;
}

export interface AftermathView {
  local: LocalBattle;
  round: number;
  steps: StepView[];
  casualties: CasualtyView[];
  /** Ours, still to roll. */
  toRoll: number;
  xpAwarded: boolean;
  pendingXp: { id: number; name: string; amount: number; reason: string }[];
  /** Deaths recorded by hand, not yet taken off the roster. */
  deathsToApply: number;
  advancesDue: string[];
  /** The same, with the ids the advance sheet needs (a Hero or group: a uid; a Hired Sword: his uid as text). */
  advanceList: { id: number | string; name: string }[];
  explore: { capped: number; base: number; survivors: number; winDie: number; searching: string[] };
  wyrd: { shards: number; size: number; band: string; sold: core.WyrdSale | null; price: (n: number) => number };
  rating: number;
  gold: number;
  /** What the experience step recorded for this round (the underdog bonus and the scenario's points), once it was granted. */
  /** The place of the Exploration chart taken this round (N8): its key and what it brought, if taken. */
  locationRecord: { key: string; finds: core.Find[] } | null;
  /** Lasting advantages the warband holds (N8). */
  perks: core.Perk[];
  /** The exploration recorded for this round (N5), if any. */
  exploreRecord: core.PostBattleState['explore'] | null;
  xpRecord: { underdog: number; scenario: { uid: number | string; amount: number; reason: string }[] } | null;
}

/** The result line of each step, from the save: what it has brought so far (N2). Null where there is nothing to say yet. */
function stepSummaries(
  ctx: core.Ctx,
  round: number,
  o: {
    casualties: CasualtyView[];
    xpAwarded: boolean;
    pendingXp: number;
    shards: number;
    sold: core.WyrdSale | null;
    rating: number;
  },
): Record<string, string | null> {
  const ours = o.casualties.filter((c) => c.ours && !c.noRoll);
  const rolled = ours.filter((c) => c.result !== 'pending').length;
  const plural = (n: number, w: string, many = `${w}s`) => `${n} ${n === 1 ? w : many}`;
  const bookings = (ctx.s.ledger ?? []).filter((e) => e.round === round);
  const searches = bookings.filter((e) => e.kind === 'search');
  const buys = bookings.filter((e) => e.kind === 'buy');
  const vet = core.veteransOf(ctx);
  return {
    injuries: ours.length === 0 ? 'No casualties' : `${rolled} of ${ours.length} rolled`,
    experience: !o.xpAwarded
      ? null
      : o.pendingXp > 0
        ? `${plural(o.pendingXp, 'point')} held`
        : 'Written onto the roster',
    exploration: o.shards > 0 ? `${plural(o.shards, 'shard')} in the stash` : null,
    wyrdstone: o.sold ? `Sold ${plural(o.sold.shards, 'shard')} for ${o.sold.gc} gc` : null,
    veterans: vet ? `Roll ${vet.roll}, ${vet.spent} used` : null,
    rare: searches.length
      ? `${plural(searches.length, 'search', 'searches')}, ${searches.filter((e) => e.found).length} found`
      : null,
    recruits: buys.length
      ? `${plural(buys.length, 'purchase')} for ${-buys.reduce((n, e) => n + e.amount, 0)} gc`
      : null,
    rating: `Rating ${o.rating}`,
  };
}

/** What was rolled for a casualty, as the table shows it: the D6 or the D66 itself. A record from before the dice were kept has only the
    row of the chart – and for a Hired Sword not even that: the record holds the Henchman's codes, which are not his range. */
export function rolledValue(c: Casualty): string {
  const roll = c.injury as core.InjuryRoll | undefined;
  if (roll && 'd6' in roll) return String(roll.d6);
  if (roll && 'hero' in roll && roll.hero.dice != null) return String(roll.hero.dice);
  return typeof c.victim.hireUid === 'string' && c.code ? 'D6' : (c.code ?? '');
}

/** The battle's aftermath on the save – null until the battle is taken over. */
export function aftermathView(data: GameData, s: WarbandState, battleId: string): AftermathView | null {
  const local = localBattle(s, battleId);
  if (!local) return null;
  const ctx = core.ctxOf(data, s);
  const round = Number(local.round) || 0;
  const pb = core.postbattleState(ctx, round);
  const cas: Casualty[] = (s.campaign?.casualties ?? []).filter((c) => c.battleId === local.id);
  const casualties = cas.map((c) => {
    const hireUid = typeof c.victim.hireUid === 'string' ? c.victim.hireUid : undefined;
    const ours = core.casualtyIsOurs(c) || !!hireUid;
    const noRoll = !!hireUid && (s.dp ?? []).some((h) => h.uid === hireUid);
    const onRoster = hireUid
      ? (s.hired ?? []).some((h) => h.uid === hireUid)
      : ours && s.models.some((m) => m.uid === c.victim.uid);
    return {
      id: c.id,
      text: core.casualtyText(ctx, c),
      result: c.result,
      name: c.victim.name || 'a warrior',
      roll: rolledValue(c),
      meaning: c.detail || '',
      by: c.attacker.name ? `${c.attacker.name}${c.attacker.wb ? ` (${core.wbName(ctx, c.attacker.wb)})` : ''}` : '',
      ours,
      uid: c.victim.uid ?? null,
      hero: core.casualtyIsHero(ctx, c),
      open: ours && onRoster && c.result === 'pending',
      ...(hireUid ? { hireUid } : {}),
      ...(noRoll ? { noRoll } : {}),
    };
  });
  const v = rosterView(data, s);
  const size = core.warbandSize(ctx);
  const ex = core.pbExploreDice(ctx, round);
  const rating = core.totalRating(ctx);
  const pendingPoints = core.pendingXpTotal(ctx);
  const deathsToApply = core.outstandingCasualties(ctx, round).length;
  const summaries = stepSummaries(ctx, round, {
    casualties,
    xpAwarded: !!local.xpAwarded,
    pendingXp: pendingPoints,
    shards: Number(s.stash?.wyrd) || 0,
    sold: pb.wyrd?.done ? pb.wyrd : null,
    rating,
  });
  // the duties of the warband (Always Hungry …) and the upkeep of its Hired Swords and Dramatis Personae are one phase after the wyrdstone sale:
  // what the warband owes after the battle, and what it chooses about it – only for a warband that has either
  const duties = [...core.dutiesDue(ctx, round), ...core.rollDutiesDue(ctx, round)];
  const upkeep = core.upkeepDue(ctx, round);
  // the step keeps its place for as long as the sequence runs: who was dismissed or died since the battle is still told there
  const gone = core.upkeepGone(ctx, round);
  const dutiesGone = core.dutiesGone(ctx, round);
  const hires = upkeep.length > 0 || gone.length > 0;
  const owes = duties.length > 0 || dutiesGone.length > 0 || !!pb.duties?.rolled?.length;
  // the drugs and curses that ask right after the battle stand with the injuries (what is rolled before the next one is on the roster)
  const after = effectRollList(data, s, round, 'after');
  if (after.length)
    summaries.injuries += `, ${after.filter((r) => r.done).length} of ${after.length} effect rolls made`;
  const order: { key: string; title: string; link: string }[] = core.PB_STEPS.map(([key, title, link]) => ({
    key,
    title,
    link,
  }));
  if (hires || owes || pb.duties?.done)
    order.splice(order.findIndex((x) => x.key === 'wyrdstone') + 1, 0, {
      key: 'duties',
      title: hires ? (owes ? 'Upkeep and duties' : 'Upkeep') : 'Warband duties',
      link: core.PB_LINK.wyrdstone,
    });
  summaries.duties =
    [
      duties.length ? `${duties.filter((d) => d.resolved).length} of ${duties.length} duties settled` : null,
      upkeep.length ? `upkeep ${upkeep.filter((u) => u.paid).length} of ${upkeep.length} paid` : null,
      gone.some((g) => g.dismissed) ? `${gone.filter((g) => g.dismissed).length} dismissed` : null,
    ]
      .filter(Boolean)
      .join(' · ') || null;
  const doneOf = (k: string) => (k === 'duties' ? !!pb.duties?.done : !!pb.done[k]);
  const firstOpen = order.findIndex((x) => !doneOf(x.key));
  const at = firstOpen < 0 ? order.length : firstOpen;
  const toRoll = casualties.filter((c) => c.open).length;
  const open = openSteps(ctx, round, {
    rolled: casualties.filter((c) => c.ours && c.result !== 'pending').length,
    toRoll,
    xpAwarded: !!local.xpAwarded,
    pendingXp: pendingPoints,
    deaths: deathsToApply,
    heroes: ex.survivors,
  });
  const steps = order.map(({ key, title, link }, i) => ({
    key,
    title,
    link,
    done: doneOf(key),
    active: i === at,
    locked: i > at,
    summary: summaries[key] ?? null,
    open: open[key] ?? null,
  }));
  return {
    local,
    round,
    steps,
    casualties,
    toRoll,
    xpAwarded: !!local.xpAwarded,
    pendingXp: core.pendingXp(ctx).map((x) => ({ id: x.id, name: x.name, amount: x.amount, reason: x.reason })),
    deathsToApply,
    advancesDue: [...v.heroes, ...v.henchmen, ...v.hires].filter((w) => w.advanceDue).map((w) => w.name),
    advanceList: [...v.heroes, ...v.henchmen, ...v.hires]
      .filter((w) => w.advanceDue)
      .map((w) => ({ id: w.uid, name: w.name })),
    explore: {
      capped: ex.capped,
      base: ex.base,
      survivors: ex.survivors,
      winDie: ex.winDie,
      searching: core.pbSearchingHeroes(ctx, round),
    },
    wyrd: {
      shards: Number(s.stash?.wyrd) || 0,
      size,
      band: core.WYRD_BANDS[core.wyrdSizeBand(size)]?.[1] ?? '',
      sold: pb.wyrd?.done ? pb.wyrd : null,
      price: (n: number) => core.wyrdPrice(ctx, n, size),
    },
    rating,
    gold: core.goldCurrent(ctx),
    locationRecord: pb.location
      ? { key: pb.location.key, finds: (pb.finds ?? []).filter((f) => f.source === `location:${pb.location!.key}`) }
      : null,
    perks: (s.campaign?.perks ?? []) as core.Perk[],
    exploreRecord: pb.explore ?? null,
    xpRecord: pb.xp ? { underdog: Number(pb.xp.underdog) || 0, scenario: pb.xp.scenario ?? [] } : null,
  };
}

/** A roll of a lasting effect or a drug: still to be made, or settled. */
export type EffectRollEntry =
  { id: string; due: core.EffectLine; done?: never } | { id: string; done: core.EffectRoll; due?: never };

/** The rolls of the round, warrior by warrior in the order of the roster (Heroes, henchmen, hired; a man of a group by himself) – of each his
    effects first, then his drugs. A settled roll keeps its place, so nothing jumps when it is settled; one whose warrior is gone stands first. */
export function effectRollList(
  data: GameData,
  s: WarbandState,
  round: number,
  when: 'before' | 'after',
): EffectRollEntry[] {
  const ctx = core.ctxOf(data, s);
  const entries: EffectRollEntry[] = [
    ...core
      .effectRolls(ctx, round)
      .filter((r) => core.effectRollWhen(data, r) === when)
      .map((done) => ({ id: done.id, done })),
    ...core
      .effectTestsDue(ctx, round)
      .filter((l) => l.when === when)
      .map((due) => ({ id: due.id, due })),
  ];
  if (!entries.length) return entries;
  const v = rosterView(data, s);
  const roster = [...v.heroes, ...v.henchmen, ...v.hires].map((w) => String(w.uid));
  const placeOf = (e: EffectRollEntry): number[] => {
    const target = e.due ? e.due.target : (e.done.target as core.EffectTarget);
    const warrior = target.kind === 'warband' ? roster.length : roster.indexOf(String(target.uid));
    const man = target.kind === 'model' ? (target.man ?? 0) : 0;
    const drug = data.DRUG_TESTS.findIndex((d) => e.id.startsWith(`drug:${d.id}:`));
    // an effect's id is `effect:<number>`: the older one first
    return drug < 0 ? [warrior, man, 0, Number(e.id.split(':')[1])] : [warrior, man, 1, drug];
  };
  return entries
    .map((e) => ({ e, place: placeOf(e) }))
    .sort((a, b) => a.place.map((x, i) => x - b.place[i]!).find((d) => d !== 0) ?? 0)
    .map((x) => x.e);
}

/** The D6 of a Hired Sword out of action (rulebook p. 107): the casualty record is closed with it, and on 1–2 (some have their own
    range, core hireLostOn) he is gone with his equipment. Nothing changes without a record of his in this battle. */
export function rollHireCasualty(data: GameData, ctx: core.Ctx, casualtyId: number, d6: number): WarbandState {
  const uid = core.casualtyById(ctx, casualtyId)?.victim.hireUid;
  if (typeof uid !== 'string') return ctx.s;
  const s = core.resolveCasualtyRoll(ctx, casualtyId, d6 <= core.hireLostOn(ctx, uid) ? '1-2' : '3-6', d6);
  return core.injure(core.ctxOf(data, s), uid, { d6 });
}

/** Grants the battle's experience once, and counts the battle for those who took part: +1 to whoever survived, +1 to the leader if it was won
    (core awardBattleXp), the underdog bonus and the scenario's points when given (N4), noted on the battle. */
export function grantBattleXp(
  data: GameData,
  ctx: core.Ctx,
  localId: number,
  opts?: core.BattleXpOptions,
): WarbandState {
  const s = core.awardBattleXp(ctx, localId, opts);
  // the same step counts the battle for each who took part (#166) and serves a game of each who sat it out; the button is gone once it was
  // granted, so it is counted once
  return core.editBattle(core.ctxOf(data, core.countBattle(core.ctxOf(data, s), localId)), localId, {
    xpAwarded: true,
  });
}
