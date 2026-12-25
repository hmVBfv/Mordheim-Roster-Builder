/* Theme choice (docs/ui.md §4): one of the three themes, or the pair of
   Mordheim as the system is set (the default).
   Kept per device; public/theme-boot.js applies it before the first paint. */
import { useSyncExternalStore } from 'react';

export type Theme = 'chronicle' | 'ashes' | 'codex';
export type ThemeChoice = Theme | 'system-mordheim';

export const THEME_KEY = 'mordheim-theme';
export const THEME_CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: 'system-mordheim', label: 'As the system: Ashes or Codex' },
  { value: 'ashes', label: 'Ashes of Mordheim (dark)' },
  { value: 'codex', label: 'Burnt codex (light)' },
  { value: 'chronicle', label: 'Chronicle (dark)' },
];

/** The colour of the browser's own bar: each theme's --bg (theme.test.ts compares them). */
export const BAR_COLOURS: Record<Theme, string> = { chronicle: '#16181a', ashes: '#14110f', codex: '#d4c096' };

const isChoice = (v: string | null): v is ThemeChoice => THEME_CHOICES.some((c) => c.value === v);

/* what a device may still have stored for a choice that is gone (Parchment) */
const RETIRED: Record<string, ThemeChoice> = { parchment: 'codex', system: 'system-mordheim' };

const listeners = new Set<() => void>();

export function readChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (isChoice(v)) return v;
    if (v && Object.hasOwn(RETIRED, v)) return RETIRED[v]!;
  } catch {
    /* storage blocked: the default */
  }
  return 'system-mordheim';
}

export function resolveTheme(choice: ThemeChoice, prefersLight: boolean): Theme {
  if (choice === 'system-mordheim') return prefersLight ? 'codex' : 'ashes';
  return choice;
}

const prefersLight = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches;

export function applyTheme(choice: ThemeChoice = readChoice()): Theme {
  const theme = resolveTheme(choice, prefersLight());
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOURS[theme]);
  return theme;
}

export function setChoice(choice: ThemeChoice): void {
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {
    /* keeps it for this visit */
  }
  applyTheme(choice);
  current = choice;
  listeners.forEach((l) => l());
}

let current: ThemeChoice | null = null;

export function watchSystemTheme(): () => void {
  if (typeof matchMedia !== 'function') return () => {};
  const mq = matchMedia('(prefers-color-scheme: light)');
  const onChange = () => {
    const c = readChoice();
    if (c === 'system-mordheim') applyTheme(c);
  };
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (current ??= readChoice()),
  );
}
