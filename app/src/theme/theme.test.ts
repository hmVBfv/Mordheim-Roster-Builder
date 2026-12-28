import { beforeEach, describe, expect, it } from 'vitest';
import boot from '../../public/theme-boot.js?raw';
import { applyTheme, BAR_COLOURS, readChoice, resolveTheme, setChoice, THEME_CHOICES, THEME_KEY } from './theme.ts';
import css from './tokens.css?raw';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

describe('theme', () => {
  it('follows the system within the pair of Mordheim unless chosen otherwise', () => {
    expect(readChoice()).toBe('system-mordheim');
    expect(resolveTheme(readChoice(), true)).toBe('codex');
    expect(resolveTheme(readChoice(), false)).toBe('ashes');
    expect(applyTheme()).toBe('ashes');
    expect(document.documentElement.dataset.theme).toBe('ashes');
  });

  it('offers the default first and Chronicle last, and no Parchment', () => {
    expect(THEME_CHOICES.map((c) => c.value)).toEqual(['system-mordheim', 'ashes', 'codex', 'chronicle']);
  });

  it('keeps the choice on the device', () => {
    setChoice('codex');
    expect(localStorage.getItem(THEME_KEY)).toBe('codex');
    expect(document.documentElement.dataset.theme).toBe('codex');
    expect(readChoice()).toBe('codex');
  });

  it.each([
    ['parchment', 'codex'],
    ['system', 'system-mordheim'],
  ])('a stored %s, which is gone, becomes %s', (old, now) => {
    localStorage.setItem(THEME_KEY, old);
    expect(readChoice()).toBe(now);
    new Function(boot)();
    expect(document.documentElement.dataset.theme).toBe(resolveTheme(readChoice(), false));
  });

  it.each(THEME_CHOICES.map((c) => c.value))('%s is set before the first paint as the app sets it', (choice) => {
    localStorage.setItem(THEME_KEY, choice);
    new Function(boot)();
    const first = document.documentElement.dataset.theme;
    expect(applyTheme()).toBe(first);
  });

  it.each(Object.entries(BAR_COLOURS))('the bar is coloured for %s before the app has loaded', (theme, colour) => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = 'unset';
    document.head.append(meta);
    try {
      localStorage.setItem(THEME_KEY, theme);
      new Function(boot)();
      expect(meta.content).toBe(colour);
    } finally {
      meta.remove();
    }
  });

  it.each(Object.entries(BAR_COLOURS))('the browser’s bar has the ground of %s', (theme, colour) => {
    expect(css.split(`:root[data-theme='${theme}'] {`)[1]!.match(/--bg: (#\w+)/)![1]).toBe(colour);
  });

  it('ignores a stored value it does not know', () => {
    localStorage.setItem(THEME_KEY, 'neon');
    expect(readChoice()).toBe('system-mordheim');
  });
});
