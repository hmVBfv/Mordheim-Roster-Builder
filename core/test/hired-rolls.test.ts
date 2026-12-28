/* S3c: a few Hired Swords have their own D6 after a battle (mordheimer.net, their entries): the Human Scout, the Chaos Fury and the Ungor
   Trapper are lost on 1–3 (the Trapper on 1–2 once he has Fearless), the Goblin Lantern Bearer only on 1. The Ninja gains no experience. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);
const withHire = (key: string, skills: string[] = []): WarbandState =>
  ({ ...core.newWarband(data, 'merc'), hired: [{ uid: 'hs1', key, exp: 0, skills }] }) as WarbandState;
/** Which of the six results take him out of the warband. */
const lostOn = (s: WarbandState) =>
  [1, 2, 3, 4, 5, 6].filter((d6) => !core.injure(ctx(s), 'hs1', { d6 }).hired?.length);

describe('the D6 of a Hired Sword out of action', () => {
  it.each([
    ['halfling', [1, 2]],
    ['humanscout', [1, 2, 3]],
    ['chaosfury', [1, 2, 3]],
    ['ungortrapper', [1, 2, 3]],
    ['goblinlanternbearer', [1]],
  ])('%s is lost on %j', (key, dice) => {
    expect(lostOn(withHire(key))).toEqual(dice);
    expect(core.hireLostOn(ctx(withHire(key)), 'hs1')).toBe(dice.length);
  });

  it('an Ungor Trapper with Fearless is lost on 1–2 like anyone else', () => {
    expect(lostOn(withHire('ungortrapper', ['Fearless']))).toEqual([1, 2]);
  });
});

describe('experience', () => {
  it('the Ninja’s entry says he gains none', () => {
    expect(data.HIREDSWORDS.ninja!.noXP).toBe(true);
    expect(core.hireEarnsXp(ctx(withHire('ninja')), withHire('ninja').hired![0]!)).toBe(false);
  });
});
