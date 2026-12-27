/* The Nurgle spell says a model may contract Nurgle's Rot: a tap on the word says what that is, wherever the spell or
   another rule names it. */
import * as core from '@mordheim/core';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { data } from '../test/data.ts';
import { Board } from './Board.tsx';
import type { UnitActs } from './Detail.tsx';
import { createWarband, rosterView } from './view.ts';
import { warriorFacts } from './tips.ts';

const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
const acts = (): UnitActs =>
  ({
    xp: vi.fn(),
    setXp: vi.fn(),
    advance: vi.fn(),
    injury: vi.fn(),
    captive: vi.fn(),
    addMan: vi.fn(),
    man: vi.fn(),
    lead: vi.fn(),
    equipSheet: vi.fn(),
    rename: vi.fn(),
    nameLabel: 'Name',
    nameValue: '',
    story: '/story',
    card: '/card',
    taken: null,
    chaos: [],
    leave: { label: 'Remove', run: vi.fn() },
  }) as unknown as UnitActs; // cast: the test names only what it needs, so a new action does not touch it

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1000 });
});
afterEach(cleanup);

const carnival = () => {
  let s = createWarband(data, 'carnival', null, 'The Grim Fair');
  s = core.addUnit(ctx(s), 'master');
  return structuredClone(s);
};
const show = (s: core.WarbandState) =>
  render(
    <MemoryRouter>
      <Board v={rosterView(data, s)} acts={acts} />
    </MemoryRouter>,
  );
const bubble = () => screen.getByRole('tooltip');
const rot = /permanently loses 1 Toughness/;

describe("the word Nurgle's Rot says what the disease does", () => {
  it('in the spells and prayers of the warband', () => {
    show(carnival());
    const fold = document.querySelector<HTMLElement>('details[aria-label="Spells and prayers"]')!;
    fireEvent.click(within(fold).getByRole('button', { name: "Nurgle's Rot", hidden: true }));
    expect(bubble().textContent).toMatch(rot);
  });

  it("in the spell list on the Carnival Master's card", () => {
    show(carnival());
    const list = screen.getByRole('list', { name: 'Spell list: Nurgle Rituals' });
    fireEvent.click(within(list).getByRole('button', { name: "Nurgle's Rot" }));
    expect(bubble().textContent).toMatch(rot);
  });

  it('in the bubble of the spell he knows', () => {
    const s = carnival();
    s.models[0]!.spells = [{ name: "Nurgle's Rot (9)", red: 0 }];
    const spell = warriorFacts(ctx(s), s.models[0]!).spells[0]!;
    expect(spell.tips.map((t) => t.line)).toContain('Disease');
  });

  it("in the Plague Cart's rule about its Guardian, and once only on a Tainted One with the Blessing", () => {
    let s = carnival();
    s = core.addUnit(ctx(s), 'cart');
    s = structuredClone(core.addUnit(ctx(s), 'tainted'));
    const [, cart, tainted] = s.models;
    const guardian = warriorFacts(ctx(s), cart!).rules.find((f) => f.label === 'Guardian')!;
    expect(guardian.tips.map((t) => t.line)).toContain('Disease');
    tainted!.mut = ['Nurgles Fäule'];
    const blessing = warriorFacts(ctx(s), tainted!).mutations[0]!;
    // the Blessing's own text already says what the Rot does to its victim
    expect(blessing.tips).toHaveLength(1);
  });
});

describe('a creature a spell calls up is a word that shows it', () => {
  it("opens the Horror from the Seer's spell list", () => {
    let s = createWarband(data, 'maraudersofchaos', null, 'The Painted Men');
    s = structuredClone(core.addUnit(ctx(s), 'seer'));
    s.mark = 'eagle';
    show(s);
    const list = screen.getByRole('list', { name: /^Spell list:/ });
    fireEvent.click(within(list).getByRole('button', { name: 'Horror of Tzeentch' }));
    expect(bubble().textContent).toMatch(/Fire of Tzeentch/);
  });
});
