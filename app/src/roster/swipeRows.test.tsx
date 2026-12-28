/* The roster's rows under a finger: a unit's row, a man of a group and a lasting effect of the card. */
import * as core from '@mordheim/core';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { data } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { onPhone, pullOver, type At } from '../test/finger.ts';
import { HINT_KEY } from '../ui/swipe/gestures.ts';
import { Board } from './Board.tsx';
import { Detail, type UnitActs } from './Detail.tsx';
import { createWarband, rosterView } from './view.ts';

beforeAll(polyfillDialog);
afterEach(cleanup);
beforeEach(() => localStorage.setItem(HINT_KEY, 'seen'));

const ctx = (s: core.WarbandState) => core.ctxOf(data, s);

/** A Captain and a group of `men` Warriors, the first of them with a lasting effect. */
function band(men = 2) {
  let s = createWarband(data, 'merc', null, 'The Grey Company');
  s = core.addUnit(ctx(s), 'capt');
  s = core.addUnit(ctx(s), 'warr');
  s = core.setQty(ctx(s), s.models[1]!.uid, men);
  s = core.addEffect(ctx(s), { kind: 'model', uid: s.models[1]!.uid, man: 0 }, { key: 'nurgles-rot' });
  return rosterView(data, s);
}

const acts = (over: Partial<UnitActs> = {}): UnitActs => ({
  xp: vi.fn(),
  setXp: vi.fn(),
  advance: vi.fn(),
  injury: vi.fn(),
  rename: vi.fn(),
  editName: vi.fn(),
  nameLabel: 'Name of the group',
  nameValue: '',
  story: '/story',
  card: '/card',
  taken: null,
  chaos: [],
  leave: { label: 'Remove from the roster', run: vi.fn() },
  ...over,
});

const way = (...xs: number[]): At[] => xs.map((x, i) => ({ x, y: 140, t: i * 300 }));
const right = way(40, 130);
const farLeft = way(300, 60);
/** The head of the row that holds `el`, as wide as on a phone. */
function headOf(el: Element) {
  const head = el.closest('[data-swipe-head]')!;
  onPhone(head);
  return head;
}

describe('the rows of the board', () => {
  const show = (over?: Partial<UnitActs>) =>
    render(
      <MemoryRouter>
        <Board v={band()} acts={over ? () => acts(over) : undefined} />
      </MemoryRouter>,
    );
  const captain = () => screen.getByRole('button', { name: /^Mercenary Captain/ });

  it('take a pull, which calls what the roster gave the unit', () => {
    const more = vi.fn();
    const gone = vi.fn();
    show({
      quick: {
        more: { label: 'Experience +1', run: more },
        gone: { label: 'Remove', run: gone, safe: 'undo' },
      },
    });
    pullOver(headOf(captain()), right);
    expect(more).toHaveBeenCalledOnce();
    pullOver(headOf(captain()), farLeft);
    expect(gone).toHaveBeenCalledOnce();
  });

  it('are only read in another warband', () => {
    show();
    expect(document.querySelector('[data-swipe-row]')).toBeNull();
  });
});

describe('a man of a group on the card', () => {
  const show = (men: number, dismissMan?: (i: number) => void) => {
    const w = band(men).henchmen[0]!;
    render(
      <MemoryRouter>
        <Detail u={w} tab="overview" acts={acts({ dismissMan, man: vi.fn() })} />
      </MemoryRouter>,
    );
    return { w, list: screen.getByRole('list', { name: `Men of ${w.name}` }) };
  };

  it('goes with a long pull', () => {
    const dismiss = vi.fn();
    const { w, list } = show(3, dismiss);
    expect(list.querySelectorAll('[data-swipe-row]')).toHaveLength(3);
    pullOver(headOf(within(list).getByRole('button', { name: `${w.men[1]!.name}: name or dismiss` })), farLeft);
    expect(dismiss).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('stays where he is the only one, or where nobody may be dismissed', () => {
    const one = show(1, vi.fn()).list;
    expect(one.querySelector('[data-swipe-row]')).toBeNull();
    cleanup();
    expect(show(3).list.querySelector('[data-swipe-row]')).toBeNull();
  });
});

describe('a lasting effect on the card', () => {
  it('is removed with a long pull, and only read without the action', () => {
    const w = band().henchmen[0]!;
    const removeEffect = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <Detail u={w} tab="skills" acts={acts({ removeEffect })} />
      </MemoryRouter>,
    );
    const list = () => screen.getByRole('list', { name: `Lasting effects of ${w.name}` });
    pullOver(headOf(within(list()).getByText(/Nurgle's Rot/)), farLeft);
    expect(removeEffect).toHaveBeenCalledExactlyOnceWith(w.effects[0]!.id);
    rerender(
      <MemoryRouter>
        <Detail u={w} tab="skills" />
      </MemoryRouter>,
    );
    expect(list().querySelector('[data-swipe-row]')).toBeNull();
  });
});
