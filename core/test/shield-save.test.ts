/* A shield is not counted in the Sv on a card (legacy `svOfModel`, which the exports keep). The value therefore carries an
   asterisk as other conditional saves do, so that nobody takes the figure for the whole of it. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: core.WarbandState) => core.ctxOf(data, s);

function captain(items: string[]) {
  let s = core.newWarband(data, 'merc');
  s = core.addUnit(ctx(s), 'capt');
  const uid = s.models[0]!.uid;
  for (const i of items) s = core.setEqQty(ctx(s), uid, i, 1);
  return { s, m: s.models[0]! };
}

describe('the Sv of a warrior with a shield', () => {
  it.each([
    [['Schild'], '—*'],
    [['Leichte Rüstung', 'Schild'], '6+*'],
    [['Schwere Rüstung', 'Schild'], '5+*'],
    [['Leichte Rüstung'], '6+'],
    [['Buckler'], '—'],
    [['Helm'], '—'],
  ])('%j reads %s', (items, label) => {
    const { s, m } = captain(items);
    expect(core.svShownLabel(ctx(s), m)).toBe(label);
  });

  it('leaves the old Sv, which the exports use, as it was', () => {
    const { s, m } = captain(['Leichte Rüstung', 'Schild']);
    expect(core.svLabel(core.svOfModel(ctx(s), m))).toBe('6+');
  });
});
