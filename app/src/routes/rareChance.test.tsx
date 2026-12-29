/* The chance beside a rare item counts what the warband adds to the roll, in every list: the Trading Post before and after the first battle
   (the search sheet is checked with the aftermath, aftermath/display.test.tsx). */
import 'fake-indexeddb/auto';
import * as core from '@mordheim/core';
import type { WarbandState } from '@mordheim/core';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/App.tsx';
import { db } from '../db/db.ts';
import { rareItems } from '../roster/equipment.ts';
import { createWarband } from '../roster/view.ts';
import { data } from '../test/data.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';

const NOW = '2026-10-02T10:00:00.000Z';

beforeAll(loadScreens, SCREENS_MS);
beforeEach(async () => db.warbands.clear());
afterEach(async () => {
  cleanup();
  await db.warbands.clear();
});

/** Mercenaries of Marienburg (+1 on the roll, a rule of their own) who control the Market Square (+2). */
async function open(fought: boolean, hash = '') {
  let s: WarbandState = createWarband(data, 'merc', 'mari', 'The Grey Company');
  s = core.addUnit(core.ctxOf(data, s), 'capt');
  s = { ...s, campaign: { ...s.campaign, on: true, round: fought ? 1 : 0, districts: { marketsquare: 'control' } } };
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
  render(
    <MemoryRouter initialEntries={[`/warbands/w1/trade${hash}`]}>
      <AppRoutes />
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { level: 1, name: 'Trading Post' });
  return core.ctxOf(data, s);
}

function check(list: HTMLElement, ctx: core.Ctx) {
  const items = rareItems(ctx, true);
  const rows = within(list).getAllByRole('listitem');
  expect(rows.length).toBeGreaterThan(5);
  for (const row of rows) {
    const it = items.find((x) => row.textContent!.startsWith(x.name) && row.textContent!.includes(`Rare ${x.rarity}`))!;
    const odds = core.searchOdds(ctx, null, it.de)!;
    expect(
      odds.modifiers.map((m) => m.value).reduce((a, b) => a + b, 0),
      it.name,
    ).toBe(3);
    expect(row.textContent, it.name).toContain(`${Math.round(core.chance2d6(it.rarity - 3) * 100)} %`);
  }
}

describe('the chance of a rare item in the Trading Post', () => {
  it('before the first battle', async () => {
    const ctx = await open(false);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Only what someone here may use' }));
    check(screen.getByRole('list', { name: 'Rare items' }), ctx);
  });

  it('among what can be found, and by rarity in the order of what is needed', async () => {
    const ctx = await open(true, '#search');
    const section = screen.getByRole('region', { name: 'Search for rare items' });
    fireEvent.change(within(section).getByRole('combobox', { name: 'Sort by' }), { target: { value: 'rarity-asc' } });
    check(within(section).getByRole('list', { name: 'What can be found' }), ctx);
  });
});
