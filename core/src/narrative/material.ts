/* "Story material" (concept 4.10): what a player hands to whoever writes of their own warband – who is in it, what each has lived through,
   the dead, what the player said after the battles, the notes that name a warrior, the profiles. Everything in it is the player's own or
   public; the AI pack with the hidden background stays with the leaders. Pure formatting: the player's device gathers it. */
import type { CastRow } from './cast.ts';
import type { Obituary } from './facts.ts';
import type { PackDebrief, PackLife, PackTotals } from './pack.ts';
import { castTable, debriefLine, fallenLines, lifeLines, oneLine, PACK_FORMAT, quoted } from './packSections.ts';

/** A warrior's profile in full, each field with its label. */
export interface MaterialProfile {
  name: string;
  fields: { label: string; text: string }[];
}
export interface MaterialInput {
  name: string;
  type: string;
  /** '' for a warband of no campaign. */
  campaign: string;
  round: number;
  now: PackTotals;
  leader: string;
  cast: CastRow[];
  lives: PackLife[];
  fallen: Obituary[];
  /** What was said after each battle, oldest first. */
  debriefs: { battle: string; answers: PackDebrief[] }[];
  /** The notes that name one of them, oldest first. */
  notes: { label: string; where: string; author: string; text: string; quote: boolean; with: string[] }[];
  profiles: MaterialProfile[];
}

export function storyMaterial(m: MaterialInput): string {
  const { now } = m;
  const L = [
    `<!-- mordheim-story-material format=${PACK_FORMAT} -->`,
    `# ${m.name} — story material`,
    '',
    'What the records say of this warband and its warriors, for whoever writes its story. Do not invent facts about the people listed here; what is missing, leave open. Quotes are verbatim: keep their wording.',
    '',
    `## The warband`,
    '',
    [
      `${m.type}${m.campaign ? ` in the campaign “${m.campaign}”` : ''}${m.round > 0 ? `, after battle ${m.round}` : ''}.`,
      `Rating ${now.rating}, ${now.models} warrior${now.models === 1 ? '' : 's'}, ${now.gold} gc, ${now.fallen} fallen.`,
      m.leader && `Leader: ${m.leader}.`,
    ]
      .filter(Boolean)
      .join(' '),
  ];
  if (m.cast.length) L.push('', ...castTable(m.cast, 'en'));
  const lives = lifeLines(m.lives);
  if (lives.length) L.push('', '## Their lives', ...lives);
  if (m.fallen.length) L.push('', '## The fallen', '', ...fallenLines(m.fallen));
  if (m.debriefs.length) {
    L.push('', '## After the battles');
    for (const d of m.debriefs) L.push('', `### ${d.battle}`, '', ...d.answers.map(debriefLine));
  }
  if (m.notes.length) {
    L.push('', '## Notes that name them', '');
    for (const n of m.notes) {
      const who = [n.where, n.author].filter(Boolean).join(', ');
      const head = `- ${n.label}${who ? ` (${who})` : ''}${n.with.length ? ` (with ${n.with.join(', ')})` : ''}:`;
      if (n.quote) L.push(head, quoted(n.text));
      else L.push(`${head} ${oneLine(n.text)}`);
    }
  }
  if (m.profiles.length) {
    L.push('', '## Profiles');
    for (const p of m.profiles)
      L.push('', `**${p.name}**`, '', ...p.fields.map((f) => `- ${f.label}: ${oneLine(f.text)}`));
  }
  return L.join('\n') + '\n';
}
