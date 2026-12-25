/* One rule for the room around words (review of 25.12.2026, findings A6 and L4): a paragraph has no margin of its own, its container
   spaces its parts. The browser's 18 px came on top of every gap, so the same kind of step was 8, 16, 34 or 46 px. jsdom lays
   nothing out, so this reads the sources; e2e/layout.spec.ts measures the steps. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? files(p) : p.endsWith('.tsx') && !p.endsWith('.test.tsx') ? [p] : [];
});
const base = readFileSync('src/theme/base.css', 'utf8');
const ui = readFileSync('src/ui/ui.module.css', 'utf8');

describe('the room around words', () => {
  it('a paragraph has no margin of its own', () => {
    expect(base).toMatch(/\np \{\s*margin: 0;\s*\}/);
  });

  it('a heading in a grid adds nothing to its gap', () => {
    expect(ui).toMatch(/\.page > :is\(h1, h2, h3\) \{\s*margin-bottom: 0;\s*\}/);
    expect(ui).toMatch(/\.stack > :is\([^)]*h2[^)]*\) \{\s*margin-block: 0;\s*\}/);
  });

  it('a card with a paragraph and something beside it spaces its parts', () => {
    // a plain .card is no grid: without .stack (or a layout of its own) its paragraph would touch what follows
    const bad = files('src').flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/<(div|section|article|form) [^\n]*className=\{ui\.card\}[^\n]*>\n(?:[^\n]*\n){0,3}?\s*(?:\{[^\n]*)?<p\b/g)].map((m) => `${f}: ${m[0].split('\n')[0]}`));
    expect(bad).toEqual([]);
  });

  it('the title of a card is a heading inside it, not a legend on its frame', () => {
    const bad = files('src').flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/<fieldset className=\{[^}\n]*ui\.card[^\n]*\n\s*<legend/g)].map(() => f));
    expect(bad).toEqual([]);
  });
});
