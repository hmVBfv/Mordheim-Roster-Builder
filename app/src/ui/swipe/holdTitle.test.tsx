/* Holding what has a hint: its `title` shows in a bubble, for a finger or a pen only. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { point, type Kind } from '../../test/finger.ts';
import { startHoldTitle } from './holdTitle.ts';

const SWORD = 'Parry: when hit, roll a D6.';
let clicks = 0;
let stop: () => void;

function Page() {
  return (
    <>
      <button type="button" title={SWORD} onClick={() => clicks++}>
        <span>Sword</span>
      </button>
      <button type="button" onClick={() => clicks++}>
        No hint
      </button>
      <ul>
        <li data-swipe-row="">
          <div data-swipe-head="">
            <span title="In the row">Marksmen</span>
          </div>
          <span title="On the open card">Card</span>
        </li>
      </ul>
      <input title="Your name" aria-label="Name" />
      <dialog open>
        <span title="Inside a sheet">Lead</span>
      </dialog>
    </>
  );
}

const down = (el: Element, kind: Kind = 'touch', more: PointerEventInit = {}) =>
  point(el, 'pointerDown', { x: 100, y: 140 }, kind, more);
const up = (el: Element, kind: Kind = 'touch') => point(el, 'pointerUp', { x: 100, y: 140 }, kind);
const bubble = () => screen.queryByRole('tooltip');
const wait = (ms: number) => vi.advanceTimersByTime(ms);
const sword = () => screen.getByRole('button', { name: 'Sword' });
/** Holds a finger on it until the bubble is due, and lifts it. */
function holdOn(el: Element, kind: Kind = 'touch') {
  down(el, kind);
  wait(500);
  up(el, kind);
}

beforeEach(() => {
  vi.useFakeTimers();
  clicks = 0;
  stop = startHoldTitle();
  render(<Page />);
});
afterEach(() => {
  stop();
  cleanup();
  vi.useRealTimers();
});

describe('holding what has a hint', () => {
  it.each(['touch', 'pen'] as const)('shows the hint after half a second with a %s', (kind) => {
    down(sword().firstElementChild!, kind);
    wait(499);
    expect(bubble()).toBeNull();
    wait(1);
    expect(bubble()!.textContent).toBe(SWORD);
    expect(bubble()!.parentElement).toBe(document.body);
  });

  it('the click that follows the release does not count, the next tap does', () => {
    holdOn(sword());
    fireEvent.click(sword());
    expect(clicks).toBe(0);
    wait(1000);
    down(sword());
    up(sword());
    fireEvent.click(sword());
    expect(clicks).toBe(1);
  });

  it('a short tap is a tap, and shows nothing', () => {
    down(sword());
    wait(200);
    up(sword());
    fireEvent.click(sword());
    wait(2000);
    expect(bubble()).toBeNull();
    expect(clicks).toBe(1);
  });

  it('a mouse does nothing', () => {
    holdOn(sword(), 'mouse');
    wait(2000);
    expect(bubble()).toBeNull();
  });

  it('a finger that moves ten pixels, the page that scrolls, a cancelled touch and a second finger are something else', () => {
    down(sword());
    point(sword(), 'pointerMove', { x: 100, y: 150 });
    wait(600);
    expect(bubble()).toBeNull();

    down(sword());
    fireEvent.scroll(document);
    wait(600);
    expect(bubble()).toBeNull();

    down(sword());
    point(sword(), 'pointerCancel', { x: 100, y: 140 });
    wait(600);
    expect(bubble()).toBeNull();

    down(sword());
    down(screen.getByRole('button', { name: 'No hint' }), 'touch', { isPrimary: false, pointerId: 2 });
    wait(600);
    expect(bubble()).toBeNull();
  });

  it('a move under ten pixels is still a hold', () => {
    down(sword());
    point(sword(), 'pointerMove', { x: 106, y: 146 });
    wait(500);
    expect(bubble()).not.toBeNull();
  });

  it('goes at the next touch, when the page scrolls and after four seconds', () => {
    holdOn(sword());
    down(screen.getByRole('button', { name: 'No hint' }));
    expect(bubble()).toBeNull();

    holdOn(sword());
    fireEvent.scroll(document);
    expect(bubble()).toBeNull();

    holdOn(sword());
    wait(3999);
    expect(bubble()).not.toBeNull();
    wait(1);
    expect(bubble()).toBeNull();
  });

  it('in the head of a row the hold is the menu’s; on its opened card the hint shows', () => {
    holdOn(screen.getByText('Marksmen'));
    expect(bubble()).toBeNull();
    holdOn(screen.getByText('Card'));
    expect(bubble()!.textContent).toBe('On the open card');
  });

  it('a field keeps its own hold', () => {
    holdOn(screen.getByRole('textbox', { name: 'Name' }));
    expect(bubble()).toBeNull();
  });

  it('in a sheet the bubble is drawn into the sheet', () => {
    holdOn(screen.getByText('Lead'));
    expect(bubble()!.parentElement!.tagName).toBe('DIALOG');
  });

  it('the browser’s own menu stays away for a finger, not for a mouse', () => {
    down(sword());
    expect(fireEvent.contextMenu(sword())).toBe(false);
    up(sword());
    down(sword(), 'mouse');
    expect(fireEvent.contextMenu(sword())).toBe(true);
  });
});
