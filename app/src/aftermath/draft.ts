/* What is typed into a step of the aftermath and not yet recorded – dice, the answers of a place – kept on this device, so a reload does not
   lose it. It is a draft of the screen, never part of the save. Without a key nothing is kept. */
import { useEffect, useState } from 'react';

const PREFIX = 'roster.aftermath:';

function read<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw == null ? undefined : (JSON.parse(raw) as T);
  } catch {
    return undefined;
  }
}

/** Forgets the draft kept under this key. */
export function dropDraft(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    // no storage: nothing was kept
  }
}

/** A state that starts from the draft kept under `key` and keeps it up to date. */
export function useDraft<T>(key: string | undefined, initial: () => T) {
  const [value, setValue] = useState<T>(() => (key ? read<T>(key) : undefined) ?? initial());
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!key || !touched) return;
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // storage full or blocked: the draft lives as long as the screen does
    }
  }, [key, value, touched]);
  const set = (next: T | ((v: T) => T)) => {
    setTouched(true);
    setValue(next);
  };
  return [value, set] as const;
}
