/* Rout (C5): how many of a warband are out of action and whether its Rout test is due – counted as step B0 of the sequence of play has it:
   everyone who was set up, Hired Swords and attack animals included; who stayed behind counts neither way, and some count otherwise by their
   own rules (core RoutRule). The app rolls nothing and ends nothing. */
import type { CasualtyPayload, Entry, EntryBody, EventPayload } from './api.ts';
import { keyOf, type Pick } from './sides.ts';

export interface RoutCount {
  /** How many are out of action, man by man. */
  men: number;
  /** What they count for the test, and the size of the warband for it. */
  out: number;
  of: number;
  /** Somebody in the warband counts as half a model: a quarter is rounded to halves. */
  halves: boolean;
  /** Out of action, and the test is due for him alone (the Ogre Hunter). */
  leader?: string;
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
  // the one mob a warband has is one model, however many it is
  const mob = set.filter((p) => p.rout === 'mob');
  const of = set.filter((p) => p.rout !== 'never' && p.rout !== 'mob').length + (mob.length ? 1 : 0);
  if (!of) return null;
  const known = new Map((picks ?? []).map((p) => [p.key, p]));
  const down = new Map<string, Pick | undefined>();
  entries.forEach((e, i) => {
    if (e.kind !== 'casualty') return;
    const { victim } = e.payload as CasualtyPayload;
    if (victim.warbandId !== warbandId) return;
    const key = keyOf(victim);
    const who = known.get(key);
    if (who?.dead || who?.away) return;
    // "someone of theirs" is a man down all the same
    down.set(key || `?${i}`, who);
  });
  let out = mob.length && mob.every((p) => down.has(p.key)) ? 1 : 0;
  for (const p of down.values()) out += !p?.rout || p.rout === 'leads' ? 1 : p.rout === 'half' ? 0.5 : 0;
  out = Math.min(out, of);
  const leader = [...down.values()].find((p) => p?.rout === 'leads')?.label;
  return {
    men: down.size,
    out,
    of,
    halves: set.some((p) => p.rout === 'half'),
    ...(leader && { leader }),
    due: !!leader || (out > 0 && out * 4 >= of),
  };
}

/** 2.5 as "2½", and 0.5 as "½". */
const half = (n: number) => (Number.isInteger(n) ? String(n) : `${Math.floor(n) || ''}½`);

/** "3 of 9 out of action"; where some count otherwise, both numbers: "5 out of action, counting as 3½ of 15". */
export const countText = (c: RoutCount) =>
  c.men === c.out
    ? `${c.out} of ${c.of} out of action`
    : `${c.men} out of action, counting as ${half(c.out)} of ${c.of}`;
/** Why the test is due: "… 3 of 9 out of action, a quarter is 3 (rounded up from 2.25)". */
export function dueText(c: RoutCount): string {
  const due = 'Rout test due at the start of your turn';
  if (c.out * 4 < c.of) return `${due}: ${c.leader} is out of action`;
  const quarter = c.of / 4;
  const needed = c.halves ? Math.ceil(quarter * 2) / 2 : Math.ceil(quarter);
  return `${due}: ${countText(c)}, a quarter is ${half(needed)}${needed === quarter ? '' : ` (rounded up from ${quarter})`}`;
}

/** What the app writes into the protocol when a leader sets a warband to "Routed". */
export const routText = (warband: string, turn: number) => `${warband} routed in turn ${turn}`;

/** An event in other words: whose rout it tells of stays with it. */
export function corrected(was: Entry | null, text: string): EventPayload {
  const routOf = was?.kind === 'event' ? (was.payload as EventPayload).routOf : undefined;
  return routOf ? { text, routOf } : { text };
}
