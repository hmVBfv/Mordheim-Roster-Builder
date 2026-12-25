/* Review B2 (Rob, 25.12.2026): "What's new" held every change of the app at once and was 22,000 px long on a phone. The newest month is
   open, the months before it are folded up under their names; nothing is left out. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ChangelogList } from './ChangelogSheet.tsx';
import type { Entry } from './parse.ts';

afterEach(cleanup);
const entry = (date: string, ...texts: string[]): Entry => ({
  id: `${date}-${texts[0]}`,
  date,
  changes: texts.map((text) => ({ kind: 'New', text })),
});
const folds = () =>
  [...document.querySelectorAll('details')].map((d) => ({
    name: d.querySelector('summary')!.textContent,
    open: d.open,
  }));

describe("What's new, month by month", () => {
  it('opens the newest month and folds up the ones before it', () => {
    render(
      <ChangelogList
        entries={[
          entry('2026-12-25', 'a'),
          entry('2026-12-02', 'b', 'c'),
          entry('2026-11-30', 'd'),
          entry('2025-11-03', 'e'),
        ]}
      />,
    );
    expect(folds()).toEqual([
      { name: 'December 2026 · 3 changes', open: true },
      { name: 'November 2026 · 1 change', open: false },
      { name: 'November 2025 · 1 change', open: false },
    ]);
    const december = document.querySelector('details')!;
    expect(
      within(december)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(['25 December 2026', '2 December 2026']);
    expect([...document.querySelectorAll('li')].map((l) => l.textContent)).toEqual([
      'New: a',
      'New: b',
      'New: c',
      'New: d',
      'New: e',
    ]);
  });

  it('needs no fold for a single month, such as what an update brings', () => {
    render(<ChangelogList entries={[entry('2026-12-25', 'a'), entry('2026-12-24', 'b')]} />);
    expect(folds()).toEqual([]);
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(2);
  });

  it('says so when there is nothing', () => {
    render(<ChangelogList entries={[]} />);
    expect(screen.getByText('Nothing listed yet.')).toBeTruthy();
  });
});
