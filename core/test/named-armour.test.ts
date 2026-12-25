/* A piece of armour that a unit's or a hireling's special rules only name – to forbid it, to sell it, in a table – is not
   worn: the card showed a Taal priest, who may not wear heavy armour, a 5+ save, and the Cathayan Merchant the Gromril
   armour among his wares. Only a save a rule states outright counts there; what a unit starts with counts from its gear. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { HireRecord, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);

function fresh(wb: string, unit: string) {
  const s = core.addUnit(ctx(core.newWarband(data, wb)), unit);
  return { s, m: s.models[0]! };
}
const save = (wb: string, unit: string) => {
  const { s, m } = fresh(wb, unit);
  return core.svOfModel(ctx(s), m);
};
const hireSave = (kind: 'HIREDSWORDS' | 'DRAMATIS', key: string) =>
  core.svOfEntry(ctx(core.newWarband(data, 'merc')), data[kind][key]!, { key, uid: 'h1' } as HireRecord);

describe('armour that a rule only names', () => {
  it.each([
    ['ostlander', 'taal'],
    ['hornedhunters', 'taalpriest'],
    ['blackdwarfs', 'sorcerer'],
    ['ogrehunters', 'ogrehunter'],
  ])('gives no save: %s %s', (wb, unit) => {
    expect(save(wb, unit)).toBeNull();
  });

  it('is not the Cathayan Merchant’s, whose wares name it, nor the Weaponsmith’s table', () => {
    expect(hireSave('HIREDSWORDS', 'cathayanmerchant')).toBeNull();
    expect(hireSave('HIREDSWORDS', 'weaponsmith')).toBe(6); // the light armour he wears
  });

  it('leaves the saves that are stated outright, and worn armour', () => {
    expect(save('lizardmen', 'saurustotem')).toBe(5);
    expect(save('blackorcs', 'bboss')).toBe(6);
    expect(hireSave('HIREDSWORDS', 'imperialtactician')).toBe(4);
    expect(hireSave('HIREDSWORDS', 'ogre')).toBe(6);
    expect(hireSave('HIREDSWORDS', 'freelancer')).toBe(4); // on foot: what holds always (conditional-saves.test.ts)
  });

  it('is read from the starting gear instead, and goes when that is sold', () => {
    const { s, m } = fresh('reavers', 'slayer');
    expect(core.svOfModel(ctx(s), m)).toBe(5);
    expect(core.svOfModel(ctx(s), { ...m, gearSold: ['Heavy Armour'] })).toBeNull();
  });
});
