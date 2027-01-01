/* The AI pack for one battle (concept 4.10, ADR 0004): everything a writer –
   a person, or Claude in a chat – needs to turn the battle into a chapter,
   as one Markdown prompt. The app itself calls no AI. It is the briefing's
   material (who fought, the battle in the order of the story, what changed
   and why) plus what only a leader may hand over: the hidden background,
   each piece with the rule how much of it may be hinted.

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
import { ADVANCE_KINDS, AFTERMATH_KINDS, changeSubject, describeChange, OTHER_KINDS } from './briefing.ts';

/** The version of the pack's layout; it rises whenever a heading or a rule changes. */
export const PACK_FORMAT = 7;

export type PackLang = 'de' | 'en' | 'both';
/** What a leader may leave out; the battle itself is always in. */
export const PACK_PARTS = ['aftermath', 'canon', 'world', 'notes', 'plan', 'background', 'story', 'style'] as const;
export type PackPart = (typeof PACK_PARTS)[number];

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

export interface PackInput {
  campaign: string;
  battle: {
    round: number;
    title: string;
    district: string;
    playedAt: string | null;
    scenario: { title: string; rules: string } | null;
    /** The warband that attacked; empty or left out where nobody said. */
    attackerId?: string;
  };
  warbands: PackWarband[];
  /** What the records say at a glance (`battleFacts`). */
  facts?: string[];
  /** The protocol's casualties, for what each warrior did in this battle. */
  casualties: PackCasualty[];
  story: PackStoryItem[];
  /** The notes of the round that belong to no single moment of the battle. */
  roundNotes: { label: string; author: string; text: string; quote: boolean; with?: string[] }[];
  canon: PackCanon[];
  world: PackWorld;
  background: PackBackground[];
  /** The chapters written so far, oldest first; the last one comes in full. */
  chapters: PackChapter[];
  lastChapter: { heading: string; text: string } | null;
  /** The leaders' plan for this battle: the red thread the chapter should follow (empty: none). */
  plan?: string;
  /** What came before the app, in the order the leader gave it – only what precedes this battle (the caller chooses). */
  backstory?: PackBackstory[];
  style: string;
}

export interface PackOptions {
  parts: readonly PackPart[];
  lang: PackLang;
}

/** The rule a piece of background carries into the prompt, in words a writer cannot misread. */
export function ruleText(b: Pick<PackBackground, 'rule' | 'hintLimits' | 'revealedFrom'>): string {
  switch (b.rule) {
    case 'hidden':
      return 'HIDDEN — the players know nothing of this. Do not state it and do not hint at it; the writer may only keep the story consistent with it.';
    case 'hint':
      return `HINT ONLY — never state the truth. May be hinted${b.hintLimits.trim() ? `, within these limits: ${b.hintLimits.trim()}` : ' in passing, so that a careful reader can guess'}.`;
    case 'revealed':
      return `REVEALED — public${b.revealedFrom ? ` since ${b.revealedFrom}` : ''}; may be told as the players know it.`;
  }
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

const quoted = (text: string) =>
  text
    .split('\n')
    .map((l) => `> ${l}`)
    .join('\n');
const cell = (s: string) => s.replace(/\|/g, '/').replace(/\s*\n\s*/g, ' ');

const mentioned = (names: string[] | undefined) => (names?.length ? ` (with ${names.join(', ')})` : '');

/** The name a writer uses: the canon's in the language of the pack, with the roster's behind it where the two have nothing in common – the
    protocol and the changes know only that one. */
function castName(r: CastRow, lang: PackLang): string {
  const c = r.canon;
  const name = c && (lang === 'en' ? c.en || c.de : c.de || c.en);
  if (!name) return r.name;
  return name.toLowerCase().includes(r.name.toLowerCase()) ? name : `${name} (${r.name})`;
}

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
function castSection(input: PackInput, lang: PackLang): string[] {
  const L: string[] = [];
  for (const w of input.warbands) {
    const numbers = strength(w);
    if (!w.cast?.length && !numbers) continue;
    L.push('', `### ${w.name} (${w.type})${w.outcome ? ` — ${w.outcome}` : ''}`);
    if (numbers) L.push('', numbers);
    if (!w.cast?.length) continue;
    L.push('', '| Warrior | What he is | Arms and gifts | Carries | Record |', '| --- | --- | --- | --- | --- |');
    for (const r of w.cast)
      L.push(`| ${[castName(r, lang), r.what, r.arms, r.carries, r.record].map((x) => cell(x) || '–').join(' | ')} |`);
  }
  return L.length ? ['', '## The warbands', ...L] : [];
}

/** Each casualty of the protocol, in its order, and what became of him. */
function casualtySection(input: PackInput): string[] {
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

/** The Markdown prompt for one battle. */
export function buildPack(data: GameData, input: PackInput, options: PackOptions): string {
  const on = (p: PackPart) => options.parts.includes(p);
  const b = input.battle;
  const L: string[] = [];
  L.push(`<!-- mordheim-ai-pack format=${PACK_FORMAT} -->`);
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
    for (const w of said)
      L.push(
        '',
        `### ${w.name}`,
        '',
        ...w.debrief!.map(
          (d) => `- ${d.label}: ${d.turn ? `turn ${d.turn} – ` : ''}${d.text.replace(/\s*\n\s*/g, ' ')}`,
        ),
      );
  };

  /* ---- aftermath and advances ---- */
  if (on('aftermath')) {
    const line = (w: PackWarband, c: PackChange, withDeeds: boolean) => {
      const why = explanationOf(w.explain, c).text;
      const cause = SELF_TOLD.has(c.kind) ? '' : (c.cause ?? '').replace(/\.?\n/g, '; ').replace(/\.$/, '');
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

  /* ---- canon ---- */
  if (on('canon') && input.canon.length) {
    L.push(
      '',
      '## Canon',
      '',
      '| Name (EN) | Name (DE) | Voice and origin | Belongs to |',
      '| --- | --- | --- | --- |',
    );
    for (const c of input.canon)
      L.push(
        `| ${cell(c.en || c.name)} | ${cell(c.de || c.name)} | ${cell([c.voice && `voice: ${c.voice}`, c.origin && `origin: ${c.origin}`].filter(Boolean).join('; '))} | ${cell(c.warband)} |`,
      );
  }

  /* ---- world ---- */
  const w = input.world;
  if (on('world') && (w.districts.length || w.factions.length || w.people.length || w.reputation.length)) {
    L.push('', '## World');
    if (w.districts.length) {
      L.push('', 'Districts held:');
      for (const d of w.districts) L.push(`- ${d.name} — ${d.heldBy}`);
    }
    if (w.factions.length) {
      L.push('', 'Factions:');
      for (const f of w.factions)
        L.push(`- **${f.name}**${f.other ? ` (${f.other})` : ''}${f.status ? ` — ${f.status}` : ''}`);
    }
    if (w.people.length) {
      L.push('', 'People:');
      for (const p of w.people)
        L.push(
          `- **${p.name}**${p.other ? ` (${p.other})` : ''}${p.faction ? `, ${p.faction}` : ''}${p.status ? ` — ${p.status}` : ''}`,
        );
    }
    if (w.reputation.length) {
      L.push('', 'Reputation:');
      for (const r of w.reputation)
        L.push(`- ${r.warband} with ${r.faction}: ${r.value > 0 ? '+' : r.value < 0 ? '−' : ''}${Math.abs(r.value)}`);
    }
  }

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

  /* ---- background: hard rules ---- */
  if (on('background') && input.background.length) {
    L.push(
      '',
      '## Background — hard rules ⚑',
      '',
      'This is for the writer alone. Every piece carries the rule how far it may be told; the rule is not a suggestion.',
    );
    for (const e of input.background) {
      L.push('', `### ${e.title} (${e.kind})`, '', `Rule: ${ruleText(e)}`);
      if (e.truth.trim()) L.push('', `The truth: ${e.truth.trim()}`);
      if (e.playersKnow.trim()) L.push('', `What the players know: ${e.playersKnow.trim()}`);
    }
  }

  /* ---- the story so far ---- */
  const told = (input.backstory ?? []).filter((s) => s.text.trim());
  if (on('story') && (told.length || input.chapters.length || input.lastChapter)) {
    L.push('', '## The story so far');
    if (told.length) {
      L.push(
        '',
        '### Backstory — before the app',
        '',
        'What happened before this chronicle began, as the group wrote it down. It is canon: keep to it.',
      );
      for (const s of told) L.push('', `#### ${s.heading}`, '', s.text.trim());
    }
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

  /* ---- style ---- */
  if (on('style') && input.style.trim()) L.push('', '## Style', '', input.style.trim());

  return L.join('\n') + '\n';
}

/** A rough size: the characters and, at about four to a token, the tokens. */
export function packSize(text: string): { chars: number; tokens: number } {
  return { chars: text.length, tokens: Math.round(text.length / 4) };
}
