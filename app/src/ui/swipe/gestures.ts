/* Whether this device takes gestures, and whether it has been told of them. Both are kept per device, like the theme (theme/theme.ts):
   "Swipe gestures" under "This device" turns swiping and the menu of a row off, a tap stays a tap. */
import { useSyncExternalStore } from 'react';

export const GESTURES_KEY = 'mordheim-gestures';
export const HINT_KEY = 'mordheim-swipe-hint';
/** What the gestures are, in one line: over the first list and under the switch. */
export const HINT_TEXT =
  'Swipe a row: right for more, left for less, far left to remove. Hold a row for all its actions.';

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

const stored = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked: the default
  }
};
const store = (key: string, value: string | null): void => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* keeps it for this visit */
  }
};

let on: boolean | null = null;
let told: boolean | null = null;

export const readGestures = (): boolean => stored(GESTURES_KEY) !== 'off';

export function setGestures(value: boolean): void {
  store(GESTURES_KEY, value ? null : 'off');
  on = value;
  listeners.forEach((l) => l());
}

export function useGestures(): boolean {
  return useSyncExternalStore(subscribe, () => (on ??= readGestures()));
}

/** The hint has been read and is not shown again. */
export function dismissHint(): void {
  store(HINT_KEY, 'seen');
  told = true;
  listeners.forEach((l) => l());
}

export function useHintSeen(): boolean {
  return useSyncExternalStore(subscribe, () => (told ??= stored(HINT_KEY) !== null));
}
