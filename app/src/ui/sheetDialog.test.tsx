/* The cross of a sheet and what the bar answers (review A8, B2). */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { polyfillDialog } from '../test/dialog.ts';
import { SheetDialog } from './SheetDialog.tsx';
import ui from './ui.module.css';
import { useSheet } from './useSheet.ts';

beforeAll(polyfillDialog);
afterEach(cleanup);

function Sample({ onOpen }: { onOpen?: (cross: HTMLButtonElement) => void }) {
  const { ref, open, close } = useSheet();
  const [error, setError] = useState(false);
  const [warned, setWarned] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          const show = ref.current!.showModal;
          ref.current!.showModal = function (this: HTMLDialogElement) {
            onOpen?.(this.querySelector('[data-sheet-close]')!);
            show.call(this);
          };
          open();
        }}
      >
        Open it
      </button>
      <SheetDialog dialogRef={ref} labelledBy="t">
        <div className={ui.page}>
          <h2 id="t">Sample</h2>
          <input aria-label="Field" onChange={() => setWarned(true)} />
          {warned && <p role="alert">Mind this.</p>}
          {error && <p role="alert">Not saved.</p>}
          <div className={ui.actions}>
            <button type="button" onClick={() => close()}>
              Cancel
            </button>
            <button type="button" onClick={() => setError(true)}>
              Save
            </button>
          </div>
        </div>
      </SheetDialog>
    </>
  );
}

describe('the frame of a sheet at work', () => {
  it('closes with the cross, and takes its step in the history away', async () => {
    render(<Sample />);
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }));
    const sheet = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Sample' });
    expect((history.state as Record<string, unknown>).mordheimSheet).toBe(true);
    const back = vi.spyOn(history, 'back');
    fireEvent.click(screen.getByRole('button', { name: 'Close sheet' }));
    expect(sheet.open).toBe(false);
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
  });

  it('leaves the first focus to what the sheet holds: the cross takes none while it opens', () => {
    const seen: boolean[] = [];
    render(<Sample onOpen={(c) => seen.push(c.disabled)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }));
    expect(seen).toEqual([true]);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Close sheet' }).disabled).toBe(false);
  });

  it('brings the answer to a press in the bar into view, and nothing that comes up while one writes', async () => {
    const shown: string[] = [];
    const proto = Element.prototype as { scrollIntoView?: unknown };
    const before = proto.scrollIntoView;
    proto.scrollIntoView = function (this: Element) {
      shown.push(this.textContent);
    };
    try {
      render(<Sample />);
      fireEvent.click(screen.getByRole('button', { name: 'Open it' }));
      await act(async () => {
        fireEvent.change(screen.getByLabelText('Field'), { target: { value: 'x' } });
      });
      expect(screen.getByText('Mind this.')).toBeTruthy();
      expect(shown).toEqual([]);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      });
      expect(shown).toEqual(['Not saved.']);
    } finally {
      proto.scrollIntoView = before;
    }
  });
});
