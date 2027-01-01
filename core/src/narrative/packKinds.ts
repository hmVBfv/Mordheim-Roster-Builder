/* The AI pack for the prologue and for the campaign so far (concept 4.10): who the warbands are before their first battle, and where
   everything stands, for a chat that knows nothing of it yet. Put together from the sections all kinds share. Pure. */
import type { CampaignPackInput, PackLang, PackOptions, PackPart, ProloguePackInput } from './pack.ts';
import {
  backgroundSection,
  backstoryLines,
  canonSection,
  castTable,
  cell,
  fallenLines,
  formatLine,
  lifeLines,
  oneLine,
  profileLines,
  styleSection,
  worldSection,
} from './packSections.ts';

/** What holds for every writer, whatever he is given. */
const RULES =
  'Keep to the canon spellings. Never state what the background marks as hidden, and hint only where it allows. Do not invent facts about the people listed here; what is missing, leave open.';

const PROLOGUE_LANG: Record<PackLang, string> = {
  de: 'Write the prologue in German.',
  en: 'Write the prologue in English.',
  both: 'Write the prologue in German, then give an English version of it.',
};
const CAMPAIGN_LANG: Record<PackLang, string> = {
  de: 'The chapters are written in German.',
  en: 'The chapters are written in English.',
  both: 'The chapters are written in German, each with an English version.',
};

/** Whether a warband's warriors were chosen to go in. */
export const chosen = (o: PackOptions, warbandId: string | undefined): boolean =>
  !o.warbands || warbandId === undefined || o.warbands.includes(warbandId);

const heading = (w: { name: string; type: string; player: string }) =>
  `### ${w.name} (${w.type})${w.player ? `, played by ${w.player}` : ''}`;

export function prologuePack(input: ProloguePackInput, options: PackOptions): string {
  const on = (p: PackPart) => options.parts.includes(p);
  const L = [
    formatLine('prologue'),
    `# ${input.campaign} — The prologue`,
    '',
    `Write the prologue of the campaign’s chronicle from the material below: who these warbands are and what brings them here, before the first battle. ${RULES}`,
    PROLOGUE_LANG[options.lang],
  ];
  if (on('world')) L.push(...worldSection(input.world));

  L.push('', '## The warbands');
  const warbands = input.warbands.filter((w) => chosen(options, w.warbandId));
  if (!warbands.length) L.push('', 'None is listed.');
  for (const w of warbands) {
    L.push('', heading(w));
    if (w.leader) L.push('', `Leader: ${w.leader}.`);
    if (w.cast.length) L.push('', ...castTable(w.cast, options.lang, false));
    if (w.prologue.trim()) L.push('', '#### Their own story', '', w.prologue.trim());
    if (w.profiles.length) L.push('', '#### Of the warriors', '', ...profileLines(w.profiles));
  }

  if (on('story')) {
    L.push(...backstoryLines(input.backstory, '##'));
    if (input.chapters.length) {
      L.push('', '## The prologue so far');
      for (const c of input.chapters) L.push('', `### ${c.heading}`, '', c.text.trim());
    }
  }
  if (on('canon')) L.push(...canonSection(input.canon.filter((c) => chosen(options, c.warbandId))));
  if (on('background')) L.push(...backgroundSection(input.background));
  if (on('style')) L.push(...styleSection(input.style));
  return L.join('\n') + '\n';
}

/** Where the campaign stands: its round, and each warband in numbers. */
function standing(input: CampaignPackInput): string[] {
  const n = input.round;
  return [
    '',
    '## Where the campaign stands',
    '',
    n > 0 ? `After battle ${n}.` : 'Before the first battle.',
    '',
    '| Warband | Kind | Player | Rating | Warriors | Gold | Fallen |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...input.warbands.map((w) => {
      const now = w.now ? [w.now.rating, w.now.models, `${w.now.gold} gc`, w.now.fallen] : ['–', '–', '–', '–'];
      return `| ${[w.name, w.type, w.player, ...now].map((x) => cell(String(x)) || '–').join(' | ')} |`;
    }),
  ];
}

function battles(input: CampaignPackInput): string[] {
  if (!input.battles.length) return [];
  const L = ['', '## The battles'];
  for (const b of input.battles) {
    L.push('', `### Battle ${b.round}${b.title ? `: ${b.title}` : ''}`, '');
    const meta = [b.district && `Location: ${b.district}`, b.playedAt && `Played: ${b.playedAt}`].filter(Boolean);
    const ends = b.outcomes.map((o) => `${o.warband}${o.outcome ? ` – ${o.outcome}` : ''}`).join('; ');
    const lines = [b.played, meta.join(' · '), b.open ? `Still being fought: ${ends}` : ends && `Outcome: ${ends}`];
    L.push(
      ...lines.filter(Boolean).flatMap((x, i) => (i ? ['', x] : [x])),
      ...(b.facts.length ? ['', 'At a glance:', '', ...b.facts.map((f) => `- ${f}`)] : []),
    );
  }
  return L;
}

export function campaignPack(input: CampaignPackInput, options: PackOptions): string {
  const on = (p: PackPart) => options.parts.includes(p);
  const L = [
    formatLine('campaign'),
    `# ${input.campaign} — The campaign so far`,
    '',
    `This is the whole campaign as it stands, for whoever goes on writing its chronicle: read it first, the material of a single battle comes on its own. ${RULES} Lines under ‘At a glance’ are computed from the records: use them, do not contradict them.`,
    CAMPAIGN_LANG[options.lang],
    ...standing(input),
    ...battles(input),
  ];

  const warbands = input.warbands.filter((w) => chosen(options, w.warbandId));
  if (warbands.length) L.push('', '## The warbands');
  for (const w of warbands) {
    L.push('', heading(w));
    if (w.leader) L.push('', `Leader: ${w.leader}.`);
    if (w.cast.length) L.push('', ...castTable(w.cast, options.lang));
    const lives = on('lives') ? lifeLines(w.lives) : [];
    if (lives.length) L.push('', '#### Lives', ...lives);
    if (w.fallen.length) L.push('', '#### The fallen', '', ...fallenLines(w.fallen));
  }

  if (on('notes') && input.threads.length) {
    L.push('', '## Open threads', '');
    for (const t of input.threads) {
      const who = [t.where, t.author].filter(Boolean).join(', ');
      L.push(`- ${t.label}${who ? ` (${who})` : ''}: ${oneLine(t.text)}`);
    }
  }
  if (on('story') && input.chapters.length) {
    L.push('', '## The chapters', '');
    for (const c of input.chapters)
      L.push(`- ${[c.label, c.title].filter(Boolean).join(' · ') || 'Untitled'} — ${c.state}`);
  }
  if (on('world')) L.push(...worldSection(input.world));
  if (on('canon')) L.push(...canonSection(input.canon.filter((c) => chosen(options, c.warbandId))));
  if (on('background')) L.push(...backgroundSection(input.background));
  if (on('style')) L.push(...styleSection(input.style));
  return L.join('\n') + '\n';
}
