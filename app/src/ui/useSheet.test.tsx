/* A sheet over a sheet – the menu or the question of a row in an open sheet: closing the upper one, by whichever way, leaves the lower
   one open; every sheet takes only its own step in the history away. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { polyfillDialog } from '../test/dialog.ts';
import { SheetDialog } from './SheetDialog.tsx';
import { useSheet } from './useSheet.ts';

const done: string[] = [];
beforeAll(polyfillDialog);
beforeEach(() => {
  done.length = 0;
  history.pushState({ page: 'list' }, '');
});
afterEach(cleanup);

function Upper() {
  const { ref, open, close } = useSheet('row menu', { outside: true });
  return (
    <>
      <button type="button" onClick={open}>
        Hold the row
      </button>
      <SheetDialog dialogRef={ref} labelledBy="upper">
        <h2 id="upper">Upper</h2>
        <button type="button" onClick={() => close(() => done.push('ran'))}>
          Do it
        </button>
      </SheetDialog>
    </>
  );
}

/** `beside`: the upper sheet stands next to the lower one in the page, and before it; else inside it, as in a row of its list. */
function Sheets({ beside = false }: { beside?: boolean }) {
  const { ref, open } = useSheet('groups');
  return (
    <>
      <button type="button" onClick={open}>
        Open the list
      </button>
      {beside && <Upper />}
      <SheetDialog dialogRef={ref} labelledBy="lower">
        <h2 id="lower">Lower</h2>
        {!beside && <Upper />}
      </SheetDialog>
    </>
  );
}

const sheet = (id: string) => document.getElementById(id)!.closest('dialog')!;
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name, hidden: true }));
const cross = (id: string) => fireEvent.click(sheet(id).querySelector('[data-sheet-close]')!);
const step = () => (history.state as { page?: string; mordheimSheet?: boolean }).mordheimSheet ?? false;

/** Every step back that is on its way has arrived, and what waits for it has run. */
const settled = () => act(() => new Promise((r) => setTimeout(r, 50)));
const back = async () => {
  history.back();
  await settled();
};

describe.each([
  ['in the page inside it', false],
  ['in the page beside it', true],
])('a sheet over a sheet, %s', (_, beside) => {
  const both = () => {
    render(<Sheets beside={beside} />);
    press('Open the list');
    press('Hold the row');
    expect([sheet('lower').open, sheet('upper').open]).toEqual([true, true]);
  };

  it('closes alone with its cross; the lower one keeps its step, and Back closes it', async () => {
    both();
    cross('upper');
    await settled();
    expect([sheet('lower').open, sheet('upper').open]).toEqual([true, false]);
    expect(step()).toBe(true);
    await back();
    expect(sheet('lower').open).toBe(false);
    expect(history.state).toEqual({ page: 'list' });
  });

  it('closes alone with an action, which then runs over the lower one', async () => {
    both();
    press('Do it');
    await waitFor(() => expect(done).toEqual(['ran']));
    await settled();
    expect([sheet('lower').open, sheet('upper').open]).toEqual([true, false]);
  });

  it('closes alone with Back; the next Back closes the lower one', async () => {
    both();
    await back();
    expect([sheet('lower').open, sheet('upper').open]).toEqual([true, false]);
    await back();
    expect(sheet('lower').open).toBe(false);
    expect(history.state).toEqual({ page: 'list' });
  });

  it('opens again over the lower one, and the lower one closes with its cross in the end', async () => {
    both();
    cross('upper');
    await settled();
    press('Hold the row');
    expect(sheet('upper').open).toBe(true);
    cross('upper');
    await settled();
    cross('lower');
    await settled();
    expect(sheet('lower').open).toBe(false);
    expect(history.state).toEqual({ page: 'list' });
  });
});

it('Back closes the lower sheet when the upper one went with its row', async () => {
  const { rerender } = render(<Sheets beside />);
  press('Open the list');
  press('Hold the row');
  rerender(<Sheets beside={false} />); // the row, and the open sheet it held, are gone
  await back();
  expect(sheet('lower').open).toBe(false);
});
