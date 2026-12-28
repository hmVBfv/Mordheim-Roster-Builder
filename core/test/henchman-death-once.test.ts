/* A henchman written off on his card (killHenchMember) is gone from the group and stands among the Fallen. Taking the battle's deaths off the
   roster afterwards must not take a second man for the same death. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { Casualty, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);

/** A Captain and three Warriors in a campaign, after its first battle. */
function band() {
  let s = core.newWarband(data, 'merc');
  for (const id of ['capt', 'warr']) s = core.addUnit(ctx(s), id);
  const warr = s.models[1]!.uid;
  s = core.setQty(ctx(s), warr, 3);
  s = structuredClone(s);
  s.campaign = { ...s.campaign, on: true, round: 1, districts: {} };
  return { s, warr };
}
const men = (s: WarbandState, uid: number) => s.models.find((m) => m.uid === uid)?.qty;
const record = (s: WarbandState) => (s.campaign!.casualties as Casualty[]).at(-1)!;

describe('a henchman killed on his card', () => {
  it('is taken off the roster once, not again with the results of the battle', () => {
    const { s, warr } = band();
    const dead = core.killHenchMember(ctx(s), warr, 1);
    expect(men(dead, warr)).toBe(2);
    expect(core.outstandingCasualties(ctx(dead), 1)).toEqual([]);
    const after = core.applyBattleResults(ctx(dead));
    expect(men(after, warr)).toBe(2);
    expect(after.fallen).toHaveLength(1);
  });

  it('the same when he was noted out of action first and the death closes that record', () => {
    const { s, warr } = band();
    const who = core.memberName(ctx(s), s.models[1]!, 1);
    const named = core.addCasualty(ctx(s), { victim: { uid: warr, name: who }, attacker: { name: 'Gorbag' } });
    const dead = core.killHenchMember(ctx(named), warr, 1);
    expect(dead.campaign!.casualties).toHaveLength(1);
    expect(record(dead)).toMatchObject({ result: 'dead', applied: true });
    const after = core.applyBattleResults(ctx(dead));
    expect(men(after, warr)).toBe(2);
    expect(after.fallen).toHaveLength(1);
  });

  it('a save written before the fix, its record linked to the Fallen but not marked, loses no second man either', () => {
    const { s, warr } = band();
    const old = structuredClone(core.killHenchMember(ctx(s), warr, 1));
    delete record(old).applied;
    const after = core.applyBattleResults(ctx(old));
    expect(men(after, warr)).toBe(2);
    expect(after.fallen).toHaveLength(1);
    expect(record(after)).toMatchObject({ applied: true, fallenId: 0 });
  });

  it('a death only noted is still carried out, and a second death of the group is its own', () => {
    const { s, warr } = band();
    const dead = core.killHenchMember(ctx(s), warr, 0);
    const noted = core.addCasualty(ctx(dead), { victim: { uid: warr, name: '' }, result: 'dead' });
    const after = core.applyBattleResults(ctx(noted));
    expect(men(after, warr)).toBe(1);
    expect(after.fallen).toHaveLength(2);
  });

  it('taking the death back puts the man and his open record back', () => {
    const { s, warr } = band();
    const who = core.memberName(ctx(s), s.models[1]!, 1);
    const down = core.addCasualty(ctx(s), { victim: { uid: warr, name: who } });
    const back = core.undoFallen(ctx(core.killHenchMember(ctx(down), warr, 1)));
    expect(men(back, warr)).toBe(3);
    expect(record(back)).toMatchObject({ result: 'pending', applied: false });
  });
});
