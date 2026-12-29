/* A man of a henchman group without a name of his own is called by his unit and a number. The number is his: it stays when a comrade dies, is
   sent away or is promoted (bug #293). */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: core.WarbandState) => core.ctxOf(data, s);

/** A group of `qty` men of this unit, put on the roster without the warband's limits getting in the way. */
function group(qty: number, wb = 'merc', unit = 'warr', more: Partial<core.Model> = {}): core.WarbandState {
  return { ...core.newWarband(data, wb), uidSeq: 1, models: [{ uid: 1, uid_def: unit, qty, ...more }] };
}
const g = (s: core.WarbandState) => s.models.find((m) => m.uid === 1)!;
const names = (s: core.WarbandState) => core.memberNames(ctx(s), g(s));
/** The numbers the men's labels end in. */
const numbers = (s: core.WarbandState) =>
  names(s)
    .map((n) => n.match(/ (\d+)$/)?.[1] ?? '')
    .join(',');
const kill = (s: core.WarbandState, i: number) => core.killHenchMember(ctx(s), 1, i);
const more = (s: core.WarbandState, n: number) => core.setQty(ctx(s), 1, g(s).qty! + n);

describe('the number of an unnamed man', () => {
  it('stays with him when a comrade dies, in every henchman unit of every warband', () => {
    let seen = 0;
    for (const [wb, w] of Object.entries(data.WARBANDS))
      for (const u of w.units) {
        if (u.t !== 'hen') continue;
        seen++;
        expect(numbers(kill(group(3, wb, u.id), 1)), `${wb}/${u.id}`).toBe('1,3');
      }
    expect(seen).toBeGreaterThan(150);
  });

  it('stays when a comrade is sent away or becomes a Hero', () => {
    expect(numbers(core.dismissMember(ctx(group(3)), 1, 0))).toBe('2,3');
    expect(numbers(core.promoteHench(ctx(group(3)), 1, 1))).toBe('1,3');
  });

  it('is left behind by the last man when he becomes a Hero', () => {
    const alone = kill(kill(group(3), 0), 0);
    expect(g(core.promoteHench(ctx(alone), 1)).nums).toBeUndefined();
  });

  it('is not given to the next recruit while its bearer is remembered among the fallen', () => {
    expect(numbers(more(kill(group(3), 1), 1))).toBe('1,3,4');
    expect(numbers(more(kill(group(3), 2), 1))).toBe('1,2,4');
  });

  it('goes to the next recruit again when the recruit is taken back off the end', () => {
    const s = kill(group(3), 0);
    expect(numbers(core.setQty(ctx(more(s, 1)), 1, 2))).toBe('2,3');
    expect(g(core.setQty(ctx(more(group(3), 1)), 1, 3)).nums).toBeUndefined();
  });

  it('stays with the last man, also when others join him again', () => {
    const alone = kill(kill(group(3), 0), 0);
    expect(names(alone)).toEqual(['Warrior 3']);
    expect(numbers(more(alone, 2))).toBe('3,4,5');
  });

  it('comes back with a man whose death is taken back', () => {
    for (const i of [0, 1, 2]) {
      const back = core.undoFallen(ctx(kill(group(3), i)));
      expect(numbers(back), `man ${i}`).toBe('1,2,3');
      expect(g(back).nums, `man ${i}`).toBeUndefined();
    }
  });

  it('leaves a named comrade in his place when an unnamed man comes back', () => {
    const s = group(3, 'merc', 'warr', { names: ['', '', 'Otto'] });
    expect(names(core.undoFallen(ctx(kill(s, 0))))).toEqual(['Warrior 1', 'Warrior 2', 'Otto']);
  });

  it('is what the protocol of a battle and a sacrifice call him', () => {
    const s = kill(group(3), 1);
    const alive = core.sideModels(ctx(s), null, 'me').filter((m) => !m.dead);
    expect(alive.map((m) => m.label)).toEqual(['Warrior 1', 'Warrior 3']);
    expect(core.sacrificeCandidates(ctx(s), ['warr']).map((m) => m.label)).toEqual(['Warrior 1', 'Warrior 3']);
  });

  it('survives a save', () => {
    const s = kill(group(3), 1);
    const again = core.readSaveText(data, core.buildText(ctx(s)));
    expect(again.ok && again.notes).toEqual([]);
    expect(again.ok && core.memberNames(ctx(again.state), again.state.models[0]!)).toEqual(['Warrior 1', 'Warrior 3']);
  });
});
