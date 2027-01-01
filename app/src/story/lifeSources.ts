/* What the campaign knows of a warrior's life (phase 4b2): the changes the marks of his warband froze, and the notes that name him, as
   core's `lifeOf` takes them. The Life sheet, the AI pack of the whole campaign and the "Story material" all read them here. */
import type { LifeMark, LifeNote } from '@mordheim/core';
import type { Tag } from '../campaign/api.ts';
import { besideName, debriefOf, momentOf, noteName, type FullNote, type Mention } from '../notes/api.ts';

/** The newest mark of each battle – a correction replaces the mark before it –, in the order of the battles. */
export function marksOf(tags: readonly Tag[]): LifeMark[] {
  const byRound = new Map<number, Tag>();
  for (const t of tags)
    if (t.kind === 'after_battle' && (!byRound.get(t.round) || byRound.get(t.round)!.createdAt <= t.createdAt))
      byRound.set(t.round, t);
  return [...byRound.values()]
    .sort((a, b) => a.round - b.round)
    .map((t) => ({ round: t.round, changes: (t.changes ?? []) as LifeMark['changes'] }));
}

/** Whether a note means this warrior. A Hired Sword has no number a note could name: he is known by his name (battle/sides.ts). */
export const isNamed = (m: Mention, warbandId: string, uid: number | string, name: string): boolean =>
  m.warbandId === warbandId && (typeof uid === 'number' ? m.uid === uid : m.uid === 0 && m.name === name);

/** The notes that name a warrior, each in the round of its battle. */
export const notesOf = (
  notes: readonly FullNote[],
  rounds: ReadonlyMap<string, number>,
  who: { warbandId: string; uid: number | string; name: string },
): LifeNote[] =>
  notes
    .filter((n) => n.mentions.some((m) => isNamed(m, who.warbandId, who.uid, who.name)))
    .map((n) => ({
      id: n.id,
      round: n.battleId ? (rounds.get(n.battleId) ?? null) : null,
      text: besideName(n) ?? n.text,
      ...((momentOf(n) || debriefOf(n)) && { moment: noteName(n), turn: n.turn }),
      kind: n.kind,
      author: n.author,
      at: n.createdAt,
    }));
