/* Pulling a sheet down by its handle: far enough or with a flick it closes, else it goes back. Only a sheet one reads, never with a
   mouse, and not where the gestures are off. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { polyfillDialog } from '../test/dialog.ts';
import { point, pullOver, type Kind } from '../test/finger.ts';
import { SheetDialog } from './SheetDialog.tsx';
import { setGestures } from './swipe/gestures.ts';
import { useSheet } from './useSheet.ts';

beforeAll(polyfillDialog);
afterEach(async () => {
  cleanup();
  fireEvent.pointerDown(window); // a new touch: the click after the pull is no longer waited for
  act(() => setGestures(true));
  await waitFor(() => expect(history.state?.mordheimSheet).toBeFalsy());
});

function Sample({ outside }: { outside: boolean }) {
  const { ref, open } = useSheet('sample', { outside });
  return (
    <>
      <button type="button" onClick={open}>
        Open it
      </button>
      <SheetDialog dialogRef={ref} labelledBy="t">
        <h2 id="t">Sample</h2>
      </SheetDialog>
    </>
  );
}

function opened(outside = true) {
  render(<Sample outside={outside} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open it' }));
  const sheet = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Sample' });
  return { sheet, handle: sheet.querySelector('[data-sheet-handle]')! };
}
/** Down at 100, `dy` px further within `ms`, and up. */
const pull = (el: Element, dy: number, ms = 1000, kind: Kind = 'touch') =>
  pullOver(
    el,
    [
      { x: 180, y: 100 },
      { x: 180, y: 100 + dy / 2, t: ms / 2 },
      { x: 180, y: 100 + dy, t: ms },
    ],
    kind,
  );
const shut = async (sheet: HTMLDialogElement) => {
  fireEvent.click(sheet.querySelector('[data-sheet-close]')!);
  await waitFor(() => expect(sheet.open).toBe(false));
};

describe('the handle of a sheet', () => {
  it('is the first thing in it, and nothing for a screen reader', async () => {
    const { sheet, handle } = opened();
    expect(sheet.firstElementChild).toBe(handle);
    expect(handle.getAttribute('aria-hidden')).toBe('true');
    expect(sheet.dataset.outside).toBe('');
    await shut(sheet);
  });

  it.each(['touch', 'pen'] as const)('closes it when pulled 96 px down (%s), and takes one step back', (kind) => {
    const back = vi.spyOn(history, 'back');
    const { sheet, handle } = opened();
    pull(handle, 96, 1000, kind);
    expect(sheet.open).toBe(false);
    expect(back).toHaveBeenCalledTimes(1);
    expect(sheet.style.transform).toBe('');
    back.mockRestore();
  });

  it.each([
    ['closes with a flick of 24 px', 24, 40, false],
    ['stays after a flick of 23 px', 23, 40, true],
    ['stays when pulled 95 px slowly', 95, 1000, true],
    ['stays when pushed up', -150, 100, true],
  ])('%s', async (_, dy, ms, open) => {
    const { sheet, handle } = opened();
    pull(handle, dy, ms);
    expect(sheet.open).toBe(open);
    expect(sheet.style.transform).toBe('');
    if (open) await shut(sheet);
  });

  it('follows the finger down, not up', async () => {
    const { sheet, handle } = opened();
    point(handle, 'pointerDown', { x: 180, y: 100 });
    point(handle, 'pointerMove', { x: 180, y: 160, t: 200 });
    expect(sheet.style.transform).toBe('translateY(60px)');
    point(handle, 'pointerMove', { x: 180, y: 40, t: 400 });
    expect(sheet.style.transform).toBe('');
    point(handle, 'pointerUp', { x: 180, y: 40, t: 500 });
    await shut(sheet);
  });

  it('is no flick when the finger rests before it lets go', async () => {
    const { sheet, handle } = opened();
    point(handle, 'pointerDown', { x: 180, y: 100 });
    point(handle, 'pointerMove', { x: 180, y: 160, t: 50 });
    point(handle, 'pointerUp', { x: 180, y: 160, t: 400 });
    expect(sheet.open).toBe(true);
    await shut(sheet);
  });

  it('lets go of the sheet when the system takes the touch', async () => {
    const { sheet, handle } = opened();
    point(handle, 'pointerDown', { x: 180, y: 100 });
    point(handle, 'pointerMove', { x: 180, y: 300, t: 200 });
    point(handle, 'pointerCancel', { x: 180, y: 300, t: 210 });
    point(handle, 'pointerUp', { x: 180, y: 300, t: 220 });
    expect(sheet.open).toBe(true);
    expect(sheet.style.transform).toBe('');
    await shut(sheet);
  });

  it('does nothing with a mouse', async () => {
    const { sheet, handle } = opened();
    pull(handle, 200, 1000, 'mouse');
    expect(sheet.open).toBe(true);
    await shut(sheet);
  });

  it('never closes a sheet one writes in', async () => {
    const { sheet, handle } = opened(false);
    expect(sheet.dataset.outside).toBeUndefined();
    pull(handle, 200);
    expect(sheet.open).toBe(true);
    await shut(sheet);
  });

  it('is not there where the gestures are off, and works again once they are on', async () => {
    act(() => setGestures(false));
    const { sheet, handle } = opened();
    expect(handle).toBeNull();
    act(() => setGestures(true));
    pull(sheet.querySelector('[data-sheet-handle]')!, 150);
    expect(sheet.open).toBe(false);
  });
});
