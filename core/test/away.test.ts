/* S3, addendum from S1: whoever is kept away until switched back, or held captive since an earlier battle, was not in the battle: no
   experience, no battle counted, no Exploration die. One the protocol shows in it did fight, and one captured in this battle did too. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);

function band() {
  let s = core.newWarband(data, 'merc');
  for (const id of ['capt', 'champ']) s = core.addUnit(ctx(s), id);
  const [capt, champ] = s.models.map((m) => m.uid) as [number, number];
  s = core.setCampaignOn(ctx(s), true);
  return { s, capt, champ };
}
function fight(s: WarbandState, round: number): WarbandState {
  while ((s.campaign!.round ?? 0) < round) s = core.advanceRound(ctx(s), '2026-12-28');
  return core.addBattle(ctx(s), { round, outcome: 'Defeat' });
}
const battleId = (s: WarbandState) => (s.campaign!.battles as { id: number }[]).at(-1)!.id;
const model = (s: WarbandState, uid: number) => s.models.find((m) => m.uid === uid)!;
const grant = (s: WarbandState) =>
  core.applyBattleResults(ctx(core.countBattle(ctx(core.awardBattleXp(ctx(s), battleId(s))), battleId(s))));
const missed = (s: WarbandState) =>
  (s.campaign!.log ?? []).filter((e) => e.type === 'missed').map((e) => [e.round, e.data?.uid, e.text]);
const out = (s: WarbandState, uid: number, round: number) => ({
  sitsOut: core.battleXpPlan(ctx(s), battleId(s)).find((r) => r.uid === uid)!.sitsOut,
  searches: core.pbSearchingHeroes(ctx(s), round).length,
});

describe('kept away until switched back', () => {
  it('earns nothing and searches nothing, before and after the experience is granted', () => {
    const { s: s0, champ } = band();
    let s = core.setParticipation(ctx(fight(s0, 1)), champ, { sitsOut: true });
    const exp = Number(model(s, champ).exp);
    expect(out(s, champ, 1)).toEqual({ sitsOut: true, searches: 1 });
    s = grant(s);
    expect(out(s, champ, 1)).toEqual({ sitsOut: true, searches: 1 });
    expect(model(s, champ)).toMatchObject({ exp, sitsOut: true });
    expect(model(s, champ).miss ?? 0).toBe(0);
    expect(model(s, champ).battles ?? 0).toBe(0);
    expect(missed(s)).toEqual([[1, champ, 'Champion sat out the battle (not taking part).']]);
  });

  it('fought all the same when the protocol shows him in the battle', () => {
    const { s: s0, champ } = band();
    let s = core.addCasualty(ctx(fight(s0, 1)), { victim: { uid: champ, name: 'Champion' }, result: 'recovered' });
    s = core.setParticipation(ctx(s), champ, { sitsOut: true });
    expect(out(s, champ, 1).sitsOut).toBe(false);
  });
});

describe('held captive', () => {
  it('fought the battle he was captured in, and none after it', () => {
    const { s: s0, champ } = band();
    let s = core.injure(ctx(fight(s0, 1)), champ, { hero: { code: '61', captured: { fate: 'held', by: 'Skaven' } } });
    expect(out(s, champ, 1).sitsOut).toBe(false);
    s = grant(s);
    const exp = Number(model(s, champ).exp);
    s = fight(s, 2);
    expect(out(s, champ, 2)).toEqual({ sitsOut: true, searches: 1 });
    s = grant(s);
    expect(Number(model(s, champ).exp)).toBe(exp);
    expect(missed(s)).toEqual([[2, champ, 'Champion sat out the battle (captured).']]);
  });
});
