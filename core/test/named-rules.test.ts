/* A spell or rule that inflicts a disease or calls up a creature has to say what that is: it is a rule of its own
   (AFFLICTIONS, the bestiary), and whatever names it can show that rule. */
import { describe, expect, it } from 'vitest';
import { abilityChips, splitByNamedRule } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const spells = Object.entries(data.SPELLS).flatMap(([key, school]) =>
  school.spells.map(([name, text]) => ({ where: `${key}: ${name}`, text })),
);
const named = (text: string) =>
  splitByNamedRule(data, text).flatMap((p) => (typeof p === 'string' ? [] : [p.info.name]));

describe('a disease is a rule of its own', () => {
  it("says what Nurgle's Rot does to the one who has caught it", () => {
    const rot = data.AFFLICTIONS.find((a) => a.name === "Nurgle's Rot")!;
    expect(rot.text).toMatch(/Undead, Daemons and the Possessed are immune/);
    expect(rot.text).toMatch(/Toughness test before each battle/);
    expect(rot.text).toMatch(/permanently loses 1 Toughness/);
    expect(rot.text).toMatch(/at Toughness 0 he dies/);
    expect(rot.text).toMatch(/shows a 6.*another member of the warband/);
  });

  it('every spell that lets a warrior contract something names a disease that has its rule', () => {
    const inflicting = spells.filter((s) => /\bcontracts? [A-Z]/.test(s.text));
    expect(inflicting.length).toBeGreaterThanOrEqual(2);
    for (const s of inflicting) expect(named(s.text), s.where).not.toEqual([]);
  });

  it('no spell sends the reader away to a disease that has its own rule', () => {
    for (const a of data.AFFLICTIONS) for (const s of spells) expect(s.text, s.where).not.toContain(`see ${a.name}`);
  });

  it('finds the word with either apostrophe and keeps the text whole', () => {
    for (const word of ["Nurgle's Rot", 'Nurgle’s Rot']) {
      const parts = splitByNamedRule(data, `Its attacks cause ${word}.`);
      expect(parts.map((p) => (typeof p === 'string' ? p : p.word)).join('')).toBe(`Its attacks cause ${word}.`);
      expect(named(`Its attacks cause ${word}.`)).toEqual(["Nurgle's Rot"]);
    }
    expect(splitByNamedRule(data, 'No disease here.')).toEqual(['No disease here.']);
  });

  it("the Plague Cart, whose Guardian spreads the Rot, is not shown the Tainted One's Blessing", () => {
    const cart = data.WARBANDS.carnival!.units.find((u) => u.id === 'cart')!;
    const chips = abilityChips(data, { kind: 'unit', wb: 'carnival', id: 'cart' }, cart.sp ?? '');
    expect(chips.map((c) => c.name)).not.toContain("Nurgle's Rot");
    expect(named(cart.sp ?? '')).toEqual(["Nurgle's Rot"]);
    // the Blessing itself is still found by its own name
    const own = abilityChips(data, { kind: 'unit', wb: 'carnival', id: 'tainted' }, "Nurgle's Rot");
    expect(own.map((c) => c.name)).toEqual(["Nurgle's Rot"]);
  });
});

describe('a creature a spell calls up shows its bestiary entry', () => {
  const calling = spells.filter((s) => /replace (?:it|the killed warrior) with/.test(s.text));

  it('every spell that replaces a warrior names a creature that has its rules, and sends nobody away for them', () => {
    expect(calling.length).toBeGreaterThanOrEqual(4);
    for (const s of calling) {
      expect(named(s.text), s.where).not.toEqual([]);
      expect(s.text, s.where).not.toMatch(/see Bestiary/);
    }
  });

  it.each([
    ['Horror of Tzeentch', /M 4, WS 2, BS 0, S 3, T 3, W 1, I 3, A 1, Ld 8\./, /Fire of Tzeentch: .*6\+/],
    ['Nurgle Plague Bearer', /M 4, WS 4, BS 0, S 4, T 4, W 1, I 4, A 2, Ld 10\./, /Cloud of Flies: .*-1 to hit/],
  ])('%s: the profile of Border Town Burning and what a Daemon is', (word, profile, own) => {
    const [part] = splitByNamedRule(data, word);
    const text = typeof part === 'string' ? '' : part!.info.text;
    expect(text).toMatch(profile);
    expect(text).toMatch(own);
    expect(text).toMatch(/Daemonic: .*immune to all poisons.*causes fear.*5\+/i);
  });

  it("leaves the Carnival's own Plague Bearers alone, whose profile differs", () => {
    expect(named('Any Plague Bearers or Nurglings within 8" of the Master')).toEqual([]);
    expect(named('Only one Plague Bearer can be created at a time.')).toEqual([]);
  });
});
