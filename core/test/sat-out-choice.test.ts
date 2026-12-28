/* Does a Hero who sat a battle out still explore and search for rare items? The wording leaves it open ("survives without going
   out of action"; "warriors taken out of action during the last battle may not look for rare items"), so each campaign chooses
   (Rob, 28.12.2026). As the app plays it by default: no exploration die, but he may search. A Deep Wound is the exception: "He may
   do nothing at all while recovering." */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);
const T = '2026-12-28';

/** A Captain and a Champion in a campaign, before its first battle. */
function band() {
  let s = core.newWarband(data, 'merc');
  for (const id of ['capt', 'champ']) s = core.addUnit(ctx(s), id);
  const [capt, champ] = s.models.map((m) => m.uid) as [number, number];
  return { s: core.setCampaignOn(ctx(s), true), capt, champ };
}
const model = (s: WarbandState, uid: number) => s.models.find((m) => m.uid === uid)!;
function fight(s: WarbandState, round: number): WarbandState {
  while ((s.campaign!.round ?? 0) < round) s = core.advanceRound(ctx(s), T);
  return core.addBattle(ctx(s), { round, outcome: 'Defeat' });
}
/** The experience step: the battle's games to miss are served. */
function grant(s: WarbandState): WarbandState {
  const id = (s.campaign!.battles as { id: number }[]).at(-1)!.id;
  return core.applyBattleResults(ctx(core.countBattle(ctx(core.awardBattleXp(ctx(s), id)), id)));
}
const injure = (s: WarbandState, uid: number, hero: core.HeroRoll) => core.injure(ctx(s), uid, { hero });

const explores = (s: WarbandState) => core.setHouseBool(ctx(s), 'satOutExplores', true);
const noSearch = (s: WarbandState) => core.setHouseBool(ctx(s), 'satOutNoSearch', true);
const dice = (s: WarbandState, round: number) => core.pbExploreDice(ctx(s), round).survivors;
const block = (s: WarbandState, uid: number) => core.searchBlock(ctx(s), uid);
const SAT = 'sat the battle out';
const LAID_UP = 'Deep Wound: he may do nothing while recovering';

/** The Champion hurt in battle 1 and missing battle 2; the state before battle 2 is counted, and after. */
function hurt(code: '23' | '35', games = 1) {
  const { s: s0, champ, capt } = band();
  const s = grant(injure(fight(s0, 1), champ, code === '23' ? { code, d6: 4 } : { code, games }));
  const before = fight(s, 2);
  return { before, after: grant(before), champ, capt };
}

describe('the two choices of a campaign', () => {
  it('as played by default: no exploration die for him, but he may search', () => {
    const { before, after, champ } = hurt('23');
    for (const s of [before, after]) {
      expect(dice(s, 2)).toBe(1);
      expect(block(s, champ)).toBe(null);
    }
  });

  it('a die for him, chosen: before the experience step and after it, and his skills search with him', () => {
    const { before, after, champ } = hurt('23');
    for (const s0 of [before, after]) {
      const s = explores(s0);
      model(s, champ); // he is on the roster
      expect(dice(s, 2)).toBe(2);
      expect(block(s, champ)).toBe(null);
      const skilled = {
        ...s,
        models: s.models.map((m) => (m.uid === champ ? { ...m, skills: ['Wyrdstone Hunter'] } : m)),
      };
      expect(core.exploreAllowances(ctx(skilled), 2).map((a) => a.id)).toContain('wyrdstonehunter');
      expect(core.exploreAllowances(ctx(core.setHouseBool(ctx(skilled), 'satOutExplores', false)), 2)).toEqual([]);
    }
  });

  it('no search for him, chosen: refused, others are not touched, and it says nothing about the die', () => {
    const { before, after, champ, capt } = hurt('23');
    for (const s0 of [before, after]) {
      const s = noSearch(s0);
      expect(block(s, champ)).toBe(SAT);
      expect(block(s, capt)).toBe(null);
      expect(core.recordSearch(ctx(s), champ, 'Elfenumhang', { found: false })).toMatchObject({
        ok: false,
        reason: SAT,
      });
      expect(dice(s, 2)).toBe(1);
    }
  });

  it('back in battle 3 he explores and searches whatever was chosen', () => {
    const { after, champ } = hurt('23');
    const s = noSearch(grant(fight(after, 3)));
    expect(dice(s, 3)).toBe(2);
    expect(block(s, champ)).toBe(null);
  });

  it('before the next battle nobody has sat anything out', () => {
    const { after, champ } = hurt('35', 1);
    const { after: arm } = hurt('23');
    const next = (s: WarbandState) => core.advanceRound(ctx(s), T);
    expect(block(noSearch(next(arm)), champ)).toBe(null);
    expect(block(noSearch(next(after)), champ)).toBe(null);
  });

  it('a new game to miss in a stage without a battle yet bars nobody', () => {
    const { s: s0, champ } = band();
    let s = grant(fight(s0, 1));
    s = core.advanceRound(ctx(s), T);
    s = { ...s, models: s.models.map((m) => (m.uid === champ ? { ...m, miss: 1, missFrom: 1 } : m)) };
    expect(block(noSearch(s), champ)).toBe(null);
  });

  it('a warrior kept away until switched back, and a captive, are not what the choices are about', () => {
    const { s: s0, champ } = band();
    let s = grant(fight(s0, 1));
    s = { ...s, models: s.models.map((m) => (m.uid === champ ? { ...m, sitsOut: true } : m)) };
    const before = fight(s, 2);
    for (const t of [before, grant(before)]) {
      expect(dice(explores(t), 2)).toBe(1);
      expect(block(noSearch(t), champ)).toBe(null);
    }
    const held = {
      ...before,
      models: before.models.map((m) => (m.uid === champ ? { ...m, sitsOut: undefined, captive: { round: 1 } } : m)),
    } as WarbandState;
    expect(dice(explores(held), 2)).toBe(1);
  });

  it('every export declares the choices made', () => {
    const { s } = band();
    expect(core.houseDeviations(ctx(noSearch(explores(s))))).toEqual([
      { key: 'satOutExplores', label: 'Exploration die for Heroes who sat out', value: 'on' },
      { key: 'satOutNoSearch', label: 'No rare item search for Heroes who sat out', value: 'on' },
    ]);
  });
});

describe('Deep Wound: he may do nothing at all while recovering, whatever was chosen', () => {
  it('neither die nor search in the battles he misses, before and after they are counted', () => {
    const { s: s0, champ } = band();
    const hurtNow = grant(injure(fight(s0, 1), champ, { code: '35', games: 2 }));
    const second = fight(hurtNow, 2);
    const third = fight(grant(second), 3);
    // the last game he misses is served by the experience step, which also drops why he missed it
    expect(grant(third).models.find((m) => m.uid === champ)!.missWhy).toBeUndefined();
    for (const [s0r, round] of [
      [second, 2],
      [grant(second), 2],
      [third, 3],
      [grant(third), 3],
    ] as const) {
      const s = explores(s0r);
      expect([round, dice(s, round)]).toEqual([round, 1]);
      expect([round, block(s, champ)]).toEqual([round, LAID_UP]);
    }
    const fourth = grant(fight(grant(third), 4));
    expect(dice(fourth, 4)).toBe(2);
    expect(block(fourth, champ)).toBe(null);
  });

  it('still recovering between two battles: no search', () => {
    const { s: s0, champ } = band();
    let s = grant(injure(fight(s0, 1), champ, { code: '35', games: 2 }));
    s = core.advanceRound(ctx(s), T);
    expect(block(s, champ)).toBe(LAID_UP);
  });
});
