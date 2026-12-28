/* The change list is read in English: an item is called by its name in the data, not by the key it is stored under. */
import { describe, expect, it } from 'vitest';
import { data } from '../test/data.ts';
import { WORTH_TIP } from '../roster/worth.ts';
import { lineOf, type AnyChange } from './changes.ts';

const change = (kind: string, payload: Record<string, unknown>): AnyChange => ({
  kind,
  uid: 1,
  name: 'Brother Anselm',
  changeKey: `1:1:${kind}`,
  payload,
  eventRef: null,
  unexplained: false,
});
const to = (kind: string, payload: Record<string, unknown>) => lineOf(change(kind, payload), data).to;

describe('the names in the change list', () => {
  it.each([
    ['Dolch (1. gratis)', '+ Dagger'],
    ['Duellpistole', '+ Duelling pistol'],
    ['Heilkräuter', '+ Healing herbs'],
  ])('%s is read as %s', (item, text) => {
    expect(to('gear_added', { item, before: 0, after: 1 })).toBe(text);
    expect(to('rare_added', { item, itemEn: item })).toBe(text);
  });

  it('says what Worth counts', () => {
    expect(lineOf(change('worth', { before: 469, after: 414 }), data)).toMatchObject({
      what: 'Worth',
      tip: WORTH_TIP,
    });
    expect(WORTH_TIP).toBe('What the warriors and their gear cost. Gold and experience are not in it.');
  });
});
