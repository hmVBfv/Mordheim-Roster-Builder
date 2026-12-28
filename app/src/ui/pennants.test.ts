/* The marks of a favourite and a planner in the warband list: two small pennants hanging from the top edge of the entry
   (they replace the ribbons across the corner of #87, #95, #102 and #103). jsdom lays nothing out, so this reads the
   style sheet; that no line of text lies under a pennant is measured in e2e/account.spec.ts (#269). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/ui/ui.module.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.trim(), body: m[2]! }));
const rule = (selector: string) => rules.find((r) => r.selector === selector)?.body ?? '';

describe('the pennants of the warband list', () => {
  it('are 24 by 32 pixels', () => {
    expect(rule('.pennant')).toMatch(/width:\s*24px/);
    expect(rule('.pennant')).toMatch(/height:\s*32px/);
  });

  it('a favourite hangs nearest the corner, a planner beside it moves in by its width and a little air', () => {
    expect(rule('.pennant')).toMatch(/right:\s*var\(--space-3\)/);
    expect(rule('.pennantFavourite + .pennantPlanner')).toMatch(/right:\s*calc\(var\(--space-3\) \+ 28px\)/);
  });

  it('take their colours from the theme, no raw value among them', () => {
    const marks = rules.filter((r) => r.selector.includes('.pennant'));
    expect(marks.length).toBeGreaterThan(3);
    expect(marks.filter((r) => /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(/i.test(r.body))).toEqual([]);
  });

  it('leave no ribbon behind', () => {
    expect(css).not.toContain('.ribbon');
  });
});
