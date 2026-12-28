/* The switch of this device and the hint that is shown once. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/* what the device has stored is read once per visit: each test is a new visit */
async function visit() {
  vi.resetModules();
  return { ...(await import('./gestures.ts')), ...(await import('./SwipeHint.tsx')) };
}
const pointer = (coarse: boolean) =>
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: coarse && q === '(any-pointer: coarse)' }));

beforeEach(() => {
  localStorage.clear();
  pointer(true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the switch', () => {
  it('is on unless it was turned off, and stays off', async () => {
    const first = await visit();
    expect(first.readGestures()).toBe(true);
    first.setGestures(false);
    expect(localStorage.getItem('mordheim-gestures')).toBe('off');
    const second = await visit();
    expect(second.readGestures()).toBe(false);
    second.setGestures(true);
    expect(localStorage.getItem('mordheim-gestures')).toBeNull();
  });

  it('works for this visit where nothing can be stored', async () => {
    const { setGestures, useGestures } = await visit();
    const Shown = () => <p>{useGestures() ? 'on' : 'off'}</p>;
    render(<Shown />);
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    act(() => setGestures(false));
    set.mockRestore();
    expect(screen.getByText('off')).toBeTruthy();
  });
});

describe('the hint', () => {
  it('stands there until it is read, on this visit and the next', async () => {
    const { SwipeHint } = await visit();
    render(<SwipeHint />);
    expect(screen.getByRole('note').textContent).toContain(
      'Swipe a row: right for more, left for less, far left to remove.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('note')).toBeNull();
    cleanup();
    const next = await visit();
    render(<next.SwipeHint />);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('is not for a device without touch, nor with the gestures off', async () => {
    const { SwipeHint, setGestures } = await visit();
    pointer(false);
    render(<SwipeHint />);
    expect(screen.queryByRole('note')).toBeNull();
    cleanup();
    pointer(true);
    act(() => setGestures(false));
    render(<SwipeHint />);
    expect(screen.queryByRole('note')).toBeNull();
  });
});
