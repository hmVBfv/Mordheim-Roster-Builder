/* Types for the audited game data in data/*.json.
 *
 * The data predates TypeScript and is only partly regular, so these types are
 * precise where the rules code depends on a field and deliberately open
 * (`[key: string]: unknown`) elsewhere. Tighten a type when code starts to rely
 * on another field, not before.
 */

export type StatKey = 'M' | 'WS' | 'BS' | 'S' | 'T' | 'W' | 'I' | 'A' | 'Ld';
/** Profile values can be numbers or strings such as "3(4)", "D6" or "—". */
export type Profile = Partial<Record<StatKey, number | string>>;

/** Marks on a list row. `start`: the price holds only while the warband is
    founded; afterwards the item is found at the Trading Post under `later`
    (the catalogue item, by default the row's own name). `heroes`: only
    Heroes may take it, though the list is shared with Henchmen. `sub`: only
    for these variants of the warband (Middenheim, Hung …). */
export interface EntryFlags {
  start?: boolean;
  later?: string;
  heroes?: boolean;
  sub?: string[];
  /** only the free dagger, no further one: the unit's list has none to buy (Halflings; Rob, 24.12.2026) */ freeOnly?: boolean;
  /** the price of a pair, where the page gives one of its own (the Halfling Thief's pistols) */ brace?: number;
  /** a price with dice: "D6", "2D6", "3D6" (the row's price is the base; src/rules/dicePrice.ts) */ dice?: string;
}
/** One entry of an equipment list: [German item name, price in gc, marks]. */
export type EquipmentEntry = [name: string, price: number, flags?: EntryFlags];
/** An equipment list by category: "Nahkampf", "Fernkampf", "Rüstung", "Besonderes", … */
export type EquipmentList = Record<string, EquipmentEntry[]>;

export interface UnitDef {
  id: string;
  /** 'hero' or 'hen' (henchman group). */
  t: 'hero' | 'hen';
  name: string;
  cost: number;
  exp?: number;
  /** Maximum number of models; `null`/missing means unlimited. */
  max?: number | null;
  /** The unit hangs on others: at most `per` for each man of the units `of` in the warband (a Hero or a promoted henchman counts one, a group its men); together with `max` (report #46). */
  maxPer?: { per: number; of: string[] };
  /** The unit shares its places with others: together with the units `of` at most `max` (a Cleric taken instead of a Champion or a Petty Thief, a Huntsman in place of a Templar). */
  maxWith?: { max: number; of: string[] };
  /** Only while the unit `unit` is in the warband and the warband follows the Mark of Chaos `mark` (the Gors of a Seer of Chaos Undivided); none otherwise. */
  needsMark?: { unit: string; mark: string };
  min?: number;
  /** Each man picks one fixed kit from the unit's equipment list (a Pit Fighter's fighting style: helmet, dagger and the rest in one set); a warband with a man lacking one is not legal. */
  kit?: boolean;
  /** The warband's leader. */
  req?: boolean;
  /** null for entries that are not fighters (Plague Cart, Trade Wagon). */
  profile: Profile | null;
  /** Key into LISTS. */
  eq?: string;
  sk?: string[];
  /** Special rules text. */
  sp?: string;
  /** Mutation set key ('chaos' | 'nurgle'). */
  mut?: string;
  large?: boolean;
  /** How it counts for the Rout test, where not man by man as one. */
  rout?: RoutRule;
  /** A mob counts as a single model when income is worked out (Snotling and Night Goblin mobs). */
  mob?: boolean;
  vehicle?: boolean;
  noArmour?: boolean;
  /** The units it depends on (ids): it takes part in a battle only with one of them on the roster who takes part himself (the Beasthounds and the Beastmaster). */
  needs?: string[];
  /** Ignores the injury Blinded in one eye (the Augur, already blind): it counts as Full Recovery. */
  eyeProof?: boolean;
  noMissile?: boolean;
  noHeavy?: boolean;
  /** Fixed gear that counts for the catalogue eligibility rule. */
  gear?: string[];
  /** A fixed armour save, if the unit has one. */
  sv?: number;
  /** `sv` comes from this piece of the unit's `gear`: sold, the unit has the save of his other equipment and text. */
  svWith?: string;
  /** The save its text states holds only under a condition (mounted, in close combat, against missiles or magic): what holds
      always, `null` for nothing; a save shown is then marked with an asterisk. */
  svAlways?: number | null;
  /** Gains no experience (animals, vehicles). */
  noxp?: boolean;
  /** Skill lists by subtype, instead of `sk`. */
  skSub?: Record<string, string[]>;
  /** Profile changes by subtype, e.g. { midd: { S: 1 } }. */
  profSub?: Record<string, Partial<Record<StatKey, number>>>;
  /** Skill lists a promoted henchman of this type always gets. */
  promoCatsFixed?: string[];
  /** A Prospect: becomes a Hero only by taking the place of a fallen Hero (Promotion Only). */
  promotionOnly?: boolean;
  /** A Beastmaster: the units he keeps as War Beasts and how many of them together, for each of him. They are bought in his equipment, and are none without him. */
  beasts?: string[];
  beastMax?: number;
  /** A Hero who may be made a Wizard for gold (`cost`), losing a piece of his starting gear (`drop`): the Jungle Shadow, the Twisted Scholar. None by default. */
  wizardOption?: { cost: number; drop?: string };
  /** An upgrade the unit may buy for gold (`cost`), for `max` men of the warband: it lets him take the skill `skill`, and with it he counts as `becomes`
      (his rules, equipment and skill lists; his profile, price and title stay his own): Black Orc Blood of the Young'un. None by default. */
  upgradeOption?: {
    name: string;
    cost: number;
    max: number;
    /** The experience a man needs to buy it. */ minExp?: number;
    skill: string;
    becomes: string;
  };
  /** Warband skill set not available to this unit. */
  noWbSkills?: boolean;
  /** Extra attack shown as "1+1" (e.g. Saurus bite). */
  bite?: number | string;
  magic?: string;
  [key: string]: unknown;
}

export interface WarbandSubtype {
  key: string;
  name?: string;
  gold?: number;
  [key: string]: unknown;
}

export interface WarbandDef {
  name: string;
  grade: string;
  /** The race mordheimer.net lists the warband under (Human, Undead, Chaos Human/Demon …); not the stat race of WBRACE. */
  siteRace?: string;
  /** Demon-like (Rob, 14.11.2026: the Possessed and the Carnival): the places of the Exploration chart that ask for "Possessed" mean these. */
  demonic?: boolean;
  min: number;
  max: number;
  gold?: number;
  subtypeLabel?: string;
  subtypes?: WarbandSubtype[];
  rules?: string;
  /** Skills its warriors may never learn (Dwarf Rangers: Arcane Lore). */
  noSkills?: string[];
  units: UnitDef[];
}

export type CatalogCategory = 'cc' | 'missile' | 'bp' | 'armour' | 'misc';

/** A result of the Heroes' Serious Injuries chart (D66). */
export interface InjuryDef {
  code: string;
  name: string;
  text: string;
  /** Lasting characteristic change, e.g. { M: -1 }. */
  mod?: Partial<Record<StatKey, number>> | null;
  /** Games he misses (a temporary injury). */
  miss?: number | null;
  [key: string]: unknown;
}

/** Who may have a catalogue item (its restriction text `wb` as data). */
export interface CatalogOnly {
  /** Warbands that may: 'key', 'key:variant', 'key/unit,unit'. */
  wb?: string[];
  /** Warbands that may not: 'key', or 'key/unit,unit' for only those units of it (the Merchant Caravans' Warhorse is for the Knights Vanguard alone). */
  notWb?: string[];
  heroes?: boolean;
  /** Only warbands of men (WBHIRE[…].human). */
  human?: boolean;
  /** Only spellcasters. */
  casters?: boolean;
  /** Hired Swords and Dramatis Personae of these races may carry it too
      (race of their entry, e.g. 'dwarf'; Rob, 29.09.2026). Neither app lets
      a Hired Sword take a catalogue item yet; this is for when one can. */
  hires?: string[];
}

export interface CatalogItem {
  /** German name (the key used in rosters). */
  de: string;
  en: string;
  cat: CatalogCategory;
  /** A number, or a string for variable prices ("25+2D6", "+20", "4× Preis"). */
  cost: number | string;
  rare: string;
  /** In the original rulebook: on its weapons, armour or equipment pages as "Mordheim Rulebook (core)", or on the core price chart. The only test of the vanilla option; absent = not (audit of 30.10.2026). */
  vanilla?: boolean;
  /** The restriction as written ("Dwarfs only"); a note when `only` is absent. */
  wb: string;
  only?: CatalogOnly;
  /** Bought from the unit's list when the warband is founded and found nowhere else ("May buy": the Saurus Slayer's cloak, mask and headdress). */
  startOnly?: boolean;
  /** Where the item comes from, for filtering: the campaign settings it is sold in (`core`, `empire-in-flames`, `border-town-burning`, `khemri`, `lustria` …) or `warband:<page>`. Absent on the rulebook's own items. */
  settings?: string[];
  /** A group the price chart sets it in ("Poisons and Drugs"): one battle's use, and then it is gone. */
  group?: string;
  /** The grade of its source (`core`, `1a`, `1b`, `1c`, `2a`), where the source states one. */
  grade?: string | null;
  /** Where it was read: addresses on mordheimer.net. */
  source?: string[];
  /** Other German keys the warbands' lists use for this very item (the Cathayan silk cloak is the silk clothes), so the lists' rarity and price follow the chart. */
  alias?: string[];
}

export interface UpgradeDef {
  en?: string;
  /** Weapon families this upgrade can be applied to. */
  fams: string[];
  heroesOnly?: boolean;
  /** Warbands the upgrade is restricted to. */
  wb?: string[];
  /** Price multiplier of the host weapon (material upgrades); 0/absent = flat price. */
  mult?: number;
  base?: number;
  /** The price while the warband is founded, for the warbands listed. */
  start?: { mult?: number; base?: number; wb?: string[] };
  /** A price that holds at any time for the warbands and units listed. */
  always?: { mult?: number; base?: number; wb?: string[]; units?: string[] };
  note?: string;
}

export interface ItemInfo {
  name: string;
  line?: string;
  text: string;
  [key: string]: unknown;
}

export interface HireRule {
  type: string;
  wbs?: string[];
  tags?: string[];
  flags?: string[];
  except?: string[];
  xsub?: [string, string][];
  xwbs?: string[];
  noChaos?: boolean;
  subtype?: string;
}

export interface Persona {
  name: string;
  rule?: HireRule;
  eq?: string;
  sk?: string[];
  [key: string]: unknown;
}

/** How a warrior counts for his warband's Rout test, where his rules say otherwise than "one of the warband" (docs/rules-audit.md, L):
    `half` – out of action he counts as half a model, in the warband's size as one; `ignored` – out of action he does not count, in the size he
    does; `mob` – the whole group is one model, out of action when its last man is; `never` – neither in the size nor out of action; `leads` – he
    counts as one, and his fall alone makes the test due. */
export type RoutRule = 'half' | 'ignored' | 'mob' | 'never' | 'leads';

/** A Hired Sword or a Dramatis Personae entry. */
export interface HireEntry {
  name: string;
  /** How he counts for the Rout test, where not as one. */
  rout?: RoutRule;
  /** Two who are hired as one (Ulli & Marquand): `profileName` and `profile2.name` are their names. */
  pair?: boolean;
  profileName?: string;
  grade: string;
  /** As `UnitDef.svAlways`: it replaces the saves its equipment line and special rules state. */
  svAlways?: number | null;
  /** The race mordheimer.net lists the warband under (Human, Undead, Chaos Human/Demon …); not the stat race of WBRACE. */
  siteRace?: string;
  /** Demon-like (Rob, 14.11.2026: the Possessed and the Carnival): the places of the Exploration chart that ask for "Possessed" mean these. */
  demonic?: boolean;
  src?: string;
  hire?: number;
  upkeep?: number;
  rating?: number;
  sizeBonus?: number;
  slot?: boolean;
  /** The highest D6 after a battle on which he is lost, where his entry differs from the Henchman's 1–2. */
  lostOn?: number;
  /** A skill that cancels `lostOn` (the Ungor Trapper's Fearless). */
  lostOnUnless?: string;
  rule?: HireRule;
  grudge?: { tag: string; upkeep: number; note?: string };
  conflict?: unknown;
  profile?: Profile;
  eq?: string;
  eqBase?: string;
  sp?: string;
  opts?: { label: string; choices: string[] };
  personas?: Persona[];
  sk?: string[];
  /** Race key into MAXPROF (racial maxima). */
  race?: string;
  /** Spell list key into SPELLS, for casters. */
  magic?: string;
  /** Skills only this character can learn: [name, text]. */
  hsSpecial?: [string, string][];
  [key: string]: unknown;
}

/** Per-warband hiring metadata (alignment, tags, overrides). */
export interface WarbandHireInfo {
  align?: 'good' | 'neutral' | 'evil';
  tags?: string[];
  none?: boolean;
  only?: string[];
  except?: string[];
  noElfHS?: boolean;
  noChaosHS?: boolean;
  /** Derived at load time (see createGameData). */
  human?: boolean;
  chaos?: boolean;
  dwarf?: boolean;
  [key: string]: unknown;
}

export interface DistrictEffect {
  kind: string;
  tier?: 'foothold' | 'control';
  keys?: string[];
  map?: Record<string, number>;
  label?: string;
  /** What an effect of kind 'other' does, where the app works with it (K7). It stands beside `kind` because the legacy app lists
      only that kind as text. */
  gives?: DistrictGift;
  /** How much: the bonus on a roll or a characteristic (`by`), gold (`gc`), or dice ('D3', '2D6'). */
  by?: number;
  gc?: number;
  dice?: string;
  [key: string]: unknown;
}

/** winShards: shards for the winner of a battle there, whoever holds it. rareRoll: on the roll for rare items. leaderLd: the leader's
    Leadership. gateFee: gold a warband without a foothold at a gate pays to fight beyond it. toll: gold for the keeper of the bridge. */
export type DistrictGift = 'winShards' | 'rareRoll' | 'leaderLd' | 'gateFee' | 'toll';

export interface District {
  id: string;
  name: string;
  area?: string;
  /** Where it lies on the campaign map: thousandths of the map width and height (the map is 3:2). */
  coords: [x: number, y: number];
  /** One of the four gates of the city. */
  gate?: boolean;
  effects: DistrictEffect[];
  [key: string]: unknown;
}

/** A path on the campaign map between two districts, by id. It runs both ways and is listed once. */
export type DistrictLink = [string, string];

export interface SkillList {
  name: string;
  note?: string;
  skills: [name: string, text: string][];
}

export interface SpellList {
  name: string;
  note?: string;
  /** The school this one is made from, for the warband it is made for (the Marauders' Chaos Magic is Chaos Rituals): listed under that school on New warband. Prayers have none: each is a school of its own. */
  family?: string;
  spells: [name: string, text: string][];
  /** The line of lore each spell has on its page on mordheimer.net, word for word, by the spell's name without its difficulty (ADR 0024, note of 8.11.2026). */
  lore?: Record<string, string>;
}

/** The complete game data, as exported by legacy data/index.js. */
/** One thing that changes the exploration roll: where it comes from and what it allows. Each is used once in a post-battle sequence. */
export interface ExploreRule {
  id: string;
  name: string;
  /** A Hero's skill, an item he carries, a Hired Sword the warband has, or a district it holds (at least `tier`). */
  from: { skill?: string; item?: string; hs?: string; district?: string; tier?: 'foothold' | 'control' };
  /** Extra dice to roll. */
  dice?: number;
  /** Dice that may be re-rolled (the second result stands); 6 = all. */
  reroll?: number;
  /** Dice that may be changed by 1 up or down. */
  adjust?: number;
  /** Dice to discard of those rolled. */
  drop?: number;
  /** Only while its bearer was not taken out of action in the battle. */
  needs?: 'notOOA';
  text: string;
  src: string;
  /** Lower-case pieces of the sentences in the data this rule models; a test holds them against the data. */
  match: string[];
}

/** A duty after a battle: the unit it concerns and the ways out, each with its price. */
export interface DutyDef {
  id: string;
  wb: string;
  unit: string;
  title: string;
  text: string;
  src: string;
  options: {
    id: 'pay' | 'double' | 'sacrifice' | 'leave';
    label: string;
    gc: number;
    /** sacrifice: the units to choose from and how many. */ units?: string[];
    count?: number;
  }[];
}

export interface GameData {
  MAXPROF: Record<string, Profile>;
  RACELABEL: Record<string, string>;
  RACE_EN: Record<string, string>;
  ARMOUR_SV: Record<string, number>;
  BRACE_HIDE: Record<string, number>;
  BRACE_PLURAL: Record<string, string>;
  CATALOG: CatalogItem[];
  EQEN: Record<string, string>;
  GSN_BRACE: Record<string, number>;
  ITEMINFO: [RegExp, ItemInfo][];
  LISTS: Record<string, EquipmentList>;
  MOUNTS: Record<string, unknown>;
  STD_CATS: string[];
  UPGRADES: Record<string, UpgradeDef>;
  /** Items that changed their name, per warband: old → new, in the equipment
      bought from the list (`eq`) and at the Trading Post (`rare`). */
  RENAMED: Record<
    string,
    {
      eq?: Record<string, string>;
      rare?: Record<string, string>;
      /** A learned spell is stored as "Name (difficulty)": the old string → the new one. */ spells?: Record<
        string,
        string
      >;
    }
  >;
  _ALLCC: string[];
  _CCFAM: string[];
  /** Item-name patterns → weapon/armour family (null = no family). */
  _FAM: [RegExp, string | null][];
  SKILLLISTS: Record<string, SkillList>;
  SKILLSETS: Record<string, SkillList>;
  STATKEYS: StatKey[];
  SV_SKILL_BASE: Record<string, number>;
  SV_SKILL_BONUS: Record<string, number>;
  SPELLS: Record<string, SpellList>;
  ABILEN: Record<string, string>;
  ABILITYINFO: [RegExp, ItemInfo][];
  /** Diseases a spell or rule can inflict, each with its own rule. */
  AFFLICTIONS: ItemInfo[];
  BLESSINGS: EquipmentEntry[];
  MUTATIONS: EquipmentEntry[];
  MUTEN: Record<string, string>;
  MUTLABEL: Record<string, string>;
  /** What one copy of a mutation or blessing adds for good: characteristics, and `bite`, an extra attack at other values or without a weapon ("1+1"). */
  MUTMODS?: Record<string, Partial<Record<StatKey, number>> & { bite?: number }>;
  MUTSETS: Record<string, EquipmentEntry[]>;
  INJEN: Record<string, string>;
  INJURIES: InjuryDef[];
  NAMEEN: Record<string, string>;
  NR_CAT: Record<string, string>;
  NR_T: Record<string, string>;
  TERMEN: [string, string][];
  HR_LABELS: Record<string, string>;
  MARAUDER_MARKS: [string, string, string][];
  MARK_RULES: Record<string, unknown>;
  /** What the Mark of Chaos adds for good to the leader who took it. */
  MARK_MODS?: Record<string, { leader?: Partial<Record<StatKey, number>> }>;
  /** Lasting effects that are neither gear, advances nor injuries, and the drugs that can leave one (data/effects.json; the new app only). */
  EFFECTS_SOURCE: string;
  LASTING_EFFECTS: LastingEffectDef[];
  /** Who is Undead, a Daemon, one of the Possessed, larger or smaller than a man-sized creature, by `fitsWarrior`'s keys. Large units and
      vehicles carry a flag of their own and are listed only where they do not (hired ones, the Plague Cart); mutants are read off the warrior. */
  CREATURES: Record<Exclude<CreatureKind, 'mutant'>, string[]>;
  DRUG_TESTS: DrugTestDef[];
  SHEET: Record<string, unknown>;
  DISTRICTS: District[];
  /** The paths of the campaign map. Positions and paths come from the source named in MAP_SOURCE (data/campaign.json). */
  DISTRICT_LINKS: DistrictLink[];
  MAP_SOURCE: string;
  PENDING_1A: unknown[];
  UNITRACE: Record<string, string>;
  WARBANDS: Record<string, WarbandDef>;
  WBEXTRA: Record<string, Record<string, unknown>>;
  WBRACE: Record<string, string>;
  HIREDSWORDS: Record<string, HireEntry>;
  HS_GRADE_ORDER: string[];
  WBHIRE: Record<string, WarbandHireInfo>;
  DP_GRADE_ORDER: string[];
  DRAMATIS: Record<string, HireEntry>;
  /* The reference tables of the post-battle sequence (data/postbattle.json):
     rows of [roll, result, text]; the shards table [dice total, shards]. */
  PB_SOURCE: string;
  PB_HENCH_INJURY: [roll: string, result: string, text: string][];
  PB_XP_AWARDS: [what: string, exp: string, who: string][];
  PB_HERO_ADVANCE: [roll: string, result: string, text: string][];
  PB_HENCH_ADVANCE: [roll: string, result: string, text: string][];
  PB_ADVANCE_NOTES: string[];
  PB_EXPLORE_SHARDS: [total: string, shards: number][];
  PB_LOCATIONS: [dice: string, name: string, text: string][];
  /* Underdog bonus (Campaigns: Experience): [from, to (null = no upper limit), bonus] by the difference in warband rating. */
  PB_UNDERDOG: [from: number, to: number | null, bonus: number][];
  /* The ten steps in the rulebook's order: [key, what it asks] (N1; the title and link are core's PB_STEPS). */
  PB_SEQUENCE: [key: string, text: string][];
  /* What skills, items, Hired Swords and districts change in the exploration roll (N6): extra dice, re-rolls, +/-1, dice to discard. */
  PB_EXPLORE_RULES: ExploreRule[];
  /* The mentions of exploration in the data that PB_EXPLORE_RULES does not model: a lower-case piece of the sentence and the reason. A test finds every mention in the data and wants it in one list or the other. */
  /* The thirty places of the Exploration chart as steps (N7): questions to the player (rolls, tests, choices) and what each answer brings. */
  PB_LOCATION_RULES: Record<string, Record<string, unknown>[]>;
  /* The magical artefacts table: [name, what it does]; a D6 picks one. */
  PB_ARTEFACTS: [name: string, text: string][];
  /* Rules that ask for a choice after each battle, with consequences (the warband duties phase): a unit the warband has and what its owner may do. */
  PB_DUTIES: DutyDef[];
  PB_EXPLORE_EXCEPTIONS: [needle: string, why: string][];
  /* Animals and creatures for leaders' opponent profiles (data/bestiary.json;
     the new app only – legacy does not load the file). */
  BESTIARY_SOURCE: string;
  BESTIARY: BeastDef[];
  /* The campaign settings of mordheimer.net (data/settings.json, the new app only; wishes #164, #165). */
  SETTINGS_SOURCE: string;
  VANILLA: VanillaDef;
  SETTINGS: SettingDef[];
}

/** The campaign option that keeps only the original rulebook (Rob, 30.10.2026): off unless a campaign switches it on. */
export interface VanillaDef {
  id: string;
  name: string;
  /** Whether a new campaign starts with it: no. */
  default: boolean;
  summary: string;
  /** The skill lists of the rulebook – every skill of them is the rulebook's. */
  skillLists: string[];
}

/** A campaign setting: the area a campaign can play in. `id` is the slug of its page and what an item names in `settings`. */
export interface SettingDef {
  id: string;
  name: string;
  /** The title mordheimer.net gives it ("The Land of the Dead"). */
  tagline: string;
  /** Where it is played. */
  area: string;
  url: string;
  summary: string;
}

/** An animal or creature of the bestiary: a template for an opponent, never a warband's entry. */
export interface BeastDef {
  key: string;
  name: string;
  /** The words a spell or rule calls it by; they open this entry. */
  namedAs?: string;
  /** What kind of creature, where it is no animal. */
  type?: string;
  src: string;
  grade: string;
  /** The race mordheimer.net lists the warband under (Human, Undead, Chaos Human/Demon …); not the stat race of WBRACE. */
  siteRace?: string;
  /** Demon-like (Rob, 14.11.2026: the Possessed and the Carnival): the places of the Exploration chart that ask for "Possessed" mean these. */
  demonic?: boolean;
  /** An attack animal: the equipment (keys as in rosters) that buys one. It is a model of its own in battle and counts for the Rout test. */
  boughtAs?: string[];
  profile: Profile;
  sv?: string;
  equipment?: string;
  rules: [name: string, text: string][];
}

/** The data files, in the order legacy data/index.js loads them – and last the ones only the new app reads (bestiary, settings). */
/** A special rule a lasting effect can bring. */
export type EffectTrait = 'Frenzy' | 'Stupidity' | 'Fear' | 'Hatred';

/** What a warrior can be that an effect asks for. */
export type CreatureKind = 'undead' | 'daemon' | 'possessed' | 'large' | 'small' | 'mutant';

/** A lasting effect of the catalogue (data/effects.json). */
export interface LastingEffectDef {
  key: string;
  name: string;
  /** On a warrior, or on the warband as a whole (a curse). */
  scope: 'warrior' | 'warband';
  text: string;
  source: string;
  /** The change to the profile it brings when it is added; added again, it adds up. */
  mod?: Partial<Record<StatKey, number>>;
  /** `mod` lowers these values no further than this. */
  least?: Partial<Record<StatKey, number>>;
  /** It changes one value by this much, and the player says which: the rule rolls for it. */
  pick?: { by: number; of: StatKey[] };
  /** Whom the rule can strike; absent: anybody. `units`: a unit or a hired one as "warband/key", in any warband "*" + "/key".
      `warbands`: for a curse on the whole warband, the kinds of warband that can have it. */
  for?: { hero?: true; units?: string[]; warbands?: ('undead' | 'chaos')[] };
  /** The optional rule it comes from: the list keeps these apart, as most groups play without them. */
  optional?: string;
  /** Who cannot get it. */
  immune?: CreatureKind[];
  /** The number of battles it lasts, counted from the next one; absent: until it is removed. */
  lasts?: number;
  /** The special rules it brings. */
  traits?: EffectTrait[];
  /** A die to roll again and again: before each battle, or after one. */
  test?: {
    when: 'before' | 'after';
    /** A Toughness test (failed: `step` applies, or `fails` says what happens), or a D6 read against `leaves` and `ends`. */
    kind: 'toughness' | 'table';
    step?: Partial<Record<StatKey, number>>;
    fails?: string;
    /** A Toughness test that shows a 6 passes the effect on. */
    passes?: true;
    leaves?: number[];
    ends?: number[];
    /** The question to answer first: the die is only rolled if it happened. */
    ask?: string;
  };
}

/** A drug whose use before a battle asks for a roll after it. */
export interface DrugTestDef {
  id: string;
  name: string;
  /** The German catalogue name it is held under. */
  item: string;
  /** Units that take it without carrying it (the Night Goblin Fanatic). */
  units?: { wb: string; unit: string }[];
  dice: 1 | 2;
  text: string;
  results: { on: number[]; give: string }[];
}

export const DATA_FILES = [
  'races',
  'equipment',
  'skills',
  'spells',
  'abilities',
  'mutations',
  'injuries',
  'i18n',
  'houserules',
  'marks',
  'sheet',
  'campaign',
  'warbands',
  'hiredswords',
  'dramatis',
  'postbattle',
  'bestiary',
  'settings',
  'effects',
] as const;
export type DataFile = (typeof DATA_FILES)[number];

/** Raw file contents: file name → parsed JSON object. */
export type RawGameData = Partial<Record<DataFile, Record<string, unknown>>>;
