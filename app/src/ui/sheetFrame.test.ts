/* Every sheet has one frame (review A8, L3, B2; Rob, 25.12.2026): a cross at the top right and one bar of buttons, at the lower edge and
   in view without scrolling. Read from the sources, so a new sheet cannot forget it. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(n) && !/\.test\./.test(n) ? [p] : [];
});
const css = readFileSync(join(import.meta.dirname, 'ui.module.css'), 'utf8');

type El = ts.JsxElement | ts.JsxSelfClosingElement;
const head = (e: El) => (ts.isJsxElement(e) ? e.openingElement : e);
const attr = (e: El, name: string): string => {
  const a = head(e).attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === name);
  return a?.initializer?.getText() ?? '';
};
/** The elements an expression may draw: both sides of a choice, what stands behind `&&`, the inside of a fragment. */
function drawn(n: ts.Node): El[] {
  if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) return [n];
  if (ts.isJsxFragment(n)) return n.children.flatMap(drawn);
  if (ts.isJsxExpression(n)) return n.expression ? drawn(n.expression) : [];
  if (ts.isParenthesizedExpression(n)) return drawn(n.expression);
  if (ts.isConditionalExpression(n)) return [...drawn(n.whenTrue), ...drawn(n.whenFalse)];
  if (ts.isBinaryExpression(n)) return drawn(n.right);
  return [];
}
/** What may stand last in it: a choice ends in any of its sides. */
function last(n: ts.Node): El[] {
  if (ts.isJsxElement(n) || ts.isJsxFragment(n)) {
    const kids = n.children.filter((c) => !(ts.isJsxText(c) && !c.text.trim()) && !(ts.isJsxExpression(c) && !c.expression));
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

const isTitle = (e: El) => head(e).tagName.getText() === 'h2' && !!attr(e, 'id');

/** What a sheet holds: a form or a <div> with `ui.page` (a <section> is a part of a screen) that begins with a titled <h2>, alone or in a <div> with its lines. */
function bodies() {
  const out: { at: string; ends: El[] }[] = [];
  for (const file of files(ROOT)) {
    const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const walk = (n: ts.Node) => {
      if (ts.isJsxElement(n) && head(n).tagName.getText() !== 'section' && /\bui\.page\b/.test(attr(n, 'className'))) {
        const first = n.children.flatMap(drawn)[0];
        const titled = first && (isTitle(first) || (ts.isJsxElement(first) && head(first).tagName.getText() === 'div' && first.children.flatMap(drawn).some(isTitle)));
        if (titled) out.push({ at: `${file.replace(ROOT, '')}:${src.getLineAndCharacterOfPosition(n.getStart()).line + 1}`, ends: last(n) });
      }
      ts.forEachChild(n, walk);
    };
    walk(src);
  }
  return out;
}

/** The bar itself, a question that takes its place, `Actions` of FormSheet.tsx, or a nested page that ends in one of them. */
function isBar(e: El): boolean {
  const cls = attr(e, 'className');
  if (head(e).tagName.getText() === 'Actions' || /\bui\.(actions|ask)\b/.test(cls)) return true;
  return /\bui\.page\b/.test(cls) && last(e).length > 0 && last(e).every(isBar);
}

describe('the frame of a sheet', () => {
  it('is SheetDialog everywhere: no <dialog> of its own', () => {
    const own = files(ROOT).filter((f) => /<dialog ref/.test(readFileSync(f, 'utf8'))).map((f) => f.replace(ROOT, ''));
    expect(own).toEqual(['/ui/SheetDialog.tsx']);
  });

  it('finds what the sheets hold (the test is not blind)', () => {
    expect(bodies().length).toBeGreaterThan(50);
  });

  it('ends in the bar of buttons, with nothing below it', () => {
    expect(bodies().filter((b) => !b.ends.length || !b.ends.every(isBar)).map((b) => b.at)).toEqual([]);
  });

  it('puts the title beside its lines, not under one', () => {
    // a title block begins with its title: the cross stands beside the first line
    const wrong = files(ROOT).flatMap((f) => (/<div>\s*<small[^\n]*\n\s*<h2 id=/.test(readFileSync(f, 'utf8')) ? [f.replace(ROOT, '')] : []));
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
