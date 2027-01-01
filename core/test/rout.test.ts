/* Who counts otherwise than as one for a Rout test (docs/rules-audit.md, L): by name in the data, and nobody whose rules text says so is left
   out; the animals and pairs that are more models than entries on the roster. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: core.WarbandState) => core.ctxOf(data, s);

describe('the warriors who count otherwise for the Rout test', () => {
  const units = Object.entries(data.WARBANDS).flatMap(([wb, w]) => w.units.map((u) => ({ id: `${wb}/${u.id}`, u })));

  it('are these', () => {
    expect(Object.fromEntries(units.filter((x) => x.u.rout).map((x) => [x.id, x.u.rout]))).toEqual({
      'orcmob/goblin': 'half',
      'orcmob/squig': 'half',
      'sonsofhashut/hobgob': 'half',
      'pirates/swabbie': 'ignored',
      'battlemonks/peasant': 'ignored',
      'maneaters/sabretusk': 'ignored',
      'nightgoblins/snotmob': 'mob',
      'ogrehunters/ogrehunter': 'leads',
    });
    const hires = Object.entries({ ...data.HIREDSWORDS, ...data.DRAMATIS });
    expect(hires.filter(([, h]) => h.rout).map(([k, h]) => [k, h.rout])).toEqual([['ninja', 'never']]);
  });

  it('are all whose rules text speaks of counting for it', () => {
    const says =
      /(half a? ?model|not count|not counted|single model|at Rout level)[^.]*rout|rout[^.]*(half a? ?model|regardless)/i;
    const texts = [
      ...units.map((x) => ({ id: x.id, sp: x.u.sp, rout: x.u.rout })),
      ...Object.entries({ ...data.HIREDSWORDS, ...data.DRAMATIS }).map(([id, h]) => ({ id, sp: h.sp, rout: h.rout })),
    ].filter((x) => says.test((x.sp ?? '').replace(/<[^>]+>/g, '')));
    expect(texts.length).toBeGreaterThan(7);
    expect(texts.filter((x) => !x.rout).map((x) => x.id)).toEqual([]);
  });

  it('a Trade Wagon is equipment, no warrior', () => {
    let s = core.newWarband(data, 'caravans');
    if (!s.models.some((m) => m.uid_def === 'wagon')) s = core.addUnit(ctx(s), 'wagon');
    const wagon = s.models.find((m) => m.uid_def === 'wagon')!;
    expect(core.routRuleOf(ctx(s), wagon)).toBe('never');
  });
});

describe('more models than entries on the roster', () => {
  it('a Wardog fights next to the Hero who bought it, each one', () => {
    let s = core.addUnit(ctx(core.newWarband(data, 'merc')), 'capt');
    const capt = s.models[0]!;
    expect(core.attackAnimalsOf(ctx(s))).toEqual([]);
    s = core.addRare(ctx(s), capt.uid, 'Wardog');
    s = { ...s, models: s.models.map((m) => ({ ...m, name: 'Otto', rare: { Wardog: { ...m.rare!.Wardog!, q: 2 } } })) };
    expect(core.attackAnimalsOf(ctx(s))).toEqual([
      { owner: capt.uid, name: 'Otto’s Wardog' },
      { owner: capt.uid, name: 'Otto’s Wardog 2' },
    ]);
  });

  it('every item that buys one is for sale', () => {
    const sold = new Set([
      ...data.CATALOG.map((x) => x.de),
      ...Object.values(data.LISTS).flatMap((l) => Object.values(l).flatMap((c) => c.map((x) => x[0]))),
    ]);
    const items = data.BESTIARY.flatMap((b) => b.boughtAs ?? []);
    expect(items.length).toBe(3);
    for (const i of items) expect(sold).toContain(i);
  });

  it('Ulli & Marquand are two, and one hire', () => {
    const s = core.hireDP(ctx(core.newWarband(data, 'merc')), 'ulli_marquand');
    expect(core.hiredFightersOf(ctx(s))).toEqual([
      { name: 'Ulli', hire: 'Ulli & Marquand' },
      { name: 'Marquand', hire: 'Ulli & Marquand' },
    ]);
    const n = core.hireHS(ctx(core.newWarband(data, 'merc')), 'ninja');
    expect(core.hiredFightersOf(ctx(n))).toEqual([{ name: 'Ninja', hire: 'Ninja', rout: 'never' }]);
  });
});
