/* After the leader's death the Hero with the best Leadership takes over, then the one with the most experience; a tie is decided by a D6
   (mordheimer.net, Campaigns: Death of a leader). And the Tainted One's hint names the Blessing of Nurgle. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { Model, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);

/** Mercenaries whose Captain has died, with the two Champions left as the best candidates. */
function orphaned(exp: [number, number] = [8, 8]): WarbandState {
  let s = core.newWarband(data, 'merc');
  for (const id of ['capt', 'champ', 'champ']) s = core.addUnit(ctx(s), id);
  const [captain, a, b] = s.models as [Model, Model, Model];
  return {
    ...s,
    models: [
      { ...a, name: 'Ritch', exp: exp[0] },
      { ...b, name: 'Snik', exp: exp[1] },
    ],
    fallen: [{ uid_def: captain.uid_def, m: captain }],
  } as WarbandState;
}
const slain = (s: WarbandState) => core.warbandWarnings(ctx(s)).filter((w) => w.startsWith('Leader slain'));

describe('a tie for the succession', () => {
  it('is named, so the D6 is rolled, and ends once the leader is chosen', () => {
    const s = orphaned();
    const [a, b] = s.models.map((m) => m.uid) as [number, number];
    expect(core.leaderTie(ctx(s))).toEqual([a, b]);
    expect(slain(s)).toEqual([
      'Leader slain: Ritch and Snik are equal in Leadership and experience – roll a D6 and choose who takes command (“Make leader”).',
    ]);
    const chosen = core.setLeader(ctx(s), b);
    expect(core.leaderUid(ctx(chosen))).toBe(b);
    expect(core.leaderTie(ctx(chosen))).toEqual([]);
    expect(slain(chosen)).toEqual([]);
  });

  it('is none where experience decides', () => {
    const s = orphaned([9, 8]);
    expect(core.leaderTie(ctx(s))).toEqual([]);
    expect(core.leaderUid(ctx(s))).toBe(s.models[0]!.uid);
    expect(slain(s)).toEqual([]);
  });

  it('is none while the leader lives', () => {
    let s = core.newWarband(data, 'merc');
    for (const id of ['capt', 'champ', 'champ']) s = core.addUnit(ctx(s), id);
    expect(core.leaderTie(ctx(s))).toEqual([]);
    expect(slain(s)).toEqual([]);
  });
});

describe('the hint of a warrior who must start with a mutation', () => {
  const hints = (wb: string, unit: string) => {
    const s = core.addUnit(ctx(core.newWarband(data, wb)), unit);
    return core.warbandWarnings(ctx(s)).filter((w) => /mutation|Blessing/.test(w));
  };
  it('names the Blessing of Nurgle for a Tainted One', () => {
    expect(hints('carnival', 'tainted')).toEqual(['Tainted One: needs at least 1 Blessing of Nurgle.']);
  });
  it('stays with the mutation for a Mutant', () => {
    expect(hints('possessed', 'mut')).toEqual(['Mutant: Mutant needs at least 1 mutation.']);
  });
});
