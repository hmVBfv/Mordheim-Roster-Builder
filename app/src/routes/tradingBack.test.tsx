/* The Trading Post opened from the aftermath keeps the way back to it, whatever tab is open. */
import * as core from '@mordheim/core';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
beforeEach(async () => {
  await db.warbands.clear();
  const s = core.addUnit(core.ctxOf(data, createWarband(data, 'merc', null, 'The Grey Company')), 'capt');
  await db.warbands.add({
    id: 'w1',
    name: 'The Grey Company',
    wb: 'merc',
    wbName: 'Mercenaries',
    // past its first battle: the Trading Post is open
    state: { ...s, campaign: { on: true, round: 1, districts: {} } } as never,
    format: core.FORMAT,
    createdAt: NOW,
    updatedAt: NOW,
  });
});
afterEach(async () => {
  cleanup();
  await db.warbands.clear();
});

it('keeps “Back to the aftermath” when the tab changes', async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={['/warbands/w1/trade?from=b-1']}>
      <AppRoutes />
    </MemoryRouter>,
  );
  const back = () => screen.getByRole('link', { name: 'Back to the aftermath' }).getAttribute('href');
  await screen.findByRole('group', { name: 'What to do' });
  for (const tab of ['Sell', 'Give', 'Search rare', 'Buy']) {
    await user.click(screen.getByRole('button', { name: tab }));
    expect(back()).toBe('/warbands/w1/aftermath/b-1');
  }
});
