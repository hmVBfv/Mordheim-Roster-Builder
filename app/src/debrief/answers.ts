/* The answers of the debriefs as a writer gets them (C4): in the AI pack and in the "Story material" of a warband. */
import type { PackDebrief } from '@mordheim/core';
import { answerIn, DEBRIEF_NAMES, DEBRIEF_TAGS, debriefOf, noteName, onlyNames, type FullNote } from '../notes/api.ts';

/** What each warband's player said in the debrief of this battle, wherever on the timeline the note stands: one answer per question, the
    later of two. A moment to remember is told with the turn it happened in. */
export function debriefs(
  all: readonly FullNote[],
  battleId: string,
  entries: readonly { id: string; turn: number }[],
): Map<string, PackDebrief[]> {
  const notes = all.filter((n) => n.battleId === battleId);
  /* a picked moment may hang on no entry: it is known again by what the note says of it */
  const turnOf = (n: FullNote): number | null => {
    const entry = entries.find((e) => e.id === n.protocolEntryId);
    if (entry) return entry.turn;
    const said = answerIn(n);
    const moment = notes.find((m) => {
      if (debriefOf(m) || !m.turn) return false;
      const bare = onlyNames(m);
      return said === (bare ? `${noteName(m)}: ${bare}` : m.text.replace(/(?<!\.)\.$/, ''));
    });
    return moment?.turn ?? null;
  };
  const latest = new Map<string, FullNote>();
  for (const n of notes) {
    const tag = debriefOf(n);
    const key = `${n.warbandId}|${tag}`;
    if (tag && (latest.get(key)?.updatedAt ?? '') <= n.updatedAt) latest.set(key, n);
  }
  const out = new Map<string, PackDebrief[]>();
  for (const tag of DEBRIEF_TAGS)
    for (const n of latest.values()) {
      if (debriefOf(n) !== tag || !n.warbandId) continue;
      const list = out.get(n.warbandId) ?? [];
      list.push({ label: DEBRIEF_NAMES[tag], turn: tag === 'memory' ? turnOf(n) : null, text: answerIn(n) });
      out.set(n.warbandId, list);
    }
  return out;
}
