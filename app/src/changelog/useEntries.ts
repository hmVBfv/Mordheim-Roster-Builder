/* The entries are one file for every change the app ever had, and the list only grows: they are a chunk of their own, loaded when
   something shows them, not part of the start. The service worker keeps the chunk like every other, so it is there offline. */
import { useEffect, useState } from 'react';
import type { Entry } from './parse.ts';

export const loadEntries = (): Promise<Entry[]> => import('./entries.ts').then((m) => m.ENTRIES);

/** The entries once they are there; null before that, and while nothing wants them. */
export function useEntries(wanted = true): Entry[] | null {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  useEffect(() => {
    if (!wanted || entries) return;
    let live = true;
    // a chunk that does not come (offline before the first install was done) leaves the list away, nothing else
    loadEntries()
      .then((e) => {
        if (live) setEntries(e);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [wanted, entries]);
  return entries;
}
