/* A Hired Sword is in the change list and the round's balance like any warrior: experience, what he learnt, the injury roll, death, and why
   he left. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { ReconciledChange, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);
const HS = 'hs1';

/** A captain with a hired Ogre Bodyguard, after battle 1. */
function start(): WarbandState {
  let s: WarbandState = {
    ...core.newWarband(data, 'merc'),
    name: 'Silver Caravan',
    campaign: { on: true, round: 1, districts: {}, battles: [{ id: 1, round: 1, outcome: 'Victory' }] },
  };
  s = core.addUnit(ctx(s), 'capt');
  return core.hireHS(ctx(s), 'ogre', HS);
}
/** He goes out of action; `d6` is rolled as the aftermath does it. */
function hurt(s: WarbandState, d6: number): WarbandState {
  let a = core.addCasualty(ctx(s), {
    victim: { hireUid: HS, name: 'Ogre Bodyguard', wb: 'merc' },
    attacker: { name: 'Assassin Adept', wb: 'skaven' },
  });
  a = core.resolveCasualtyRoll(ctx(a), a.campaign!.casualties!.at(-1)!.id, d6 <= 1 ? '1-2' : '3-6');
  return core.injure(ctx(a), HS, { d6 });
}
const xp = (s: WarbandState) => core.applyPendingXp(ctx(core.awardBattleXp(ctx(s), 1)));
const his = (before: WarbandState, after: WarbandState) =>
  core.changesSinceMark(data, { before, after }, 1).filter((c) => c.hireUid === HS);
const one = (cs: ReconciledChange[], kind: string) => {
  const c = cs.filter((x) => x.kind === kind);
  expect(c, kind).toHaveLength(1);
  return c[0]!;
};

describe('a Hired Sword in what changed', () => {
  it('shows his experience and that he was out of action and fought on', () => {
    const a = start();
    const b = xp(hurt(a, 4));
    const cs = his(a, b);
    expect(one(cs, 'experience')).toMatchObject({ payload: { before: 0, after: 1 }, unexplained: false });
    const r = one(cs, 'recovered');
    expect(r).toMatchObject({ unexplained: false, eventRef: expect.stringMatching(/^cas:/) });
    expect(core.describeChange(data, r)).toBe('was put out of action and fought on');
  });

  it('shows his death, not that he left', () => {
    const a = start();
    const cs = his(a, hurt(a, 1));
    const d = one(cs, 'died');
    expect(d).toMatchObject({ name: 'Ogre Bodyguard', unexplained: false });
    expect(core.describeChange(data, d)).toBe('was slain');
    expect(cs.filter((c) => c.kind === 'released')).toEqual([]);
  });

  it('says why a dismissed one left', () => {
    const a = start();
    const c = one(his(a, core.dismissUpkeep(ctx(a), 1, HS)), 'released');
    expect(c.unexplained).toBe(false);
    expect(c.payload.cause).toMatch(/^Dismissed after battle 1, upkeep of \d+ gc not paid$/);
    // sent away from the Trading Post, nothing need be said
    expect(one(his(a, core.dismissHire(ctx(a), HS, 'hs')), 'released').payload.cause).toBeUndefined();
  });

  it('shows what he learnt: an advance he has the experience for is explained, one he has not is marked', () => {
    const a = core.setHsExp(ctx(start()), HS, 1);
    const earned = core.addHsAdvance(ctx(core.setHsExp(ctx(a), HS, 2)), HS, 'WS');
    expect(one(his(a, earned), 'stat')).toMatchObject({ payload: { stat: 'WS' }, unexplained: false });
    const typed = core.addHsAdvance(ctx(a), HS, 'WS');
    expect(one(his(a, typed), 'stat').unexplained).toBe(true);
  });

  it('shows the experience of one hired since the mark', () => {
    const none = core.dismissHire(ctx(start()), HS, 'hs');
    const b = xp(core.hireHS(ctx(none), 'ogre', HS));
    expect(one(his(none, b), 'experience')).toMatchObject({ payload: { before: 0, after: 1 } });
  });

  it('counts his injury roll in the round’s balance', () => {
    const a = start();
    let b = core.addCasualty(ctx(a), {
      victim: { uid: a.models[0]!.uid, name: 'Captain', wb: 'merc' },
      attacker: { name: 'Assassin Adept', wb: 'skaven' },
    });
    b = core.resolveCasualtyRoll(ctx(b), b.campaign!.casualties!.at(-1)!.id, '41-55');
    b = hurt(b, 4);
    expect(core.postBattleSummary(ctx(b), 1).injuries).toMatchObject({ total: 2, dead: 0, recovered: 2 });
    expect(core.postBattleSummary(ctx(hurt(a, 1)), 1).injuries).toMatchObject({ total: 1, dead: 1 });
  });
});
