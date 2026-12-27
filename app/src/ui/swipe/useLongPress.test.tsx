/* Holding: half a second in one place, with a finger or a pen. */
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onPhone, point, type Kind } from '../../test/finger.ts';
import { useLongPress } from './useLongPress.ts';

let held = 0;
let clicks = 0;

function Row({ live = true }: { live?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLongPress(ref, live, () => held++);
  return (
    <>
      <div ref={ref} data-testid="row">
        Marksmen <input aria-label="Name" />
      </div>
      <button type="button" onClick={() => clicks++}>
        Elsewhere
      </button>
    </>
  );
}
const start = (live?: boolean) => {
  render(<Row live={live} />);
  const row = screen.getByTestId('row');
  onPhone(row);
  return row;
};
const down = (el: Element, kind: Kind = 'touch') => point(el, 'pointerDown', { x: 100, y: 140 }, kind);

beforeEach(() => {
  vi.useFakeTimers();
  held = 0;
  clicks = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('a hold', () => {
  it('comes after 500 ms, once, for a finger and for a pen', () => {
    const row = start();
    down(row);
    vi.advanceTimersByTime(499);
    expect(held).toBe(0);
    vi.advanceTimersByTime(1);
    expect(held).toBe(1);
    vi.advanceTimersByTime(2000);
    point(row, 'pointerUp', { x: 100, y: 140 });
    down(row, 'pen');
    vi.advanceTimersByTime(500);
    expect(held).toBe(2);
  });

  it.each<[string, (row: Element) => void]>([
    ['moving 10 px', (row) => point(row, 'pointerMove', { x: 100, y: 150 })],
    ['lifting', (row) => point(row, 'pointerUp', { x: 100, y: 140 })],
    ['the browser taking the touch', (row) => point(row, 'pointerCancel', { x: 100, y: 140 })],
    ['scrolling', () => fireEvent.scroll(document.body)],
    [
      'a second finger',
      () => point(document.body, 'pointerDown', { x: 200, y: 400 }, 'touch', { pointerId: 2, isPrimary: false }),
    ],
  ])('%s ends it', (_, what) => {
    const row = start();
    down(row);
    vi.advanceTimersByTime(300);
    what(row);
    vi.advanceTimersByTime(1000);
    expect(held).toBe(0);
  });

  it('a finger may tremble', () => {
    const row = start();
    down(row);
    point(row, 'pointerMove', { x: 107, y: 133 });
    vi.advanceTimersByTime(500);
    expect(held).toBe(1);
  });

  it('is not for a mouse, not in a field, and not where it is off', () => {
    const row = start();
    down(row, 'mouse');
    vi.advanceTimersByTime(1000);
    down(screen.getByLabelText('Name'));
    vi.advanceTimersByTime(1000);
    cleanup();
    down(start(false));
    vi.advanceTimersByTime(1000);
    expect(held).toBe(0);
  });

  it('swallows the click of its release, wherever it lands and however late, and none after that', () => {
    const row = start();
    const other = screen.getByRole('button', { name: 'Elsewhere' });
    down(row);
    vi.advanceTimersByTime(3000);
    point(row, 'pointerUp', { x: 100, y: 140 });
    fireEvent.click(other);
    expect(clicks).toBe(0);
    fireEvent.click(other);
    expect(clicks).toBe(1);
    down(row);
    vi.advanceTimersByTime(600);
    point(row, 'pointerUp', { x: 100, y: 140 });
    vi.advanceTimersByTime(401);
    fireEvent.click(other);
    expect(clicks).toBe(2);
  });
});

describe('the browser’s own menu', () => {
  const opens = (el: Element, kind: Kind) => {
    down(el, kind);
    const e = createEvent.contextMenu(el, { cancelable: true });
    fireEvent(el, e);
    point(el, 'pointerUp', { x: 100, y: 140 }, kind);
    return !e.defaultPrevented;
  };

  it('does not open under a finger, but under a mouse, and in a field, where one pastes', () => {
    const row = start();
    expect(opens(row, 'touch')).toBe(false);
    expect(opens(row, 'mouse')).toBe(true);
    expect(opens(screen.getByLabelText('Name'), 'touch')).toBe(true);
  });
});
