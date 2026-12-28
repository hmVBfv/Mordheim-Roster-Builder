/* The menu of a row: all its actions in one order, each after the sheet has closed. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { polyfillDialog } from '../../test/dialog.ts';
import { RowMenu } from './RowMenu.tsx';

beforeAll(polyfillDialog);
afterEach(cleanup);

it('lists more, less, the others and gone, and runs one once it has closed', async () => {
  const done: string[] = [];
  const quick = (label: string) => ({
    label,
    run: () => void done.push(`${label}, open: ${document.querySelectorAll('dialog[open]').length}`),
  });
  const menu = (asked: number) => (
    <RowMenu
      name="Marksmen"
      asked={asked}
      gone={quick('Dismiss the group')}
      menu={[quick('Rename'), quick('Advance')]}
      less={quick('− 1 man')}
      more={quick('+ 1 man')}
    />
  );
  const { rerender } = render(menu(1));
  const sheet = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Marksmen' });
  expect(
    within(sheet)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label') ?? b.textContent),
  ).toEqual(['Close sheet', '+ 1 man', '− 1 man', 'Rename', 'Advance', 'Dismiss the group', 'Close']);
  fireEvent.click(within(sheet).getByRole('button', { name: 'Rename' }));
  await waitFor(() => expect(done).toEqual(['Rename, open: 0']));
  expect(sheet.open).toBe(false);
  // asked for again, it opens again
  rerender(menu(2));
  expect(sheet.open).toBe(true);
  fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(history.state?.mordheimSheet).toBeFalsy());
  expect(done).toHaveLength(1);
});
