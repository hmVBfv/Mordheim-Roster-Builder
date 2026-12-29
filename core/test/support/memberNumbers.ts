/* Intended difference (docs/behaviour-changes.md, "Feste Nummern für Henchmen"). Core keeps the number of every man of a group, legacy counts by
   the place. The numbers are taken off core's state, so that both sides go on by the place; and legacy, which leaves the names where they are when
   an unnamed man comes back, is given the empty place core makes for him. Everything else is compared. What core does with the numbers is tested
   in core/test/member-numbers.test.ts. */
import type { FallenRecord, Model, WarbandState } from '../../src/index.ts';

const PLACE = '\u0000';

export function withoutNumbers(state: WarbandState): WarbandState {
  const has = (m?: Model) => m?.nums !== undefined;
  if (!state.models.some(has) && !(state.fallen as FallenRecord[] | undefined)?.some((f) => has(f.m))) return state;
  const s = structuredClone(state);
  for (const m of s.models) delete m.nums;
  for (const f of (s.fallen ?? []) as FallenRecord[]) if (f.m) delete f.m.nums;
  return s;
}

/** Runs legacy's undo with the unnamed man keeping his place among the names, as core does. */
export function undoKeepingPlace(state: () => WarbandState, undo: () => void): void {
  const fallen = state().fallen as FallenRecord[] | undefined;
  const e = fallen?.[fallen.length - 1];
  const unnamed = e?.kind === 'hench' && !e.memberName;
  if (unnamed) e.memberName = PLACE;
  undo();
  if (!unnamed) return;
  for (const m of state().models) {
    if (!m.names?.includes(PLACE)) continue;
    m.names = m.names.map((n) => (n === PLACE ? '' : n));
    if (!m.names.some((x) => (x || '').trim())) delete m.names;
  }
}
