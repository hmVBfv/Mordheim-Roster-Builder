/* What is rolled before a battle and what after it (Rob, 28.12.2026): the supplies, the returning tests, the Old Battle Wound, the Tarot cards
   and the runes come before; the drugs and Lycanthropy come right after. A roll before battle N + 1 is made in round N. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);
const model = (s: WarbandState, uid: number) => s.models.find((m) => m.uid === uid)!;
const d6 = (...value: number[]): core.Rolled => ({ value, by: 'entered' });
const change = (s: WarbandState, fn: (d: WarbandState) => void): WarbandState => {
  const d = structuredClone(s) as WarbandState;
  fn(d);
  return d;
};

/** A Captain (Johann) and a group of two Warriors in a campaign. */
function band(wb = 'merc', hero = 'capt', hench = 'warr') {
  let s = core.newWarband(data, wb);
  s = core.addUnit(ctx(s), hero);
  s = core.addUnit(ctx(s), hench);
  const [capt, warr] = s.models.map((m) => m.uid) as [number, number];
  s = core.setQty(ctx(s), warr, 2);
  s = core.setModelName(ctx(s), capt, 'Johann');
  return { s: core.setCampaignOn(ctx(s), true), capt, warr };
}

/** The battle of this round is fought and taken over, as the aftermath does. */
function fight(s: WarbandState, round: number): WarbandState {
  while ((s.campaign!.round ?? 0) < round) s = core.advanceRound(ctx(s), '2026-12-28');
  return core.addBattle(ctx(s), { round, outcome: 'Defeat' });
}
const count = (s: WarbandState) => core.countBattle(ctx(s), (s.campaign!.battles as { id: number }[]).at(-1)!.id);
const due = (s: WarbandState, round: number, when?: 'before' | 'after', free = false) =>
  core.effectTestsDue(ctx(s), round, free).filter((l) => !when || l.when === when);
const ids = (s: WarbandState, round: number, when?: 'before' | 'after') => due(s, round, when).map((l) => l.id);
const settle = (s: WarbandState, round: number, id: string, input: core.EffectRollInput = {}, free = false) => {
  expect(core.effectRollProblem(ctx(s), round, id, input, free)).toBeNull();
  return core.resolveEffectRoll(ctx(s), round, id, input, free);
};
const rec = (s: WarbandState, round: number, id: string) => core.effectRolls(ctx(s), round).find((r) => r.id === id)!;

const wounded = (s: WarbandState, uid: number) =>
  change(s, (d) => {
    model(d, uid).inj = [{ code: '32', name: 'Old Battle Wound' }];
  });
const give = (s: WarbandState, uid: number, item: string, qty = 1) =>
  change(s, (d) => {
    model(d, uid).eq = { ...model(d, uid).eq, [item]: qty };
  });

describe('when a roll is due', () => {
  it('puts the returning tests before the battle and Lycanthropy after it', () => {
    const { s: s0, capt } = band();
    const me: core.EffectTarget = { kind: 'model', uid: capt };
    let s = core.addEffect(ctx(s0), me, { key: 'nurgles-rot' });
    s = core.addEffect(ctx(s), me, { key: 'lycanthropy' });
    s = count(fight(s, 1));
    expect(due(s, 1).map((l) => [l.kind, l.when, l.title])).toEqual([
      ['effect', 'before', "Nurgle's Rot: Johann"],
      ['effect', 'after', 'Lycanthropy: Johann'],
    ]);
  });

  it('lets older records say where they belong', () => {
    const rot = data.LASTING_EFFECTS.find((d) => d.key === 'nurgles-rot')!;
    const wolf = data.LASTING_EFFECTS.find((d) => d.key === 'lycanthropy')!;
    expect(core.effectRollWhen(data, { id: 'drug:mad-cap:m:1', text: '' })).toBe('after');
    expect(core.effectRollWhen(data, { id: 'effect:1', text: '', before: { id: 1, key: rot.key } })).toBe('before');
    expect(core.effectRollWhen(data, { id: 'effect:2', text: '', before: { id: 2, key: wolf.key } })).toBe('after');
  });
});

describe('Old Battle Wound', () => {
  it('keeps him out of the next battle on a 1, where he earns nothing, and can be taken back until it is counted', () => {
    const { s: s0, capt } = band();
    let s = count(fight(wounded(s0, capt), 1));
    const id = `wound:m:${capt}`;
    expect(ids(s, 1, 'before')).toEqual([id]);
    s = settle(s, 1, id, { roll: d6(1) });
    expect([model(s, capt).miss, model(s, capt).missWhy, rec(s, 1, id).text]).toEqual([
      1,
      'Old Battle Wound',
      'Old Battle Wound: Johann – rolled 1: Johann cannot fight in this battle.',
    ]);
    expect(ids(s, 1)).toEqual([]);
    const back = core.undoEffectRoll(ctx(s), 1, id);
    expect([model(back, capt).miss, model(back, capt).missWhy, ids(back, 1)]).toEqual([0, undefined, [id]]);

    s = fight(s, 2);
    expect(core.satOutBattle(s, model(s, capt), 2)).toBe(true);
    s = count(s);
    expect([model(s, capt).miss, core.postbattleState(ctx(s), 2).satOut]).toEqual([0, [capt]]);
    // the game is served: the roll of the round before stays as it is
    expect(core.undoEffectRoll(ctx(s), 1, id)).toBe(s);
    // and he rolls again for the battle after that
    expect(ids(s, 2)).toEqual([id]);
  });

  it('lets him fight on 2 to 6, and is rolled again without a campaign once the next battle comes', () => {
    const { s: s0, capt } = band();
    let s = count(fight(wounded(s0, capt), 1));
    s = settle(s, 1, `wound:m:${capt}`, { roll: d6(4) });
    expect([model(s, capt).miss ?? 0, ids(s, 1)]).toEqual([0, []]);
    expect(due(s, 1, 'before', true)).toEqual([]);
    const next = core.nextFreeBattle(ctx(s), 1);
    expect(due(next, 1, 'before', true).map((l) => l.id)).toEqual([`wound:m:${capt}#2`]);
  });

  it('takes back the game it cost when the player moves on to the next battle, but not one set by hand', () => {
    const { s: s0, capt } = band();
    const s = settle(count(fight(wounded(s0, capt), 1)), 1, `wound:m:${capt}`, { roll: d6(1) });
    expect(model(s, capt).miss).toBe(1);
    const next = core.nextFreeBattle(ctx(s), 1);
    expect([model(next, capt).miss ?? 0, model(next, capt).missWhy]).toEqual([0, undefined]);
    expect(due(next, 1, 'before', true).map((l) => l.id)).toEqual([`wound:m:${capt}#2`]);
    const hand = core.setParticipation(ctx(s), capt, { miss: 2, why: 'by choice' });
    expect(model(core.nextFreeBattle(ctx(hand), 1), capt).miss).toBe(2);
  });
});

describe('Tarot cards', () => {
  const tarot = (s: WarbandState, uid: number, dice: number[]) =>
    settle(give(s, uid, 'Tarotkarten'), 1, `tarot:m:${uid}`, { roll: d6(...dice) });
  const offered = (s: WarbandState) => core.exploreAllowances(ctx(s), 2).map((a) => a.id);

  it('tests Leadership before the battle: passed, one exploration die may be changed after it', () => {
    const { s: s0, capt } = band();
    let s = count(fight(s0, 1));
    s = tarot(s, capt, [3, 4]);
    expect(rec(s, 1, `tarot:m:${capt}`).tarot).toBe('passed');
    expect(offered(count(fight(s, 2)))).toContain('tarot');
  });

  it('gives no help when failed, and keeps him out of the battle when failed by 3', () => {
    const { s: s0, capt } = band();
    const base = count(fight(s0, 1));
    const ld = Number(core.effProfile(ctx(base), model(base, capt))!.Ld);
    const roll = (sum: number) => [Math.min(6, sum - 1), sum - Math.min(6, sum - 1)];
    const failed = tarot(base, capt, roll(ld + 1));
    expect([rec(failed, 1, `tarot:m:${capt}`).tarot, model(failed, capt).miss ?? 0]).toEqual(['failed', 0]);
    expect(offered(count(fight(failed, 2)))).not.toContain('tarot');
    const doom = tarot(base, capt, roll(ld + 3));
    expect(model(doom, capt).miss).toBe(1);
  });

  it('need not be consulted, and without any roll the player is trusted', () => {
    const { s: s0, capt } = band();
    const s = count(fight(give(s0, capt, 'Tarotkarten'), 1));
    const not = settle(s, 1, `tarot:m:${capt}`, { no: true });
    expect(offered(count(fight(not, 2)))).not.toContain('tarot');
    expect(offered(count(fight(s, 2)))).toContain('tarot');
  });
});

describe('supplies', () => {
  it('lets an addict without a dose leave, and asks nothing of one who has it', () => {
    const { s: s0, warr } = band();
    const man: core.EffectTarget = { kind: 'model', uid: warr, man: 1 };
    let s = count(fight(core.addEffect(ctx(s0), man, { key: 'crimson-addiction' }), 1));
    expect(ids(give(s, warr, 'Purpurschatten'), 1)).toEqual([]);
    const id = `supply:crimson:m:${warr}:1`;
    expect(due(s, 1).map((l) => [l.id, l.kind, l.when, l.dice, l.act])).toEqual([
      [id, 'supply', 'before', 0, 'He leaves'],
    ]);
    s = settle(s, 1, id);
    expect([model(s, warr).qty, rec(s, 1, id).gone]).toEqual([1, true]);
  });

  it('keeps a Fanatic without Mad Cap Mushrooms at home, and asks him for no drug roll after that battle', () => {
    let s = core.newWarband(data, 'nightgoblins');
    s = core.addUnit(ctx(s), 'fanatic');
    s = core.setCampaignOn(ctx(s), true);
    const uid = s.models.at(-1)!.uid;
    s = change(s, (d) => {
      delete model(d, uid).eq!['Mad-Cap-Pilze'];
    });
    s = count(fight(s, 1));
    const id = `supply:mushrooms:m:${uid}`;
    expect(ids(s, 1, 'before')).toEqual([id]);
    expect(ids(give(s, uid, 'Mad-Cap-Pilze'), 1, 'before')).toEqual([]);
    s = settle(s, 1, id);
    expect(model(s, uid).miss).toBe(1);
    s = fight(s, 2);
    expect(ids(s, 2, 'after')).toEqual([]);
  });
});

describe('runes', () => {
  function rangers() {
    const { s, capt, warr } = band('dwarfrangers', 'runesmith', 'clansman');
    return { s: give(count(fight(s, 1)), capt, 'Axt'), smith: capt, warr };
  }
  const speed = (smith: number, uid: number, item: string, dice: number[]) => ({
    smith,
    uid,
    item,
    rune: 'Rune of Speed (7)',
    roll: d6(...dice),
  });

  it('holds on the difficulty, fails below it and destroys the item on a 2, which the roll gives back', () => {
    const { s, smith } = rangers();
    const held = core.inscribeRune(ctx(s), 1, speed(smith, smith, 'Axt', [3, 4]));
    expect(core.effectRolls(ctx(held), 1)[0]!.text).toContain('it holds for this battle');
    const failed = core.inscribeRune(ctx(s), 1, speed(smith, smith, 'Axt', [3, 3]));
    expect(core.effectRolls(ctx(failed), 1)[0]!.text).toContain('the inscription fails');
    const broke = core.inscribeRune(ctx(s), 1, speed(smith, smith, 'Axt', [1, 1]));
    expect(model(broke, smith).eq!['Axt']).toBeUndefined();
    const back = core.undoEffectRoll(ctx(broke), 1, `rune:${smith}#1`);
    expect([model(back, smith).eq!['Axt'], core.effectRolls(ctx(back), 1)]).toEqual([1, []]);
  });

  it('allows one attempt, and two with an Apprentice', () => {
    const { s, smith } = rangers();
    const one = core.inscribeRune(ctx(s), 1, speed(smith, smith, 'Axt', [3, 3]));
    expect(core.runeProblem(ctx(one), 1, speed(smith, smith, 'Axt', [3, 3]))).toBe(
      'He has made his attempts before this battle.',
    );
    const two = core.addUnit(ctx(one), 'apprentice');
    expect(core.runesmiths(ctx(two), 1)[0]!.left).toBe(1);
    const again = core.inscribeRune(ctx(two), 1, speed(smith, smith, 'Axt', [6, 6]));
    expect(core.effectRolls(ctx(again), 1).map((r) => r.id)).toEqual([`rune:${smith}#1`, `rune:${smith}#2`]);
    expect(core.runesmiths(ctx(again), 1)[0]!.left).toBe(0);
    expect(core.runesmiths(ctx(core.nextFreeBattle(ctx(again), 1)), 1)[0]!.left).toBe(2);
  });
});
