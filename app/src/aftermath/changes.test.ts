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

  it.each<[string, Record<string, unknown>, string | null, string, string | null]>([
    ['misses', { before: 0, after: 1 }, null, 'the next game', 'Misses'],
    ['misses', { before: 0, after: 2 }, null, 'the next 2 games', 'Misses'],
    ['misses', { before: 2, after: 1 }, '2', '1', 'Games to miss'],
    ['captive', { fate: 'held', by: 'Clan Skrittle' }, null, 'held by Clan Skrittle', 'Captured'],
    ['captive', { fate: 'ransomed', gold: 30 }, null, 'ransomed for 30 gc', 'Captured'],
    ['captive', { fate: 'exchanged', heldBy: 'Clan Skrittle' }, 'held by Clan Skrittle', 'exchanged', 'Captive'],
    ['leader', { before: 'Lotte', after: 'Finn' }, 'Lotte', 'Finn', 'Leader'],
    ['stash_added', { itemEn: 'Buckler', before: 0, after: 2 }, null, '+ Buckler ×2', 'Stash'],
    ['stash_removed', { itemEn: 'Buckler', before: 2, after: 1 }, null, '− Buckler', 'Stash'],
    ['perk', { perk: 'Returning a favour', state: 'won' }, null, 'Returning a favour', 'Advantage'],
    ['effect', { effect: "Nurgle's Rot", before: 'T −1', after: 'T −2' }, 'T −1', 'T −2', "Nurgle's Rot"],
    ['effect', { effect: "Nurgle's Rot", added: true }, null, "Nurgle's Rot", 'Lasting effect'],
  ])('%s: %o', (kind, payload, from, text, what) => {
    expect(lineOf(change(kind, payload), data)).toMatchObject({ what, from, to: text });
  });

  it('says what Worth counts', () => {
    expect(lineOf(change('worth', { before: 469, after: 414 }), data)).toMatchObject({
      what: 'Worth',
      tip: WORTH_TIP,
    });
    expect(WORTH_TIP).toBe('What the warriors and their gear cost. Gold and experience are not in it.');
  });
});
