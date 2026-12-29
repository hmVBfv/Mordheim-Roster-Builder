/* The warband save format — what the legacy app keeps in `S` and exports as
   JSON. Fields are listed as the rules code reads them; unknown fields are
   carried along untouched. See docs/data-model.md, section 2. */
import type { EffectTrait, StatKey } from '../data/types.ts';

/** One thing that happened to a lasting effect, in words; `delta`: what it changed. */
export interface EffectEvent {
  round: number;
  text: string;
  delta?: Partial<Record<StatKey, number>>;
  [key: string]: unknown;
}

/** A lasting effect on a warrior or the warband that is neither gear, an advance nor an injury (Nurgle's Rot, a drug's side effect, a curse). */
export interface LastingEffect {
  /** Unique within the warband. */
  id: number;
  /** A key of LASTING_EFFECTS, or 'custom'. */
  key: string;
  /** A custom effect's own name and words. */
  name?: string;
  text?: string;
  /** What it has changed in the profile so far. */
  mod?: Partial<Record<StatKey, number>>;
  /** Of a custom effect: the battles it lasts, counted from the one after `round`; absent: until it is removed. */
  lasts?: number;
  /** The special rules a custom effect brings. */
  traits?: EffectTrait[];
  /** The man of a henchman group it sits on (by index); absent: the whole entry. */
  man?: number;
  /** The campaign round it was added in. */
  round?: number;
  history?: EffectEvent[];
  [key: string]: unknown;
}

/** A rare / trading-post item held by a model: quantity, price paid, and for
    weapon upgrades the weapon it sits on. */
export interface RareHolding {
  q: number | string;
  paid?: number | string;
  on?: string;
  /** Further copies of a weapon upgrade, each on a weapon of its own (reports #109, #110); `q` counts all of them. */
  also?: { on: string; paid: number }[];
  [key: string]: unknown;
}

export interface Injury {
  code?: string;
  name?: string;
  /** Stat changes caused by the injury, e.g. { T: -1 }. */
  mod?: Partial<Record<StatKey, number>> | null;
  text?: string;
  [key: string]: unknown;
}

/** A spell or prayer a caster knows; `red` lowers its difficulty. */
export interface SpellPick {
  name: string;
  red?: number;
  [key: string]: unknown;
}

export interface Model {
  /** Stable id of this roster entry. Never changes. */
  uid: number;
  /** Id of the unit definition in the warband. */
  uid_def: string;
  /** Counts as two members for the warband's maximum (the Troll's "Always Hungry", chosen in the duties phase). */
  countsTwo?: boolean;
  name?: string;
  names?: string[];
  /** The number each man of a group is called by while unnamed; absent while they are just 1, 2, 3 … (`memberNumber`). */
  nums?: number[];
  /** Group size for henchmen; 1 for heroes. */
  qty?: number;
  exp?: number | string;
  /** Equipment: German item name → quantity. */
  eq?: Record<string, number | string>;
  /** What each piece of a list item with a dice price cost, in total (src/rules/dicePrice.ts): item → one number per piece. */
  eqPaid?: Record<string, number[]>;
  rare?: Record<string, RareHolding>;
  /** Pieces of the unit's starting gear (`gear` in the data) that were sold, one entry for each piece (Rob, 2.11.2026). */
  gearSold?: string[];
  mut?: string[];
  adv?: Partial<Record<StatKey, number | string>>;
  skills?: string[];
  spells?: SpellPick[];
  inj?: Injury[];
  effects?: LastingEffect[];
  promoted?: boolean;
  /** A hero who learned to cast (house rule / campaign), and his lore. */
  caster?: boolean;
  /** Has bought the unit's upgrade (`upgradeOption`): Black Orc Blood. */
  upgraded?: boolean;
  lore?: string;
  magic?: string;
  /** Games to miss (injuries, or marked by hand). */
  miss?: number;
  /** The round of the battle the games to miss come from: he fought in it and sits out the warband's next `miss` battles. Absent: they came
      up in the stage the warband stands at (core advanceRound writes it down when that stage closes). */
  missFrom?: number;
  /** Stays out of battles until switched back (marked by hand): no count to tick down. */
  sitsOut?: boolean;
  /** The battles of a campaign he (or the group) has taken part in, counted when a battle's experience is granted (wish #166). */
  battles?: number;
  /** Why he misses them, for the chronicle ("Arm Wound …"). */
  missWhy?: string;
  /** Held captive after rolling 61 (Rob, 02.10.2026: captured as a state):
      he stays on the roster and counts for the rating but does not fight,
      until he is exchanged, ransomed or lost (core releaseCaptive). */
  captive?: { by: string; round: number; casualtyId?: number | null };
  /** The campaign round he was hired in, after the warband's first battle
      (core recruitUnit); absent: with the warband. His list stays open
      until his own first battle (Rob, 02.10.2026). */
  joined?: number;
  promoCats?: string[];
  /** A henchman group after a promotion: the advances it had taken then; the advance that follows re-rolls 10–12 (core promoteByTalent). */
  rerollAt?: number;
  /** Experience surcharge actually paid when veterans joined this group. */
  xpPaid?: number;
  /** Kislev: the heirloom item bought at half price. */
  heirloom?: string | null;
  /** Fixed gear taken over from a fallen Hero by a Prospect who took his place: pieces beyond the unit's own `gear`, one entry per piece. */
  gearHeld?: string[];
  /** A Prospect who took a fallen Hero's place: the unit he was. His profile (with his own advances) and his price stay those of that unit while `uid_def` is the Hero he now is. */
  statsOf?: string;
  /** The player removed the free dagger. */
  _noDagger?: boolean;
  [key: string]: unknown;
}

/** A hired Hired Sword or Dramatis Personae. */
export interface HireRecord {
  key: string;
  uid: string;
  name?: string;
  exp?: number | string;
  /** The battles of a campaign he has taken part in (wish #166). */
  battles?: number;
  skills?: string[];
  spells?: SpellPick[];
  adv?: Partial<Record<StatKey, number | string>>;
  inj?: Injury[];
  effects?: LastingEffect[];
  /** Chosen option or persona. */
  opt?: string;
  /** Extra equipment (house rule): German item name → quantity. */
  eq?: Record<string, number | string>;
  [key: string]: unknown;
}

export interface StashItem {
  /** What the player reads (legacy: the English name or free text). */
  name: string;
  qty: number;
  /** Phase 3b: the item it is – a German list name (common) or a catalogue
      key (rare). Items without one (legacy, free text) are kept but cannot
      be given to a warrior. */
  key?: string;
  /** A rare catalogue item (Trading Post search). */
  rare?: boolean;
  /** What one piece cost when it was bought, in gc. */
  paid?: number;
  /** Where it came from (ADR 0032): 'explore', 'location:<key>', 'search', … Absent on older items. */
  source?: string;
  [key: string]: unknown;
}

/** What made gold in hand change (V7). */
export type LedgerKind = 'open' | 'roster' | 'buy' | 'sell' | 'search' | 'adjust';

/** One booking of the gold ledger (V7, docs/behaviour-changes.md): from the
    warband's first battle on, gold in hand is the sum of its bookings. */
export interface LedgerEntry {
  id: number;
  kind: LedgerKind;
  /** Change of gold in hand, in whole gc (negative: spent). */
  amount: number;
  /** The cause, in words. */
  text: string;
  /** Campaign stage when it was booked (0 = Setup). */
  round?: number;
  /** The warrior concerned (model uid, or a Hired Sword's uid). */
  uid?: number | string;
  /** The item concerned (German list name or catalogue key). */
  item?: string;
  qty?: number;
  /** A search for a rare item: whether it was found. */
  found?: boolean;
  /** Where the gold came from (ADR 0032): 'wyrdstone', 'upkeep', 'location:<key>', … Absent on older bookings. */
  source?: string;
}

export interface Stash {
  wyrd?: number;
  /** The treasury; `null`/'' means "starting gold". */
  gold?: number | string | null;
  items?: StashItem[];
  [key: string]: unknown;
}

export type DistrictHold = 'none' | 'foothold' | 'control';

/** One death (legacy S.fallen). Heroes keep their whole model; a henchman
    record holds a snapshot of ONE man of the group. */
export interface FallenRecord {
  /** Fixed id from the chronicle's sequence (V2); entries the old app
      wrote get one on load. */
  id?: number;
  kind: 'hero' | 'hench';
  m: Model;
  uid_def?: string;
  exp?: number;
  /** Which member of the group fell, and his own name if he had one. */
  memberIdx?: number;
  memberName?: string;
  /** What was taken out of the treasury for him (given back on undo). */
  lostValue?: number;
  /** The casualty record this death belongs to. */
  casualtyId?: number;
  /** The casualty record was created by the death itself. */
  casFromDeath?: boolean;
  /** The uid of the Prospect who took this Hero's place; his gear went with him. */
  heir?: number;
  [key: string]: unknown;
}

/** Victim or attacker of a casualty; `uid` is set when he is in this roster. */
export interface CasualtySide {
  uid: number | null;
  name: string;
  wb: string;
  grade: string;
  value: number | null;
  memberIdx?: number | null;
  uid_def?: string;
  [key: string]: unknown;
}

export type CasualtyResult = 'pending' | 'recovered' | 'injured' | 'dead';

/** A warrior put out of action in a battle (legacy S.campaign.casualties). */
export interface Casualty {
  id: number;
  round: number;
  battleId: number | null;
  victim: CasualtySide;
  attacker: CasualtySide;
  result: CasualtyResult | string;
  detail: string;
  /** Index into `fallen` once the death has been applied – what the old
      app reads; core keeps it in step with `fallenRef`. */
  fallenId: number | null;
  /** The Fallen entry by its fixed id (V2): survives deleting an earlier
      entry. */
  fallenRef?: number | null;
  note: string;
  /** The injury roll it was resolved with. */
  code?: string;
  /** The result has been written onto the roster. */
  applied?: boolean;
  /** The experience entry granted to the attacker. */
  xpId?: number;
  [key: string]: unknown;
}

/** Experience earned and held until applied (legacy S.campaign.xp). */
export interface XpEntry {
  id: number;
  round: number;
  uid: number;
  name: string;
  amount: number;
  reason: string;
  applied: boolean;
  [key: string]: unknown;
}

/** An entry of the campaign chronicle (legacy S.campaign.log). */
export interface LogEntry {
  id: number;
  round: number;
  type: string;
  text: string;
  /** true = recorded by the tool as it happened; false = written by hand. */
  auto: boolean;
  data?: Record<string, unknown>;
  edited?: boolean;
  [key: string]: unknown;
}

/** A lasting advantage or duty the warband won (N8): from a place of the Exploration chart, kept until used (or for good, if unique). */
export interface Perk {
  id: string;
  text: string;
  /** The round and the place it came from. */
  round: number;
  key: string;
  uid?: number;
  /** Never used up: the Entrance to the Catacombs gives its re-roll every time. */
  unique?: boolean;
  /** What it changes in the exploration roll (extra dice, re-rolls, dice to discard). */
  explore?: { dice?: number; reroll?: number; drop?: number };
  /** Used (a one-off advantage). */
  used?: boolean;
}

export interface CampaignState {
  /** Lasting advantages won at places of the Exploration chart (N8). */
  perks?: Perk[];
  on?: boolean;
  round?: number;
  districts?: Record<string, DistrictHold>;
  log?: LogEntry[];
  battles?: { id: number; [key: string]: unknown }[];
  casualties?: Casualty[];
  xp?: XpEntry[];
  snapshots?: Record<string, unknown>;
  /** Last log id handed out (core only; ids are never reused). */
  logSeq?: number;
  [key: string]: unknown;
}

export interface HouseRules {
  startGold: number | '';
  /** Starting gold: this much more than each warband's own (report #36). */
  startGoldPlus: number | '';
  /** Starting gold: this many percent more than each warband's own, rounded up to a full gc. */
  startGoldPct: number | '';
  min: number | '';
  max: number | '';
  heroes: number;
  priceAll: number;
  priceArmour: number;
  priceBP: number;
  priceMissile: number;
  clubSurcharge: number;
  slingSurcharge: number;
  armourBodyOnly: boolean;
  freeDagger: boolean;
  miscHench: boolean;
  freeMarket: boolean;
  allSkills: boolean;
  showRarity: boolean;
  rangedCapOn: boolean;
  rangedCap: number;
  rerollOne: boolean;
  eqLimitOn: boolean;
  hireNewLeader: boolean;
  /** No racial characteristic maximums when advancing (wish #106). */
  noRacialMax: boolean;
  /** Footholds and control on the campaign map give their benefits (prices, injuries); off, the districts are story only. */
  districtBenefits: boolean;
  /** A Hero who sat a battle out for games to miss still rolls his exploration die. */
  satOutExplores: boolean;
  /** A Hero who sat a battle out for games to miss may not search for rare items. */
  satOutNoSearch: boolean;
  hsGrades: Record<string, boolean>;
  dpGrades: Record<string, boolean>;
  hsEquip: boolean;
  notes: string;
}

export interface WarbandState {
  /** Warband key (into WARBANDS); null before one is chosen. */
  wb: string | null;
  subtype?: string | null;
  name?: string;
  budget?: number;
  models: Model[];
  hired?: HireRecord[];
  dp?: HireRecord[];
  stash?: Stash;
  house?: Partial<HouseRules>;
  campaign?: CampaignState;
  leaderUid?: number | null;
  mark?: string | null;
  /** Fallen warriors, in the order they fell. */
  fallen?: FallenRecord[];
  /** Next model uid to hand out (core only; see nextModelUid). */
  uidSeq?: number;
  /** A planner (wish #77): no gold limit, advances without experience; see rules/planner.ts. Absent on every other warband. */
  planner?: boolean;
  /** A planner whose Trading Post is open (wish #89): it trades as a warband after its first battle, without gold limit. */
  plannerTrade?: boolean;
  /** Plays Vanilla Mordheim (wish #167): only the rulebook's items and skills; see rules/settings.ts. Only a warband of the rulebook (grade core); absent on every other. */
  vanilla?: boolean;
  /** Lasting effects on the warband as a whole (curses). */
  effects?: LastingEffect[];
  /** The gold ledger (V7); absent until the warband's first battle. */
  ledger?: LedgerEntry[];
  [key: string]: unknown;
}
