/* Persistent storage (navigator.storage.persist): without it a browser may
   clear the device's store when space runs short, Safari also after seven
   days of use without a visit. Chrome and Safari decide silently, by how
   much the app is used; Firefox asks the player. The API exists only in a
   secure context, so everything here works without it. */

/** `kept`: the browser agreed. `open`: it has not. `unknown`: it does not say. */
export type StorageKept = 'kept' | 'open' | 'unknown';

const ASKED_KEY = 'mordheim-persist-asked';

export async function storageKept(): Promise<StorageKept> {
  try {
    if (!navigator.storage?.persisted) return 'unknown';
    return (await navigator.storage.persisted()) ? 'kept' : 'open';
  } catch {
    return 'unknown';
  }
}

/** Asks the browser, unless it has already agreed. */
export async function askToKeep(): Promise<StorageKept> {
  const now = await storageKept();
  if (now !== 'open') return now;
  try {
    return (await navigator.storage.persist()) ? 'kept' : 'open';
  } catch {
    return 'open';
  }
}

/** For a new warband on this device: asked each time, since a browser that refused may agree later. */
export async function askForNew(): Promise<void> {
  try {
    localStorage.setItem(ASKED_KEY, '1');
  } catch {
    /* a private window */
  }
  await askToKeep();
}

/** For a change to a warband made before the app asked: once per device, as Firefox shows a question. */
export async function askOnce(): Promise<void> {
  try {
    if (localStorage.getItem(ASKED_KEY)) return;
  } catch {
    return;
  } // nowhere to remember it: not asked again and again
  await askForNew();
}
