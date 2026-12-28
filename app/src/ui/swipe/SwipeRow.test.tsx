/* The row of a list with its gestures: what the strip says, what letting go calls, its menu and its question. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { polyfillDialog } from '../../test/dialog.ts';
import { onPhone, point, pullOver, type At, type Kind } from '../../test/finger.ts';
import { setGestures } from './gestures.ts';
import { SwipeRow, type SwipeRowProps } from './SwipeRow.tsx';

beforeAll(polyfillDialog);

let done: string[] = [];
const quick = (label: string, short?: string) => ({ label, short, run: () => void done.push(label) });
const MORE = quick('+ 1 man · 25 gc', '+1 man');
const LESS = quick('− 1 man', '−1 man');
const GONE = { ...quick('Dismiss the group'), safe: 'undo' as const };

const row = (p: Partial<SwipeRowProps> = {}) => (
  <SwipeRow name="Marksmen" head={<button type="button">Marksmen ×3</button>} {...p}>
    <p>The card</p>
  </SwipeRow>
);
function start(p: Partial<SwipeRowProps> = {}) {
  const view = render(<ul>{row(p)}</ul>);
  const li = view.container.querySelector('li')!;
  const head = li.firstElementChild!;
  onPhone(head);
  return { ...view, li, head };
}
const strip = (head: Element) => head.querySelector('[aria-hidden="true"]');
const across = (...xs: number[]): At[] => xs.map((x, i) => ({ x, y: 140, t: i * 300 }));
/** Pulls without letting go and gives what the strip says. */
function pullTo(head: Element, from: number, to: number) {
  point(head, 'pointerDown', { x: from, y: 140 });
  point(head, 'pointerMove', { x: to, y: 140, t: 300 });
  const s = strip(head)!;
  const said = [s.getAttribute('data-tone'), s.textContent];
  point(head, 'pointerCancel', { x: to, y: 140 });
  return said;
}
async function holdOn(head: Element, kind: Kind = 'touch') {
  vi.useFakeTimers();
  point(head, 'pointerDown', { x: 100, y: 140 }, kind);
  act(() => vi.advanceTimersByTime(600));
  point(head, 'pointerUp', { x: 100, y: 140 }, kind);
  act(() => vi.advanceTimersByTime(500));
  vi.useRealTimers();
}

beforeEach(() => {
  done = [];
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setGestures(true);
});

describe('a row', () => {
  it('gives the outer element what belongs to it, and moves its head alone', () => {
    const ref = createRef<HTMLLIElement>();
    const { li, head } = start({
      ref,
      className: 'row',
      'aria-current': 'true',
      ...{ 'data-kind': 'hench' },
      more: MORE,
    });
    expect(ref.current).toBe(li);
    expect([li.className, li.dataset.kind, li.getAttribute('aria-current')]).toEqual(['row', 'hench', 'true']);
    expect(li.hasAttribute('data-swipe-row')).toBe(true);
    expect(within(head as HTMLElement).queryByText('The card')).toBeNull();
    expect(screen.getByText('The card').parentElement).toBe(li);
  });

  it('can be a <div>', () => {
    const { container } = render(row({ as: 'div', more: MORE }));
    expect(container.firstElementChild!.tagName).toBe('DIV');
  });

  it('calls the action of the zone it is let go in', () => {
    const { head } = start({ more: MORE, less: LESS, gone: GONE });
    pullOver(head, across(50, 140));
    pullOver(head, across(310, 220));
    pullOver(head, across(310, 80));
    expect(done).toEqual([MORE.label, LESS.label, GONE.label]);
  });

  it('takes the action as it is now, not as it was when the finger came down', () => {
    const { head, rerender } = start({ more: MORE });
    point(head, 'pointerDown', { x: 50, y: 140 });
    point(head, 'pointerMove', { x: 140, y: 140, t: 300 });
    rerender(<ul>{row({ more: quick('newer') })}</ul>);
    point(head, 'pointerUp', { x: 140, y: 140, t: 600 });
    expect(done).toEqual(['newer']);
  });

  it('under a mouse there is neither strip nor action', async () => {
    const { head } = start({ more: MORE, gone: GONE });
    point(head, 'pointerDown', { x: 310, y: 140 }, 'mouse');
    point(head, 'pointerMove', { x: 80, y: 140, t: 300 }, 'mouse');
    expect(strip(head)).toBeNull();
    point(head, 'pointerUp', { x: 80, y: 140, t: 300 }, 'mouse');
    await holdOn(head, 'mouse');
    expect(done).toEqual([]);
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
  });

  it.each<[string, Partial<SwipeRowProps>, boolean]>([
    ['without an action', {}, true],
    ['with the gestures off', { more: MORE, less: LESS, gone: GONE, menu: [quick('Rename')] }, false],
  ])('%s it is head and card and nothing else', async (_, props, on) => {
    setGestures(on);
    const { li, head } = start(props);
    expect(li.hasAttribute('data-swipe-row')).toBe(false);
    pullOver(head, across(50, 140));
    pullOver(head, across(310, 80));
    await holdOn(head);
    expect(done).toEqual([]);
    expect(strip(head)).toBeNull();
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
  });
});

describe('the strip', () => {
  it('names the action one is in, and before that in a muted colour the next one', () => {
    const { head } = start({ more: MORE, less: LESS, gone: GONE });
    expect(pullTo(head, 50, 90)).toEqual(['next', '+1 man']);
    expect(pullTo(head, 50, 140)).toEqual(['more', '+1 man']);
    expect(pullTo(head, 310, 270)).toEqual(['next', '−1 man']);
    expect(pullTo(head, 310, 220)).toEqual(['less', '−1 man']);
    expect(pullTo(head, 310, 80)).toEqual(['gone', 'Dismiss the group']);
  });

  it('takes the full name where there is no short one, and says to go on where only "gone" lies', () => {
    const { head } = start({ more: quick('Favourite'), gone: GONE });
    expect(pullTo(head, 50, 140)).toEqual(['more', 'Favourite']);
    expect(pullTo(head, 310, 270)).toEqual(['next', 'Keep pulling to remove']);
    expect(pullTo(head, 310, 180)).toEqual(['next', 'Keep pulling to remove']);
    expect(pullTo(head, 310, 80)).toEqual(['gone', 'Dismiss the group']);
  });

  it('says nothing where no action lies', () => {
    const { head } = start({ more: MORE });
    expect(pullTo(head, 310, 80)).toEqual(['next', '']);
  });

  it('is gone once the row is back', () => {
    vi.useFakeTimers();
    const { head } = start({ more: MORE });
    pullOver(head, across(50, 140));
    expect(strip(head)).not.toBeNull();
    act(() => vi.advanceTimersByTime(150));
    expect(strip(head)).toBeNull();
  });
});

describe('the question of a row', () => {
  const OUT = { ...quick('Take out'), safe: 'none' as const };

  it('comes when nothing else catches a slip; only its button takes the row away', async () => {
    const { head } = start({ gone: OUT });
    pullOver(head, across(310, 80));
    const sheet = screen.getByRole('dialog', { name: 'Take out?' });
    expect(within(sheet).getByText('Marksmen')).toBeTruthy();
    expect(done).toEqual([]);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(history.state?.mordheimSheet).toBeFalsy());
    expect(done).toEqual([]);
    // and it asks again the next time
    pullOver(head, across(310, 80));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Take out?' })).getByRole('button', { name: 'Take out' }),
    );
    await waitFor(() => expect(done).toEqual(['Take out']));
  });

  it.each(['undo', 'asks'] as const)('does not come where the action has its own (%s)', (safe) => {
    const { head } = start({ gone: { ...OUT, safe } });
    pullOver(head, across(310, 80));
    expect(done).toEqual(['Take out']);
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
  });
});

describe('holding a row', () => {
  it('opens its menu; moving the finger on after that pulls nothing', () => {
    vi.useFakeTimers();
    const { head } = start({ more: MORE, gone: GONE });
    point(head, 'pointerDown', { x: 50, y: 140 });
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole('dialog', { name: 'Marksmen' })).toBeTruthy();
    point(head, 'pointerMove', { x: 140, y: 140, t: 700 });
    expect(strip(head)).toBeNull();
    point(head, 'pointerUp', { x: 140, y: 140, t: 900 });
    expect(done).toEqual([]);
  });

  it('works for a row that only has a menu', async () => {
    const { head } = start({ menu: [quick('Rename')] });
    await holdOn(head);
    expect(
      within(screen.getByRole('dialog', { name: 'Marksmen' })).getByRole('button', { name: 'Rename' }),
    ).toBeTruthy();
  });
});
