/* Every sheet has one frame (review A8, L3, B2; Rob, 25.12.2026): a cross at the top right and one bar of buttons, at the lower edge and
   in view without scrolling. Read from the sources, so a new sheet cannot forget it. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { attr, drawn, elements, inside, screens, tag, type El } from '../test/jsx.ts';

const all = screens().flatMap(elements);
const css = readFileSync(join(import.meta.dirname, 'ui.module.css'), 'utf8');

/** What may stand last in it: a choice ends in any of its sides. */
function last(n: ts.Node): El[] {
  if (ts.isJsxElement(n) || ts.isJsxFragment(n)) {
    const kids = n.children.filter(
      (c) => !(ts.isJsxText(c) && !c.text.trim()) && !(ts.isJsxExpression(c) && !c.expression),
    );
    const end = kids.at(-1);
    return end ? ends(end) : [];
  }
  return [];
}
function ends(n: ts.Node): El[] {
  if (ts.isJsxFragment(n)) return last(n);
  if (ts.isJsxExpression(n)) return n.expression ? ends(n.expression) : [];
  if (ts.isParenthesizedExpression(n)) return ends(n.expression);
  if (ts.isConditionalExpression(n)) return [...ends(n.whenTrue), ...ends(n.whenFalse)];
  if (ts.isBinaryExpression(n)) return ends(n.right);
  return drawn(n);
}

const isTitle = (e: El) => tag(e) === 'h2' && !!attr(e, 'id');

/** What a sheet holds: a form or a <div> with `ui.page` (a <section> is a part of a screen) that begins with a titled <h2>, alone or in a <div> with its lines. */
const bodies = all.flatMap(({ el, at }) => {
  if (tag(el) === 'section' || !/\bui\.page\b/.test(attr(el, 'className'))) return [];
  const first = inside(el)[0];
  const titled = first && (isTitle(first) || (tag(first) === 'div' && inside(first).some(isTitle)));
  return titled ? [{ at, ends: last(el) }] : [];
});

/** The bar itself, a question that takes its place, `Actions` of FormSheet.tsx, or a nested page that ends in one of them. */
function isBar(e: El): boolean {
  const cls = attr(e, 'className');
  if (tag(e) === 'Actions' || /\bui\.(actions|ask)\b/.test(cls)) return true;
  return /\bui\.page\b/.test(cls) && last(e).length > 0 && last(e).every(isBar);
}

describe('the frame of a sheet', () => {
  it('is SheetDialog everywhere: no <dialog> of its own', () => {
    const own = all.filter(({ el }) => tag(el) === 'dialog').map(({ at }) => at.split(':')[0]);
    expect(own).toEqual(['ui/SheetDialog.tsx']);
  });

  it('finds what the sheets hold (the test is not blind)', () => {
    expect(bodies.length).toBeGreaterThan(50);
  });

  it('ends in the bar of buttons, with nothing below it', () => {
    expect(bodies.filter((b) => !b.ends.length || !b.ends.every(isBar)).map((b) => b.at)).toEqual([]);
  });

  it('puts the title beside its lines, not under one', () => {
    // a title block begins with its title: the cross stands beside the first line
    const wrong = all
      .filter(({ el }) => {
        const [first, second] = inside(el);
        return tag(el) === 'div' && first && second && tag(first) === 'small' && isTitle(second);
      })
      .map(({ at }) => at);
    expect(wrong).toEqual([]);
  });

  it('keeps title, cross and bar in view: one rule for all sheets, none for a single one', () => {
    const rule = (sel: string) => css.split('}').find((r) => r.includes(sel) && r.includes('position: sticky')) ?? '';
    expect(rule('.sheetCross')).toContain('top:');
    expect(rule('.sheet > .page > h2:first-of-type')).toContain('top:');
    const bar = rule('.sheet > .page > :is(.actions, .ask):last-child');
    expect(bar).toContain('bottom:');
    expect(/\.actions \{[^}]*justify-content: flex-end/.test(css)).toBe(true);
    expect(css).not.toContain('.sheetActions');
  });
});
