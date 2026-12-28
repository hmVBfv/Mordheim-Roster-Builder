/* The screen stays on where the phone lies beside the table: at the game night and in the aftermath (Screen Wake Lock API). The browser
   takes the lock back when the page is hidden, so it is asked for again when the page shows. Where there is no API, or the browser
   refuses (low battery), the screen dims as it always did. "Keep the screen on during a battle" under "This device" turns it off; it is
   kept per device, like the gestures. */
import { useEffect, useSyncExternalStore } from 'react';

export const WAKE_KEY = 'mordheim-wake';

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

const stored = (): boolean => {
  try {
    return localStorage.getItem(WAKE_KEY) !== 'off';
  } catch {
    return true; // storage blocked: the default
  }
};

let keep: boolean | null = null;

export function setKeepAwake(value: boolean): void {
  try {
    if (value) localStorage.removeItem(WAKE_KEY);
    else localStorage.setItem(WAKE_KEY, 'off');
  } catch {
    /* keeps it for this visit */
  }
  keep = value;
  listeners.forEach((l) => l());
}

export function useKeepAwake(): boolean {
  return useSyncExternalStore(subscribe, () => (keep ??= stored()));
}

/** While `on`, the screen does not dim. */
export function useWakeLock(on: boolean): void {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let wanted = true;
    const release = (l: WakeLockSentinel | null) => {
      l?.release().catch(() => undefined);
    };
    const ask = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then(
        (l) => {
          if (!wanted) return release(l);
          release(lock);
          lock = l;
        },
        () => undefined, // refused: nothing to tell the player, the screen just dims
      );
    };
    document.addEventListener('visibilitychange', ask);
    ask();
    return () => {
      wanted = false;
      document.removeEventListener('visibilitychange', ask);
      release(lock);
    };
  }, [on]);
}
