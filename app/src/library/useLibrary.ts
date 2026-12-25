/* The entries of the account's Library for a screen: what the device kept first, then the server's. Nothing is
   asked while `enabled` is false (nobody signed in). */
import { useEffect, useState } from 'react';
import { errorText } from '../account/api.ts';
import {
  cachedLibrary,
  getLibrary,
  onLibraryChanged,
  type Faction,
  type LibraryGroup,
  type LibraryItem,
  type LibraryNpc,
  type LibraryScenario,
  type LibraryLocation,
  type LibraryWarbandFavourites,
  type LibraryWarbandGroup,
} from './api.ts';
import { inBackground } from '../ui/attempt.tsx';

export function useLibrary(enabled = true) {
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    inBackground(
      cachedLibrary().then((c) => {
        if (live && c) setItems((cur) => cur ?? c);
      }),
    );
    getLibrary()
      .then((l) => {
        if (live) {
          setItems(l);
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (live) setError(errorText(e));
      });
    // a write on another screen: what the device kept now
    const off = onLibraryChanged(() => {
      inBackground(
        cachedLibrary().then((c) => {
          if (live && c) setItems(c);
        }),
      );
    });
    return () => {
      live = false;
      off();
    };
  }, [enabled]);
  return { items, setItems, error };
}

/** The factions among the entries, by name. */
export const factionsOf = (items: LibraryItem[] | null): Faction[] =>
  (items ?? []).filter((i): i is Faction => i.kind === 'faction').sort((a, b) => a.name.localeCompare(b.name));
/** The NPCs among the entries, by name. */
export const npcsOf = (items: LibraryItem[] | null): LibraryNpc[] =>
  (items ?? []).filter((i): i is LibraryNpc => i.kind === 'npc').sort((a, b) => a.name.localeCompare(b.name));
/** The groups of opponents among the entries, by name. */
export const groupsOf = (items: LibraryItem[] | null): LibraryGroup[] =>
  (items ?? []).filter((i): i is LibraryGroup => i.kind === 'group').sort((a, b) => a.name.localeCompare(b.name));
/** The scenarios among the entries, by name. */
export const scenariosOf = (items: LibraryItem[] | null): LibraryScenario[] =>
  (items ?? []).filter((i): i is LibraryScenario => i.kind === 'scenario').sort((a, b) => a.name.localeCompare(b.name));
/** The groups of one's own warbands among the entries, by name. */
export const warbandGroupsOf = (items: LibraryItem[] | null): LibraryWarbandGroup[] =>
  (items ?? [])
    .filter((i): i is LibraryWarbandGroup => i.kind === 'warband_group')
    .sort((a, b) => a.name.localeCompare(b.name));
/** The places of the world among the entries, by name. */
export const locationsOf = (items: LibraryItem[] | null): LibraryLocation[] =>
  (items ?? []).filter((i): i is LibraryLocation => i.kind === 'location').sort((a, b) => a.name.localeCompare(b.name));
/** The lists of favourite warbands among the entries, the oldest first (a second device may have written its own; they are read together). */
export const warbandFavouritesOf = (items: LibraryItem[] | null): LibraryWarbandFavourites[] =>
  (items ?? [])
    .filter((i): i is LibraryWarbandFavourites => i.kind === 'warband_favourites')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
