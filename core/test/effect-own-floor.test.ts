/* A player's own effect cannot push a value of the effective profile below 0. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: core.WarbandState) => core.ctxOf(data, s);

/** A captain (uid 1) and three warriors in one group (uid 2). */
function warband(): core.WarbandState {
  let s = core.newWarband(data, 'merc');
  s = core.addUnit(ctx(s), 'capt');
  s = core.addUnit(ctx(s), 'warr');
  return core.setQty(ctx(s), s.models[1]!.uid, 3);
}
const ME = warband().models[0]!.uid;
const GROUP = warband().models[1]!.uid;
const model = (s: core.WarbandState, uid: number) => s.models.find((m) => m.uid === uid)!;

describe("a player's own effect", () => {
  const own = (mod: core.Mods) => ({ key: 'custom', name: 'Weak', mod });
  const T = (s: core.WarbandState, uid: number) => core.effProfile(ctx(s), model(s, uid))!.T as number;

  it('cannot lower a value of the profile below 0', () => {
    let s = warband();
    const me: core.EffectTarget = { kind: 'model', uid: ME };
    const t = T(s, ME);
    expect(core.addEffectProblem(ctx(s), me, own({ T: -t }))).toBeNull();
    expect(core.addEffectProblem(ctx(s), me, own({ T: -t - 1 }))).toBe('T cannot go below 0.');
    expect(core.addEffect(ctx(s), me, own({ T: -t - 1 }))).toBe(s);
    // what is on him counts
    s = core.addEffect(ctx(s), me, own({ T: -1 }));
    expect(core.addEffectProblem(ctx(s), me, own({ T: -t }))).toBe('T cannot go below 0.');
  });

  it('counts the weakest man of a group, and his own effects', () => {
    let s = warband();
    const t = T(s, GROUP);
    s = core.addEffect(ctx(s), { kind: 'model', uid: GROUP, man: 1 }, own({ T: -1 }));
    const all: core.EffectTarget = { kind: 'model', uid: GROUP };
    const first: core.EffectTarget = { kind: 'model', uid: GROUP, man: 0 };
    expect(core.addEffectProblem(ctx(s), all, own({ T: -t }))).toBe('T cannot go below 0.');
    expect(core.addEffectProblem(ctx(s), first, own({ T: -t }))).toBeNull();
  });

  it('holds for a Hired Sword too', () => {
    let s = warband();
    s = core.hireHS(ctx(s), Object.keys(data.HIREDSWORDS)[0]!, 'h1');
    expect(core.addEffectProblem(ctx(s), { kind: 'hire', uid: 'h1' }, own({ Ld: -9, T: -9 }))).toMatch(
      /cannot go below 0\.$/,
    );
  });
});
