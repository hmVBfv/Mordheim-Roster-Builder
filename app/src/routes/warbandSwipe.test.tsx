/* A warband in the list swiped: right favours it, left takes that away, far left removes it (ui/swipe/SwipeRow.tsx). A gesture calls
   what the button calls, and only where there is a button. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, type StoredWarband } from '../db/db.ts';
import { RemoveWarband } from '../roster/RemoveWarband.tsx';
import { sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { onPhone, point, pullOver, type At } from '../test/finger.ts';
import { setGestures } from '../ui/swipe/gestures.ts';
import { WarbandList, type FavouriteChoice } from './WarbandList.tsx';

beforeAll(polyfillDialog);

let done: string[] = [];
const run = (w: StoredWarband) => void done.push(`remove ${w.id}`);
const remove = { run, asks: (w: StoredWarband) => w.serverRev === undefined };
const favourites = (favoured: string[], disabled = false): FavouriteChoice => ({
  has: (id) => favoured.includes(id),
  toggle: (id) => void done.push(`toggle ${id}`),
  disabled,
});

const warband = (id: string, over: Partial<StoredWarband> = {}): StoredWarband => {
  const s = sampleSave();
  return {
    id,
    name: 'The Silver Caravan',
    wb: s.wb as string,
    wbName: 'Mercenaries',
    state: s,
    format: 1,
    createdAt: '2026-10-05T12:00:00.000Z',
    updatedAt: '2026-10-05T12:00:00.000Z',
    ...over,
  };
};

function list(props: Partial<Parameters<typeof WarbandList>[0]> = {}) {
  const view = render(
    <MemoryRouter>
      <WarbandList warbands={[warband('a')]} {...props} />
    </MemoryRouter>,
  );
  const li = view.container.querySelector('li')!;
  const head = li.firstElementChild!;
  onPhone(head);
  return { ...view, li, head };
}
const way = (from: number, to: number): At[] => [
  { x: from, y: 140, t: 0 },
  { x: to, y: 140, t: 300 },
];
const right = (head: Element) => pullOver(head, way(40, 130));
const left = (head: Element) => pullOver(head, way(300, 210));
const farLeft = (head: Element) => pullOver(head, way(320, 90));
/** What the strip says on the way to `to`, without letting go. */
function strip(head: Element, from: number, to: number) {
  point(head, 'pointerDown', { x: from, y: 140 });
  point(head, 'pointerMove', { x: to, y: 140, t: 300 });
  const said = head.querySelector(':scope > [aria-hidden="true"]')?.textContent;
  point(head, 'pointerCancel', { x: to, y: 140 });
  return said;
}

beforeEach(() => {
  done = [];
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  setGestures(true);
  await db.warbands.clear();
});

describe('a warband in the list, swiped', () => {
  it('right favours it, and left does nothing while it is no favourite', () => {
    const { head } = list({ favourites: favourites([]), remove });
    expect(strip(head, 40, 130)).toBe('Fav on');
    right(head);
    left(head);
    expect(done).toEqual(['toggle a']);
  });

  it('left takes a favourite away from the favourites, and right does nothing', () => {
    const { head } = list({ favourites: favourites(['a']), remove });
    expect(strip(head, 300, 210)).toBe('Fav off');
    left(head);
    right(head);
    expect(done).toEqual(['toggle a']);
  });

  it('far left removes it, and says which removal it is', () => {
    const mine = list({ remove, warbands: [warband('a', { ownerId: 'u1', serverRev: 3 })] });
    expect(strip(mine.head, 320, 90)).toBe('Remove the warband');
    farLeft(mine.head);
    expect(done).toEqual(['remove a']);
    cleanup();
    const local = list({ remove });
    expect(strip(local.head, 320, 90)).toBe('Remove from this device');
  });

  it('does not favour while the button is disabled', () => {
    const { head } = list({ favourites: favourites([], true), remove });
    right(head);
    left(head);
    expect(done).toEqual([]);
  });

  it('entered in a campaign it is not removed: its roster has no button for that either', () => {
    const { head } = list({ remove, warbands: [warband('a', { campaignId: 'c1' })] });
    farLeft(head);
    expect(done).toEqual([]);
  });

  it('held, offers the same actions', () => {
    const { head } = list({ favourites: favourites([]), remove });
    vi.useFakeTimers();
    point(head, 'pointerDown', { x: 100, y: 140 });
    act(() => vi.advanceTimersByTime(600));
    point(head, 'pointerUp', { x: 100, y: 140 });
    act(() => vi.advanceTimersByTime(500));
    vi.useRealTimers();
    const menu = screen.getByRole('dialog', { name: 'The Silver Caravan' });
    const names = within(menu)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(names).toEqual(expect.arrayContaining(['Favourite The Silver Caravan', 'Remove from this device']));
    expect(names).not.toContain('Take The Silver Caravan out of the favourites');
  });

  it('takes no gesture where there is nothing to do (the list on Home)', () => {
    const { li, head } = list({ favourites: { has: () => true } });
    expect(li.hasAttribute('data-swipe-row')).toBe(false);
    right(head);
    left(head);
    farLeft(head);
    expect(done).toEqual([]);
  });

  it('takes none when the device has them off', () => {
    setGestures(false);
    const { head } = list({ favourites: favourites([]), remove });
    right(head);
    farLeft(head);
    expect(done).toEqual([]);
  });
});

function Removed() {
  const removed = (useLocation().state as { removed?: StoredWarband } | null)?.removed;
  return <p>{removed ? `removed ${removed.id}` : 'nothing removed'}</p>;
}

describe('removing a warband', () => {
  it('keeps it for the server when the sync took it there while the question was open', async () => {
    const rec = warband('a');
    await db.warbands.add(rec);
    render(
      <MemoryRouter>
        <RemoveWarband rec={rec} onNotice={() => {}} />
        <Removed />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove from this device…' }));
    await db.warbands.update('a', { serverRev: 1 });
    const question = screen.getByRole('dialog', { name: 'Remove The Silver Caravan?' });
    fireEvent.click(within(question).getByRole('button', { name: 'Remove the warband' }));
    await waitFor(() => expect(screen.getByText('removed a')).toBeTruthy());
    // marked as removed, so the server hears of it – not dropped from the device behind its back
    expect((await db.warbands.get('a'))?.removedAt).toBeTruthy();
  });
});
