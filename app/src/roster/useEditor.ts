/* Editing a warband: every change is an action of core, taken on the state
   the screen shows and saved on this device at once (docs/ui.md §1.6:
   "Undo" instead of "Are you sure?"). In the campaign app the sync sends
   the change to the server a moment later (src/sync/, phase 3h). */
import * as core from '@mordheim/core';
import type { GameData, WarbandState } from '@mordheim/core';
import { useCallback, useMemo, useRef, useState } from 'react';
import { addError, note } from '../bugs/trail.ts';
import { db, type StoredWarband } from '../db/db.ts';
import { askOnce } from '../db/persist.ts';
import { holdUnsaved, settleUnsaved, type SavedFields } from '../db/unsaved.ts';
import { requestSync } from '../sync/runner.ts';
import { editableState } from './view.ts';

/** A change that can be taken back once, from its notice. */
export interface Notice {
  id: number;
  text: string;
  before: WarbandState;
}

export interface Editor {
  /** The state the screen shows, tidied as on load. */
  state: WarbandState;
  /** Applies an action of core. With `text` the change gets a notice with
      "Undo"; without (a step of the experience stepper) it is just made.
      After the warband's first battle the change also lands in the gold
      ledger (see applyEdit). */
  edit: (action: (ctx: core.Ctx) => WarbandState, text?: string, opts?: EditOptions) => void;
  notice: Notice | null;
  undo: () => void;
  dismiss: () => void;
}

/** What a change does to gold in hand after the first battle: `settle`
    books whatever the action cost or brought (recruiting, + Man, hiring);
    `keep` leaves gold as it was (a price house rule). Trade actions book
    themselves, so settling after them books nothing more. */
export interface EditOptions {
  gold?: 'settle' | 'keep';
  /** The ledger's words for a change made without a notice (a stepper). */
  book?: string;
}

/** One change, as the editor makes it: before the first battle the action
    alone, as in the Roster Builder; afterwards with the ledger opened if
    need be and what the action did to gold booked under `text`. Returns
    `before` itself when nothing changed. */
export function applyEdit(
  data: GameData,
  before: WarbandState,
  action: (ctx: core.Ctx) => WarbandState,
  text?: string,
  opts: EditOptions = {},
): WarbandState {
  const s0 = core.ensureLedger(core.ctxOf(data, before));
  const c0 = core.ctxOf(data, s0);
  const next = action(c0);
  if (next === s0) return before;
  return opts.gold === 'keep'
    ? core.keepGold(c0, next)
    : core.settle(c0, next, { text: text ?? opts.book ?? 'Changed by hand' });
}

/** A save stamp later than `prev` (two edits may fall in one millisecond). */
export function nextStamp(prev: string, now: Date): string {
  const t = Math.max(now.getTime(), Date.parse(prev) + 1 || 0);
  return new Date(t).toISOString();
}

/** What the store keeps of an edited state. */
export function savedFields(data: GameData, s: WarbandState, stamp: string): SavedFields {
  return { state: s, name: s.name || data.WARBANDS[s.wb as string]?.name || 'Warband', updatedAt: stamp };
}

const systemNow = () => new Date();

export function useEditor(data: GameData, rec: StoredWarband, now: () => Date = systemNow): Editor {
  // the state of the store, read once per version of the record
  const stored = useMemo(() => editableState(data, rec.state), [data, rec.state]);
  // the newest state this screen made; the store catches up a moment later
  const [local, setLocal] = useState<{ s: WarbandState; stamp: string } | null>(null);
  const latest = useRef<{ s: WarbandState; stamp: string } | null>(null);
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const [notice, setNotice] = useState<Notice | null>(null);
  const seq = useRef(0);

  // a change made elsewhere (another tab) is newer than ours: it wins
  const state = local && local.stamp >= rec.updatedAt ? local.s : stored;

  const commit = useCallback(
    (next: WarbandState) => {
      const base = latest.current && latest.current.stamp >= rec.updatedAt ? latest.current.stamp : rec.updatedAt;
      const stamp = nextStamp(base, now());
      latest.current = { s: next, stamp };
      note('edit', 'a change to the warband');
      setLocal(latest.current);
      const fields = savedFields(data, next, stamp);
      writes.current = writes.current
        .then(() => db.warbands.update(rec.id, fields))
        .then(() => {
          settleUnsaved(rec.id, stamp);
          requestSync();
          void askOnce();
        })
        .catch((e: unknown) => {
          console.error('saving the warband failed', e);
          // the one failure that must not pass unseen: the header says so, the export has the change, and a report of lost work names it
          holdUnsaved(rec, fields);
          // its notice may read "Name saved."
          setNotice((n) => n && { ...n, text: 'Changed, but not saved on this device.' });
          addError(`Saving the warband failed (${e instanceof Error ? e.name : typeof e})`);
        });
    },
    [data, rec, now],
  );

  const edit = useCallback(
    (action: (ctx: core.Ctx) => WarbandState, text?: string, opts?: EditOptions) => {
      const before = latest.current && latest.current.stamp >= rec.updatedAt ? latest.current.s : stored;
      const next = applyEdit(data, before, action, text, opts);
      if (next === before) return;
      commit(next);
      // a notice undoes its own change only: a later change takes it away
      setNotice(text ? { id: ++seq.current, text, before } : null);
    },
    [data, stored, rec.updatedAt, commit],
  );

  const undo = useCallback(() => {
    if (!notice) return;
    commit(notice.before);
    setNotice(null);
  }, [notice, commit]);

  const dismiss = useCallback(() => setNotice(null), []);

  return { state, edit, notice, undo, dismiss };
}
