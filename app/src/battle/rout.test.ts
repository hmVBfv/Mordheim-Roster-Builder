/* The Rout test's count, as step B0 has it (C5). */
import { describe, expect, it } from 'vitest';
import type { Entry, EntryBody } from './api.ts';
import { corrected, countText, dueText, routCount } from './rout.ts';
import type { Pick } from './sides.ts';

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
    expect(routCount(picks, [ogre, down(8)], W)).toEqual({ out: 1, of: 4, due: true });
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
