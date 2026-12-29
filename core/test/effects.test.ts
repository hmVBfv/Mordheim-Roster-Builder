/* Lasting effects (Rob, 27.12.2026): Nurgle's Rot, drug side effects, curses and the player's own – what they change in the profile, how a
   group's men carry them, and the rolls they ask for before and after a battle. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
const model = (s: core.WarbandState, uid: number) => s.models.find((m) => m.uid === uid)!;
const d6 = (...value: number[]): core.Rolled => ({ value, by: 'entered' });

/** A captain (uid 1) and three warriors in one group (uid 2), named Anna, Bert and Carl. */
function warband(): core.WarbandState {
  let s = core.newWarband(data, 'merc');
  s = core.addUnit(ctx(s), 'capt');
  s = core.addUnit(ctx(s), 'warr');
  s = core.setQty(ctx(s), s.models[1]!.uid, 3);
  for (const [i, n] of ['Anna', 'Bert', 'Carl'].entries()) s = core.setMemberName(ctx(s), s.models[1]!.uid, i, n);
  return s;
}
const captain = (s: core.WarbandState) => s.models[0]!.uid;
const ME = captain(warband());
const group = (s: core.WarbandState) => s.models[1]!.uid;
const T = (s: core.WarbandState, uid: number) => core.effProfile(ctx(s), model(s, uid))!.T as number;
const rot = (s: core.WarbandState, t: core.EffectTarget, round = 1) =>
  core.addEffect(ctx(s), t, { key: 'nurgles-rot' }, round);
const line = (s: core.WarbandState, round: number, prefix = 'effect:') =>
  core.effectTestsDue(ctx(s), round).find((l) => l.id.startsWith(prefix))!;

describe('the catalogue', () => {
  it('has a full rule for every effect and only gives effects that exist', () => {
    for (const d of data.LASTING_EFFECTS) {
      expect(d.text.length, d.key).toBeGreaterThan(20);
      expect(d.text, d.key).not.toMatch(/see (above|below)/i);
      expect(d.source, d.key).toBeTruthy();
    }
    for (const t of data.DRUG_TESTS) {
      expect(
        data.CATALOG.map((c) => c.de),
        t.id,
      ).toContain(t.item);
      for (const r of t.results) expect(core.effectDef(data, r.give), r.give).toBeDefined();
      for (const u of t.units ?? []) expect(data.WARBANDS[u.wb]!.units.map((x) => x.id)).toContain(u.unit);
    }
  });
});

describe('in the profile', () => {
  it("counts a side effect, adds it up when it comes again, and keeps the player's own", () => {
    let s = warband();
    const me: core.EffectTarget = { kind: 'model', uid: captain(s) };
    const base = T(s, me.uid);
    s = core.addEffect(ctx(s), me, { key: 'mandrake-root' });
    s = core.addEffect(ctx(s), me, { key: 'mandrake-root' });
    expect(T(s, me.uid)).toBe(base - 2);
    expect(model(s, me.uid).effects).toHaveLength(1);
    expect(core.dispMod(ctx(s), model(s, me.uid)).T).toBe(-2);
    s = core.addEffect(ctx(s), me, { key: 'custom', name: ' Blessed ', text: 'By a priest.', mod: { Ld: 1 } });
    const own = model(s, me.uid).effects![1]!;
    expect([core.effectName(data, own), own.mod]).toEqual(['Blessed', { Ld: 1 }]);
    s = core.removeEffect(ctx(s), own.id);
    s = core.removeEffect(ctx(s), model(s, me.uid).effects![0]!.id);
    expect(model(s, me.uid).effects).toBeUndefined();
    expect(T(s, me.uid)).toBe(base);
  });

  it('refuses a nameless one, one that is there already, and a test on a whole group', () => {
    let s = warband();
    const me: core.EffectTarget = { kind: 'model', uid: captain(s) };
    expect(core.addEffectProblem(ctx(s), me, { key: 'custom', name: ' ' })).toBe('Give it a name.');
    expect(core.addEffectProblem(ctx(s), me, { key: 'gingerbread-curse' })).toBe('This effect does not fit here.');
    s = rot(s, me);
    expect(core.addEffectProblem(ctx(s), me, { key: 'nurgles-rot' })).toBe('He has it already.');
    expect(core.addEffectProblem(ctx(s), { kind: 'model', uid: group(s) }, { key: 'nurgles-rot' })).toBe(
      'Say which man of the group.',
    );
  });

  it("leaves a group's profile alone for one man's effect, and carries it with him when men go", () => {
    let s = warband();
    const g = group(s);
    const base = T(s, g);
    s = core.addEffect(ctx(s), { kind: 'model', uid: g, man: 2 }, { key: 'mandrake-root' });
    expect(T(s, g)).toBe(base);
    expect(core.targetName(ctx(s), core.allEffects(s)[0]!.target)).toBe('Carl');
    // Anna leaves: Carl is the second man now
    const fewer = core.dismissMember(ctx(s), g, 0);
    expect(model(fewer, g).effects![0]!.man).toBe(1);
    expect(model(fewer, g).names).toEqual(['Bert', 'Carl']);
    // Carl dies: it goes with him, and comes back with him
    const dead = core.killHenchMember(ctx(s), g, 2);
    expect(model(dead, g).effects).toBeUndefined();
    expect(dead.fallen![0]!.m.effects).toHaveLength(1);
    const back = core.undoFallen(ctx(dead));
    expect(model(back, g).effects![0]!.man).toBe(2);
    // the last man alone: it is his profile
    let one = core.dismissMember(ctx(s), g, 0);
    one = core.dismissMember(ctx(one), g, 0);
    expect(T(one, g)).toBe(base - 1);
    // Carl becomes a Hero: it goes with him
    const up = core.promoteHench(ctx(s), g, 2);
    const hero = up.models.find((m) => m.promoted)!;
    expect(hero.effects).toHaveLength(1);
    expect(T(up, hero.uid)).toBe(base - 1);
    expect(model(up, g).effects).toBeUndefined();
  });

  it('counts for a Hired Sword without blocking what he may still learn', () => {
    let s = warband();
    const key = Object.keys(data.HIREDSWORDS)[0]!;
    s = core.hireHS(ctx(s), key, 'h1');
    const uid = s.hired![0]!.uid;
    const entry = data.HIREDSWORDS[key]!;
    const before = Number(core.hsEffProfile(s.hired![0], entry).T);
    s = core.addEffect(ctx(s), { kind: 'hire', uid }, { key: 'mandrake-root' });
    expect(Number(core.hsEffProfile(s.hired![0], entry).T)).toBe(before - 1);
  });

  it('is written out in the exports and survives a save', () => {
    let s = warband();
    s = core.addEffect(ctx(s), { kind: 'model', uid: captain(s) }, { key: 'mandrake-root' });
    s = core.addEffect(ctx(s), { kind: 'warband' }, { key: 'gingerbread-curse' });
    const text = core.buildText(ctx(s));
    expect(text).toContain('Lasting effects: Mandrake Root side effect (T −1)');
    expect(text).toContain('Curse of the hag');
    expect(core.ttsText(ctx(s), s.models[0]!)).toContain('Mandrake Root side effect (T −1)');
    const again = core.readSaveText(data, text);
    expect(again.ok && again.notes).toEqual([]);
    expect(again.ok && core.allEffects(again.state)).toEqual(core.allEffects(s));
  });

  it('cleans what a player wrote himself out of a save', () => {
    let s = warband();
    s = core.addEffect(ctx(s), { kind: 'model', uid: captain(s) }, { key: 'custom', name: 'Kai', text: 'Secret.' });
    const clean = core.sanitizeSave(data, s) as core.WarbandState;
    expect(model(clean, captain(s)).effects![0]).toMatchObject({ name: 'Effect', text: 'Notes.' });
  });
});

describe("Nurgle's Rot before a battle", () => {
  it('passes on a low roll, costs a point of Toughness on a failed one, and can be taken back', () => {
    const s = rot(warband(), { kind: 'model', uid: ME });
    const me = captain(s);
    const base = T(s, me);
    expect(line(s, 1).toughness).toBe(base);
    const passed = core.resolveEffectRoll(ctx(s), 1, line(s, 1).id, { roll: d6(1) });
    expect(T(passed, me)).toBe(base);
    expect(core.effectTestsDue(ctx(passed), 1)).toEqual([]);
    expect(line(passed, 2)).toBeDefined();
    const failed = core.resolveEffectRoll(ctx(s), 1, line(s, 1).id, { roll: d6(5) });
    expect(T(failed, me)).toBe(base - 1);
    expect(core.postbattleState(ctx(failed), 1).finds?.[0]!.text).toContain('Toughness test failed (rolled 5): T −1.');
    const undone = core.undoEffectRoll(ctx(failed), 1, core.effectRolls(ctx(failed), 1)[0]!.id);
    expect(T(undone, me)).toBe(base);
    expect(line(undone, 1)).toBeDefined();
  });

  it('a 6 asks to whom it passes on; he first tests after the next battle', () => {
    const s = rot(warband(), { kind: 'model', uid: ME });
    const id = line(s, 1).id;
    expect(core.effectRollProblem(ctx(s), 1, id, { roll: d6(6) })).toBe('A 6 passes it on: say to whom.');
    const to = core.passCandidates(ctx(s), line(s, 1).effectId!);
    expect(to.map((c) => c.label)).toEqual(['Anna', 'Bert', 'Carl']);
    const after = core.resolveEffectRoll(ctx(s), 1, id, { roll: d6(6), passTo: to[1]!.key });
    expect(core.allEffects(after).map((x) => core.targetName(ctx(after), x.target))).toHaveLength(2);
    expect(core.effectTestsDue(ctx(after), 1)).toEqual([]);
    expect(core.effectTestsDue(ctx(after), 2)).toHaveLength(2);
    const undone = core.undoEffectRoll(ctx(after), 1, id);
    expect(core.allEffects(undone)).toHaveLength(1);
  });

  it('kills at Toughness 0, the man of a group as much as a Hero', () => {
    let s = warband();
    const g = group(s);
    const bert: core.EffectTarget = { kind: 'model', uid: g, man: 1 };
    s = rot(s, bert);
    s = core.addEffect(ctx(s), bert, { key: 'custom', name: 'Weak', mod: { T: -(T(s, g) - 1) } });
    expect(line(s, 1).toughness).toBe(1);
    const dead = core.resolveEffectRoll(ctx(s), 1, line(s, 1).id, { roll: d6(3) });
    expect(model(dead, g).names).toEqual(['Anna', 'Carl']);
    expect(dead.fallen).toHaveLength(1);
    expect(core.effectRolls(ctx(dead), 1)[0]!.gone).toBe(true);
    expect(core.undoEffectRoll(ctx(dead), 1, core.effectRolls(ctx(dead), 1)[0]!.id)).toBe(dead);
    let h = rot(warband(), { kind: 'model', uid: ME });
    h = core.addEffect(
      ctx(h),
      { kind: 'model', uid: ME },
      { key: 'custom', name: 'Weak', mod: { T: -(T(h, ME) - 1) } },
    );
    const gone = core.resolveEffectRoll(ctx(h), 1, line(h, 1).id, { roll: d6(2) });
    expect(gone.models.map((m) => m.uid)).not.toContain(ME);
  });
});

describe('an effect taken off and entered again (the same round)', () => {
  const me: core.EffectTarget = { kind: 'model', uid: ME };
  const only = (s: core.WarbandState) => core.allEffects(s)[0]!.effect;
  const rollIt = (s: core.WarbandState, input: core.EffectRollInput) =>
    core.resolveEffectRoll(ctx(s), 1, line(s, 1).id, input);

  it('has a number of its own and asks for its roll again', () => {
    for (const [key, input] of [
      ['nurgles-rot', { roll: d6(1) }],
      // answered with no: the roll names the effect only in its own id
      ['lycanthropy', { no: true }],
    ] as const) {
      const s = core.addEffect(ctx(warband()), me, { key }, 1);
      const rolled = rollIt(s, input);
      const again = core.addEffect(ctx(core.removeEffect(ctx(rolled), only(s).id)), me, { key }, 1);
      expect(only(again).id, key).not.toBe(only(s).id);
      expect(
        core.effectTestsDue(ctx(again), 1).map((l) => l.effectId),
        key,
      ).toEqual([only(again).id]);
    }
  });

  it('is left alone when the roll of the one before is taken back', () => {
    const custom = { key: 'custom', name: 'Blessed', mod: { Ld: 1 } };
    // the roll that kept the effect, then the one a drug gave
    const plain = warband();
    const drugged = {
      ...plain,
      models: plain.models.map((m) => (m.uid === ME ? { ...m, eq: { ...m.eq, Alraunenwurzel: 1 } } : m)),
    };
    const tested = core.addEffect(ctx(warband()), me, { key: 'temple-of-skulls' }, 1);
    for (const [s, prefix, roll] of [
      [tested, 'effect:', d6(3)],
      [drugged, 'drug:', d6(1, 2)],
    ] as const) {
      const id = line(s, 1, prefix).id;
      const rolled = core.resolveEffectRoll(ctx(s), 1, id, { roll });
      const next = core.addEffect(ctx(core.removeEffect(ctx(rolled), only(rolled).id)), me, custom, 1);
      const undone = core.undoEffectRoll(ctx(next), 1, id);
      expect(model(undone, ME).effects, prefix).toContainEqual(only(next));
    }
  });

  it('does not take the number of one that was passed on and lifted since', () => {
    const s = rot(warband(), me);
    const id = line(s, 1).id;
    const to = core.passCandidates(ctx(s), only(s).id)[0]!;
    const passed = core.resolveEffectRoll(ctx(s), 1, id, { roll: d6(6), passTo: to.key });
    const caught = core.effectRolls(ctx(passed), 1)[0]!.passed!;
    const next = core.addEffect(ctx(core.removeEffect(ctx(passed), caught)), to.target, { key: 'mandrake-root' }, 1);
    const own = core.allEffects(next).find((x) => x.effect.key === 'mandrake-root')!.effect;
    const undone = core.undoEffectRoll(ctx(next), 1, id);
    expect(core.allEffects(undone).map((x) => x.effect)).toContainEqual(own);
  });
});

describe('frenzy curses', () => {
  it('the Temple of Skulls: a 1 loses him, a 6 ends it, and an ending can be taken back', () => {
    const s = core.addEffect(ctx(warband()), { kind: 'model', uid: ME }, { key: 'temple-of-skulls' }, 1);
    const ended = core.resolveEffectRoll(ctx(s), 1, line(s, 1).id, { roll: d6(6) });
    expect(core.allEffects(ended)).toEqual([]);
    const back = core.undoEffectRoll(ctx(ended), 1, core.effectRolls(ctx(ended), 1)[0]!.id);
    expect(core.allEffects(back)).toEqual(core.allEffects(s));
    const lost = core.resolveEffectRoll(ctx(s), 1, line(s, 1).id, { roll: d6(1) });
    expect(lost.models.map((m) => m.uid)).not.toContain(ME);
  });

  it('a test that asks whether it happened can be answered with no', () => {
    const s = core.addEffect(ctx(warband()), { kind: 'model', uid: ME }, { key: 'lycanthropy' }, 1);
    const no = core.resolveEffectRoll(ctx(s), 1, line(s, 1).id, { no: true });
    expect(core.effectTestsDue(ctx(no), 1)).toEqual([]);
    expect(core.allEffects(no)).toEqual(core.allEffects(s));
    expect(core.effectRollProblem(ctx(rot(warband(), { kind: 'model', uid: ME })), 1, 'effect:1', { no: true })).toBe(
      'This test cannot be left out.',
    );
  });
});

describe('a returning test outside a campaign, where no round moves on', () => {
  const me: core.EffectTarget = { kind: 'model', uid: ME };
  const due = (s: core.WarbandState, free?: boolean) => core.effectTestsDue(ctx(s), 0, free);
  const settle = (s: core.WarbandState, input: core.EffectRollInput, at = 0) =>
    core.resolveEffectRoll(ctx(s), 0, due(s, true)[at]!.id, input, true);

  /** "Next battle – roll again": everything settled is past. */
  const next = (s: core.WarbandState) => core.nextFreeBattle(ctx(s), 0);

  it('is rolled once for a battle, and again after the player says the next one comes (#296)', () => {
    const s = rot(warband(), me, 0);
    const base = T(s, ME);
    const first = settle(s, { roll: d6(5) });
    expect(due(first, true)).toEqual([]);
    expect(due(next(first), true).map((l) => l.toughness)).toEqual([base - 1]);
    const second = settle(next(first), { roll: d6(1) });
    const third = settle(next(second), { roll: d6(5) });
    expect(T(third, ME)).toBe(base - 2);
    const rolls = core.effectRolls(ctx(third), 0);
    expect(rolls.map((r) => r.roll?.value)).toEqual([[5], [1], [5]]);
    expect(rolls.map((r) => !!r.past)).toEqual([true, true, false]);
    expect(new Set(rolls.map((r) => r.id)).size).toBe(3);
    const history = model(third, ME).effects![0]!.history!;
    expect(history.filter(core.isTestEvent).map((h) => h.text)).toEqual([
      'Test failed (rolled 5): T −1.',
      'Test passed (rolled 1).',
      'Test failed (rolled 5): T −1.',
    ]);
  });

  it('has nothing to move on where nothing was rolled or caught', () => {
    const s = rot(warband(), me, 0);
    expect(next(s)).toBe(s);
  });

  it('stays at one roll a round in a campaign, also after free rolls', () => {
    const s = rot(warband(), me, 0);
    const first = core.resolveEffectRoll(ctx(s), 0, due(s)[0]!.id, { roll: d6(1) });
    expect(due(first)).toEqual([]);
    expect(due(first, true)).toEqual([]);
    const id = core.effectRolls(ctx(first), 0)[0]!.id;
    expect(core.effectRollProblem(ctx(first), 0, id, { roll: d6(1) })).toBe('There is nothing to roll.');
    expect(core.resolveEffectRoll(ctx(first), 0, id, { roll: d6(1) })).toBe(first);
    const second = settle(next(first), { roll: d6(1) });
    expect(due(second)).toEqual([]);
    expect(core.effectTestsDue(ctx(second), 1)).toHaveLength(1);
  });

  it('takes back the last roll first, one at a time', () => {
    const s = rot(warband(), me, 0);
    const first = settle(s, { roll: d6(5) });
    const second = settle(next(first), { roll: d6(5) });
    const [one, two] = core.effectRolls(ctx(second), 0).map((r) => r.id) as [string, string];
    expect(core.undoEffectRoll(ctx(second), 0, one)).toBe(second);
    const back = core.undoEffectRoll(ctx(second), 0, two);
    expect(core.allEffects(back)).toEqual(core.allEffects(first));
    expect(core.effectRolls(ctx(back), 0)).toEqual(core.effectRolls(ctx(next(first)), 0));
    expect(core.postbattleState(ctx(back), 0).finds).toEqual(core.postbattleState(ctx(first), 0).finds);
    expect(due(back, true)[0]!.id).toBe(two);
    expect(core.allEffects(core.undoEffectRoll(ctx(back), 0, one))).toEqual(core.allEffects(s));
  });

  it('asks him who caught it only before the battle after, and then keeps the roll that gave it to him', () => {
    const s = rot(warband(), me, 0);
    const caughtNow = settle(s, { roll: d6(6), passTo: `m:${group(s)}:1` });
    // neither the one who rolled nor the one who has just caught it
    expect(due(caughtNow, true)).toEqual([]);
    const passed = next(caughtNow);
    expect(due(passed, true).map((l) => l.who)).toEqual([core.targetName(ctx(passed), me), 'Bert']);
    const caught = core.allEffects(passed).find((x) => x.effect.id !== core.allEffects(s)[0]!.effect.id)!.effect;
    expect(caught.history!.filter(core.isTestEvent)).toEqual([]);
    const both = settle(passed, { roll: d6(1) }, 1);
    const [gave, his] = core.effectRolls(ctx(both), 0).map((r) => r.id) as [string, string];
    expect(core.undoEffectRoll(ctx(both), 0, gave)).toBe(both);
    const back = core.undoEffectRoll(ctx(core.undoEffectRoll(ctx(both), 0, his)), 0, gave);
    expect(core.allEffects(back)).toEqual(core.allEffects(s));
  });

  it('never gives the number of a removed effect to a new one', () => {
    let s = core.addEffect(ctx(warband()), me, { key: 'lycanthropy' }, 0);
    // answered with no: only the ids of the rolls name the effect
    s = settle(next(settle(s, { no: true })), { no: true });
    const old = core.allEffects(s)[0]!.effect.id;
    const again = core.addEffect(ctx(core.removeEffect(ctx(s), old)), me, { key: 'lycanthropy' }, 0);
    expect(core.allEffects(again)[0]!.effect.id).not.toBe(old);
  });

  it('leaves a drug at its one roll for a battle', () => {
    const plain = warband();
    const s = {
      ...plain,
      models: plain.models.map((m) => (m.uid === ME ? { ...m, eq: { ...m.eq, Alraunenwurzel: 1 } } : m)),
    };
    const id = core.effectTestsDue(ctx(s), 1, true)[0]!.id;
    const rolled = core.resolveEffectRoll(ctx(s), 1, id, { roll: d6(3, 4), keepDose: true }, true);
    expect(core.effectTestsDue(ctx(rolled), 1, true)).toEqual([]);
  });
});

describe('drugs taken for a battle', () => {
  const taken = () => {
    let s = warband();
    s = { ...s, models: s.models.map((m) => (m.uid === ME ? { ...m, eq: { ...m.eq, Alraunenwurzel: 1 } } : m)) };
    return s;
  };

  it('asks after the battle and gives the side effect on 2–3', () => {
    const s = taken();
    expect(core.effectTestsDue(ctx(s), 0)).toEqual([]);
    const l = line(s, 1, 'drug:');
    expect([l.title, l.dice]).toEqual([expect.stringContaining('Mandrake Root'), 2]);
    const none = core.resolveEffectRoll(ctx(s), 1, l.id, { roll: d6(3, 4) });
    expect(core.allEffects(none)).toEqual([]);
    const hit = core.resolveEffectRoll(ctx(s), 1, l.id, { roll: d6(1, 2) });
    expect(T(hit, ME)).toBe(T(s, ME) - 1);
    expect(core.effectTestsDue(ctx(hit), 1)).toEqual([]);
    expect(T(core.undoEffectRoll(ctx(hit), 1, l.id), ME)).toBe(T(s, ME));
  });

  it('asks a Night Goblin Fanatic for his mushrooms without his carrying them', () => {
    let s = core.newWarband(data, 'nightgoblins');
    s = core.addUnit(ctx(s), 'fanatic');
    expect(core.effectTestsDue(ctx(s), 1).map((l) => l.id)).toContain(`drug:mad-cap:m:${s.models[0]!.uid}`);
  });
});
