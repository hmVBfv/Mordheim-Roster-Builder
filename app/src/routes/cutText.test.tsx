/* A list that cuts a rules text short also shows all of it on a tap (#272): the rare items of the Trading Post, before
   and after the first battle, for every item of the catalogue. */
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import * as core from '@mordheim/core';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/App.tsx';
import { db } from '../db/db.ts';
import { rareItems } from '../roster/equipment.ts';
import { effectLine } from '../roster/rareFilter.ts';
import { createWarband } from '../roster/view.ts';
import { data } from '../test/data.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';

const NOW = '2026-10-02T10:00:00.000Z';
const flat = (t: string) => t.replace(/\s+/g, ' ').trim();

beforeAll(loadScreens, SCREENS_MS);
beforeEach(async () => db.warbands.clear());
afterEach(async () => {
  cleanup();
  await db.warbands.clear();
});

async function open(fought: boolean, hash = '') {
  let s = core.addUnit(core.ctxOf(data, createWarband(data, 'merc', null, 'The Grey Company')), 'capt');
  if (fought) s = { ...s, campaign: { ...s.campaign, on: true, round: 1 } };
  expect(core.tradeLocked(core.ctxOf(data, s))).toBe(fought);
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

/** Every listed item whose line is cut opens to the whole text, and closes again. */
function readAll(list: HTMLElement, items: ReturnType<typeof rareItems>) {
  const rows = within(list).getAllByRole('listitem');
  let cut = 0;
  for (const row of rows) {
    const it = items.find((x) => row.textContent!.startsWith(x.name) && row.textContent!.includes(effectLine(x.text)));
    expect(it, row.textContent!).toBeTruthy();
    if (effectLine(it!.text) === flat(it!.text)) {
      expect(row.querySelector('[aria-expanded]')).toBeNull();
      continue;
    }
    cut++;
    const more = row.querySelector('button[aria-expanded="false"]') as HTMLElement;
    expect(more, it!.name).toBeTruthy();
    fireEvent.click(more);
    expect(row.textContent).toContain(flat(it!.text));
    fireEvent.click(more);
    expect(row.textContent).not.toContain(flat(it!.text));
  }
  return cut;
}

const showAll = () => {
  const all = screen.queryByRole('button', { name: /^Show all \d+$/ });
  if (all) fireEvent.click(all);
};

describe('a rare item cut short', () => {
  it('can be read in full before the first battle', { timeout: 30_000 }, async () => {
    const ctx = await open(false);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Only what someone here may use' }));
    showAll();
    expect(readAll(screen.getByRole('list', { name: 'Rare items' }), rareItems(ctx, true))).toBeGreaterThan(5);
  });

  it('can be read in full among what can be found, also when nobody may search', { timeout: 30_000 }, async () => {
    const ctx = await open(true, '#search');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Only what someone here may use' }));
    showAll();
    const section = screen.getByRole('region', { name: 'Search for rare items' });
    const list = within(section).getByRole('list', { name: 'What can be found' });
    expect(readAll(list, rareItems(ctx, true))).toBeGreaterThan(5);
  });
});
