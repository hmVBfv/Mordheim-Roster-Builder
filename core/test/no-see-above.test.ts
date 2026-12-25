/* Report #265: the Rememberer's "Record of Valor" said only "See above", and the Slayers and Dwarves of the Slayer Cult said "See special rules
   above for …". A tooltip must carry the rule or name the written-out rules it stands for, never point at a place on a printed sheet. */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const unit = (id: string) => data.WARBANDS.slayercult!.units.find((u) => u.id === id)!;

describe('the rules of a unit never point "above"', () => {
  it('no unit of any warband has a rule that only says "see above" ("Name: See above", "Name: (see above)")', () => {
    const bad = Object.entries(data.WARBANDS).flatMap(([wb, w]) =>
      w.units.filter((u) => /:\s*\(?\s*see\b[^.]*\babove\b/i.test(u.sp || '')).map((u) => `${wb}/${u.id}`),
    );
    expect(bad).toEqual([]);
  });

  it("the Rememberer's Record of Valor says what it gives", () => {
    const sp = unit('rememberer').sp || '';
    expect(sp).toMatch(
      /Record of Valor: If a Slayer hero is taken out of action while the Rememberer was present on the board, you receive \+1 Exploration dice/,
    );
  });

  it('Dwarf and Slayer name the rules they stand for', () => {
    const sp = unit('rememberer').sp || '';
    expect(sp).toMatch(/Dwarf: [^.]*Hard to Kill[^.]*Hard Head[^.]*Grudgebearers/);
    for (const id of ['giantslaye', 'doomseeker', 'trollslaye'])
      expect(unit(id).sp).toMatch(/Slayer: [^.]*Deathwish[^.]*Damnable Luck[^.]*No Armour, No Toys/);
  });
});

describe('the Gnoblars of the Ogre Hunters', () => {
  it('carry the Bicker rule itself', () => {
    for (const id of ['gnoblarfig', 'flinger'])
      expect(data.WARBANDS.ogrehunters!.units.find((u) => u.id === id)!.sp).toMatch(
        /Bicker: At the start of your turn, at the end of the Recovery phase, roll 1D6 for each Gnoblar henchmen that is not in combat/,
      );
  });
});
