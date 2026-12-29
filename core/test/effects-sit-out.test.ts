/* Staying behind spares a warrior none of the tests that come back before every battle (step A3 of the sequence of play, app/src/rules/
   sequence.ts): Nurgle's Rot is asked of a carrier who misses the battle or is left at home. Only the supplies of an addict are needed by
   those who would fight. Held here so that the tests are not filtered by who takes part later on. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: core.WarbandState) => core.ctxOf(data, s);

/** A campaign warband with a Captain whose first battle is fought and counted: what is due now is before battle 2. */
function carrier(...keys: string[]) {
  let s = core.newWarband(data, 'merc');
  s = core.addUnit(ctx(s), 'capt');
  const uid = s.models[0]!.uid;
  s = core.setCampaignOn(ctx(s), true);
  s = core.advanceRound(ctx(s), '2026-12-28');
  s = core.addBattle(ctx(s), { round: 1, outcome: 'Defeat' });
  s = core.countBattle(ctx(s), (s.campaign!.battles as { id: number }[]).at(-1)!.id);
  for (const key of keys) s = core.addEffect(ctx(s), { kind: 'model', uid }, { key }, 1);
  return { s, uid };
}
const captain = (s: core.WarbandState) => s.models[0]!;
const takesPart = (s: core.WarbandState) => core.participation(ctx(s), captain(s)).takesPart;
const due = (s: core.WarbandState) => core.effectTestsDue(ctx(s), 1);

describe('a warrior who stays behind', () => {
  it('is asked for the Rot although he misses the next battle', () => {
    const { s: s0, uid } = carrier('nurgles-rot');
    const s = core.setParticipation(ctx(s0), uid, { miss: 1 });
    expect(takesPart(s)).toBe(false);
    expect(due(s).map((l) => [l.kind, l.when, l.toughness])).toEqual([['effect', 'before', 3]]);
  });

  it('is asked for the Rot although he is left at home until switched back', () => {
    const { s: s0, uid } = carrier('nurgles-rot');
    const s = core.setParticipation(ctx(s0), uid, { sitsOut: true });
    expect(takesPart(s)).toBe(false);
    expect(due(s).map((l) => [l.kind, l.when, l.toughness])).toEqual([['effect', 'before', 3]]);
  });

  it('needs no Crimson Shade, which one who would fight does', () => {
    const { s: s0, uid } = carrier('crimson-addiction');
    expect(due(s0).map((l) => [l.kind, l.when])).toEqual([['supply', 'before']]);
    expect(due(core.setParticipation(ctx(s0), uid, { miss: 1 }))).toEqual([]);
  });
});
