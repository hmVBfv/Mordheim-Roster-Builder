/* The save schemas are built with zod/mini: every start of the app loads core, and the classic zod weighs three times as much there (docs/ui.md,
   the first load). Mini has no wording of its own – these are the words a departure is told in, by the app's notes and by the server's
   refusals, as they were with the classic one. */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { schemaNotes, warbandSaveSchema } from '../src/format/schema.ts';

const save = (over: Record<string, unknown>) => ({ wb: 'skaven', models: [{ uid: 1, uid_def: 'adept' }], ...over });
const model = (over: Record<string, unknown>) => save({ models: [{ uid: 1, uid_def: 'adept', ...over }] });
const hire = (over: Record<string, unknown>) => save({ hired: [{ key: 'warlock', uid: 'hs1', ...over }] });
const notes = (v: unknown) => schemaNotes(warbandSaveSchema, v);

describe('the save schemas (zod/mini)', () => {
  it('core never imports the classic zod, which would put it back into the first load', () => {
    const root = new URL('../src/', import.meta.url);
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
    const imports = files.flatMap((f) =>
      [...readFileSync(new URL(f, root), 'utf8').matchAll(/from '(zod[^']*)'/g)].map((m) => `${f}: ${m[1]}`),
    );
    expect(imports.sort()).toEqual(['format/schema.ts: zod/mini', 'narrative/packJson.ts: zod/mini']);
  });

  it('a save as the app writes it has no notes, unknown keys included', () => {
    expect(
      notes(save({ name: 'Eshin', subtype: null, later: { any: 1 }, stash: { wyrd: '3', gold: null, items: [] } })),
    ).toEqual([]);
  });

  it.each([
    ['a wrong type', save({ name: 7 }), ['name: Invalid input: expected string, received number']],
    ['a missing key', { models: [] }, ['wb: Invalid input: expected string, received undefined']],
    ['no object at all', null, ['(top): Invalid input: expected object, received null']],
    ['a number that is neither number nor text', model({ exp: true }), ['models.0.exp: Invalid input']],
    [
      'a value outside its list',
      save({ ledger: [{ id: 1, kind: 'gift', amount: 1, text: '' }] }),
      ['ledger.0.kind: Invalid option: expected one of "open"|"roster"|"buy"|"sell"|"search"|"adjust"'],
    ],
    ['too many of one thing', model({ qty: 1e9 }), ['models.0.qty: at most 1000']],
    ['too many of one thing as text', model({ eq: { sword: '1001' } }), ['models.0.eq.sword: at most 1000']],
    [
      'a text too long',
      model({ profile: { faction_id: 'x'.repeat(65) } }),
      ['models.0.profile.faction_id: Too big: expected string to have <=64 characters'],
    ],
    ['a key that is no plain key', hire({ uid: 'a"b' }), ['hired.0.uid: letters, digits, _ and - only']],
    ['house rules too large', save({ house: { notes: 'x'.repeat(17_000) } }), ['house: at most 16 KB']],
  ])('tells %s', (_what, value, expected) => {
    expect(notes(value)).toEqual(expected);
  });

  it('tells at most twenty departures', () => {
    expect(notes(save({ models: Array.from({ length: 30 }, () => ({})) }))).toHaveLength(20);
  });
});
