/* Rout (C5): how many of a warband are out of action and whether its Rout test is due – counted as step B0 of the sequence of play has it:
   everyone who was set up, Hired Swords included; who stayed behind counts neither way. The app rolls nothing and ends nothing. */
import type { CasualtyPayload, Entry, EntryBody, EventPayload } from './api.ts';
import { keyOf, type Pick } from './sides.ts';

export interface RoutCount {
  out: number;
  of: number;
  /** A quarter of the warband or more is down. */
  due: boolean;
}

/** `null` while the roster is not known (or nobody of it was set up). */
export function routCount(
  picks: readonly Pick[] | undefined,
  entries: readonly EntryBody[],
  warbandId: string,
): RoutCount | null {
  const set = (picks ?? []).filter((p) => !p.dead && !p.away);
  if (!set.length) return null;
  const known = new Map((picks ?? []).map((p) => [p.key, p]));
  const down = new Set<string>();
  entries.forEach((e, i) => {
    if (e.kind !== 'casualty') return;
    const { victim } = e.payload as CasualtyPayload;
    if (victim.warbandId !== warbandId) return;
    const key = keyOf(victim);
    const who = known.get(key);
    if (who?.dead || who?.away) return;
    // "someone of theirs" is a man down all the same
    down.add(key || `?${i}`);
  });
  const of = set.length;
  const out = Math.min(down.size, of);
  return { out, of, due: out > 0 && out * 4 >= of };
}

export const countText = (c: RoutCount) => `${c.out} of ${c.of} out of action`;
/** Why the test is due: "… 3 of 9 out of action, a quarter is 3 (rounded up from 2.25)". */
export function dueText(c: RoutCount): string {
  const quarter = c.of / 4;
  const rounded = Number.isInteger(quarter) ? '' : ` (rounded up from ${quarter})`;
  return `Rout test due at the start of your turn: ${countText(c)}, a quarter is ${Math.ceil(quarter)}${rounded}`;
}

/** What the app writes into the protocol when a leader sets a warband to "Routed". */
export const routText = (warband: string, turn: number) => `${warband} routed in turn ${turn}`;

/** An event in other words: whose rout it tells of stays with it. */
export function corrected(was: Entry | null, text: string): EventPayload {
  const routOf = was?.kind === 'event' ? (was.payload as EventPayload).routOf : undefined;
  return routOf ? { text, routOf } : { text };
}
