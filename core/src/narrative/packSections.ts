/* The sections every kind of AI pack is put together from (pack.ts, packKinds.ts), and the "Story material" of a player (material.ts). Each
   gives its lines with the heading in front, and none at all where there is nothing to say. Pure. */
import type { CastRow } from './cast.ts';
import type { Obituary } from './facts.ts';
import { lifeLabel, type LifeEntry } from './life.ts';
import type {
  PackBackground,
  PackBackstory,
  PackCanon,
  PackDebrief,
  PackKind,
  PackLang,
  PackLife,
  PackProfile,
  PackWorld,
} from './pack.ts';

/** The version of the pack's layout, as text and as data; it rises whenever a heading or a rule changes. */
export const PACK_FORMAT = 8;

/** The first line of a pack: which layout, and what it is for. */
export const formatLine = (kind: PackKind) => `<!-- mordheim-ai-pack format=${PACK_FORMAT} kind=${kind} -->`;

export const quoted = (text: string) =>
  text
    .split('\n')
    .map((l) => `> ${l}`)
    .join('\n');
export const cell = (s: string) => s.replace(/\|/g, '/').replace(/\s*\n\s*/g, ' ');

/** Words of several lines as one line of a list. */
export const oneLine = (s: string) => s.trim().replace(/\s*\n\s*/g, ' ');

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

/** The name a writer uses: the canon's in the language of the pack, with the roster's behind it where the two have nothing in common – the
    protocol and the changes know only that one. */
function castName(r: CastRow, lang: PackLang): string {
  const c = r.canon;
  const name = c && (lang === 'en' ? c.en || c.de : c.de || c.en);
  if (!name) return r.name;
  return name.toLowerCase().includes(r.name.toLowerCase()) ? name : `${name} (${r.name})`;
}

/** The warriors of a warband as a table. `record`: with what each has done and been through in battle. */
export function castTable(rows: readonly CastRow[], lang: PackLang, record = true): string[] {
  const head = ['Warrior', 'What he is', 'Arms and gifts', 'Carries', ...(record ? ['Record'] : [])];
  return [
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => {
      const cells = [castName(r, lang), r.what, r.arms, r.carries, ...(record ? [r.record] : [])];
      return `| ${cells.map((x) => cell(x) || '–').join(' | ')} |`;
    }),
  ];
}

/** One line of a warrior's life: "Battle 2: …", a note with who wrote it, a change with its player's explanation. */
function lifeLine(e: LifeEntry): string {
  const where = [lifeLabel(e.round), e.moment ?? (e.kind === 'note' && e.by ? `note by ${e.by}` : '')].filter(Boolean);
  const text = oneLine(e.text);
  return `- ${where.join(' · ')}: ${e.kind === 'note' && !e.moment ? `“${text}”` : text}${e.why ? ` Explanation: ${oneLine(e.why)}` : ''}`;
}
/** Each warrior with something to tell, by name, and his life in order. */
export const lifeLines = (lives: readonly PackLife[]): string[] =>
  lives.filter((w) => w.life.length).flatMap((w) => ['', `**${w.name}**`, '', ...w.life.map(lifeLine)]);

export const fallenLines = (fallen: readonly Obituary[]): string[] => fallen.map((f) => `- ${f.text}`);

/** One answer of the debrief. */
export const debriefLine = (d: PackDebrief) => `- ${d.label}: ${d.turn ? `turn ${d.turn} – ` : ''}${oneLine(d.text)}`;

/** What the players wrote of their warriors. */
export const profileLines = (profiles: readonly PackProfile[]): string[] =>
  profiles.map(
    (p) => `- **${p.name}**${p.faction ? ` (${p.faction})` : ''}${p.text.trim() ? `: ${oneLine(p.text)}` : ''}`,
  );

export function canonSection(canon: readonly PackCanon[]): string[] {
  if (!canon.length) return [];
  return [
    '',
    '## Canon',
    '',
    '| Name (EN) | Name (DE) | Voice and origin | Belongs to |',
    '| --- | --- | --- | --- |',
    ...canon.map(
      (c) =>
        `| ${cell(c.en || c.name)} | ${cell(c.de || c.name)} | ${cell([c.voice && `voice: ${c.voice}`, c.origin && `origin: ${c.origin}`].filter(Boolean).join('; '))} | ${cell(c.warband)} |`,
    ),
  ];
}

export function worldSection(w: PackWorld): string[] {
  const L: string[] = [];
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
  return L.length ? ['', '## World', ...L] : [];
}

/** The hidden background, each piece with its rule. */
export function backgroundSection(background: readonly PackBackground[]): string[] {
  if (!background.length) return [];
  const L = [
    '',
    '## Background — hard rules ⚑',
    '',
    'This is for the writer alone. Every piece carries the rule how far it may be told; the rule is not a suggestion.',
  ];
  for (const e of background) {
    L.push('', `### ${e.title} (${e.kind})`, '', `Rule: ${ruleText(e)}`);
    if (e.truth.trim()) L.push('', `The truth: ${e.truth.trim()}`);
    if (e.playersKnow.trim()) L.push('', `What the players know: ${e.playersKnow.trim()}`);
  }
  return L;
}

/** What came before the app, the heading as deep as asked ("##"). */
export function backstoryLines(backstory: readonly PackBackstory[], depth: string): string[] {
  const told = backstory.filter((s) => s.text.trim());
  if (!told.length) return [];
  return [
    '',
    `${depth} Backstory — before the app`,
    '',
    'What happened before this chronicle began, as the group wrote it down. It is canon: keep to it.',
    ...told.flatMap((s) => ['', `${depth}# ${s.heading}`, '', s.text.trim()]),
  ];
}

export const styleSection = (style: string): string[] => (style.trim() ? ['', '## Style', '', style.trim()] : []);
