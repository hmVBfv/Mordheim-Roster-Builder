/* The Rout test's count, as step B0 has it (C5). */
import { describe, expect, it } from 'vitest';
import * as core from '@mordheim/core';
import type { Entry, EntryBody } from './api.ts';
import { corrected, countText, dueText, routCount } from './rout.ts';
import { data } from '../test/data.ts';
import { warriorsOf, type Pick } from './sides.ts';

const W = 'w1';
const man = (uid: number, over: Partial<Pick> = {}): Pick => ({
  key: `${uid}:0`,
  label: `Man ${uid}`,
  side: { warbandId: W, uid, idx: 0, name: `Man ${uid}`, grade: 'hench' },
  ...over,
});
const down = (uid: number, warbandId = W): EntryBody => ({
  turn: 1,
  kind: 'casualty',
  payload: { victim: { warbandId, uid, idx: 0, name: `Man ${uid}`, grade: 'hench' }, attacker: null, note: '' },
});
const warband = (n: number) => Array.from({ length: n }, (_, i) => man(i + 1));

describe('the count of a Rout test', () => {
  it('is due from a quarter on, rounded up', () => {
    const at = (n: number, out: number) =>
      routCount(
        warband(n),
        Array.from({ length: out }, (_, i) => down(i + 1)),
        W,
      )!;
    expect([at(9, 2).due, at(9, 3).due]).toEqual([false, true]);
    expect([at(8, 1).due, at(8, 2).due]).toEqual([false, true]);
    expect(countText(at(9, 0))).toBe('0 of 9 out of action');
    expect(dueText(at(9, 3))).toBe(
      'Rout test due at the start of your turn: 3 of 9 out of action, a quarter is 3 (rounded up from 2.25)',
    );
    expect(dueText(at(8, 2))).toBe('Rout test due at the start of your turn: 2 of 8 out of action, a quarter is 2');
  });

  it('counts Hired Swords, and who stayed behind or fell before neither way', () => {
    const sword: Pick = { key: 'h:Ogre', label: 'Ogre', side: { warbandId: W, name: 'Ogre', grade: 'hench' } };
    const picks = [...warband(3), sword, man(8, { away: 'sits out' }), { ...man(9, { dead: true }), key: 'f0' }];
    const ogre: EntryBody = { turn: 2, kind: 'casualty', payload: { victim: sword.side, attacker: null, note: '' } };
    expect(routCount(picks, [ogre, down(8)], W)).toEqual({
      men: 1,
      out: 1,
      of: 4,
      halves: false,
      due: true,
    });
  });

  it('counts a man once, one nobody named all the same, and nobody of another warband', () => {
    const someone: EntryBody = {
      turn: 2,
      kind: 'casualty',
      payload: { victim: { warbandId: W, name: 'The Caravan' }, attacker: null, note: '' },
    };
    const event: EntryBody = { turn: 1, kind: 'event', payload: { text: 'Rain.' } };
    expect(routCount(warband(12), [down(1), down(1), someone, someone, down(2, 'w2'), event], W)?.out).toBe(3);
  });

  it('counts a Goblin of an Orc Mob half: of 5 Orcs and 10 Goblins 4 Orcs, 8 Goblins or a mix of them', () => {
    const mob = Array.from({ length: 15 }, (_, i) => man(i + 1, i < 5 ? {} : { rout: 'half' }));
    const fell = (orcs: number, goblins: number) =>
      routCount(
        mob,
        [...Array(orcs).keys()].map((i) => down(i + 1)).concat([...Array(goblins).keys()].map((i) => down(i + 6))),
        W,
      )!;
    expect([fell(4, 0), fell(0, 8), fell(2, 4)].map((c) => c.due)).toEqual([true, true, true]);
    expect([fell(3, 0), fell(0, 7), fell(3, 1)].map((c) => c.due)).toEqual([false, false, false]);
    expect(countText(fell(0, 7))).toBe('7 out of action, counting as 3½ of 15');
    expect(countText(fell(3, 0))).toBe('3 of 15 out of action');
    expect(dueText(fell(0, 8))).toBe(
      'Rout test due at the start of your turn: 8 out of action, counting as 4 of 15, a quarter is 4 (rounded up from 3.75)',
    );
  });

  it('rounds the quarter to halves where somebody counts half', () => {
    const nine = warband(8).concat(man(9, { rout: 'half' }));
    expect(dueText(routCount(nine, [down(1), down(2), down(9)], W)!)).toBe(
      'Rout test due at the start of your turn: 3 out of action, counting as 2½ of 9, a quarter is 2½ (rounded up from 2.25)',
    );
  });

  it('counts a Swabbie in the size but not out of action, a Ninja neither way, a mob as one when its last is down', () => {
    const swabbies = warband(6).concat(man(7, { rout: 'ignored' }), man(8, { rout: 'ignored' }));
    expect(routCount(swabbies, [down(1), down(7), down(8)], W)).toMatchObject({ men: 3, out: 1, of: 8, due: false });
    const ninja = warband(4).concat(man(5, { rout: 'never' }));
    expect(routCount(ninja, [down(5)], W)).toMatchObject({ men: 1, out: 0, of: 4, due: false });
    const mob = warband(3).concat([4, 5, 6].map((i) => man(i, { rout: 'mob' })));
    expect(routCount(mob, [down(4), down(5)], W)).toMatchObject({ men: 2, out: 0, of: 4, due: false });
    expect(routCount(mob, [down(4), down(5), down(6)], W)).toMatchObject({ men: 3, out: 1, of: 4, due: true });
  });

  it('is due by the fall of the Ogre Hunter alone', () => {
    const party = warband(12).concat(man(13, { rout: 'leads', label: 'Grom' }));
    expect(dueText(routCount(party, [down(13)], W)!)).toBe(
      'Rout test due at the start of your turn: Grom is out of action',
    );
    expect(routCount(party, [down(1)], W)?.due).toBe(false);
  });

  it('says nothing while the roster is not there', () => {
    expect(routCount(undefined, [down(1)], W)).toBeNull();
    expect(routCount([], [down(1)], W)).toBeNull();
  });
});

describe('the note of a rout, corrected', () => {
  const was = {
    id: 'e1',
    author: 'anna',
    createdAt: '',
    updatedAt: '',
    turn: 3,
    kind: 'event',
    payload: { text: 'The Caravan routed in turn 3', routOf: W },
  } as Entry;
  it('stays the note of that rout, in other words; every other event has none', () => {
    expect(corrected(was, 'They ran.')).toEqual({ text: 'They ran.', routOf: W });
    expect(corrected(null, 'Rain.')).toEqual({ text: 'Rain.' });
    expect(corrected({ ...was, payload: { text: 'Rain.' } } as Entry, 'Snow.')).toEqual({ text: 'Snow.' });
  });
});

describe('the warriors of a roster, as they count', () => {
  const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
  const ruleOf = (picks: Pick[]) => Object.fromEntries(picks.map((p) => [p.label, p.away ?? p.rout ?? 'one']));

  it('a Goblin counts half, a Wardog and each of a pair as one, a Ninja never', () => {
    let s = core.newWarband(data, 'orcmob');
    for (const u of ['boss', 'goblin']) s = core.addUnit(ctx(s), u);
    const boss = s.models[0]!;
    s = core.addRare(ctx(s), boss.uid, 'Wardog');
    s = core.hireDP(ctx(s), 'ulli_marquand');
    // (an Orc Mob may not hire him: what counts is who is on the roster)
    s = { ...s, hired: [{ key: 'ninja', uid: 'hs9' }] } as core.WarbandState;
    const picks = warriorsOf(data, s, W);
    expect(ruleOf(picks)).toEqual({
      'Orc Boss': 'one',
      Goblin: 'half',
      'Orc Boss’s Wardog': 'one',
      Ulli: 'one',
      Marquand: 'one',
      Ninja: 'never',
    });
    // the dog is put out of action by its name: two of five are 1½
    const dog = picks.find((p) => p.label.endsWith('Wardog'))!;
    const goblin = picks.find((p) => p.label === 'Goblin')!;
    const fell = [dog, goblin].map((p): EntryBody => ({
      turn: 1,
      kind: 'casualty',
      payload: { victim: p.side, attacker: null, note: '' },
    }));
    expect(routCount(picks, fell, W)).toMatchObject({ men: 2, out: 1.5, of: 5, due: true });
    // and stays behind with the Boss
    const home = core.setParticipation(ctx(s), boss.uid, { miss: 1 });
    expect(ruleOf(warriorsOf(data, home, W))['Orc Boss’s Wardog']).toBe('misses the battle');
  });
});
