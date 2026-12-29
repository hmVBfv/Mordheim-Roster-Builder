/* The shards in the stash are seen where the gold is: in the roster's head and on the Trading Post. */
import * as core from '@mordheim/core';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { AppRoutes } from '../app/App.tsx';
import { db } from '../db/db.ts';
import { createWarband } from '../roster/view.ts';
import { data } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';

const NOW = '2026-10-02T10:00:00.000Z';
beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
afterEach(async () => {
  cleanup();
  await db.warbands.clear();
});

async function save(wyrd: number, items: number) {
  const s = core.addUnit(core.ctxOf(data, createWarband(data, 'merc', null, 'The Grey Company')), 'capt');
  const state = {
    ...s,
    campaign: { on: true, round: 1, districts: {} },
    stash: { wyrd, gold: null, items: items ? [{ name: 'Buckler', key: 'Buckler', qty: items }] : [] },
  };
  await db.warbands.add({
    id: 'w1',
    name: 'The Grey Company',
    wb: 'merc',
    wbName: 'Mercenaries',
    state: state as never,
    format: core.FORMAT,
    createdAt: NOW,
    updatedAt: NOW,
  });
}
beforeEach(() => db.warbands.clear());
const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
const figure = (name: string) => screen.getByText(name, { selector: 'dt' }).parentElement!;

it('shows the shards in the head of the roster, only while there are some', async () => {
  await save(2, 0);
  at('/warbands/w1');
  await screen.findByRole('heading', { level: 1 });
  expect(within(figure('Wyrdstone')).getByText('2')).toBeTruthy();
  cleanup();
  await db.warbands.clear();
  await save(0, 0);
  at('/warbands/w1');
  await screen.findByRole('heading', { level: 1 });
  expect(screen.queryByText('Wyrdstone', { selector: 'dt' })).toBeNull();
});

it.each<[number, number, string]>([
  [2, 0, '2 shards · 0 items'],
  [1, 1, '1 shard · 1 item'],
  [0, 3, '3 items'],
])('the Trading Post counts %i shards and %i items in the stash', async (wyrd, items, text) => {
  await save(wyrd, items);
  at('/warbands/w1/trade');
  await screen.findByRole('group', { name: 'What to do' });
  expect(figure('Stash').querySelector('dd')!.textContent).toBe(text);
  // and in the list below
  const list = screen.getByRole('region', { name: 'Stash' });
  expect(!!within(list).queryByText(/Wyrdstone/)).toBe(wyrd > 0);
  expect(!!within(list).queryByText('Empty.')).toBe(!wyrd && !items);
});
