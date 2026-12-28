/* The pull as pointer events come in: what a finger and a pen do, and that a mouse does nothing. */
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onPhone, point, pullOver, type At } from '../../test/finger.ts';
import { useSwipe, type Pull } from './useSwipe.ts';
import type { Has } from './zones.ts';

const ALL: Has = { right: true, left: true, farLeft: true };
let done: string[] = [];
let pulls: (Pull | null)[] = [];
let clicks = 0;
let drop = () => {};

function Row({ has = ALL }: { has?: Has }) {
  const ref = useRef<HTMLDivElement>(null);
  const stop = useSwipe(ref, has, { pull: (p) => pulls.push(p), act: (z) => done.push(z) });
  return (
    <div ref={ref} data-testid="row">
      <button type="button" onClick={() => clicks++}>
        Marksmen
      </button>
      <input aria-label="Name" />
      <span data-no-swipe="">scale</span>
      <button type="button" onClick={stop} ref={() => void (drop = stop)}>
        Drop
      </button>
    </div>
  );
}

const start = (has?: Has) => {
  const view = render(<Row has={has} />);
  const row = screen.getByTestId('row');
  onPhone(row);
  return { ...view, row };
};
const across = (...xs: number[]): At[] => xs.map((x, i) => ({ x, y: 140, t: i * 200 }));

beforeEach(() => {
  done = [];
  pulls = [];
  clicks = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'vibrate');
});

describe('a pull', () => {
  it.each([
    ['90 px to the right', across(50, 90, 140), ['right']],
    ['90 px to the left', across(310, 260, 220), ['left']],
    ['230 px to the left', across(310, 200, 80), ['farLeft']],
    ['230 px to the left, back to 40, let go', across(310, 200, 80, 200, 270), []],
    [
      'a flick: 40 px in 30 ms',
      [
        { x: 50, y: 140, t: 0 },
        { x: 65, y: 140, t: 15 },
        { x: 90, y: 140, t: 30 },
      ],
      ['right'],
    ],
    ['40 px, slowly', across(50, 70, 90), []],
    ['begun 10 px from the left side', across(10, 60, 120), []],
    ['begun 10 px from the right side', across(350, 200, 80), []],
    [
      'down over the row',
      [
        { x: 100, y: 140 },
        { x: 104, y: 160, t: 50 },
        { x: 220, y: 260, t: 300 },
      ],
      [],
    ],
    [
      'first across, then up: it stays the row’s',
      [
        { x: 50, y: 140 },
        { x: 70, y: 138, t: 50 },
        { x: 140, y: 20, t: 300 },
      ],
      ['right'],
    ],
  ] as [string, At[], string[]][])('%s', (_, way, zones) => {
    const { row } = start();
    pullOver(row, way);
    expect(done).toEqual(zones);
    expect(row.dataset.swiping).toBeUndefined();
  });

  it('a pen pulls like a finger, a mouse never', () => {
    const { row } = start();
    pullOver(row, across(50, 90, 140), 'pen');
    expect(done).toEqual(['right']);
    point(row, 'pointerDown', { x: 50, y: 140 }, 'mouse');
    point(row, 'pointerMove', { x: 140, y: 140, t: 100 }, 'mouse');
    expect(row.dataset.swiping).toBeUndefined();
    point(row, 'pointerUp', { x: 140, y: 140, t: 100 }, 'mouse');
    expect(done).toEqual(['right']);
  });

  it('a finger that rests before it lifts did not flick', () => {
    const { row } = start();
    point(row, 'pointerDown', { x: 50, y: 140 });
    point(row, 'pointerMove', { x: 90, y: 140, t: 30 });
    point(row, 'pointerUp', { x: 90, y: 140, t: 600 });
    expect(done).toEqual([]);
  });

  it('shows on the row how far it is and in which zone, and buzzes at each threshold', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    const { row } = start();
    point(row, 'pointerDown', { x: 310, y: 140 });
    expect(row.dataset.swiping).toBeUndefined();
    point(row, 'pointerMove', { x: 280, y: 140, t: 100 });
    expect([row.dataset.swiping, row.dataset.zone, row.style.getPropertyValue('--dx')]).toEqual(['', 'none', '-30px']);
    expect(vibrate).not.toHaveBeenCalled();
    point(row, 'pointerMove', { x: 210, y: 140, t: 200 });
    expect([row.dataset.zone, row.style.getPropertyValue('--dx')]).toEqual(['left', '-100px']);
    point(row, 'pointerMove', { x: 200, y: 140, t: 300 });
    point(row, 'pointerMove', { x: 90, y: 140, t: 400 });
    expect(row.dataset.zone).toBe('farLeft');
    expect(vibrate.mock.calls).toEqual([[8], [8]]);
    point(row, 'pointerUp', { x: 90, y: 140, t: 700 });
    expect([row.dataset.zone, row.style.getPropertyValue('--dx')]).toEqual([undefined, '0px']);
    expect(pulls).toEqual([
      { side: 'left', zone: 'none' },
      { side: 'left', zone: 'left' },
      { side: 'left', zone: 'farLeft' },
      null,
    ]);
  });
});

describe('what is no gesture', () => {
  it('a touch that begins in a field or where the row says so', () => {
    const { row } = start();
    for (const el of [screen.getByLabelText('Name'), screen.getByText('scale')]) {
      point(el, 'pointerDown', { x: 50, y: 140 });
      point(row, 'pointerMove', { x: 140, y: 140, t: 100 });
      expect(row.dataset.swiping).toBeUndefined();
      point(row, 'pointerUp', { x: 140, y: 140, t: 100 });
    }
    expect(done).toEqual([]);
  });

  it.each([
    ['the browser takes the touch', (row: Element) => point(row, 'pointerCancel', { x: 140, y: 140 })],
    ['the capture is lost', (row: Element) => point(row, 'lostPointerCapture', { x: 140, y: 140 })],
    [
      'a second finger comes down elsewhere',
      () => point(document.body, 'pointerDown', { x: 200, y: 400 }, 'touch', { pointerId: 2, isPrimary: false }),
    ],
    ['the hold has taken it', () => drop()],
  ])('%s: the row goes back, nothing runs', (_, what) => {
    const { row } = start();
    point(row, 'pointerDown', { x: 50, y: 140 });
    point(row, 'pointerMove', { x: 140, y: 140, t: 200 });
    expect(row.dataset.zone).toBe('right');
    what(row);
    expect([row.dataset.swiping, row.style.getPropertyValue('--dx')]).toEqual([undefined, '0px']);
    point(row, 'pointerUp', { x: 140, y: 140, t: 300 });
    expect(done).toEqual([]);
  });

  it('goes on when what lay under the finger loses its capture to the row', () => {
    const { row } = start();
    const button = screen.getByRole('button', { name: 'Marksmen' });
    point(button, 'pointerDown', { x: 50, y: 140 });
    point(button, 'pointerMove', { x: 140, y: 140, t: 200 });
    point(button, 'lostPointerCapture', { x: 140, y: 140 });
    expect(row.dataset.zone).toBe('right');
    point(row, 'pointerUp', { x: 140, y: 140, t: 300 });
    expect(done).toEqual(['right']);
  });

  it('a row without actions leaves the touch alone', () => {
    const { row } = start({ right: false, left: false, farLeft: false });
    pullOver(row, across(310, 200, 80));
    expect(pulls).toEqual([]);
    expect(row.style.getPropertyValue('--dx')).toBe('');
  });

  it('stops listening when it leaves the page', () => {
    const { row, unmount } = start();
    unmount();
    pullOver(row, across(50, 90, 140));
    expect(done).toEqual([]);
  });
});

describe('what the browser would do beside it', () => {
  const moved = (row: Element) => {
    const e = createEvent.touchMove(row, { cancelable: true });
    fireEvent(row, e);
    return e.defaultPrevented;
  };

  it('the page does not scroll once the pull is ours, and does before and otherwise', () => {
    const { row } = start();
    point(row, 'pointerDown', { x: 50, y: 140 });
    expect(moved(row)).toBe(false);
    point(row, 'pointerMove', { x: 80, y: 140, t: 50 });
    expect(moved(row)).toBe(true);
    point(row, 'pointerUp', { x: 80, y: 140, t: 300 });
    point(row, 'pointerDown', { x: 50, y: 140 });
    point(row, 'pointerMove', { x: 52, y: 180, t: 50 });
    expect(moved(row)).toBe(false);
  });

  it('the click after a pull is swallowed, once and for 400 ms; a tap is a click', () => {
    vi.useFakeTimers();
    const { row } = start();
    const button = screen.getByRole('button', { name: 'Marksmen' });
    pullOver(button, across(50, 90, 140), 'pen');
    fireEvent.click(button);
    expect(clicks).toBe(0);
    fireEvent.click(button);
    expect(clicks).toBe(1);
    pullOver(row, across(50, 90, 140));
    vi.advanceTimersByTime(401);
    fireEvent.click(button);
    expect(clicks).toBe(2);
    // a tap right after a pull is meant
    pullOver(row, across(50, 90, 140));
    pullOver(button, [{ x: 60, y: 140 }]);
    fireEvent.click(button);
    expect(clicks).toBe(3);
  });

  it('a link under a pen is not dragged away, under a mouse it is', () => {
    const { row } = start();
    const dragged = (kind: 'pen' | 'mouse') => {
      point(row, 'pointerDown', { x: 50, y: 140 }, kind);
      const e = createEvent.dragStart(row, { cancelable: true });
      fireEvent(row, e);
      point(row, 'pointerUp', { x: 50, y: 140 }, kind);
      return !e.defaultPrevented;
    };
    expect(dragged('pen')).toBe(false);
    expect(dragged('mouse')).toBe(true);
  });
});
