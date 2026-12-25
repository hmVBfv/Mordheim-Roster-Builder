/* One look for the same thing everywhere (review of 25.12.2026, findings G1, G2 and G4): six sizes of type, one way to show a choice that
   is on, one arrow. jsdom lays nothing out, so this reads the sources; e2e/look.spec.ts measures the screens. */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { flat } from '../test/jsx.ts';

const all = (readdirSync('src', { recursive: true }) as string[])
  .filter((f) => !f.includes('.test.'))
  .map((f) => f.replaceAll('\\', '/'));
const read = (f: string) => readFileSync(`src/${f}`, 'utf8');
const sheets = all.filter((f) => f.endsWith('.css')).map((f) => ({ f, css: read(f).replace(/\/\*[\s\S]*?\*\//g, '') }));
const screens = all.filter((f) => f.endsWith('.tsx')).map((f) => ({ f, tsx: flat(read(f)) }));
const tokens = read('theme/tokens.css');

/** Every rule of the style sheets: its selector and what it says. */
const rules = sheets.flatMap(({ f, css }) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ f, sel: m[1]!.trim(), body: m[2]! })),
);

describe('sizes of type', () => {
  it('there are six', () => {
    expect([...tokens.matchAll(/--type-(\w+): ([\d.]+)rem;/g)].map((m) => [m[1], Number(m[2]) * 16])).toEqual([
      ['xs', 12],
      ['s', 14],
      ['m', 16],
      ['l', 18],
      ['xl', 20],
      ['2xl', 25],
    ]);
  });

  it('no text has one of its own', () => {
    expect(rules.length).toBeGreaterThan(1000);
    const own = rules.flatMap(({ f, sel, body }) =>
      [...body.matchAll(/font(?:-size)?:\s*([^;]+)/g)]
        .map((m) => m[1]!.trim())
        .filter((v) => !/^(inherit|var\(--type-(xs|s|m|l|xl|2xl)\))$/.test(v))
        .map((v) => `${f}: ${sel} ${v}`),
    );
    expect(own).toEqual([]);
    expect(screens.filter(({ tsx }) => /fontSize/.test(tsx)).map((s) => s.f)).toEqual([]);
  });
});

describe('a choice that is on', () => {
  const on = rules.filter(
    ({ sel }) =>
      /\[aria-pressed='true'\]|\[aria-selected='true'\]|\.pickOn$|^\.on$/.test(sel) && !/roster\/House/.test(sel),
  );

  it('is never filled with the colour of the main button', () => {
    expect(on.length).toBeGreaterThan(8);
    expect(on.filter(({ body }) => /background: var\(--accent[,)]/.test(body)).map((r) => `${r.f}: ${r.sel}`)).toEqual(
      [],
    );
  });

  it('the main button is not lent to it', () => {
    expect(
      screens
        .filter(({ tsx }) => /className=\{[^}\n]*\? ui\.button : ui\.buttonQuiet\}[^>\n]*aria-pressed/.test(tsx))
        .map((s) => s.f),
    ).toEqual([]);
  });

  it('every theme gives it a shape', () => {
    expect([...tokens.matchAll(/--chosen: ([^;]+);/g)].filter((m) => m[1]!.includes('var(--accent)'))).toHaveLength(3);
  });
});

describe('the arrow', () => {
  it('is the one of the icons, also where a style sheet draws it', () => {
    const d = /ArrowIcon[\s\S]*?<path d="([^"]+)"/.exec(read('ui/icons.tsx'))![1]!;
    expect(/--arrow: url\("([^"]+)"\)/.exec(tokens)![1]).toContain(`d='${d}'`);
    // two borders of a turned box: the arrow of before
    expect(
      rules.filter(({ body }) => /border-right: 2px solid currentColor/.test(body)).map((r) => `${r.f}: ${r.sel}`),
    ).toEqual([]);
  });

  it('no screen writes it as a letter', () => {
    // "Ostermark › Mordheim" and "5 → 6" are words, an arrow that stands alone or ends a label is not
    expect(screens.filter(({ tsx }) => />\s*[›‹]\s*<|[\w}] [→›]\s?['"`<]/.test(tsx)).map((s) => s.f)).toEqual([]);
  });
});
