/* The debrief after a battle (C4): four questions, each answer a public note
   that speaks for one warband. What can be picked comes from the records, and
   what was picked is read back from the notes themselves – nothing else is
   stored. Kept apart from React so it can be tested. */
import * as core from '@mordheim/core';
import type { GameData, WarbandState } from '@mordheim/core';
import { casualtyText, type CasualtyPayload, type Entry } from '../battle/api.ts';
import { namedIn } from '../battle/MomentSheet.tsx';
import {
  answerIn,
  debriefOf,
  debriefText,
  isSealed,
  kindOfDebrief,
  momentOf,
  noteName,
  onlyNames,
  type DebriefTag,
  type FullNote,
  type Mention,
  type Note,
  type NoteBody,
} from '../notes/api.ts';
import { pickKey } from '../notes/NoteParts.tsx';

export const MOODS = [
  'Triumphant',
  'Relieved',
  'Shaken',
  'Grieving',
  'Vengeful',
  'Greedy',
  'Quarrelling',
  'Wary',
] as const;
export const MAX_WISHES = 2;

export type Answers = Partial<Record<DebriefTag, FullNote>>;

/** What this user has answered for one warband in one battle; of two answers to one question (two devices without a connection) the later. */
export function answersOf(notes: readonly Note[], battleId: string, warbandId: string, userId: string): Answers {
  const out: Answers = {};
  for (const n of notes) {
    if (isSealed(n) || n.authorId !== userId || n.battleId !== battleId || n.warbandId !== warbandId) continue;
    const t = debriefOf(n);
    if (t && (!out[t] || out[t].updatedAt <= n.updatedAt)) out[t] = n;
  }
  return out;
}

/** One thing of the battle worth remembering: a protocol entry or a moment. */
export interface MemoryOption {
  key: string;
  /** What the button says. */
  label: string;
  /** What the note says of it. */
  said: string;
  turn: number;
  at: string;
  entryId: string | null;
  mentions: Mention[];
}

/** The protocol entries and moments of the battle, newest first. A leaders' note is none of them: the answer is public. */
export function memoryOptions(
  entries: readonly Entry[],
  notes: readonly Note[],
  names: Record<string, string>,
): MemoryOption[] {
  const option = (o: Omit<MemoryOption, 'label'>): MemoryOption => ({
    ...o,
    label: o.turn ? `Turn ${o.turn} · ${o.said}` : o.said,
  });
  const told = entries.map((e) => {
    let said: string;
    if (e.kind === 'casualty') {
      const t = casualtyText(e.payload as CasualtyPayload, names);
      said = `${t.victim} was put out of action${t.by ? ` by ${t.by}` : ''}`;
    } else said = (e.payload as { text: string }).text.replace(/(?<!\.)\.$/, '');
    return option({
      key: e.id,
      said,
      turn: e.turn,
      at: e.createdAt,
      entryId: e.id,
      mentions: e.kind === 'casualty' ? namedIn(e.payload as CasualtyPayload) : [],
    });
  });
  const moments = notes.flatMap((n) => {
    if (isSealed(n) || n.visibility === 'leader' || !momentOf(n)) return [];
    const bare = onlyNames(n);
    return [
      option({
        key: n.id,
        said: bare ? `${noteName(n)}: ${bare}` : n.text.replace(/(?<!\.)\.$/, ''),
        turn: n.turn ?? 0,
        at: n.createdAt,
        entryId: n.protocolEntryId ?? null,
        mentions: n.mentions,
      }),
    ];
  });
  return [...told, ...moments].sort((a, b) => b.turn - a.turn || b.at.localeCompare(a.at));
}

export interface WishInput {
  warbandId: string;
  round: number;
  entries: readonly Entry[];
  names: Record<string, string>;
  /** The warband as it is now; null while it is not there. */
  state: WarbandState | null;
  data: GameData | null;
  /** Where the battle was fought, and whether the warband stands there; null: nowhere in particular. */
  district: { name: string; held: boolean } | null;
}

/** What a warband can want next, from what the records say: revenge, its dead, its captives, the district – and three that always are. */
export function wishOptions(i: WishInput): string[] {
  const attackers = i.entries
    .filter((e) => e.kind === 'casualty')
    .sort((a, b) => a.turn - b.turn || a.createdAt.localeCompare(b.createdAt))
    .flatMap((e) => {
      const { victim, attacker: a } = e.payload as CasualtyPayload;
      if (victim.warbandId !== i.warbandId || !a || a.env || a.warbandId === i.warbandId) return [];
      const of = a.warbandId ? i.names[a.warbandId] : undefined;
      return [`Revenge on ${a.name}${of && of !== a.name ? ` (${of})` : ''}`];
    });
  const avenge = (i.state?.campaign?.casualties ?? [])
    .filter(
      (c) =>
        Number(c.round) === i.round &&
        c.result === 'dead' &&
        (core.casualtyIsOurs(c) || typeof c.victim.hireUid === 'string'),
    )
    .map((c) => `Avenge ${c.victim.name}`);
  const ctx = i.state && i.data ? core.ctxOf(i.data, i.state) : null;
  const free = ctx
    ? ctx.s.models.filter((m) => m.captive).map((m) => `Free ${m.name || core.memberName(ctx, m, 0)}`)
    : [];
  return [
    ...new Set([
      ...[...new Set(attackers)].slice(0, 3),
      ...avenge,
      ...free,
      ...(i.district ? [`${i.district.held ? 'Hold' : 'Take'} ${i.district.name}`] : []),
      'More wyrdstone',
      'New blood',
      'Lie low and heal',
    ]),
  ];
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Who of the roster was not in this battle: he sat it out, or joined the warband after it. */
export function absentees(data: GameData, s: WarbandState, round: number): Set<number> {
  const ctx = core.ctxOf(data, s);
  const joined = core.joinedAfterBattle(ctx, round);
  return new Set(
    s.models.filter((m) => core.satOutBattle(s, m, round) || (joined(m.uid) && !m.battles)).map((m) => m.uid),
  );
}

export type Memory = { option: string } | { other: string };

/** The answers as the sheet has them. Null or empty: not answered. */
export interface Choices {
  /** A warrior, by `pickKey`. */
  mvp: string | null;
  memory: Memory | null;
  mood: string | null;
  wish: string[];
}

/** What the notes say, as choices among what is offered now. */
export function choicesOf(a: Answers, memories: readonly MemoryOption[], wishes: readonly string[]): Choices {
  const who = a.mvp?.mentions[0];
  let memory: Memory | null = null;
  if (a.memory) {
    const said = answerIn(a.memory);
    const entry = a.memory.protocolEntryId;
    const same = memories.filter((o) => o.said === said);
    // an entry corrected since is still the one picked
    const found = same.find((o) => o.entryId === entry) ?? same[0] ?? memories.find((o) => o.key === entry);
    memory = found ? { option: found.key } : { other: said };
  }
  const mood = a.mood ? answerIn(a.mood) : '';
  return {
    mvp: who ? pickKey(who) : null,
    memory,
    mood: MOODS.find((m) => m.toLowerCase() === mood.toLowerCase()) ?? null,
    wish: a.wish
      ? answerIn(a.wish)
          .split('; ')
          .filter(Boolean)
          .map(
            (said) =>
              wishes.find((w) => w.toLowerCase() === said.toLowerCase()) ??
              said.charAt(0).toUpperCase() + said.slice(1),
          )
      : [],
  };
}

/** One note to write (`note` null: a new one) or, with `body` null, to take out. */
export type Write = { tag: DebriefTag; note: FullNote | null; body: NoteBody | null };

/** What saving writes: only the answers that were touched and say something else than the note; `body: null` takes an answer back. */
export function writesOf(
  picked: Partial<Choices>,
  a: Answers,
  o: {
    battleId: string;
    warbandId: string;
    warriors: readonly Mention[];
    memories: readonly MemoryOption[];
  },
): Write[] {
  const out: Write[] = [];
  const put = (
    tag: DebriefTag,
    said: string | null,
    mentions: Mention[] = [],
    protocolEntryId: string | null = null,
  ) => {
    const cur = a[tag];
    if (!said) {
      if (cur) out.push({ tag, note: cur, body: null });
      return;
    }
    const text = debriefText(tag, said);
    if (cur && cur.text === text && cur.visibility === 'public' && (cur.protocolEntryId ?? null) === protocolEntryId)
      return;
    out.push({
      tag,
      note: cur ?? null,
      body: {
        battleId: o.battleId,
        turn: null,
        kind: kindOfDebrief(tag),
        tag,
        text,
        visibility: 'public',
        mentions,
        protocolEntryId,
        warbandId: o.warbandId,
      },
    });
  };
  if (picked.mvp !== undefined) {
    const who = o.warriors.find((m) => pickKey(m) === picked.mvp);
    put('mvp', who?.name ?? null, who ? [who] : []);
  }
  if (picked.memory !== undefined) {
    const m = picked.memory;
    const found = m && 'option' in m ? o.memories.find((x) => x.key === m.option) : undefined;
    if (found) put('memory', found.said, found.mentions.slice(0, 20), found.entryId);
    else put('memory', m && 'other' in m ? m.other.trim() || null : null);
  }
  if (picked.mood !== undefined) put('mood', picked.mood?.toLowerCase() ?? null);
  if (picked.wish !== undefined) put('wish', picked.wish.map(lowerFirst).join('; ') || null);
  return out;
}
