/* A finger has no hover: a `:hover` style that nobody asked for with `(hover: hover)` stays on a tapped element until something else is
   tapped. So every one of them stands inside such a query. */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sheets = (readdirSync('src', { recursive: true }) as string[]).filter((f) => f.endsWith('.module.css'));

/** Every rule that mentions `:hover`, with the conditions of the blocks around it. */
function hoverRules(file: string): { selector: string; guarded: boolean }[] {
  const css = readFileSync(`src/${file}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const open: string[] = [];
  const out: { selector: string; guarded: boolean }[] = [];
  for (const m of css.matchAll(/([^{};]*)([{};])/g)) {
    const prelude = m[1]!.trim();
    if (m[2] === '{') {
      if (prelude.includes(':hover') && !prelude.startsWith('@'))
        out.push({ selector: prelude, guarded: open.some((o) => /^@media[^{]*\(hover: hover\)/.test(o)) });
      open.push(prelude);
    } else if (m[2] === '}') open.pop();
  }
  return out;
}

describe('hover styles', () => {
  const rules = sheets.flatMap((f) => hoverRules(f).map((r) => ({ file: f, ...r })));

  it('are found by this test', () => {
    expect(rules.length).toBeGreaterThan(10);
  });

  it('stand only where the pointer can hover', () => {
    expect(rules.filter((r) => !r.guarded).map((r) => `${r.file}: ${r.selector.replace(/\s+/g, ' ')}`)).toEqual([]);
  });
});
