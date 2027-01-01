/* What the AI pack for the prologue and for the whole campaign so far is made of (concept.md 4.10): read on the leader's device from what
   every pack reads, one warband after the other – a campaign of eight warbands and ten battles is some ninety requests – with a word of how
   far it is. Of the notes only what everybody reads by now goes in. Kept apart from React so it can be tested. */
import { battleFacts, castOf, ctxOf, leaderName, lifeOf, obituaries, stageTotals } from '@mordheim/core';
import type {
  CampaignPackInput,
  CastRow,
  PackCommon,
  PackLife,
  PackProfile,
  ProloguePackInput,
  WarbandState,
} from '@mordheim/core';
import { getBackground } from '../background/api.ts';
import { before as backstoryBefore, getBackstory } from '../backstory/api.ts';
import { getBattle, OUTCOME_NAMES, type BattleView } from '../battle/api.ts';
import { factsInput, type FactsFiles } from '../battle/factsInput.ts';
import { playedLine, scenarioOf } from '../battle/played.ts';
import { readVersion, readWarband, type CampaignWarband } from '../campaign/api.ts';
import { getDrafts } from '../drafts/api.ts';
import { getScenarios } from '../scenarios/api.ts';
import { marksOf, notesOf } from '../story/lifeSources.ts';
import { readSave } from '../sync/engine.ts';
import { getChapter, type ChapterSummary } from '../timeline/api.ts';
import { getWorld } from '../world/api.ts';
import { getStyle } from './api.ts';
import {
  bandCanon,
  dayOf,
  packBackground,
  packWorld,
  pickLang,
  publicNote,
  toldNote,
  unnamedWarning,
  warriorCanon,
  type Bearer,
  type Gathered,
  type PackArgs,
  type SaveBits,
} from './common.ts';

/** How far the reading is, in words: "Reading 3 of 8 warbands". */
export type Progress = (text: string) => void;

/** A warband as it was read. */
interface Band {
  warbandId: string;
  name: string;
  type: string;
  player: string;
  read: CampaignWarband | null;
  /** Its newest version. */
  now: WarbandState | null;
  /** What its player wrote, the draft since that version included. */
  save: SaveBits;
}

async function readBand(a: PackArgs, e: { warbandId: string; name: string; type: string; player: string }) {
  const read = await readWarband(a.cid, e.warbandId).catch(() => null);
  const band: Band = {
    ...e,
    read,
    now: read && readSave(a.data, read.head.data),
    save: (read?.draft?.data ?? read?.head.data ?? {}) as SaveBits,
  };
  return band;
}
const enrolled = (a: PackArgs) =>
  a.view.enrolments
    .filter((e) => e.status === 'active')
    .map((e) => ({
      warbandId: e.warbandId,
      name: e.name || e.wbName,
      type: e.wbName || e.wbType,
      player: e.player,
    }));

const unread = (b: Band) => `${b.name}: the warband could not be read.`;
/** Everybody of a warband who can have a profile, by uid. */
const bearers = (s: SaveBits): Map<string, Bearer> =>
  new Map(
    [...(s.fallen ?? []).map((f) => f.m), ...(s.dp ?? []), ...(s.hired ?? []), ...(s.models ?? [])].map((m) => [
      String(m.uid),
      m,
    ]),
  );
/** The rows with the names his profile has today: it may have been written after the version the rows are from. */
const named = (rows: CastRow[], by: Map<string, Bearer>): CastRow[] =>
  rows.map((r) => {
    const p = by.get(String(r.uid))?.profile;
    const canon = { de: p?.name_de?.trim() ?? '', en: p?.name_en?.trim() ?? '' };
    return canon.de || canon.en ? { ...r, canon, unnamed: 0 } : r;
  });

const chaptersOf = (a: PackArgs): ChapterSummary[] =>
  a.segs.flatMap((s) => s.blocks.flatMap((b) => (b.type === 'chapter' ? [b.chapter] : [])));
const notesIn = (a: PackArgs) => a.segs.flatMap((s) => s.blocks.flatMap((b) => (b.type === 'note' ? [b.note] : [])));
/** The leaders' notes among them, which stay out. */
const leadersOnly = (a: PackArgs) => notesIn(a).filter((n) => n.visibility === 'leader').length;

/** What both kinds carry. `round`: how far the story has come, for what the background may reveal. */
async function common(a: PackArgs, round: number): Promise<Omit<PackCommon, 'canon'>> {
  const [world, background, style] = await Promise.all([getWorld(a.cid), getBackground(a.cid), getStyle(a.cid)]);
  return {
    campaign: a.campaign,
    round: a.view.campaign.round,
    world: packWorld(a.view, world),
    // what a battle reveals is public once it is over
    background: packBackground(
      background.entries,
      round,
      (a.view.battles ?? []).filter((b) => b.status === 'closed'),
    ),
    style: style.text,
  };
}

/* ---- the prologue: who came to Mordheim ---- */

export async function gatherPrologue(a: PackArgs, progress: Progress): Promise<Gathered> {
  const warnings: string[] = [];
  const [base, backstory] = await Promise.all([common(a, 0), getBackstory(a.cid).catch(() => null)]);
  if (!backstory) warnings.push('The backstory could not be read; it is not in the pack.');
  const earlier = backstory ? backstoryBefore(backstory, 1) : [];

  const list = enrolled(a);
  const warbands: ProloguePackInput['warbands'] = [];
  const canon: PackCommon['canon'] = [];
  let unnamed = 0;
  for (const [i, e] of list.entries()) {
    progress(`Reading ${i + 1} of ${list.length} warbands`);
    const b = await readBand(a, e);
    const by = bearers(b.save);
    const start = b.read?.tags.find((t) => t.kind === 'start');
    let then = null;
    if (!b.read) warnings.push(unread(b));
    else if (start)
      then =
        start.rev === b.read.head.rev
          ? b.now
          : await readVersion(a.cid, b.warbandId, start.rev)
              .then((v) => readSave(a.data, v))
              .catch(() => null);
    if (b.read && !then)
      warnings.push(
        `${b.name}: the version it began the campaign with ${start ? 'could not be read' : 'was not marked'}, so its warriors are listed as they are now.`,
      );
    const from = then ?? b.now;
    const cast = from ? named(castOf(a.data, from, null), by) : [];
    unnamed += cast.reduce((n, r) => n + r.unnamed, 0);
    canon.push(...bandCanon(b), ...cast.flatMap((r) => warriorCanon(b, by.get(String(r.uid)), r.name)));
    warbands.push({
      warbandId: b.warbandId,
      name: b.name,
      type: b.type,
      player: b.player,
      cast,
      leader: from ? leaderName(a.data, from) : '',
      prologue: b.save.story?.prologue ?? '',
      profiles: cast.flatMap((r): PackProfile[] => {
        const p = by.get(String(r.uid))?.profile;
        return p?.text?.trim() || p?.faction
          ? [{ uid: r.uid, name: r.name, faction: p.faction ?? '', text: p.text ?? '' }]
          : [];
      }),
    });
  }
  warnings.push(...unnamedWarning(unnamed));

  const written = await Promise.all(
    chaptersOf(a)
      .filter((c) => c.kind === 'prologue')
      .map((c) => getChapter(a.cid, c).catch(() => null)),
  );
  if (written.includes(null)) warnings.push('A prologue chapter could not be read; it is not in the pack.');
  return {
    input: (lang) => ({
      ...base,
      kind: 'prologue',
      canon,
      warbands,
      backstory: earlier,
      chapters: written.flatMap((c) => {
        const l = c && pickLang(c, lang);
        return l ? [{ heading: [l.label, l.title].filter(Boolean).join(' · ') || 'Prologue', text: l.text }] : [];
      }),
    }),
    warnings,
    leaderNotes: 0,
    counts: { background: base.background.length, canon: canon.length, story: written.length + earlier.length },
    warbands: list.map((w) => ({ id: w.warbandId, name: w.name })),
  };
}

/* ---- the campaign so far ---- */

export async function gatherCampaign(a: PackArgs, progress: Progress): Promise<Gathered> {
  const { cid, data, view } = a;
  const warnings: string[] = [];
  const [base, scenarios, drafts] = await Promise.all([
    common(a, Infinity),
    getScenarios(cid),
    getDrafts(cid).catch(() => null),
  ]);
  if (!drafts) warnings.push('The chapter drafts could not be read; they are not in the list of chapters.');

  const battles = [...(view.battles ?? [])].sort((x, y) => x.round - y.round || x.createdAt.localeCompare(y.createdAt));
  const fought: (BattleView | null)[] = [];
  for (const [i, b] of battles.entries()) {
    progress(`Reading ${i + 1} of ${battles.length} battles`);
    fought.push(await getBattle(cid, b.id).catch(() => null));
  }

  // who has left the campaign still stands in the battles he fought
  const list = enrolled(a);
  const gone = new Map(
    fought
      .flatMap((v) => v?.participants ?? [])
      .filter((p) => !list.some((e) => e.warbandId === p.warbandId))
      .map((p) => [
        p.warbandId,
        { warbandId: p.warbandId, name: p.name, type: p.wbName || p.wbType, player: p.player },
      ]),
  );
  const all = [...list, ...gone.values()];
  const bands: Band[] = [];
  /** Each warband's files by battle: the version marked after it. */
  const marked = new Map<string, WarbandState | null>();
  for (const [i, e] of all.entries()) {
    progress(`Reading ${i + 1} of ${all.length} warbands`);
    const b = await readBand(a, e);
    bands.push(b);
    if (!b.read && !gone.has(b.warbandId)) warnings.push(unread(b));
    for (const v of fought) {
      const mark = v?.marks?.[b.warbandId];
      if (!v || !mark || !b.read) continue;
      const then =
        mark.rev === b.read.head.rev
          ? b.now
          : await readVersion(cid, b.warbandId, mark.rev)
              .then((x) => readSave(data, x))
              .catch(() => null);
      marked.set(`${v.battle.id}:${b.warbandId}`, then);
    }
  }

  const told = battles.flatMap((b, i): CampaignPackInput['battles'] => {
    const v = fought[i];
    if (!v) {
      warnings.push(`Battle ${b.round}: it could not be read; it is not in the pack.`);
      return [];
    }
    const sides = v.participants.map((p) => ({ id: p.warbandId, name: p.name }));
    const files = Object.fromEntries(
      v.participants.map((p): [string, FactsFiles] => [
        p.warbandId,
        {
          now: bands.find((x) => x.warbandId === p.warbandId)?.now ?? null,
          marked: marked.get(`${b.id}:${p.warbandId}`) ?? null,
        },
      ]),
    );
    const open = v.battle.status === 'open';
    return [
      {
        round: b.round,
        title: b.title,
        played: playedLine(
          scenarioOf(v.battle, scenarios.scenarios)?.title ?? '',
          v.battle.attackerId || undefined,
          sides,
        ),
        district: v.battle.district
          ? (data.DISTRICTS.find((d) => d.id === v.battle.district)?.name ?? v.battle.district)
          : '',
        playedAt: dayOf(v.battle.playedAt ?? b.closedAt),
        open,
        outcomes: v.participants.map((p) => ({
          warband: p.name,
          outcome: p.outcome ? OUTCOME_NAMES[p.outcome] : '',
        })),
        facts: open || b.takenOver ? [] : battleFacts(factsInput(data, view, v, files)),
      },
    ];
  });

  const notes = notesIn(a).filter(publicNote);
  const rounds = new Map(battles.map((b) => [b.id, b.round]));
  const canon: PackCommon['canon'] = [];
  let unnamed = 0;
  const warbands = bands
    .filter((b) => !gone.has(b.warbandId))
    .map((b): CampaignPackInput['warbands'][number] => {
      const head = { warbandId: b.warbandId, name: b.name, type: b.type, player: b.player };
      if (!b.now || !b.read) return { ...head, now: null, cast: [], lives: [], fallen: [] };
      const by = bearers(b.save);
      const cast = named(castOf(data, b.now, null), by);
      const fallen = obituaries(data, b.now);
      unnamed += cast.reduce((n, r) => n + r.unnamed, 0);
      // a group keeps its number when one of it falls: it stands here once
      const known = new Map([...fallen, ...cast].map((r) => [String(r.uid), r.name]));
      canon.push(...bandCanon(b), ...[...known].flatMap(([uid, name]) => warriorCanon(b, by.get(uid), name)));
      // the explanations a player gave since the last version lie in his draft
      const state = { ...b.now, story: b.save.story ?? b.now.story } as WarbandState;
      const marks = marksOf(b.read.tags);
      const t = stageTotals(ctxOf(data, b.now));
      return {
        ...head,
        now: { rating: t.rating, models: t.models, gold: t.gold, fallen: t.fallen },
        leader: leaderName(data, b.now),
        cast,
        lives: cast.map((r): PackLife => ({
          uid: r.uid,
          name: r.name,
          life: lifeOf(data, state, {
            uid: r.uid,
            marks,
            notes: notesOf(notes, rounds, { warbandId: b.warbandId, uid: r.uid, name: r.name }),
          }),
        })),
        fallen,
      };
    });
  warnings.push(...unnamedWarning(unnamed));

  const threads = notes
    .filter((n) => n.kind === 'hook')
    .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
    .map((n) => {
      const { label, author, text } = toldNote(n);
      return { label, where: rounds.has(n.battleId ?? '') ? `Battle ${rounds.get(n.battleId!)}` : '', author, text };
    });
  const published = chaptersOf(a);
  return {
    input: (lang) => ({
      ...base,
      kind: 'campaign',
      canon,
      warbands,
      battles: told,
      threads,
      chapters: [
        ...published.flatMap((c) => {
          const l = pickLang(c, lang);
          return l ? [{ label: l.label, title: l.title, state: 'published' }] : [];
        }),
        ...(drafts?.drafts ?? []).map((d) => ({ label: d.label, title: d.title, state: 'draft' })),
      ],
    }),
    warnings,
    leaderNotes: leadersOnly(a),
    counts: {
      background: base.background.length,
      canon: canon.length,
      notes: threads.length,
      story: published.length + (drafts?.drafts.length ?? 0),
    },
    warbands: list.map((w) => ({ id: w.warbandId, name: w.name })),
  };
}
