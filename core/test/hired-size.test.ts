/* S3b (Rob, 28.12.2026): Hired Swords "don't affect your income from selling wyrdstone" (mordheimer.net, Hired Swords), so they are not part
   of the size the price is read from. A Priest of Morr "is a new Hero" who "replaces one of that warband's heroes" and a Wolf Priest replaces
   a Champion, so both stay counted. Dramatis Personae stay counted: their page says nothing about it. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);

/** A Captain and two Warriors. */
function band(): WarbandState {
  let s = { ...core.newWarband(data, 'merc'), campaign: { on: true, round: 1, districts: {} } } as WarbandState;
  for (const u of data.WARBANDS.merc!.units.filter((x) => x.req)) s = core.addUnit(ctx(s), u.id);
  const hench = data.WARBANDS.merc!.units.find((u) => u.t === 'hen')!;
  s = core.addUnit(ctx(s), hench.id);
  // three models: the last size of the first price band, so one more counted would lower the price
  return { ...s, models: s.models.map((m) => (m.uid_def === hench.id ? { ...m, qty: 2 } : m)) };
}
const sell = (s: WarbandState) => ({ ...s, stash: { wyrd: 1, gold: null, items: [] } });

describe('hired warriors and the size for selling wyrdstone', () => {
  it('does not count a Hired Sword, so the price does not fall for hiring one', () => {
    const s = band();
    const t = core.hireHS(ctx(s), 'halfling', 'hs1');
    expect(t.hired).toHaveLength(1);
    expect(core.warbandSize(ctx(t))).toBe(core.warbandSize(ctx(s)));
    expect(core.sellingSize(ctx(t), { kind: 'wyrd' })).toMatchObject({ base: 3, models: 3, band: 0 });
    expect(core.wyrdPrice(ctx(t), 1)).toBe(45);
    const sold = core.sellWyrdstone(ctx(sell(t)), 1, 1);
    expect((sold.campaign as { postbattle: Record<string, { wyrd: unknown }> }).postbattle['1']!.wyrd).toMatchObject({
      size: 3,
      gc: 45,
    });
  });

  it('counts a hired Priest of Morr and Wolf Priest, who stand in a Hero’s place', () => {
    const s = band();
    for (const key of ['priestofmorr', 'wolfpriest']) {
      const t = { ...s, hired: [{ uid: 'hs1', key }] } as WarbandState;
      expect(core.warbandSize(ctx(t)), key).toBe(core.warbandSize(ctx(s)) + 1);
    }
  });

  it('still counts a Dramatis Persona', () => {
    const s = band();
    const t = { ...s, dp: [{ uid: 'dp1', key: 'johann' }] } as WarbandState;
    expect(core.warbandSize(ctx(t))).toBe(core.warbandSize(ctx(s)) + 1);
  });
});
