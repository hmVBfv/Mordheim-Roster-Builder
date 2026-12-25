/* Changes the device could not store (no room left, a blocked or broken
   store). The screen shows a change before it is written, so a failed write
   must be seen (docs/ui.md §1.4) and must not get lost on the way to the
   export: the state is held here, in memory, until a later write succeeds.
   What is held is laid over the stored record (`withUnsaved`), so every
   screen – the export above all – works with what the player sees. */
import { useSyncExternalStore } from 'react';
import { db, type StoredWarband } from './db.ts';

export type SavedFields = Pick<StoredWarband, 'state' | 'name' | 'updatedAt'>;
/** `rec`: the record the change was made on, for a store that cannot even be read any more. */
export interface Unsaved {
  id: string;
  ownerId?: string;
  fields: SavedFields;
  rec: StoredWarband;
}
type Held = ReadonlyMap<string, Unsaved>;

let held: Held = new Map();
const listeners = new Set<() => void>();

function set(next: Held): void {
  held = next;
  for (const f of listeners) f();
}

/** A write failed: its state is kept, unless a newer one already is. */
export function holdUnsaved(rec: StoredWarband, fields: SavedFields): void {
  const have = held.get(rec.id);
  if (have && have.fields.updatedAt > fields.updatedAt) return;
  set(new Map(held).set(rec.id, { id: rec.id, ownerId: rec.ownerId, fields, rec: { ...rec, ...fields } }));
}

/** The store has a state of `stamp`: what is held up to then is done with. */
export function settleUnsaved(id: string, stamp: string): void {
  const have = held.get(id);
  if (!have || have.fields.updatedAt > stamp) return;
  const next = new Map(held);
  next.delete(id);
  set(next);
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** All that is held, whoever it belongs to; screens ask `useUnsaved` of sync/local.ts. */
export const useHeld = (): Held => useSyncExternalStore(subscribe, () => held);

/** The record as the player sees it: with the held change, if that is newer than what is stored. */
export function withUnsaved(rec: StoredWarband, all: Held = held): StoredWarband {
  const u = all.get(rec.id);
  return u && u.fields.updatedAt > rec.updatedAt ? { ...rec, ...u.fields } : rec;
}

export const isHeld = (id: string): boolean => held.has(id);

/** Reads a record; one with a held change is still there when the store cannot be read. */
export async function readRecord(id: string): Promise<StoredWarband | undefined> {
  try {
    return await db.warbands.get(id);
  } catch (e) {
    const u = held.get(id);
    if (u) return u.rec;
    throw e;
  }
}

/** What is held but no longer matters: the warband was removed, or a newer state came from elsewhere. Only reads: it runs in a live query. */
export async function doneWith(all: Held): Promise<Unsaved[]> {
  const out: Unsaved[] = [];
  for (const u of all.values()) {
    const rec = await db.warbands.get(u.id);
    if (!rec || rec.removedAt || rec.updatedAt >= u.fields.updatedAt) out.push(u);
  }
  return out;
}

/** Writes what is held once more; false when something still could not be stored. */
export async function retryUnsaved(): Promise<boolean> {
  let ok = true;
  for (const u of held.values()) {
    try {
      // in one transaction: a newer change of the editor cannot slip in between
      await db.transaction('rw', db.warbands, async () => {
        const rec = await db.warbands.get(u.id);
        if (rec && rec.updatedAt < u.fields.updatedAt) await db.warbands.update(u.id, u.fields);
      });
      settleUnsaved(u.id, u.fields.updatedAt);
    } catch {
      ok = false;
    }
  }
  return ok;
}

/** Its message is meant for the player (account/api.ts `errorText`). */
export class NotSavedHere extends Error {}

/** Before the store and the server are compared or a state goes there: the store must have the newest one. Otherwise the sync would
    take the warband for unchanged and lay another device's state over it, or an older state would follow a version as a draft. */
export async function requireSaved(): Promise<void> {
  if (!(await retryUnsaved()))
    throw new NotSavedHere('The last change is not saved on this device yet. Free some space and try again.');
}

/** Why making a warband failed, in words for the player. */
export function storeErrorText(e: unknown): string {
  return `This device could not store it (${(e as { name?: string } | null)?.name ?? 'unknown error'}). Free some space and try again.`;
}
