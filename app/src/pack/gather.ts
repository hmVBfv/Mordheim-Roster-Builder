/* What the AI pack is made of (phase 4b4a; concept.md 4.10): gathered on the
   leader's device from what the app already reads – the timeline in its
   order, the battle's protocol, the frozen changes of each warband's mark,
   the explanations and profiles in each warband's save, the world, the
   scenario, the background, the leaders' plan, the backstory, the chapters and the style – and handed to
   core's `buildPack`. Kept apart from React so it can be tested.

   What a writer is told is chosen here, not by the leader piece by piece:
   leaders' own notes stay out (what may be told belongs in the background,
   with a rule), so do GM notes and scenario plans there; an entry that has
   not started is not in it; a truth that is public only from a later battle
   goes in as hidden. */
import { battleFacts, castOf, casualtyOutcomes, causeOf, leaderName, roundBrought } from '@mordheim/core';
import type { BattlePackInput, PackCanon, PackCasualty, PackChange, PackStoryItem, WarbandState } from '@mordheim/core';
import { debriefs } from '../debrief/answers.ts';
import { getBackground } from '../background/api.ts';
import { before as backstoryBefore, getBackstory } from '../backstory/api.ts';
import { getPlans } from '../plans/api.ts';
import { scenarioOf } from '../battle/played.ts';
import { factsInput } from '../battle/factsInput.ts';
import {
  casualtyText,
  getBattle,
  howText,
  readTotals,
  type BattleSummary,
  type CasualtyPayload,
} from '../battle/api.ts';
import { readVersion, readWarband } from '../campaign/api.ts';
import { debriefOf, isSealed } from '../notes/api.ts';
import { getScenarios } from '../scenarios/api.ts';
import { readSave } from '../sync/engine.ts';
import { getChapter } from '../timeline/api.ts';
import type { Block, Segment } from '../timeline/build.ts';
import { getWorld } from '../world/api.ts';
import { getStyle } from './api.ts';
import {
  bandCanon,
  dayOf,
  noteForWriter,
  packBackground,
  packWorld,
  pickLang,
  toldNote,
  unnamedWarning,
  warriorCanon,
  type Gathered,
  type PackArgs,
  type SaveBits,
} from './common.ts';

export interface GatherArgs extends PackArgs {
  battle: BattleSummary;
}

/** The segments of this battle, in the order of the story. */
function battleSegments(
  segs: Segment[],
  b: BattleSummary,
): { before: Block[]; course: Block[]; after: Block[]; round: Block[] } {
  const blocks = (key: string) => segs.find((s) => s.key === key)?.blocks ?? [];
  const history = !!b.takenOver;
  return {
    before: history ? [] : blocks(`b${b.id}:before`),
    course: blocks(`b${b.id}:battle`),
    after: history ? [] : blocks(`b${b.id}:after`),
    round: blocks(`i${b.round}`),
  };
}

export async function gatherPack(a: GatherArgs): Promise<Gathered> {
  const { cid, view, battle, segs, data } = a;
  const warnings: string[] = [];
  const names = Object.fromEntries(view.enrolments.map((e) => [e.warbandId, e.name || e.wbName]));
  const [bv, world, scenarios, background, style, backstory, plans] = await Promise.all([
    getBattle(cid, battle.id),
    getWorld(cid),
    getScenarios(cid),
    getBackground(cid),
    getStyle(cid),
    getBackstory(cid).catch(() => null),
    getPlans(cid).catch(() => null),
  ]);
  if (!bv) throw new Error('The battle did not come back.');
  const fought = bv.participants;

  /* ---- each warband that fought: its mark, its changes, its save ---- */
  const reads = await Promise.all(fought.map((p) => readWarband(cid, p.warbandId).catch(() => null)));
  const tags = fought.map(
    (p, i) => reads[i]?.tags.find((t) => t.kind === 'after_battle' && t.battleId === battle.id) ?? null,
  );
  // the warband as it was marked after this battle: the newest version already holds the dead and the advances of later ones
  const marked = await Promise.all(
    fought.map((p, i) => {
      const tag = tags[i];
      const head = reads[i]?.head;
      if (!tag || !head) return null;
      if (tag.rev === head.rev) return readSave(data, head.data);
      return readVersion(cid, p.warbandId, tag.rev)
        .then((v) => readSave(data, v))
        .catch(() => null);
    }),
  );
  const involved = new Map<string, Set<string>>();
  const warbands = fought.map((p, i) => {
    const r = reads[i];
    // what a player wrote since the last version – the interlude comes after the mark – lies in the draft
    const save = (r?.draft?.data ?? r?.head.data ?? {}) as SaveBits;
    const tag = tags[i] ?? null;
    if (!r) warnings.push(`${p.name}: the warband could not be read.`);
    else if (!tag && !battle.takenOver)
      warnings.push(
        `${p.name} has not been marked after this battle: its aftermath is missing, and its warriors are listed as they are now.`,
      );
    else if (!marked[i])
      warnings.push(
        `${p.name}: ${tag ? 'the version marked after this battle could not be read' : 'nothing was marked after this battle'}, so its warriors are listed as they are now.`,
      );
    const then = marked[i] ?? (r ? readSave(data, r.head.data) : null);
    const changes: PackChange[] = (tag?.changes ?? []).map((c) => ({
      kind: c.kind as PackChange['kind'],
      uid: typeof c.uid === 'number' ? c.uid : null,
      name: c.name,
      payload: c.payload,
      changeKey: c.changeKey,
      unexplained: c.unexplained,
      cause: (r && causeOf(data, r.head.data as WarbandState, c)) ?? undefined,
    }));
    involved.set(
      p.warbandId,
      new Set(
        changes
          .map((c) => c.uid)
          .filter((u): u is number => u != null)
          .map(String),
      ),
    );
    return {
      warbandId: p.warbandId,
      name: p.name,
      type: p.wbName || p.wbType,
      player: p.player,
      outcome: p.outcome ? p.outcome[0]!.toUpperCase() + p.outcome.slice(1) : '',
      changes,
      explain: save.story?.explain ?? {},
      interlude: (save.story?.interludes ?? {})[String(battle.round)] ?? '',
      brought: r && !battle.takenOver ? roundBrought(r.head.data as WarbandState, battle.round) : [],
      cast: then ? castOf(data, then, battle.round) : [],
      leader: then ? leaderName(data, then) : '',
      before: readTotals(p.beforeTotals),
      after: readTotals(bv.marks?.[p.warbandId]?.totals),
      save,
    };
  });

  warnings.push(...unnamedWarning(warbands.flatMap((w) => w.cast).reduce((n, r) => n + r.unnamed, 0)));

  /* ---- the protocol ---- */
  const fell = bv.entries.flatMap((e) =>
    e.kind === 'casualty' ? [{ turn: e.turn, payload: e.payload as CasualtyPayload }] : [],
  );
  // what became of each stands in his own warband's file – the newest one, as a ransom may be paid long after the mark
  const outcomes = new Map<(typeof fell)[number], string>();
  fought.forEach((p, i) => {
    const mine = fell.filter((e) => e.payload.victim.warbandId === p.warbandId);
    const head = reads[i]?.head.data as WarbandState | undefined;
    if (!head || !mine.length) return;
    const told = casualtyOutcomes(
      head,
      battle.id,
      mine.map((e) => e.payload.victim),
    );
    mine.forEach((e, k) => outcomes.set(e, told[k]!));
  });
  const casualties: PackCasualty[] = fell.map((e) => {
    const c = e.payload;
    for (const side of [c.victim, c.attacker])
      if (side?.warbandId && side.uid != null) involved.get(side.warbandId)?.add(String(side.uid));
    return {
      turn: e.turn,
      how: howText(c),
      note: (c.note ?? '').trim(),
      outcome: outcomes.get(e) ?? '–',
      victim: { warbandId: c.victim.warbandId, uid: c.victim.uid ?? null, name: c.victim.name },
      attacker: c.attacker
        ? {
            warbandId: c.attacker.warbandId,
            uid: c.attacker.uid ?? null,
            name: c.attacker.name,
            ...(c.attacker.env ? { env: true } : {}),
          }
        : null,
    };
  });

  /* ---- what the records say at a glance, as the battle's page shows it too ---- */
  const files = Object.fromEntries(
    fought.map((p, i) => {
      const head = reads[i]?.head;
      return [p.warbandId, { now: head ? readSave(data, head.data) : null, marked: marked[i] ?? null }];
    }),
  );
  const records = factsInput(data, view, bv, files);
  const facts = battleFacts(records);

  /* ---- the canon: the warbands, and the warriors the battle touched ---- */
  const canon: PackCanon[] = [];
  for (const w of warbands) {
    canon.push(...bandCanon(w));
    const all = [...(w.save.models ?? []), ...(w.save.fallen ?? []).map((f) => f.m)];
    for (const uid of involved.get(w.warbandId) ?? [])
      canon.push(
        ...warriorCanon(
          w,
          all.find((x) => String(x.uid) === uid),
          w.changes.find((c) => String(c.uid) === uid)?.name || `warrior ${uid}`,
        ),
      );
  }

  /* ---- the story in order, and the notes of the round ---- */
  const seg = battleSegments(segs, battle);
  const item = (segment: PackStoryItem['segment'], b: Block): PackStoryItem | null => {
    if (b.type === 'note') {
      const n = b.note;
      // the debrief has a section of its own
      if (!noteForWriter(n) || debriefOf(n)) return null;
      return { segment, ...toldNote(n), turn: n.turn ?? null, opened: n.visibility === 'sealed' };
    }
    if (b.type === 'entry') {
      const e = b.entry;
      if (e.kind === 'casualty') {
        const c = e.payload as CasualtyPayload;
        const t = casualtyText(c, names);
        const note = (c.note ?? '').trim();
        const how = howText(c);
        return {
          segment,
          label: 'Protocol',
          quote: false,
          turn: e.turn,
          author: e.author,
          text: `${t.victim} was put out of action${t.by ? ` by ${t.by}` : ''}${how ? ` – ${how}` : ''}${note ? ` — ${note}` : ''}`,
          opened: false,
        };
      }
      return {
        segment,
        label: 'Protocol',
        quote: false,
        turn: e.turn,
        author: e.author,
        text: (e.payload as { text: string }).text,
        opened: false,
      };
    }
    if (b.type === 'picture') {
      const p = b.picture;
      if (p.visibility === 'leader') return null;
      return {
        segment,
        label: 'Picture',
        quote: false,
        turn: p.turn ?? null,
        author: p.uploader,
        text: p.caption || '(a picture without a caption)',
        opened: false,
      };
    }
    return null;
  };
  const story: PackStoryItem[] = [
    ...seg.before.map((b) => item('before', b)),
    ...seg.course.map((b) => item('course', b)),
    ...seg.after.map((b) => item('aftermath', b)),
  ].filter((x): x is PackStoryItem => x !== null);
  const roundNotes = seg.round.flatMap((b) => {
    if (b.type !== 'note' || !noteForWriter(b.note) || debriefOf(b.note)) return [];
    return [toldNote(b.note)];
  });
  const leaderNotes = [...seg.before, ...seg.course, ...seg.after, ...seg.round].filter(
    (b) => b.type === 'note' && !isSealed(b.note) && b.note.visibility === 'leader',
  ).length;

  /* ---- the scenario ---- */
  const scenario = scenarioOf(bv.battle, scenarios.scenarios);
  const district = bv.battle.district
    ? (data.DISTRICTS.find((d) => d.id === bv.battle.district)?.name ?? bv.battle.district)
    : '';

  /* ---- the chapters before this battle, the last one in full ---- */
  const upTo = segs.findIndex((s) => s.key === `b${battle.id}:before` || s.key === `b${battle.id}:battle`);
  const chapters = segs
    .slice(0, upTo < 0 ? segs.length : upTo)
    .flatMap((s) => s.blocks.flatMap((b) => (b.type === 'chapter' ? [b.chapter] : [])));
  const last = chapters.length ? await getChapter(cid, chapters.at(-1)!).catch(() => null) : null;
  if (chapters.length && !last) warnings.push('The last chapter could not be read; it is not in the pack.');

  /* ---- the backstory: what came before the app, as far as it precedes this battle ---- */
  if (!backstory) warnings.push('The backstory could not be read; it is not in the pack.');
  if (!plans) warnings.push('The leaders’ plans could not be read; the plan for this battle is not in the pack.');

  const said = debriefs(
    segs.flatMap((x) => x.blocks.flatMap((b) => (b.type === 'note' && noteForWriter(b.note) ? [b.note] : []))),
    battle.id,
    bv.entries,
  );
  const earlier = backstory ? backstoryBefore(backstory, battle.round) : [];
  const base: Omit<BattlePackInput, 'chapters' | 'lastChapter'> = {
    kind: 'battle',
    campaign: a.campaign,
    round: view.campaign.round,
    battle: {
      round: battle.round,
      title: battle.title,
      district,
      playedAt: dayOf(bv.battle.playedAt ?? battle.closedAt ?? battle.createdAt),
      scenario: scenario && { title: scenario.title, rules: scenario.of?.body ?? '' },
      attackerId: bv.battle.attackerId ?? '',
      turns: records.turns,
    },
    warbands: warbands.map((w) => ({
      warbandId: w.warbandId,
      name: w.name,
      type: w.type,
      player: w.player,
      outcome: w.outcome,
      changes: w.changes,
      explain: w.explain,
      interlude: w.interlude,
      brought: w.brought,
      cast: w.cast,
      leader: w.leader,
      before: w.before,
      after: w.after,
      debrief: said.get(w.warbandId) ?? [],
    })),
    facts,
    casualties,
    story,
    roundNotes,
    canon,
    world: packWorld(view, world),
    background: packBackground(background.entries, battle.round, view.battles ?? []),
    backstory: earlier,
    plan: plans?.find((p) => p.round === battle.round)?.text ?? '',
    style: style.text,
  };
  if (!story.length) warnings.push('Nothing was recorded of the battle itself: no protocol, no notes.');
  return {
    input: (lang) => {
      const lastLang = last && pickLang(last, lang);
      return {
        ...base,
        chapters: chapters.flatMap((c) => {
          const l = pickLang(c, lang);
          return l ? [{ label: l.label, title: l.title, icDate: l.icDate, place: l.place, victor: l.victor }] : [];
        }),
        lastChapter: lastLang
          ? { heading: [lastLang.label, lastLang.title].filter(Boolean).join(' · '), text: lastLang.text }
          : null,
      };
    },
    warnings,
    leaderNotes,
    counts: {
      background: base.background.length,
      canon: canon.length,
      notes: roundNotes.length,
      story: chapters.length + earlier.length,
    },
    warbands: [],
  };
}
