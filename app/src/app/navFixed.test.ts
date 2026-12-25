/* Report #264: in the installed app the bottom bar could be pushed aside, or cut off at the bottom, when the page was scrolled to its top edge
   (the browser's bounce and its bar moving). The bar is fixed to the screen, has a height of its own, does not scroll, and a drag that starts on it
   does not move the page; the page does not bounce at its edges. jsdom lays nothing out, so this reads the style sheets. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const shell = readFileSync('src/app/Shell.module.css', 'utf8');
const base = readFileSync('src/theme/base.css', 'utf8');
const rule = (css: string, sel: string) =>
  new RegExp(`(?:^|\\n)${sel.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';

describe('the bottom bar of a phone', () => {
  const nav = rule(shell, '.nav');
  it('is fixed to the screen at the bottom, with a height of its own that includes the safe area', () => {
    expect(nav).toMatch(/position:\s*fixed/);
    expect(nav).toMatch(/bottom:\s*0/);
    expect(nav).toMatch(/height:\s*calc\(var\(--nav-height\)\s*\+\s*env\(safe-area-inset-bottom\)\)/);
  });
  it('does not scroll, and a drag on it does not scroll the page', () => {
    expect(nav).toMatch(/overflow:\s*hidden/);
    expect(nav).toMatch(/touch-action:\s*none/);
    expect(nav).toMatch(/overscroll-behavior:\s*none/);
  });
  it('stays where it is when the page bounces at its top or bottom edge', () => {
    expect(rule(base, 'html')).toMatch(/overscroll-behavior-y:\s*none/);
  });
});
