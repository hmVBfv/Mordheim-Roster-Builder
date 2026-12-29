/* What the roster screen shows, worked out by core's rules. Kept apart from
   the React components so it can be tested without drawing anything. */
import * as core from '@mordheim/core';
import type { ChoiceRow, GameData, HireRecord, Model, Profile, UnitDef, WarbandState } from '@mordheim/core';
import { advantageViews, type AdvantageView } from './advantages.ts';
import { effectViews, giftLines, type EffectView, type GiftLine } from './effects.ts';
import { hireFacts, warbandRuleTexts, warriorFacts, type Fact, type SpellLore, type Tip } from './tips.ts';

export type { Fact, Tip } from './tips.ts';

export const STATS = ['M', 'WS', 'BS', 'S', 'T', 'W', 'I', 'A', 'Ld'] as const;

/** The Roster Builder keeps a henchman group to five men (core setQty). */
export const GROUP_MAX = 5;

/** `tone`: a changed value is better (green) or worse (red) than the one he started with; none where it cannot be compared ("D6", "-"). Every characteristic is better the higher it is. */
export interface StatCell {
  key: string;
  value: string;
  changed: boolean;
  tone?: 'better' | 'worse';
}
/** The racial maximum of a warrior or hire (#96): its race and one cell for each of the profile's stats, in that order. */
export interface MaxLine {
  label: string;
  cells: string[];
}

/** One step of the experience track: below the starting experience, reached,
    the next one, or still open. */
export interface XpStep {
  at: number;
  state: 'base' | 'on' | 'next' | 'open';
}
/** The experience track as the Roster Builder draws it (legacy xpBar); null
    for those who gain no experience. `min`/`max` bound the stepper: never
    below the starting experience (unless the warrior already is), and a
    Hired Sword stops at the last step of the Henchmen's track. */
export interface XpView {
  value: number;
  steps: XpStep[];
  next: number | null;
  min: number;
  max: number | null;
  /** Advances earned in play and not yet taken: the last reached steps wait for them. */
  owed: number;
}

/** One man of a henchman group. */
export interface ManView {
  i: number;
  name: string;
  named: boolean;
}

/** Whether another man may join the group: what he costs, or why not. */
export type AddMan = { cost: number } | { why: string };

export interface WarriorView {
  key: string;
  uid: number;
  name: string;
  /** The name typed for him or for the group, '' where it has none of its own (`name` then says something else). */
  givenName: string;
  type: string;
  /** Men in a henchman group (1 for a Hero). */
  count: number;
  hero: boolean;
  promoted: boolean;
  leader: boolean;
  /** A Hero who may lead and does not yet. */
  canLead: boolean;
  /** He has fought his first battle: equipment at the Trading Post, no more
      mutations. Until then his own list is open (Rob, 02.10.2026). */
  fought: boolean;
  exp: number;
  xp: XpView | null;
  advanceDue: boolean;
  /** A Hero who may be made a Wizard for gold (the Jungle Shadow): the price, and whether he is one now; null for anybody else. */
  wizard: { cost: number; on: boolean } | null;
  /** The upgrade a unit may buy for gold (Black Orc Blood of the Young'un, #217): its name and price, and whether he has it; null where there is none, or where
      another man has taken the one the warband may have. */
  upgrade: {
    name: string;
    cost: number;
    on: boolean;
    /** Why he may not buy it yet (the experience it asks for), else null. */ block: string | null;
    /** The rule of the skill it opens, for a bubble. */ tips: Tip[];
  } | null;
  /** A Prospect while a Hero has fallen whose place he may take (wish): the card says so and offers it. */
  takePlace: boolean;
  missGames: number;
  /** What the games are missed for, "" when nothing says. */
  missWhy: string;
  /** Kept out of battles until switched back (marked by hand). */
  sitsOut: boolean;
  /** The unit(s) he depends on, by name ("Beastmaster", "Liche or Necromancer"), or '' where he depends on nobody. */
  follows: string;
  /** Why he is not in the next battle – marked, hurt, or left behind by the unit he depends on – or null where he takes part (wish of 9.11.2026). */
  away: { text: string; /** Marked on him, as against staying behind with another unit. */ own: boolean } | null;
  /** The battles of a campaign he (or the group) has taken part in (#166). */
  battles: number;
  stats: StatCell[];
  /** What each stat may reach, for the small line under the profile; none where no race is on file. */
  max: MaxLine | null;
  save: string;
  /** His special rules (Leader, Fear, Large Target …); each word on the
      card carries its rule text for the bubble (tips.ts). */
  rules: Fact[];
  equipment: Fact[];
  skills: Fact[];
  spells: Fact[];
  mutations: Fact[];
  /** What the warband calls them: "Mutations" or "Blessings of Nurgle". */
  mutationsName: string;
  /** The spell list of his school, if he casts (#68). */
  lore: SpellLore | null;
  /** Marauders: what the warband's Mark gives him (the Seer; the Chieftain once he took it). */
  mark: Fact[];
  injuries: Fact[];
  /** Lasting effects (Nurgle's Rot, a drug, a curse) and the changes mutations and the Mark made. */
  effects: EffectView[];
  giftChanges: GiftLine[];
  /** The standing advantages that are his alone (Combat manual, Alchemist's notebook). */
  advantages: AdvantageView[];
  /** Blinded in both eyes: he must retire from the warband (rulebook, 31). */
  retire: boolean;
  /** Held captive (61): by whom, or '' when unknown; null when free. */
  captive: string | null;
  /** The men of a group, each by his name or the fallback ("Warriors 2"). */
  men: ManView[];
  /** For a group: another man, at what price or why not; null for a Hero. */
  addMan: AddMan | null;
  /** A planner (#77): the experience his advances would need; null in any other warband. */
  expNeeded: number | null;
}

export interface HireView {
  key: string;
  uid: string;
  name: string;
  type: string;
  kind: 'Hired Sword' | 'Dramatis Personae';
  exp: number;
  /** The battles he has taken part in (#166). */ battles: number;
  xp: XpView | null;
  advanceDue: boolean;
  stats: StatCell[];
  max: MaxLine | null;
  /** The armour save the roster sheet and the Tabletop Simulator card print. */
  save: string;
  /** What he comes with, as the Hire page words it (and what the house rule let him buy). */
  equipment: string;
  rules: Fact[];
  skills: Fact[];
  spells: Fact[];
  lore: SpellLore | null;
  effects: EffectView[];
}

/** What a warrior must bring along when he is recruited: one mutation (a Mutant) or Blessing of Nurgle (a Tainted One) at least. */
export interface FirstGift {
  one: 'mutation' | 'Blessing of Nurgle';
  items: { key: string; name: string; price: number; text: string }[];
}

/** One line of the recruit list (legacy renderAddMenu). */
export interface RecruitUnit {
  id: string;
  name: string;
  /** Warriors of this type now (men for henchmen). */
  count: number;
  /** "any", "=1" (exactly, for the leader) or "0–3". */
  limit: string;
  cost: number;
  exp: number;
  /** The unit's special rules, as the Roster Builder shows them. */
  note: string;
  /** Why none may be recruited now, or null. */
  why: string | null;
  /** The unit's profile, to judge an addition before it is made (#131); empty for a unit without one (a vehicle). */
  stats: StatCell[];
  /** Asked for before he joins; null for most. */
  gift: FirstGift | null;
}

export interface RecruitGroup {
  label: string;
  units: RecruitUnit[];
}

export interface RosterView {
  name: string;
  type: string;
  /** The warband's key and subtype: they pick its crest. */
  wb?: string;
  subtype?: string | null;
  rating: number;
  worth: number;
  gold: number;
  /** A planner (#77): no gold limit; `value` is shown in place of the gold in hand. */
  planner: boolean;
  /** A planner (#79): the experience all its advances would need. */
  plannerExp: number;
  /** A planner whose Trading Post is open (#89). */
  plannerTrade: boolean;
  value: number;
  models: number;
  maxModels: number;
  /** Of the maximum, what a Halfling Scout or the like adds to the warband's own (#82). */
  maxBonus: number;
  /** The warband's unit choice (#207), a text of its own. */
  unitChoice: { text: string; rows: ChoiceRow[] | null } | null;
  /** What the warband's page names as rules of the whole warband (#203), each with its text, read as text (#210). */
  warbandRules: { name: string; text: string }[];
  /** The spells and prayers the warband can learn, and those of the Hired Swords and Dramatis Personae it has hired (#233). */
  spells: core.SpellSource[];
  heroes: WarriorView[];
  heroCount: number;
  heroMax: number;
  campaign: string | null;
  warnings: string[];
  henchmen: WarriorView[];
  hires: HireView[];
  fallen: FallenView;
  recruit: RecruitGroup[];
}

/** One line of the Fallen: a Hero, a henchman with a name of his own, or the nameless of one kind counted together. */
export interface FallenEntry {
  name: string;
  count: number;
  xp: number;
  /** The part of it earned in play, which is what the warband lost (#161). */
  xpEarned: number;
  equipment: string[];
  worth: number;
  /** The Prospect who took his place, and with it his gear: it is not lost, so it is not listed (#189). */
  passedOn?: string;
  /** His profile as it stood when he fell, with what he had advanced, and his skills and spells; for one model, not for the nameless counted together. */
  last?: { stats: StatCell[]; skills: string[] };
  /** When and by whom he fell, from the casualty he belongs to; '' for a counted group and where nothing was recorded (#159). */
  fell: string;
  /** The round he joined in, when it is known. */
  joined: string;
  /** The battles he took part in before he fell, where they were counted (#166); 0 where none was, and for a counted group. */
  battles: number;
}
/** The dead of one unit, Heroes and Henchmen apart (a promoted man stays with the Heroes). */
export interface FallenGroup {
  key: string;
  kind: 'hero' | 'hench';
  unit: string;
  count: number;
  xpTotal: number;
  xpEarned: number;
  equipment: string[];
  goldLost: number;
  entries: FallenEntry[];
}
export interface FallenView {
  count: number;
  goldLost: number;
  xpLost: number;
  groups: FallenGroup[];
}

/* The Fallen as the Roster Builder lists them (legacy renderFallen): grouped
   by the kind of death and the unit, Heroes one by one, henchmen by name or,
   without one, counted together when they carried the same and had the same
   experience. Gold is what was really lost (core.fallenGoldOf), experience
   lost only what was earned in play (core.fallenExpEarned). */
export function fallenView(ctx: core.Ctx): FallenView {
  const all = ctx.s.fallen ?? [];
  const byType = new Map<string, core.FallenRecord[]>();
  for (const e of all) {
    const key = `${e.kind}|${e.uid_def || e.m?.uid_def}`;
    byType.set(key, [...(byType.get(key) ?? []), e]);
  }
  const xpOf = (e: core.FallenRecord) => Number(e.m && e.m.exp != null ? e.m.exp : e.exp) || 0;
  const groups = [...byType].map(([key, grp]): FallenGroup => {
    const first = grp[0]!;
    const ud = first.uid_def || first.m.uid_def;
    const unit = (ud && core.unitDef(ctx, ud)?.name) || core.modelLabel(ctx, first.m);
    const casualties = (ctx.s.campaign?.casualties ?? []) as core.Casualty[];
    const fellOf = (e: core.FallenRecord): string => {
      const cas = casualties.find(
        (x) => (e.id != null && x.fallenRef === e.id) || (e.casualtyId != null && x.id === e.casualtyId),
      );
      if (!cas) return '';
      const by = String(cas.attacker?.name ?? '').trim();
      return `${Number(cas.round) > 0 ? `Fell in round ${cas.round}` : 'Fell during the setup'}${by ? ` · taken out by ${by}` : ''}`;
    };
    // the gear of a Hero whom a Prospect replaced went on with him
    const gearOf = (e: core.FallenRecord): core.Model[] => (e.heir != null ? [] : [e.m]);
    const heirName = (e: core.FallenRecord): string | undefined => {
      if (e.heir == null) return undefined;
      const h = ctx.s.models.find((x) => x.uid === e.heir);
      return h ? h.name || core.unitDef(ctx, h.uid_def)?.name || 'a Prospect' : 'a Prospect';
    };
    const lastOf = (e: core.FallenRecord): FallenEntry['last'] => {
      const mc = core.ctxOf(ctx.data, ctx.s);
      const p = core.effProfile(mc, e.m);
      return {
        stats: statCells(
          p,
          core.unitDef(mc, e.m.statsOf ?? e.m.uid_def)?.profile,
          p ? core.aDisp(mc, e.m, p) : undefined,
          core.giftAttacks(mc, e.m) > 0,
        ),
        skills: [...(e.m.skills ?? []), ...(e.m.spells ?? []).map((sp) => core.spellLabel(sp.name))],
      };
    };
    const entry = (e: core.FallenRecord): FallenEntry => ({
      name: e.m.name || unit,
      count: 1,
      xp: Number(e.m.exp) || 0,
      xpEarned: core.fallenExpEarned(ctx, e),
      equipment: core.fallenEqAgg(ctx, gearOf(e)),
      worth: core.fallenGoldOf(ctx, e),
      ...(e.heir != null ? { passedOn: heirName(e) } : {}),
      last: lastOf(e),
      fell: fellOf(e),
      joined: e.m.joined ? `Joined in round ${e.m.joined}` : '',
      battles: Number(e.m.battles) || 0,
    });
    let entries: FallenEntry[];
    if (first.kind === 'hero') entries = grp.map(entry);
    else {
      const named = grp.filter((e) => {
        const n = (e.m.name || '').trim();
        return !!n && n !== unit;
      });
      const subs = new Map<string, FallenEntry>();
      for (const e of grp) {
        if (named.includes(e)) continue;
        const sig = core.fallenEqSig(e.m);
        const su = subs.get(sig) ?? {
          name: unit,
          count: 0,
          xp: Number(e.exp) || 0,
          xpEarned: 0,
          equipment: core.fallenEqAgg(ctx, [e.m]),
          worth: 0,
          fell: '',
          joined: '',
          battles: 0,
        };
        su.count++;
        su.xpEarned += core.fallenExpEarned(ctx, e);
        su.worth += core.fallenGoldOf(ctx, e);
        subs.set(sig, su);
      }
      entries = [...named.map(entry), ...subs.values()];
    }
    return {
      key,
      kind: first.kind,
      unit,
      count: grp.length,
      xpTotal: grp.reduce((n, e) => n + xpOf(e), 0),
      xpEarned: grp.reduce((n, e) => n + core.fallenExpEarned(ctx, e), 0),
      equipment: core.fallenEqAgg(ctx, grp.flatMap(gearOf)),
      goldLost: grp.reduce((n, e) => n + core.fallenGoldOf(ctx, e), 0),
      entries,
    };
  });
  return { count: all.length, goldLost: core.fallenGoldLost(ctx), xpLost: core.fallenExpLost(ctx), groups };
}

const show = (v: unknown) => (v == null || v === '' ? '–' : String(v));

const maxLine = (label: string, prof: core.Profile): MaxLine => ({ label, cells: STATS.map((k) => show(prof[k])) });

/** A race as a player reads it, in English (RACELABEL is German and stays for the old app). A Chosen of Chaos comes without a key: core gives it
    the Warrior of Chaos maxima. */
const raceName = (ctx: core.Ctx, key = 'woc'): string => ctx.data.RACE_EN[key] ?? key;

/** The racial maximum row; with the house rule "no racial maximums" it says there is none (wish #106). */
const maxRow = (ctx: core.Ctx, label: string | null, prof: core.Profile | null | undefined): MaxLine | null =>
  core.noRacialMax(ctx)
    ? { label: 'no limit', cells: STATS.map(() => '–') }
    : label && prof
      ? maxLine(label, prof)
      : null;

/** The number a value starts with ("3", "4(5)"); null for "D6" and "-". */
const lead = (v: unknown): number | null => {
  if (typeof v === 'number') return v;
  const m = /^\s*(-?\d+)/.exec(String(v ?? ''));
  return m ? Number(m[1]) : null;
};

/** `attacks`: the Attacks as shown ("1+1"); `moreAttacks`: he has gained an extra attack of that kind (a mutation), which makes A better
    unless it is worse already. */
export function statCells(
  p: Profile | null,
  base: Profile | null | undefined,
  attacks?: string | number,
  moreAttacks = false,
): StatCell[] {
  return STATS.map((k) => {
    const v = k === 'A' && attacks != null ? attacks : p?.[k];
    const gained = k === 'A' && moreAttacks;
    const changed = base != null && p != null && (gained || String(p[k]) !== String(base[k]));
    const was = base ? lead(base[k]) : null,
      now = p ? lead(p[k]) : null;
    const worse = was != null && now != null && now < was;
    const better = gained || (was != null && now != null && now > was);
    return {
      key: k,
      value: show(v),
      changed,
      ...(changed && (worse || better) ? { tone: worse ? ('worse' as const) : ('better' as const) } : {}),
    };
  });
}

function track(
  thresholds: readonly number[],
  start: number,
  value: number,
  max: number | null = null,
  owed = 0,
): XpView {
  const next = thresholds.find((t) => t > value) ?? null;
  return {
    value,
    next,
    min: Math.min(start, value),
    max,
    owed,
    steps: thresholds.map((at) => ({
      at,
      state: at <= start ? 'base' : at <= value ? 'on' : at === next ? 'next' : 'open',
    })),
  };
}

const heroMaxOf = (ctx: core.Ctx) => Number(core.houseRules(ctx.s).heroes) || 6;

/** Why no further man may join this group (core setQty's limits), or ''. */
function addManBlock(ctx: core.Ctx, m: Model, def: UnitDef | null | undefined): string {
  const q = core.memberCount(m);
  if (q >= GROUP_MAX) return `the group is full with ${GROUP_MAX} men`;
  const umx = def ? core.unitMax(ctx, def) : null;
  if (def && umx != null && core.modelsOf(ctx, def.id) >= umx) return `the warband has all ${umx} it may have`;
  return '';
}

/** The name somebody typed for him or for the group. A recruit starts with his unit's name, which is none. */
const ownName = (ctx: core.Ctx, m: Model): string =>
  m.name && m.name !== titleDef(ctx, m)?.name && m.name !== core.unitDef(ctx, m.uid_def)?.name ? m.name : '';

/** The name of the only man of a group, where he has one. */
const loneName = (ctx: core.Ctx, m: Model, hero: boolean): string =>
  !hero && core.memberCount(m) === 1 && core.memberNamed(m, 0) ? core.memberNames(ctx, m)[0]! : '';

/** Who holds him: the warband of the battle he was taken in, where the stored words name only its type ("the Mercenaries") and one
    warband of that type fought; else the stored words. */
function captorName(ctx: core.Ctx, held: NonNullable<Model['captive']>): string {
  const camp = ctx.s.campaign;
  const taken = (camp?.casualties ?? []).find((c) => c.id === held.casualtyId);
  const wb = taken?.attacker?.wb;
  if (!taken || !wb || held.by !== `the ${core.wbName(ctx, wb)}`) return held.by;
  const battle = (camp?.battles ?? []).find((b) => (b as { id?: unknown }).id === taken.battleId) as
    { sides?: core.BattleSide[] } | undefined;
  const theirs = (battle?.sides ?? []).filter((x) => x.key !== 'me' && x.wb === wb && x.name);
  return theirs.length === 1 ? theirs[0]!.name! : held.by;
}

function warrior(ctx: core.Ctx, m: Model, free: boolean): WarriorView {
  const def = core.unitDef(ctx, m.uid_def);
  const hero = core.isHeroModel(ctx, m);
  const p = core.effProfile(ctx, m);
  const adv = core.advanceStatus(ctx, m);
  const count = hero ? 1 : core.memberCount(m);
  const leader = core.isLeaderModel(ctx, m);
  const block = hero ? '' : addManBlock(ctx, m, def);
  const facts = warriorFacts(ctx, m);
  return {
    key: String(m.uid),
    uid: m.uid,
    // the Young'un who became a Black Orc with Proven Warrior still has the title of a Young'un; a group down to one man who has a
    // name is called by it, the type standing behind
    name: ownName(ctx, m) || loneName(ctx, m, hero) || titleDef(ctx, m)?.name || m.uid_def,
    givenName: ownName(ctx, m),
    type: titleDef(ctx, m)?.name ?? m.uid_def,
    count,
    hero,
    promoted: !!m.promoted,
    leader,
    canLead: !leader && core.canBeLeader(ctx, m),
    fought: core.warriorHasFought(ctx, m),
    exp: Number(m.exp) || 0,
    xp: adv && !adv.noxp ? track(adv.thresholds, adv.start, adv.xp, null, Math.max(0, adv.earned - adv.applied)) : null,
    advanceDue: !!adv?.due,
    wizard: def?.wizardOption ? { cost: def.wizardOption.cost, on: !!m.caster } : null,
    upgrade: upgradeOf(ctx, m),
    takePlace: !hero && core.replaceableHeroes(ctx, m.uid).length > 0,
    missGames: Number(m.miss) || 0,
    missWhy: Number(m.miss) > 0 ? (m.missWhy ?? '') : '',
    sitsOut: !!m.sitsOut,
    follows: (def?.needs ?? []).map((id) => core.unitDef(ctx, id)?.name ?? id).join(' or '),
    away: ((pt) => (pt.takesPart ? null : { text: pt.text, own: pt.own }))(core.participation(ctx, m)),
    battles: Number(m.battles) || 0,
    // marked against the profile he started with: a Prospect who took a Hero's place is compared with the Prospect, not with the Hero
    stats: statCells(
      p,
      core.unitDef(ctx, m.statsOf ?? m.uid_def)?.profile,
      p ? core.aDisp(ctx, m, p) : undefined,
      core.giftAttacks(ctx, m) > 0,
    ),
    max: ((mi) => maxRow(ctx, mi ? raceName(ctx, mi.key) : null, mi?.prof))(core.maxInfo(ctx, m)),
    save: core.svShownLabel(ctx, m),
    ...facts,
    effects: effectViews(ctx, m, m, free),
    giftChanges: giftLines(ctx, m),
    advantages: advantageViews(ctx, m.uid),
    retire: (m.inj ?? []).filter((j) => j.code === '31').length >= 2,
    captive: m.captive ? captorName(ctx, m.captive) : null,
    men: hero ? [] : core.memberNames(ctx, m).map((name, i) => ({ i, name, named: core.memberNamed(m, i) })),
    addMan: hero ? null : block ? { why: block } : { cost: core.henchRecruitCost(ctx, m) },
    expNeeded: core.isPlanner(ctx.s) ? core.expNeeded(ctx, m) : null,
  };
}

function hire(ctx: core.Ctx, rec: HireRecord, kind: HireView['kind'], free: boolean): HireView | null {
  const e = kind === 'Hired Sword' ? ctx.data.HIREDSWORDS[rec.key] : ctx.data.DRAMATIS[rec.key];
  if (!e) return null;
  // Hired Swords gain experience on the Henchmen's steps; Dramatis Personae gain none
  const hs = kind === 'Hired Sword';
  const facts = hireFacts(ctx, rec, e, hs ? 'hs' : 'dp', rec.key);
  const adv = hs ? core.hsAdvanceStatus(ctx, rec, e) : null;
  return {
    key: `${kind}:${rec.uid}`,
    uid: rec.uid,
    name: rec.name || e.name,
    type: e.name,
    kind,
    exp: Number(rec.exp) || 0,
    battles: Number(rec.battles) || 0,
    xp:
      hs && adv ? track(core.HS_ADV, 0, core.hsExp(rec), core.HS_XP_MAX, Math.max(0, adv.earned - adv.applied)) : null,
    advanceDue: !!adv?.due,
    stats: statCells(core.hsEffProfile(rec, e), e.profile),
    save: core.svLabel(core.svOfEntry(ctx, e, rec)) + core.svMark(e),
    max: ((mx) => maxRow(ctx, e.race ? raceName(ctx, e.race) : null, mx))(core.hsRaceMax(ctx, e)),
    equipment: [core.hsChosenEq(ctx, rec, e), ...(core.hsEquipOn(ctx) ? core.hsEqParts(ctx, rec) : [])]
      .filter(Boolean)
      .join(', '),
    ...facts,
    effects: effectViews(ctx, rec, undefined, free),
  };
}

function firstGift(ctx: core.Ctx, u: UnitDef): FirstGift | null {
  if (!u.mutReq || !u.mut) return null;
  return {
    one: u.mut === 'nurgle' ? 'Blessing of Nurgle' : 'mutation',
    items: (ctx.data.MUTSETS[u.mut] ?? ctx.data.MUTATIONS).map(([key, price]) => {
      const name = core.mutEN(ctx.data, key);
      return { key, name, price, text: core.abilityInfo(ctx.data, name)?.text ?? '' };
    }),
  };
}

/** The recruit list, grouped as the Roster Builder groups it. */
function recruitList(ctx: core.Ctx): RecruitGroup[] {
  const wb = core.warbandDef(ctx);
  if (!wb) return [];
  const heroesFull = core.totalHeroes(ctx) >= heroMaxOf(ctx);
  const line = (u: UnitDef, hero: boolean): RecruitUnit => {
    const st = core.recruitStatus(ctx, u.id);
    const umx = st?.max;
    let why: string | null = null;
    if (st?.leaderGone) why = 'the leader has fallen; a surviving Hero takes command';
    else if (umx != null && (st?.count ?? 0) >= umx) {
      const rests = core.ratioReason(ctx, u);
      why = u.req ? 'the warband has its leader' : `the warband has all ${umx} it may have${rests ? `: ${rests}` : ''}`;
    } else if (hero && heroesFull) why = `the warband has its ${heroMaxOf(ctx)} Heroes`;
    return {
      id: u.id,
      name: u.name,
      count: st?.count ?? 0,
      limit: st?.limit ?? 'any',
      cost: core.unitBaseCost(ctx, u),
      exp: Number(u.exp) || 0,
      note: plainNote(u.sp),
      why,
      stats: u.profile ? statCells(core.recruitProfile(ctx, u), u.profile) : [],
      gift: firstGift(ctx, u),
    };
  };
  const groups: [string, (u: UnitDef) => boolean, boolean][] = [
    ['Heroes', (u) => u.t === 'hero' && !u.vehicle, true],
    ['Henchmen', (u) => u.t === 'hen' && !u.vehicle, false],
    ['Vehicles (count as equipment)', (u) => !!u.vehicle, false],
  ];
  return groups
    .map(([label, f, hero]) => ({ label, units: wb.units.filter(f).map((u) => line(u, hero)) }))
    .filter((g) => g.units.length);
}

/* ---------- the list: one compact row per warrior ---------- */

export type Tone = 'plain' | 'gold' | 'danger';
export interface Chip {
  label: string;
  tone: Tone;
}

/** What the list shows of one warrior or hired one: name, the whole profile,
    experience, what sets him apart and what he carries – at a glance. */
export interface UnitRow {
  key: string;
  kind: 'hero' | 'hench' | 'hired';
  name: string;
  /** Men in a henchman group; null for anyone else. */
  count: number | null;
  /** The line after the name: his type, or what kind of unit he is. */
  sub: string | null;
  stats: StatCell[];
  /** The armour save; null for those who show none (hired ones). */
  save: string | null;
  xp: XpView | null;
  exp: number;
  /** An advance waits to be taken. */
  ready: boolean;
  /** Leader, injuries, captivity … at most `CHIPS_IN_ROW`; the rest is counted. */
  chips: Chip[];
  chipsMore: number;
  /** What sets him apart, his equipment and special rules in one line ("" when there is none). */
  carries: string;
  /** The same, said apart for a screen reader: what he carries, and his rules (mutations and Mark included). */
  equipment: string;
  special: string;
  /** Not in the next battle: the row is greyed out. */
  away: boolean;
}

export const CHIPS_IN_ROW = 4;

export const isWarrior = (u: WarriorView | HireView): u is WarriorView => 'hero' in u;

/** The rule and the chip of the one who leads the warband. */
const LEADER = 'Leader';

/** What sets a warrior apart, in the order it matters (all of it; the row cuts it). */
export function unitChips(u: WarriorView | HireView): Chip[] {
  const fx: Chip[] = u.effects.map((e) => ({
    label: e.change ? `${e.title} (${e.change})` : e.title,
    tone: e.bad ? 'danger' : 'plain',
  }));
  if (!isWarrior(u)) return fx;
  const out: Chip[] = [];
  if (u.leader) out.push({ label: LEADER, tone: 'gold' });
  if (u.takePlace) out.push({ label: "Can take a fallen Hero's place", tone: 'gold' });
  if (u.promoted) out.push({ label: 'Promoted', tone: 'plain' });
  if (u.captive != null) out.push({ label: u.captive ? `Captive of ${u.captive}` : 'Captive', tone: 'danger' });
  if (u.retire) out.push({ label: 'Blind: must retire', tone: 'danger' });
  // "Captive of …" says already that he is out
  if (u.away && u.away.text !== 'Held captive') out.push({ label: u.away.text, tone: u.away.own ? 'danger' : 'plain' });
  for (const f of u.injuries) out.push({ label: f.label, tone: 'danger' });
  return [...out, ...fx];
}

/** The chips on his opened card: without "Leader", which his special rules say there. */
export const cardChips = (u: WarriorView | HireView): Chip[] =>
  u.rules.some((f) => f.label === LEADER) ? unitChips(u).filter((c) => c.label !== LEADER) : unitChips(u);

const words = (facts: Fact[]): string => facts.map((f) => f.label).join(' · ');

/** `open`: the row over his opened card. That he leads stands there once, among the special rules, where a tap says what it means;
    a closed row says it with its chip, never again among what he carries. */
export function unitRow(u: WarriorView | HireView, open = false): UnitRow {
  const chips = open ? cardChips(u) : unitChips(u);
  if (isWarrior(u)) {
    const group = !u.hero;
    const rules = u.leader ? u.rules.filter((f) => f.label !== LEADER) : u.rules;
    return {
      key: u.key,
      kind: group ? 'hench' : 'hero',
      name: u.name,
      count: group ? u.count : null,
      sub: group ? (u.name !== u.type ? `${u.type} · group` : 'Henchman group') : u.name !== u.type ? u.type : null,
      stats: u.stats,
      save: u.save,
      xp: u.xp,
      exp: u.exp,
      ready: u.advanceDue,
      chips: chips.slice(0, CHIPS_IN_ROW),
      chipsMore: Math.max(0, chips.length - CHIPS_IN_ROW),
      // what sets him apart comes first: the line is cut after two
      carries: words([...u.mutations, ...u.mark, ...u.equipment, ...rules]),
      equipment: words(u.equipment),
      special: words([...u.mutations, ...u.mark, ...rules]),
      away: !!u.away,
    };
  }
  return {
    key: u.key,
    kind: 'hired',
    name: u.name,
    count: null,
    sub: `${u.kind}${u.name !== u.type ? ` · ${u.type}` : ''}`,
    stats: u.stats,
    save: u.save,
    xp: u.xp,
    exp: u.exp,
    ready: u.advanceDue,
    // a hired warrior has no chips but those of his lasting effects
    chips: chips.slice(0, CHIPS_IN_ROW),
    chipsMore: Math.max(0, chips.length - CHIPS_IN_ROW),
    carries: [u.equipment, words(u.rules)].filter(Boolean).join(' · '),
    equipment: u.equipment,
    special: words(u.rules),
    away: false,
  };
}

/** The state as the screens use it: read and tidied by core, as on load. */
export function editableState(data: GameData, s: WarbandState): WarbandState {
  return core.normalizeState(core.ctxOf(data, s));
}

/** `free`: the warband is in no campaign, so the player says when the next battle comes (core effectTestsDue, nextFreeBattle). */
export function rosterView(data: GameData, s: WarbandState, free = false): RosterView {
  const ctx = core.ctxOf(data, editableState(data, s));
  const wb = core.warbandDef(ctx);
  const sub = wb?.subtypes?.find((x) => x.key === ctx.s.subtype);
  // in the order of the recruit list, not of the day each was recruited (#140); the sort is stable, so two of a kind keep theirs
  const at = (id: string) => {
    const i = wb?.units.findIndex((u) => u.id === id) ?? -1;
    return i < 0 ? Infinity : i;
  };
  const models = [...ctx.s.models].sort((a, b) => at(a.uid_def) - at(b.uid_def)).map((m) => warrior(ctx, m, free));
  const camp = ctx.s.campaign;
  const heroes = models.filter((w) => w.hero);
  return {
    name: ctx.s.name || wb?.name || 'Warband',
    type: [wb?.name ?? String(ctx.s.wb), sub?.name].filter(Boolean).join(' – '),
    wb: String(ctx.s.wb),
    subtype: typeof ctx.s.subtype === 'string' ? ctx.s.subtype : null,
    rating: core.totalRating(ctx),
    worth: core.warbandWorth(ctx),
    gold: core.goldCurrent(ctx),
    planner: core.isPlanner(ctx.s),
    plannerExp: core.isPlanner(ctx.s) ? core.plannerFigures(ctx).exp : 0,
    plannerTrade: ctx.s.plannerTrade === true,
    value: core.plannerValue(ctx),
    models: core.totalModels(ctx),
    maxModels: core.warbandMax(ctx),
    maxBonus: core.warbandMaxBonus(ctx),
    campaign: camp?.on ? core.roundLabel(camp.round) : null,
    warnings: core.warbandWarnings(ctx),
    ...(({ unitChoice, rules }) => ({ unitChoice, warbandRules: rules }))(warbandRuleTexts(ctx)),
    spells: core.warbandSpells(ctx),
    heroes,
    heroCount: core.totalHeroes(ctx),
    heroMax: heroMaxOf(ctx),
    henchmen: models.filter((w) => !w.hero),
    hires: [
      ...(ctx.s.hired ?? []).map((h) => hire(ctx, h, 'Hired Sword', free)),
      ...(ctx.s.dp ?? []).map((h) => hire(ctx, h, 'Dramatis Personae', free)),
    ].filter((x): x is HireView => !!x),
    fallen: fallenView(ctx),
    recruit: recruitList(ctx),
  };
}

/** The warband picker of a new roster: grouped by grade (core). */
export interface NewWarbandChoice {
  key: string;
  name: string;
  gold: number;
  subtypeLabel: string | null;
  subtypes: { key: string; name: string; gold: number }[];
}

export function newWarbandChoice(data: GameData, key: string): NewWarbandChoice | null {
  const wb = data.WARBANDS[key];
  if (!wb) return null;
  const subtypes = (wb.subtypes ?? []).map((x) => ({
    key: x.key,
    name: x.name ?? x.key,
    gold: Number(x.gold ?? wb.gold) || 0,
  }));
  return {
    key,
    name: wb.name,
    gold: Number(wb.gold) || 0,
    subtypeLabel: subtypes.length ? (wb.subtypeLabel ?? 'Variant') : null,
    subtypes,
  };
}

/** A fresh roster, as the Roster Builder starts one (chooseWb, then the
    chosen subtype and the name). */
const titleDef = (ctx: core.Ctx, m: Model) => core.unitDef(ctx, core.titleOf(m));

/** The upgrade a man may buy or give back, if the warband still has one to take. */
function upgradeOf(ctx: core.Ctx, m: Model): WarriorView['upgrade'] {
  const def = core.unitDef(ctx, m.statsOf ?? m.uid_def);
  const opt = def?.upgradeOption;
  if (!def || !opt) return null;
  const taken = ctx.s.models.filter((x) => x.upgraded && (x.statsOf ?? x.uid_def) === def.id).length;
  if (!m.upgraded && taken >= opt.max) return null;
  const rule = core.skillInfo(ctx.data, opt.skill);
  return {
    name: opt.name,
    cost: opt.cost,
    on: !!m.upgraded,
    block: core.upgradeBlock(ctx, m.uid),
    tips: rule?.text ? [{ name: opt.skill, line: 'Skill · what the upgrade is for', text: rule.text }] : [],
  };
}

/* The data marks rule names with <b>; the recruit list shows plain text. */
const plainNote = (sp: string | undefined) =>
  (sp ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

export function createWarband(
  data: GameData,
  key: string,
  subtype: string | null,
  name: string,
  planner = false,
  trade = false,
  vanilla = false,
): WarbandState {
  let s = core.newWarband(data, key);
  if (subtype && subtype !== s.subtype) s = core.pickSubtype(core.ctxOf(data, s), subtype);
  if (planner) s = core.asPlanner(core.ctxOf(data, s));
  if (planner && trade) s = core.setPlannerTrade(core.ctxOf(data, s), true);
  if (vanilla) s = core.asVanillaWarband(core.ctxOf(data, s));
  const nm = name.trim();
  if (nm) s = core.setWarbandName(core.ctxOf(data, s), nm);
  return editableState(data, s);
}
