/* Experience earned in battle, held until it is applied (legacy app.js
   grantXp, applyPendingXp, clearPendingXp, awardBattleXp).

   Mordheim awards experience in the post-battle sequence: +1 to a Hero for
   each enemy he puts out of action, +1 to every Hero and Henchman group that
   survives, +1 to the leader of the winning warband. Scenarios vary these, so
   the amounts are arguments. Earned points are held in campaign.xp rather
   than written straight onto the roster, so the whole battle can be tallied
   and applied in one go, and the reason for each point survives.

   Hired Swords earn experience "in exactly the same way as Henchmen"
   (mordheimer.net, Hired Swords): for surviving, the underdog bonus and the
   scenario, never for an enemy put out of action or for leading. They have no
   model uid: their entries name them in `hireUid`. */
import type { Casualty, HireRecord, Model, WarbandState, XpEntry } from '../state/types.ts';
import type { Ctx } from '../rules/context.ts';
import { canEarnXp, modelLabel } from '../rules/casualties.ts';
import { isHeroModel } from '../rules/costs.ts';
import { unitDef } from '../rules/lookup.ts';
import { leaderUid } from '../rules/profile.ts';
import { postbattleOn, satOutBattle } from '../campaign/postbattle.ts';
import { serveSitOutsOn } from '../campaign/stages.ts';
import { campState, logEvent, nextLogId } from './log.ts';
import { update, type WarbandDraft } from './update.ts';

function ledger(d: WarbandDraft): XpEntry[] {
  const c = campState(d);
  if (!Array.isArray(c.xp)) c.xp = [];
  return c.xp as XpEntry[];
}

/** Holds `amount` experience for a model (draft level). */
export function grantXpOn(
  d: WarbandDraft,
  c: Ctx,
  uid: unknown,
  amount: unknown,
  reason: unknown,
  round?: unknown,
): XpEntry | null {
  const camp = campState(d);
  if (!camp.on) return null;
  const m = (d.models as Model[]).find((x) => x.uid === Number(uid));
  if (!m) return null;
  if (!canEarnXp(c, m)) return null;
  const rec: XpEntry = {
    id: nextLogId(d),
    round: round == null ? (camp.round ?? 0) : Number(round) || 0,
    uid: Number(uid),
    name: modelLabel(c, m),
    amount: Number(amount) || 0,
    reason: String(reason || ''),
    applied: false,
  };
  ledger(d).push(rec);
  return rec;
}

/** Whether this hireling earns experience: a Hired Sword whose own entry does not say he gains none. A Dramatis Persona is no Hired Sword. */
export function hireEarnsXp(ctx: Ctx, h: HireRecord): boolean {
  const e = ctx.data.HIREDSWORDS[h.key];
  // the Ninja's entry says "gains NO experience" but lacks the data flag the others have
  return !!e && !e.noXP && h.key !== 'ninja';
}

const hireName = (ctx: Ctx, h: HireRecord): string => h.name || ctx.data.HIREDSWORDS[h.key]?.name || h.key;

/** Holds `amount` experience for a Hired Sword (draft level). */
function grantHireXpOn(d: WarbandDraft, c: Ctx, uid: unknown, amount: unknown, reason: unknown, round?: unknown): void {
  const camp = campState(d);
  if (!camp.on) return;
  const h = (d.hired ?? []).find((x) => x.uid === uid);
  if (!h || !hireEarnsXp(c, h)) return;
  ledger(d).push({
    id: nextLogId(d),
    round: round == null ? (camp.round ?? 0) : Number(round) || 0,
    // no model has uid 0, so whoever reads the ledger by model finds nobody
    uid: 0,
    hireUid: h.uid,
    name: hireName(c, h),
    amount: Number(amount) || 0,
    reason: String(reason || ''),
    applied: false,
  });
}

/** Writes the held experience onto the roster (draft level); returns the
    points applied. */
export function applyPendingXpOn(d: WarbandDraft, c: Ctx): number {
  const list = ledger(d).filter((x) => !x.applied);
  if (!list.length) return 0;
  // an object, like legacy: its integer keys run in ascending uid order
  const per: Record<string, number> = {};
  const perHire: Record<string, number> = {};
  for (const x of list)
    if (typeof x.hireUid === 'string') perHire[x.hireUid] = (perHire[x.hireUid] || 0) + x.amount;
    else per[x.uid] = (per[x.uid] || 0) + x.amount;
  let n = 0;
  for (const uid of Object.keys(per)) {
    const m = (d.models as Model[]).find((x) => x.uid === Number(uid));
    if (!m) continue;
    const gained = per[uid] as number;
    m.exp = (Number(m.exp) || 0) + gained;
    n += gained;
    const name = m.name || unitDef(c, m.uid_def)?.name;
    logEvent(d, 'xp', `${name} gained ${gained} experience.`, { uid: m.uid, name, gained, exp: Number(m.exp) || 0 });
  }
  for (const [uid, gained] of Object.entries(perHire)) {
    const h = (d.hired ?? []).find((x) => x.uid === uid);
    if (!h) continue;
    h.exp = (Number(h.exp) || 0) + gained;
    n += gained;
    const name = hireName(c, h);
    logEvent(d, 'xp', `${name} gained ${gained} experience.`, { uid, name, gained, exp: h.exp });
  }
  for (const x of list) x.applied = true;
  return n;
}

export function grantXp(ctx: Ctx, uid: number, amount: number, reason: string, round?: number): WarbandState {
  return update(ctx, (d, c) => {
    grantXpOn(d, c, uid, amount, reason, round);
  });
}

export function applyPendingXp(ctx: Ctx): WarbandState {
  return update(ctx, (d, c) => {
    applyPendingXpOn(d, c);
  });
}

/** Discards the experience not yet applied. The interface asks first. */
export function clearPendingXp(ctx: Ctx): WarbandState {
  return update(ctx, (d) => {
    const c = campState(d);
    c.xp = ledger(d).filter((x) => x.applied);
  });
}

/** Who the battle of this round took for good, and so earns nothing: a Hero who fell, or a Henchman group whose last man did (FAQ,
    Mordheim Annual 2002 p. 108: a group survives if at least one of its men does). A death already taken off the roster has shrunk the
    group or removed the model, so only the deaths the roster has not caught up with count against the men still listed. */
function slainIn(casualties: unknown, round: number | undefined): (m: Model) => boolean {
  const waiting = new Map<number, number>();
  for (const r of (casualties ?? []) as Casualty[]) {
    const onRoster = !r.applied && r.fallenRef == null && r.fallenId == null;
    if (r.round === round && r.result === 'dead' && r.victim.uid != null && onRoster)
      waiting.set(r.victim.uid, (waiting.get(r.victim.uid) ?? 0) + 1);
  }
  return (m) => (waiting.get(m.uid) ?? 0) >= (Number(m.qty) || 1);
}

/** The Hired Swords the battle of this round took, while the roster still lists them. */
function slainHires(casualties: unknown, round: number | undefined): Set<string> {
  return new Set(
    ((casualties ?? []) as Casualty[])
      .filter((r) => r.round === round && r.result === 'dead' && typeof r.victim.hireUid === 'string')
      .map((r) => r.victim.hireUid as string),
  );
}

export interface BattleXpOptions {
  /** Experience for surviving; the rulebook's 1 unless the scenario differs. */
  survives?: number;
  /** Experience for the leader of the winning warband. */
  winningLeader?: number;
  /** Did we win? Default: read from the battle's outcome. */
  won?: boolean | null;
  /** The underdog bonus for each warrior who fought (Campaigns: Experience); 0 or absent: none. */
  underdog?: number;
  /** Points the scenario gives to named warriors, each with its reason. */
  scenario?: { uid: number | string; amount: number; reason: string }[];
}

/** The post-battle award for one battle: +survives to every Hero, henchman
    group and Hired Sword still standing, +winningLeader to our leader if we won. */
export function awardBattleXp(ctx: Ctx, battleId: number | null, opts?: BattleXpOptions): WarbandState {
  return update(ctx, (d, c) => {
    const camp = campState(d);
    if (!camp.on) return;
    const o = { survives: 1, winningLeader: 1, won: null as boolean | null, ...(opts ?? {}) };
    const bat = (camp.battles ?? []).find((b) => b.id === Number(battleId)) as
      { round?: number; outcome?: string } | undefined;
    const round = bat ? bat.round : camp.round;
    const won = o.won != null ? !!o.won : bat ? /victor/i.test(bat.outcome || '') : false;
    // A warrior sitting the battle out did not survive it; nor did one carried
    // off dead, even if the roster has not caught up yet.
    const slain = slainIn(camp.casualties, round);
    const out = (m: Model) => satOutBattle(d, m, Number(round) || 0);
    for (const m of d.models as Model[]) {
      if (out(m)) continue;
      if (slain(m)) continue;
      grantXpOn(d, c, m.uid, o.survives, 'survived the battle', round);
    }
    const lost = slainHires(camp.casualties, round);
    const hires = (d.hired ?? []).filter((h) => !lost.has(h.uid));
    for (const h of hires) grantHireXpOn(d, c, h.uid, o.survives, 'survived the battle', round);
    if (won) {
      const lu = leaderUid(c);
      const lm = lu != null ? (d.models as Model[]).find((x) => x.uid === lu) : null;
      if (lm && !out(lm)) grantXpOn(d, c, lu, o.winningLeader, 'led the winning warband', round);
    }
    // the underdog bonus and the scenario's points (N4): only when asked for, so a call without them is what it always was
    const under = Math.max(0, Math.floor(Number(o.underdog) || 0));
    const scen = (o.scenario ?? []).filter((x) => Number(x.amount) > 0 && String(x.reason ?? '').trim());
    if (under > 0) {
      for (const m of d.models as Model[]) {
        if (out(m)) continue;
        if (slain(m)) continue;
        grantXpOn(d, c, m.uid, under, `underdog (+${under})`, round);
      }
      for (const h of hires) grantHireXpOn(d, c, h.uid, under, `underdog (+${under})`, round);
    }
    for (const x of scen) {
      grantXpOn(d, c, x.uid, x.amount, x.reason, round);
      grantHireXpOn(d, c, x.uid, x.amount, x.reason, round);
    }
    if (under > 0 || scen.length) {
      const rec = postbattleOn(d, c, Number(round) || 0);
      rec.xp = {
        underdog: under,
        scenario: scen.map((x) => ({ uid: x.uid, amount: Number(x.amount), reason: String(x.reason) })),
      };
    }
  });
}

/** One warrior's line of the experience table. */
export interface XpPlanRow {
  /** A model's uid, or a Hired Sword's. */
  uid: number | string;
  name: string;
  hero: boolean;
  /** The experience he has now. */
  exp: number;
  survives: number;
  leader: number;
  kills: number;
  underdog: number;
  scenario: number;
  total: number;
  /** Sat the battle out (games to miss from an earlier one): no points. */
  sitsOut: boolean;
  /** Slain in the battle: no points. */
  dead: boolean;
}

/** What the battle's experience comes to for each warrior, by the same rules as awardBattleXp: the table the player reads before granting
    it. `kills` are the points already held for enemies he put out of action. */
export function battleXpPlan(ctx: Ctx, battleId: number | null, opts: BattleXpOptions = {}): XpPlanRow[] {
  const camp = ctx.s.campaign ?? {};
  const o = { survives: 1, winningLeader: 1, won: null as boolean | null, ...opts };
  const bat = (camp.battles ?? []).find((b) => b.id === Number(battleId)) as
    { round?: number; outcome?: string } | undefined;
  const round = bat ? bat.round : camp.round;
  const won = o.won != null ? !!o.won : bat ? /victor/i.test(bat.outcome || '') : false;
  const slain = slainIn(camp.casualties, round);
  const lu = leaderUid(ctx);
  const under = Math.max(0, Math.floor(Number(o.underdog) || 0));
  const heldNow = (camp.xp ?? []).filter((x) => !x.applied && x.round === round);
  const scenarioOf = (uid: number | string) =>
    (o.scenario ?? [])
      .filter((x) => String(x.uid) === String(uid) && Number(x.amount) > 0 && String(x.reason ?? '').trim())
      .reduce((n, x) => n + Number(x.amount), 0);
  const rows: XpPlanRow[] = ctx.s.models.map((m) => {
    const sitsOut = satOutBattle(ctx.s, m, Number(round) || 0);
    const dead = slain(m);
    const earns = canEarnXp(ctx, m);
    const fights = earns && !sitsOut && !dead;
    const survives = fights ? o.survives : 0;
    const leader = earns && won && lu === m.uid && !sitsOut ? o.winningLeader : 0;
    const underdog = fights ? under : 0;
    const scenario = earns ? scenarioOf(m.uid) : 0;
    const kills = heldNow
      .filter((x) => x.uid === m.uid && /^put .* out of action/.test(x.reason))
      .reduce((n, x) => n + x.amount, 0);
    return {
      uid: m.uid,
      name: modelLabel(ctx, m),
      hero: isHeroModel(ctx, m),
      exp: Number(m.exp) || 0,
      survives,
      leader,
      kills,
      underdog,
      scenario,
      total: survives + leader + kills + underdog + scenario,
      sitsOut,
      dead,
    };
  });
  const lost = slainHires(camp.casualties, round);
  for (const h of ctx.s.hired ?? []) {
    if (!hireEarnsXp(ctx, h)) continue;
    const dead = lost.has(h.uid);
    const survives = dead ? 0 : o.survives;
    const underdog = dead ? 0 : under;
    const scenario = scenarioOf(h.uid);
    rows.push({
      uid: h.uid,
      name: hireName(ctx, h),
      hero: false,
      exp: Number(h.exp) || 0,
      survives,
      leader: 0,
      kills: 0,
      underdog,
      scenario,
      total: survives + underdog + scenario,
      sitsOut: false,
      dead,
    });
  }
  return rows;
}

/** Counts a battle for everyone who took part (wish #166): +1 to each model, group and Hired Sword on the roster who did not sit it out
    (games to miss from an earlier one), and to those killed in it who are already in the Fallen – so they fell after as many battles as they fought, the
    last one included. Who sat it out has served one of his games to miss. Called once for each battle, when its experience is granted.
    Outside a campaign nothing is counted. */
export function countBattle(ctx: Ctx, battleId: number | null): WarbandState {
  return update(ctx, (d, c) => {
    const camp = campState(d);
    if (!camp.on) return;
    const bat = (camp.battles ?? []).find((b) => b.id === Number(battleId)) as { round?: number } | undefined;
    const round = Number(bat ? bat.round : camp.round) || 0;
    const bump = (x: { battles?: number }) => {
      x.battles = (Number(x.battles) || 0) + 1;
    };
    for (const m of d.models as Model[]) if (!satOutBattle(d, m, round)) bump(m);
    for (const h of d.hired ?? []) bump(h);
    const slain = new Set(
      ((camp.casualties ?? []) as Casualty[])
        .filter((r) => r.round === round && r.result === 'dead' && r.fallenRef != null)
        .map((r) => r.fallenRef),
    );
    for (const f of d.fallen ?? []) if (f.id != null && slain.has(f.id)) bump(f.m);
    serveSitOutsOn(d, c, round);
  });
}

/** Sets how many battles a model has taken part in, by hand (a warband that played before the counter existed). */
export function setModelBattles(ctx: Ctx, uid: number, n: unknown): WarbandState {
  return update(ctx, (d) => {
    const m = (d.models as Model[]).find((x) => x.uid === uid);
    if (m) m.battles = Math.max(0, Math.round(Number(n) || 0));
  });
}
