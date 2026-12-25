/* The layout changes at a handful of widths, and they have names (ui/widths.module.css; review of 25.12.2026, finding T6): there were
   a dozen, each used once or twice, and a screen between two of them was half a phone and half a desktop. */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DESKTOP } from '../ui/widths.ts';

const css = (f: string) => readFileSync(`src/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const sheets = (readdirSync('src', { recursive: true }) as string[]).filter((f) => f.endsWith('.css'));
const NAMES = new Map([...css('ui/widths.module.css').matchAll(/@value (\w+): ([^;]+);/g)].map((m) => [m[1]!, m[2]!]));

describe('the widths of the layout', () => {
  it('are these, and each pair leaves no width out', () => {
    expect([...NAMES.keys()]).toEqual(['narrow', 'phone', 'notPhone', 'compact', 'roomy', 'mobile', 'desktop']);
    const px = (name: string) => Number(/(\d+)px/.exec(NAMES.get(name)!)![1]);
    for (const [below, from] of [
      ['phone', 'notPhone'],
      ['compact', 'roomy'],
      ['mobile', 'desktop'],
    ] as const)
      expect(px(from) - px(below), from).toBe(1);
  });

  it('are named wherever a sheet asks for the width of the screen, and taken from the one list', () => {
    const wrong = sheets.flatMap((f) => {
      const text = css(f);
      const taken = new Set((/@value ([\w, ]+) from/.exec(text)?.[1] ?? '').split(', '));
      return [...text.matchAll(/@media ([^{]+?)\s*\{/g)]
        .map((m) => m[1]!)
        .filter(
          (q) =>
            /width/.test(q) || (/^\w+$/.test(q) && !['print', 'screen'].includes(q) && !(NAMES.has(q) && taken.has(q))),
        )
        .map((q) => `${f}: ${q}`);
    });
    expect(wrong).toEqual([]);
  });

  it('are the same for scripts', () => {
    expect(DESKTOP).toBe(NAMES.get('desktop'));
  });
});
