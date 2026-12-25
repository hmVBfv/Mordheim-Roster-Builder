/* For the tests that read the screens' sources ("no sheet forgets its bar of buttons"): the JSX as a tree, not as lines, so that a
   check does not depend on where the formatter breaks a tag. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const SRC = join(import.meta.dirname, '..');

const walkDir = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walkDir(p) : n.endsWith('.tsx') && !n.endsWith('.test.tsx') ? [p] : [];
  });

/** Every screen and part of one, as `roster/Board.tsx`, with its source. */
export const screens = (): { file: string; text: string }[] =>
  walkDir(SRC).map((p) => ({ file: relative(SRC, p).replace(/\\/g, '/'), text: readFileSync(p, 'utf8') }));

export type El = ts.JsxElement | ts.JsxSelfClosingElement;
export const head = (e: El) => (ts.isJsxElement(e) ? e.openingElement : e);
export const tag = (e: El): string => head(e).tagName.getText();
/** An attribute as written (`{ui.card}`), on one line; '' without it. */
export const attr = (e: El, name: string): string => {
  const a = head(e).attributes.properties.find(
    (p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === name,
  );
  return flat(a?.initializer?.getText() ?? '');
};

/** A source on one line: no break and no `{' '}` of the formatter between two words. */
export const flat = (text: string): string => text.replace(/\{' '\}/g, ' ').replace(/\s+/g, ' ');

/** The elements an expression may draw: both sides of a choice, what stands behind `&&`, the inside of a fragment. */
export function drawn(n: ts.Node): El[] {
  if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) return [n];
  if (ts.isJsxFragment(n)) return n.children.flatMap(drawn);
  if (ts.isJsxExpression(n)) return n.expression ? drawn(n.expression) : [];
  if (ts.isParenthesizedExpression(n)) return drawn(n.expression);
  if (ts.isConditionalExpression(n)) return [...drawn(n.whenTrue), ...drawn(n.whenFalse)];
  if (ts.isBinaryExpression(n)) return drawn(n.right);
  return [];
}
/** What an element draws directly inside itself. */
export const inside = (e: El): El[] => (ts.isJsxElement(e) ? e.children.flatMap(drawn) : []);

/** Every element of a source, with where it stands (`roster/Board.tsx:12`). */
export function elements({ file, text }: { file: string; text: string }): { el: El; at: string }[] {
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: { el: El; at: string }[] = [];
  const walk = (n: ts.Node) => {
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n))
      out.push({ el: n, at: `${file}:${src.getLineAndCharacterOfPosition(n.getStart()).line + 1}` });
    ts.forEachChild(n, walk);
  };
  walk(src);
  return out;
}
