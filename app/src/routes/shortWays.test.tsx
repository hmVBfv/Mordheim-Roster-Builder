/* Fewer steps and one way back (review of 25.12.2026, findings B5, B7 and B13): in the founding a
   warrior's card opens on his gear, the warband's actions are buttons and its ways are rows with an
   arrow, and a page has one way back, drawn with an icon. */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as core from '@mordheim/core';
import { readdirSync, readFileSync } from 'node:fs';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/App.tsx';
import { db } from '../db/db.ts';
import { createWarband } from '../roster/view.ts';
import { WORTH_TIP } from '../roster/worth.ts';
import { data } from '../test/data.ts';
import { flat } from '../test/jsx.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';

const NOW = '2026-10-02T10:00:00.000Z';
const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
beforeEach(async () => {
  await db.warbands.clear();
  const s = core.addUnit(core.ctxOf(data, createWarband(data, 'merc', null, 'The Grey Company')), 'capt');
  await db.warbands.add({
    id: 'w1',
    name: 'The Grey Company',
    wb: 'merc',
    wbName: 'Mercenaries',
    state: s,
    format: core.FORMAT,
    createdAt: NOW,
    updatedAt: NOW,
  });
});
afterEach(async () => {
  cleanup();
  await db.warbands.clear();
});

const ways = (name: string) => screen.queryAllByRole('link', { name });

describe('the founding of a warband', () => {
  it('opens a warrior on his gear, where the equipment is bought', async () => {
    const user = userEvent.setup();
    at('/warbands/w1');
    await user.click(await screen.findByRole('button', { name: /^Mercenary Captain/ }));
    const card = await screen.findByRole('article');
    expect(screen.getByRole('tab', { name: 'Gear' }).getAttribute('aria-selected')).toBe('true');
    expect(within(card).getByRole('button', { name: 'Equipment & rare items' })).toBeTruthy();
  });
});

describe('the head of a warband', () => {
  it('says at the word what Worth counts', async () => {
    const user = userEvent.setup();
    at('/warbands/w1');
    await user.click(await screen.findByRole('button', { name: 'Worth' }));
    expect(screen.getByText(WORTH_TIP)).toBeTruthy();
  });
});

describe('the functions of a warband', () => {
  it('the ways to another screen carry an arrow, the actions are buttons without one', async () => {
    at('/warbands/w1');
    const panel = await screen.findByRole('region', { name: 'Warband' });
    for (const name of ['House rules', 'Story'])
      expect(within(panel).getByRole('link', { name }).querySelector('svg')).toBeTruthy();
    for (const name of ['Make a copy', 'Copy to the planner']) {
      const action = within(panel).getByRole('button', { name });
      expect(action.querySelector('svg')).toBeNull();
      expect(action.className).toContain('buttonQuiet');
    }
  });
});

describe('one way back', () => {
  it('the Trading Post before the first battle leads back once', async () => {
    at('/warbands/w1/trade');
    expect(await screen.findByRole('heading', { level: 1, name: 'Trading Post' })).toBeTruthy();
    const main = screen.getByRole('main');
    expect(
      within(main)
        .getAllByRole('link')
        .filter((a) => a.getAttribute('href') === '/warbands/w1'),
    ).toHaveLength(1);
    expect(ways('Back to the roster')).toHaveLength(0);
  });

  it('the Story page leads to the roster once', async () => {
    at('/warbands/w1/story');
    expect(await screen.findByRole('heading', { level: 1, name: 'Story' })).toBeTruthy();
    const main = screen.getByRole('main');
    expect(
      within(main)
        .getAllByRole('link')
        .filter((a) => a.getAttribute('href') === '/warbands/w1'),
    ).toHaveLength(1);
  });

  it('no page draws its way back with a letter of the font: the arrow is the icon', () => {
    const files = (readdirSync('src', { recursive: true }) as string[]).filter(
      (f) => f.endsWith('.tsx') && !f.includes('.test.'),
    );
    expect(files.filter((f) => /[‹←]\s*[{A-Z]|'←|>←</.test(flat(readFileSync(`src/${f}`, 'utf8'))))).toEqual([]);
  });
});
