/* C7: a suggested name fits the warrior's people, and the same number always gives the same name. */
import { describe, expect, it, vi } from 'vitest';
import * as core from '../src/index.ts';
import type { NameFamily, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);
const families = Object.keys(core.NAME_LISTS) as NameFamily[];
const seeds = Array.from({ length: 600 }, (_, i) => i);

/* a race whose people use the list */
const raceFor: Record<NameFamily, string> = {
  human: 'human',
  dwarf: 'dwarf',
  skaven: 'skaven',
  elf: 'elf',
  greenskin: 'orc',
};
const fits = (name: string, family: NameFamily) => {
  const { first, bynames } = core.NAME_LISTS[family];
  const bare = first.includes(name);
  return bare || first.some((f) => bynames.some((b) => name === `${f} ${b}`));
};

describe('suggestName', () => {
  it('gives the same name for the same seed, without rolling for itself', () => {
    const once = seeds.map((n) => core.suggestName('human', n));
    const random = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('core must not roll');
    });
    expect(seeds.map((n) => core.suggestName('human', n))).toEqual(once);
    random.mockRestore();
  });

  it.each(families)('%s: every first name and byname comes up, one time in three with a byname', (family) => {
    const names = seeds.map((n) => core.suggestName(raceFor[family], n));
    for (const name of names) expect(fits(name, family), name).toBe(true);
    const { first, bynames } = core.NAME_LISTS[family];
    for (const f of first) expect(names.some((n) => n === f || n.startsWith(`${f} `))).toBe(true);
    for (const b of bynames) expect(names.some((n) => n.endsWith(` ${b}`))).toBe(true);
    const withByname = names.filter((n) => !first.includes(n)).length;
    expect(withByname / names.length).toBeGreaterThan(0.27);
    expect(withByname / names.length).toBeLessThan(0.4);
  });

  it('takes a seed as large as the app draws', () => {
    expect(fits(core.suggestName('dwarf', 2 ** 32 - 1), 'dwarf')).toBe(true);
  });

  it('maps druchii to the elves, the greenskins together and anything else to the humans', () => {
    expect(core.nameFamily('druchii')).toBe('elf');
    for (const race of ['orc', 'blackorc', 'goblin', 'forestgoblin', 'snotling', 'gnoblar'])
      expect(core.nameFamily(race)).toBe('greenskin');
    for (const race of ['vampire', 'halfling', 'saurus', '', 'toString']) expect(core.nameFamily(race)).toBe('human');
    expect(core.suggestName('nonsense', 7)).toBe(core.suggestName('human', 7));
  });
});

describe('whose names a warrior takes', () => {
  const band = (wb: string, ...units: string[]) => {
    let s = core.newWarband(data, wb);
    for (const id of units) s = core.addUnit(ctx(s), id);
    return s;
  };
  const raceOf = (s: WarbandState, id: string) =>
    core.modelNameRace(ctx(s), s.models.find((m) => m.uid_def === id)!.uid);

  it("takes the unit's own race, else the warband's", () => {
    const orcs = band('orcmob', 'boss', 'goblin');
    expect(raceOf(orcs, 'boss')).toBe('orc');
    expect(raceOf(orcs, 'goblin')).toBe('goblin');
    // a beast has no race of its own for the maximums
    expect(raceOf(band('undead', 'vamp', 'wolf'), 'wolf')).toBe('human');
  });

  it('a Hired Sword goes by his own people', () => {
    let s = band('merc', 'capt');
    s = core.hireHS(ctx(s), 'trollslayer');
    expect(core.hireNameRace(ctx(s), s.hired![0]!.uid)).toBe('dwarf');
  });
});
