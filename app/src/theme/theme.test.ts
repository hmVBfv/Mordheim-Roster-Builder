import { beforeEach, describe, expect, it } from 'vitest';
import boot from '../../public/theme-boot.js?raw';
import { applyTheme, BAR_COLOURS, readChoice, resolveTheme, setChoice, THEME_CHOICES, THEME_KEY } from './theme.ts';
import css from './tokens.css?raw';

beforeEach(() => { localStorage.clear(); document.documentElement.removeAttribute('data-theme'); });

describe('theme', () => {
  it('is Chronicle unless chosen otherwise', () => {
    expect(readChoice()).toBe('chronicle');
    expect(applyTheme()).toBe('chronicle');
    expect(document.documentElement.dataset.theme).toBe('chronicle');
  });

  it('keeps the choice on the device', () => {
    setChoice('parchment');
    expect(localStorage.getItem(THEME_KEY)).toBe('parchment');
    expect(document.documentElement.dataset.theme).toBe('parchment');
    expect(readChoice()).toBe('parchment');
  });

  it('follows the system when asked to', () => {
    expect(resolveTheme('system', true)).toBe('parchment');
    expect(resolveTheme('system', false)).toBe('chronicle');
    expect(resolveTheme('parchment', false)).toBe('parchment');
  });

  it('follows the system within the pair of Mordheim as well', () => {
    expect(resolveTheme('system-mordheim', true)).toBe('codex');
    expect(resolveTheme('system-mordheim', false)).toBe('ashes');
  });

  it.each(THEME_CHOICES.map((c) => c.value))('%s is set before the first paint as the app sets it', (choice) => {
    localStorage.setItem(THEME_KEY, choice);
    new Function(boot)();
    const first = document.documentElement.dataset.theme;
    expect(applyTheme()).toBe(first);
  });

  it.each(Object.entries(BAR_COLOURS))('the browser’s bar has the ground of %s', (theme, colour) => {
    expect(css.split(`:root[data-theme='${theme}'] {`)[1]!.match(/--bg: (#\w+)/)![1]).toBe(colour);
  });

  it('ignores a stored value it does not know', () => {
    localStorage.setItem(THEME_KEY, 'neon');
    expect(readChoice()).toBe('chronicle');
  });
});
