/* The AI pack (concept 4.10, ADR 0004): everything a writer – a person, or
   Claude in a chat – needs, as one Markdown prompt. The app itself calls no
   AI. Three kinds: for the chapter of one battle, the briefing's material
   (who fought, the battle in the order of the story, what changed and why);
   for the prologue, who the warbands are; and the campaign so far, for
   whoever goes on writing. Each with what only a leader may hand over: the
   hidden background, each piece with the rule how much of it may be hinted.
   The other two kinds are put together in packKinds.ts from the sections all
   three share (packSections.ts); packJson.ts makes data of the same input.

   Pure formatting. The caller gathers the input – the leader's device, from
   what it already reads (ADR 0005) – and chooses the parts and the language.
   The format is versioned (`PACK_FORMAT`), so a chat, the pipeline and a
   later connector all get the same thing; the first line says which. */
import type { GameData } from '../data/types.ts';
import type { Change } from '../changes/diff.ts';
import { explanationOf } from '../changes/reconcile.ts';
import { scenarioLine } from '../campaign/scenarios.ts';
import type { PostBattleState } from '../campaign/postbattle.ts';
import type { WarbandState } from '../state/types.ts';
import type { CastRow } from './cast.ts';
import type { Obituary } from './facts.ts';
import type { LifeEntry } from './life.ts';
import { campaignPack, prologuePack } from './packKinds.ts';
import {
  backgroundSection,
  backstoryLines,
  canonSection,
  castTable,
  cell,
  debriefLine,
  formatLine,
  quoted,
  styleSection,
  worldSection,
} from './packSections.ts';
import { ADVANCE_KINDS, AFTERMATH_KINDS, changeSubject, describeChange, OTHER_KINDS } from './briefing.ts';

export { PACK_FORMAT, ruleText } from './packSections.ts';

export type PackLang = 'de' | 'en' | 'both';
/** What a leader may leave out. */
export const PACK_PARTS = [
  'aftermath',
  'lives',
  'canon',
  'world',
  'notes',
  'plan',
  'background',
  'story',
  'style',
] as const;
export type PackPart = (typeof PACK_PARTS)[number];
/** What a pack is for. */
export type PackKind = 'battle' | 'prologue' | 'campaign';
/** What there is to leave out of each kind; who and what it is about is always in. */
export const PARTS_OF: Record<PackKind, readonly PackPart[]> = {
  battle: PACK_PARTS.filter((p) => p !== 'lives'),
  prologue: ['world', 'story', 'canon', 'background', 'style'],
  campaign: ['lives', 'notes', 'story', 'world', 'canon', 'background', 'style'],
};

/** `cause`: why it changed, as the change list says it (`causeOf`). */
export type PackChange = Change & { unexplained: boolean; cause?: string };

export interface PackWarband {
  warbandId: string;
  name: string;
  /** The kind of warband, as the player reads it ("Mercenaries"). */
  type: string;
  player: string;
  outcome: string;
  /** The changes frozen with its mark after this battle (ADR 0003). */
  changes: PackChange[];
  /** The player's explanations, by change key. */
  explain: Record<string, string>;
  /** The interlude the player wrote after this battle's round. */
  interlude: string;
  /** What the round after this battle brought and cost (`roundBrought`). */
  brought?: string[];
  /** Who stood on the field (`castOf`), from the version marked after this battle. */
  cast?: CastRow[];
  /** Its numbers as they were frozen when it went into the battle and when it was marked after it; null: not frozen. */
  before?: PackTotals | null;
  after?: PackTotals | null;
  /** Who leads it after this battle. */
  leader?: string;
  /** What its player answered in the debrief after the battle, in the order of the questions. */
  debrief?: PackDebrief[];
}
/** One answer of the debrief: the question, what was said, and for a moment the turn it happened in. */
export interface PackDebrief {
  label: string;
  turn: number | null;
  text: string;
}
export interface PackTotals {
  rating: number;
  models: number;
  gold: number;
  /** All it has lost so far, not in this battle alone. */
  fallen: number;
}

/** One side of a protocol entry. */
export interface PackSide {
  warbandId?: string;
  uid?: number | null;
  name: string;
  /** Nobody: a fall, a fire, the scenario. */
  env?: boolean;
}
/** `how`: how it happened, in words ("in close combat, critical hit"), absent where nobody said; `note`: what was typed with it; `outcome`: what became of him (`casualtyOutcomes`). */
export interface PackCasualty {
  turn: number | null;
  victim: PackSide;
  attacker: PackSide | null;
  how?: string;
  note: string;
  outcome: string;
}

/** A block of the battle's story, as the timeline orders it. */
export interface PackStoryItem {
  segment: 'before' | 'course' | 'aftermath';
  /** What it is, as the app names it: "Protocol", "Scene", "Note", "Dice moment", "Picture"; of a moment its name, "Heroic deed". */
  label: string;
  /** Said by someone, to be kept word for word. */
  quote: boolean;
  turn: number | null;
  author: string;
  text: string;
  /** A sealed note that was opened when the battle closed. */
  opened: boolean;
  /** Whom a note tells of, by name; a quote's speaker is its author. */
  with?: string[];
}

export interface PackCanon {
  name: string;
  warband: string;
  de: string;
  en: string;
  voice: string;
  origin: string;
  /** Whose: goes with a warband that is left out. */
  warbandId?: string;
}

export interface PackWorld {
  districts: { name: string; heldBy: string }[];
  factions: { name: string; other: string; status: string }[];
  people: { name: string; other: string; faction: string; status: string }[];
  reputation: { warband: string; faction: string; value: number }[];
}

/** How far a piece of the background may be told. */
export type PackRule = 'hidden' | 'hint' | 'revealed';
export interface PackBackground {
  kind: string;
  title: string;
  /** The truth, for the writer to know and keep consistent. */
  truth: string;
  playersKnow: string;
  rule: PackRule;
  hintLimits: string;
  /** For `revealed`: from which battle it is public. */
  revealedFrom: string;
}

/** A section of the backstory – what came before the app – as a leader brought it in. */
export interface PackBackstory {
  heading: string;
  /** The battle it tells of; null: the time before the first. */ battleNo: number | null;
  text: string;
}

export interface PackChapter {
  label: string;
  title: string;
  icDate: string;
  place: string;
  victor: string;
}

/** What every kind of pack carries. */
export interface PackCommon {
  campaign: string;
  /** The campaign's round: how many battles lie behind it. */
  round: number;
  canon: PackCanon[];
  world: PackWorld;
  background: PackBackground[];
  style: string;
}
export interface BattlePackInput extends PackCommon {
  kind: 'battle';
  battle: {
    round: number;
    title: string;
    district: string;
    playedAt: string | null;
    scenario: { title: string; rules: string } | null;
    /** The warband that attacked; empty or left out where nobody said. */
    attackerId?: string;
    /** The highest turn the protocol names. */
    turns?: number;
  };
  warbands: PackWarband[];
  /** What the records say at a glance (`battleFacts`). */
  facts?: string[];
  /** The protocol's casualties, for what each warrior did in this battle. */
  casualties: PackCasualty[];
  story: PackStoryItem[];
  /** The notes of the round that belong to no single moment of the battle. */
  roundNotes: { label: string; author: string; text: string; quote: boolean; with?: string[] }[];
  /** The chapters written so far, oldest first; the last one comes in full. */
  chapters: PackChapter[];
  lastChapter: { heading: string; text: string } | null;
  /** The leaders' plan for this battle: the red thread the chapter should follow (empty: none). */
  plan?: string;
  /** What came before the app, in the order the leader gave it – only what precedes this battle (the caller chooses). */
  backstory?: PackBackstory[];
}

/** A warrior's story so far, as `lifeOf` tells it. */
export interface PackLife {
  uid: number | string;
  name: string;
  life: LifeEntry[];
}
/** What a player wrote of a warrior beyond his names, voice and origin, which are the canon's. */
export interface PackProfile {
  uid: number | string;
  name: string;
  faction: string;
  text: string;
}
export interface ProloguePackInput extends PackCommon {
  kind: 'prologue';
  warbands: {
    warbandId: string;
    name: string;
    type: string;
    player: string;
    /** Who came to Mordheim: from the version the warband entered the campaign with. */
    cast: CastRow[];
    leader?: string;
    /** The prologue its player wrote. */
    prologue: string;
    profiles: PackProfile[];
  }[];
  /** What came before the app and before the first battle. */
  backstory: PackBackstory[];
  /** The prologue chapters there are, in full. */
  chapters: { heading: string; text: string }[];
}
export interface CampaignPackInput extends PackCommon {
  kind: 'campaign';
  warbands: {
    warbandId: string;
    name: string;
    type: string;
    player: string;
    /** Its numbers today; null: its file could not be read. */
    now: PackTotals | null;
    leader?: string;
    /** Who is in it today. */
    cast: CastRow[];
    lives: PackLife[];
    fallen: Obituary[];
  }[];
  battles: {
    round: number;
    title: string;
    /** What was played and who attacked, as `scenarioLine` says it. */
    played: string;
    district: string;
    playedAt: string | null;
    /** Still being fought. */
    open: boolean;
    outcomes: { warband: string; outcome: string }[];
    facts: string[];
  }[];
  /** The open threads, newest first. */
  threads: { label: string; where: string; author: string; text: string }[];
  /** The chapters there are, published and drafts. */
  chapters: { label: string; title: string; state: string }[];
}
export type PackInput = BattlePackInput | ProloguePackInput | CampaignPackInput;

export interface PackOptions {
  parts: readonly PackPart[];
  lang: PackLang;
  /** The warbands whose warriors go in, by id, where there is a choice (every kind but the battle's); left out: all. */
  warbands?: readonly string[];
}

const LANG_RULE: Record<PackLang, string> = {
  de: 'Write the chapter in German.',
  en: 'Write the chapter in English.',
  both: 'Write the chapter in German, then give an English version of it.',
};

const SEGMENT_TITLE: Record<PackStoryItem['segment'], string> = {
  before: 'Before the battle',
  course: 'The course of the battle',
  aftermath: 'Aftermath',
};

const GEAR_KINDS: ReadonlySet<string> = new Set(['gear_added', 'gear_removed', 'wyrd', 'gold']);
/** A cause that only says the change again is left out. */
const SELF_TOLD: ReadonlySet<string> = new Set(['stat', 'skill', 'spell', 'promoted', 'recruited', 'hired']);

/** Why a change happened: what the records say, and what the player wrote of it. */
export const reasons = (w: PackWarband, c: PackChange): { cause: string; why: string } => ({
  cause: SELF_TOLD.has(c.kind) ? '' : (c.cause ?? '').replace(/\.?\n/g, '; ').replace(/\.$/, ''),
  why: explanationOf(w.explain, c).text,
});

/** What the round after a battle brought and cost, as the warband's own record says it: the exploration, what else was found, who sat out or
    was taken, and every gold piece with its reason. */
export function roundBrought(s: WarbandState, round: number): string[] {
  const rec = (s.campaign as { postbattle?: Record<string, PostBattleState> } | undefined)?.postbattle?.[round];
  const told = (s.campaign?.log ?? []).filter(
    (e) =>
      Number(e.round) === round &&
      (e.type === 'explore' ||
        e.type === 'missed' ||
        e.type === 'captive' ||
        (e.type === 'injury' && /returns with all/.test(e.text))),
  );
  // gold is told by the ledger, shards found by the exploration's own entries
  const finds = (rec?.finds ?? []).filter(
    (f) => f.kind === 'exp' || f.kind === 'item' || f.kind === 'note' || (f.source === 'upkeep' && f.amount === 0),
  );
  const booked = (s.ledger ?? []).filter(
    (e) => (Number(e.round) || 0) === round && e.kind !== 'open' && e.amount !== 0,
  );
  return [
    ...told.map((e) => e.text),
    ...finds.map((f) => f.text),
    ...booked.map((e) => `${e.text} (${e.amount > 0 ? '+' : '−'}${Math.abs(e.amount)} gc)`),
  ];
}

/** What one warrior did in this battle, from the protocol. */
function deeds(cas: PackCasualty[], warbandId: string, uid: number | string | null): string {
  if (uid == null) return '';
  const is = (s: PackSide | null) => !!s && s.warbandId === warbandId && s.uid != null && String(s.uid) === String(uid);
  const put = cas.filter((c) => is(c.attacker));
  const fell = cas.filter((c) => is(c.victim));
  const parts: string[] = [];
  if (put.length) parts.push(`put ${put.map((c) => c.victim.name || 'an enemy').join(', ')} out of action`);
  if (fell.length) parts.push(`went down${fell[0]!.attacker?.name ? ` to ${fell[0]!.attacker.name}` : ''}`);
  return parts.length ? ` In this battle: ${parts.join('; ')}.` : ' In this battle: nothing recorded.';
}

const mentioned = (names: string[] | undefined) => (names?.length ? ` (with ${names.join(', ')})` : '');

/** "Went in with rating 76, 5 models, 130 gc. Came out with …, 1 fallen (3 in all). Leader: Magister." */
function strength(w: PackWarband): string {
  const n = (t: PackTotals) => `rating ${t.rating}, ${t.models} model${t.models === 1 ? '' : 's'}, ${t.gold} gc`;
  const { before, after } = w;
  const lost = after && before ? Math.max(0, after.fallen - before.fallen) : 0;
  return [
    before && `Went in with ${n(before)}.`,
    after &&
      `Came out with ${n(after)}, ${before ? `${lost} fallen${after.fallen !== lost ? ` (${after.fallen} in all)` : ''}` : `${after.fallen} fallen in all`}.`,
    w.leader && `Leader: ${w.leader}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Who stood on the field, a table per warband. */
function castSection(input: BattlePackInput, lang: PackLang): string[] {
  const L: string[] = [];
  for (const w of input.warbands) {
    const numbers = strength(w);
    if (!w.cast?.length && !numbers) continue;
    L.push('', `### ${w.name} (${w.type})${w.outcome ? ` — ${w.outcome}` : ''}`);
    if (numbers) L.push('', numbers);
    if (!w.cast?.length) continue;
    L.push('', ...castTable(w.cast, lang));
  }
  return L.length ? ['', '## The warbands', ...L] : [];
}

/** Each casualty of the protocol, in its order, and what became of him. */
function casualtySection(input: BattlePackInput): string[] {
  if (!input.casualties.length) return [];
  const who = (s: PackSide | null): string => {
    if (!s) return '–';
    if (s.env) return 'the surroundings';
    const wb = input.warbands.find((w) => w.warbandId === s.warbandId)?.name;
    if (!wb) return s.name || '–';
    return s.uid == null && s.name === wb ? `someone of ${wb}` : `${s.name} (${wb})`;
  };
  return [
    '',
    '## Casualties and what became of them',
    '',
    '| Turn | Out of action | By | How | What became of him |',
    '| --- | --- | --- | --- | --- |',
    ...input.casualties.map(
      (c) =>
        `| ${[String(c.turn ?? '–'), who(c.victim), who(c.attacker), c.how ?? '', c.outcome].map((x) => cell(x) || '–').join(' | ')} |`,
    ),
  ];
}

/** The Markdown prompt, for whatever the input is about. */
export function buildPack(data: GameData, input: PackInput, options: PackOptions): string {
  switch (input.kind) {
    case 'prologue':
      return prologuePack(input, options);
    case 'campaign':
      return campaignPack(input, options);
    case 'battle':
      return battlePack(data, input, options);
  }
}

function battlePack(data: GameData, input: BattlePackInput, options: PackOptions): string {
  const on = (p: PackPart) => options.parts.includes(p);
  const b = input.battle;
  const L: string[] = [];
  L.push(formatLine('battle'));
  L.push(`# ${input.campaign} — Battle ${b.round}${b.title ? `: ${b.title}` : ''}`, '');
  const facts = input.facts ?? [];
  L.push(
    `Write the chapter of this battle for the campaign’s chronicle from the material below. Keep to the canon spellings. Quotes are verbatim: keep their wording. Never state what the background marks as hidden, and hint only where it allows. Do not invent facts about the people listed here; what is missing, leave open.${facts.length ? ' Lines under ‘At a glance’ are computed from the records: use them, do not contradict them.' : ''}`,
  );
  L.push(LANG_RULE[options.lang]);

  /* ---- who fought and where ---- */
  L.push('', '## Who fought', '');
  const attacker = input.warbands.find((w) => w.warbandId === b.attackerId)?.name ?? '';
  const played = scenarioLine(
    b.scenario?.title ?? '',
    attacker,
    input.warbands.map((w) => w.name),
  );
  // who attacked makes it a sentence, which stands on a line of its own
  const meta = [
    b.district && `Location: ${b.district}`,
    !attacker && played,
    b.playedAt && `Played: ${b.playedAt}`,
  ].filter(Boolean);
  if (meta.length) L.push(meta.join(' · '), '');
  if (attacker) L.push(played, '');
  for (const w of input.warbands)
    L.push(
      `- **${w.name}** (${w.type})${w.player ? `, played by ${w.player}` : ''}${w.outcome ? ` — ${w.outcome}` : ''}`,
    );
  if (b.scenario?.rules.trim()) L.push('', `### The scenario: ${b.scenario.title}`, '', b.scenario.rules.trim());

  if (facts.length) L.push('', '## At a glance (derived from the records)', '', ...facts.map((f) => `- ${f}`));

  L.push(...castSection(input, options.lang));

  /* ---- the battle in the order of the story ---- */
  L.push('', '## The battle, in story order');
  const segments = (['before', 'course', 'aftermath'] as const)
    .map((s) => ({ s, items: input.story.filter((i) => i.segment === s) }))
    .filter((x) => x.items.length);
  if (!segments.length) L.push('', 'Nothing was recorded.');
  for (const { s, items } of segments) {
    L.push('', `### ${SEGMENT_TITLE[s]}`, '');
    for (const i of items) {
      const who = [i.turn != null && `turn ${i.turn}`, i.author].filter(Boolean).join(', ');
      if (i.quote) L.push(`- ${i.label}${who ? ` (${who})` : ''}:`, quoted(i.text));
      else
        L.push(
          `- ${i.label}${i.opened ? ' (sealed, opened)' : ''}${who ? ` (${who})` : ''}${mentioned(i.with)}: ${i.text}`,
        );
    }
  }
  L.push(...casualtySection(input));

  /* ---- what the players said after the battle: notes, so left out with them ---- */
  const debrief = () => {
    const said = on('notes') ? input.warbands.filter((w) => w.debrief?.length) : [];
    if (!said.length) return;
    L.push('', '## The players’ debrief');
    for (const w of said) L.push('', `### ${w.name}`, '', ...w.debrief!.map(debriefLine));
  };

  /* ---- aftermath and advances ---- */
  if (on('aftermath')) {
    const line = (w: PackWarband, c: PackChange, withDeeds: boolean) => {
      const { why, cause } = reasons(w, c);
      return `- **${changeSubject(c, w.name)}** ${describeChange(data, c)}.${withDeeds ? deeds(input.casualties, w.warbandId, c.uid) : ''}${cause ? ` Cause: ${cause}.` : ''}${why ? ` Explanation: ${why}` : ''}${c.unexplained ? ' *(no recorded cause)*' : ''}`;
    };
    /* `between`: the changes made between the battles, told apart from what this one did. */
    const section = (title: string, kinds: ReadonlySet<string> | null, withDeeds: boolean) => {
      const rows = input.warbands
        .map((w) => ({
          w,
          cs: w.changes.filter((c) => (kinds ? !c.payload.between && kinds.has(c.kind) : !!c.payload.between)),
        }))
        .filter((r) => r.cs.length);
      if (!rows.length) return;
      L.push('', `## ${title}`);
      for (const { w, cs } of rows) {
        L.push('', `### ${w.name}`, '');
        for (const c of cs) L.push(line(w, c, withDeeds));
      }
    };
    section('Between the battles', null, false);
    section('Aftermath', AFTERMATH_KINDS, false);
    section('Advances', ADVANCE_KINDS, true);
    section('Equipment and gold', GEAR_KINDS, false);
    section('Other changes', OTHER_KINDS, false);
    const brought = input.warbands.filter((w) => w.brought?.length);
    if (brought.length) {
      L.push('', '## What the round brought');
      for (const w of brought) L.push('', `### ${w.name}`, '', ...w.brought!.map((x) => `- ${x}`));
    }
    debrief();
    const inter = input.warbands.filter((w) => w.interlude.trim());
    if (inter.length) {
      L.push('', '## Interludes');
      for (const w of inter) L.push('', `### ${w.name}`, '', w.interlude.trim());
    }
    const missing = input.warbands
      .map((w) => ({ w, open: w.changes.filter((c) => c.unexplained && !explanationOf(w.explain, c).text) }))
      .filter((r) => r.open.length);
    L.push('', '## Missing explanations', '');
    if (!missing.length) L.push('None — every change has its explanation or its cause.');
    for (const { w, open } of missing)
      L.push(
        `- ${w.name}: ${open.length} (${open.map((c) => `${changeSubject(c, w.name)} ${describeChange(data, c)}`).join('; ')})`,
      );
  } else debrief();

  if (on('canon')) L.push(...canonSection(input.canon));
  if (on('world')) L.push(...worldSection(input.world));

  /* ---- notes of the round ---- */
  if (on('notes') && input.roundNotes.length) {
    L.push('', '## Notes of the round', '');
    for (const n of input.roundNotes) {
      if (n.quote) L.push(`- ${n.label}${n.author ? ` (${n.author})` : ''}:`, quoted(n.text));
      else L.push(`- ${n.label}${n.author ? ` (${n.author})` : ''}${mentioned(n.with)}: ${n.text}`);
    }
  }

  /* ---- the leaders' plan: direction ---- */
  if (on('plan') && input.plan?.trim()) {
    L.push(
      '',
      '## The leaders’ plan ⚑',
      '',
      'Direction for the writer alone: where the leaders want this chapter to go. Steer the story toward it as far as the material allows; never contradict what was recorded, and do not tell the players anything here that the story does not show.',
      '',
      input.plan.trim(),
    );
  }

  if (on('background')) L.push(...backgroundSection(input.background));

  /* ---- the story so far ---- */
  const told = backstoryLines(input.backstory ?? [], '###');
  if (on('story') && (told.length || input.chapters.length || input.lastChapter)) {
    L.push('', '## The story so far', ...told);
    if (input.chapters.length) {
      L.push('', 'Chapters written:');
      for (const c of input.chapters)
        L.push(
          `- ${c.label ? `${c.label} · ` : ''}${c.title}${[c.icDate, c.place, c.victor && `victor: ${c.victor}`].filter(Boolean).length ? ` (${[c.icDate, c.place, c.victor && `victor: ${c.victor}`].filter(Boolean).join(', ')})` : ''}`,
        );
    }
    if (input.lastChapter)
      L.push('', `### The last chapter in full: ${input.lastChapter.heading}`, '', input.lastChapter.text.trim());
  }

  if (on('style')) L.push(...styleSection(input.style));

  return L.join('\n') + '\n';
}

/** A pack of more words than this is long for one chat: what can go is then named. An estimate, until real packs say otherwise. */
export const LONG_PACK = 12_000;

/** A rough size: the characters, the words and, at about four characters to a token, the tokens. The marks of the layout are no words. */
export function packSize(text: string): { chars: number; words: number; tokens: number } {
  const words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return { chars: text.length, words, tokens: Math.round(text.length / 4) };
}
