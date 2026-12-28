/* Who must have a mutation (a Mutant) or a Blessing of Nurgle (a Tainted One) is asked for it before he joins, and joins with it. */
import * as core from '@mordheim/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/App.tsx';
import { db } from '../db/db.ts';
import { data } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { createWarband, rosterView } from './view.ts';

const NOW = '2026-12-28T10:00:00.000Z';
const ctx = (s: core.WarbandState) => core.ctxOf(data, s);

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
beforeEach(() => db.warbands.clear());
afterEach(async () => {
  cleanup();
  await db.warbands.clear();
});

async function open(wb: string) {
  await db.warbands.add({
    id: 'w1',
    name: 'The Troupe',
    wb,
    wbName: 'X',
    state: createWarband(data, wb, null, 'The Troupe'),
    format: core.FORMAT,
    createdAt: NOW,
    updatedAt: NOW,
  });
  render(
    <MemoryRouter initialEntries={['/warbands/w1']}>
      <AppRoutes />
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: '+ Recruit' }, { timeout: 5000 }));
  return { user, stored: async () => (await db.warbands.get('w1'))!.state };
}

describe('recruiting one who must bring a gift', () => {
  it('a Tainted One joins with the Blessing of Nurgle he is given, at the price of both', async () => {
    const { user, stored } = await open('carnival');
    const before = core.goldCurrent(ctx(await stored()));
    await user.click(screen.getByRole('button', { name: /^Tainted One/ }));
    const sheet = screen.getByRole('dialog', { name: 'Tainted One: his Blessing of Nurgle' });
    const recruit = () => within(sheet).getByRole('button', { name: /^Recruit/ });
    expect(recruit()).toHaveProperty('disabled', true);
    // nobody has joined yet
    expect((await stored()).models).toHaveLength(0);
    await user.click(within(sheet).getByRole('radio', { name: /^Mark of Nurgle/ }));
    const cost = Number(/(\d+) gc/.exec(recruit().textContent)![1]);
    await user.click(recruit());
    await waitFor(async () => expect((await stored()).models).toHaveLength(1));
    const s = await stored();
    expect(s.models[0]!.mut).toEqual(['Mal des Nurgle']);
    expect(core.goldCurrent(ctx(s))).toBe(before - cost);
    expect(rosterView(data, s).warnings.join(' ')).not.toMatch(/Blessing/);
    expect(await screen.findByText(`Recruited Tainted One with Mark of Nurgle (${cost} gc).`)).toBeTruthy();
  });

  it('"Back" goes to the list again; one without such a rule joins with one tap', async () => {
    const { user, stored } = await open('possessed');
    await user.click(screen.getByRole('button', { name: /^Mutant/ }));
    expect(screen.getByRole('dialog', { name: 'Mutant: his mutation' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Recruit' })).getByRole('button', { name: /^Magister/ }),
    );
    await waitFor(async () => expect((await stored()).models).toHaveLength(1));
  });

  it('every gift of every such unit can be the first one', () => {
    const asked = Object.keys(data.WARBANDS).flatMap((wb) => {
      const s = createWarband(data, wb, null, '');
      return rosterView(data, s)
        .recruit.flatMap((g) => g.units)
        .filter((u) => u.gift)
        .map((u) => ({ wb, s, u }));
    });
    expect(asked.map((x) => x.wb).sort()).toEqual(['carnival', 'moulder', 'possessed']);
    for (const { s, u } of asked)
      for (const g of u.gift!.items) {
        const n = core.recruitUnit(ctx(s), u.id);
        expect(core.mutationProblem(ctx(n), n.models[0]!.uid, g.key, 1), `${u.name}: ${g.name}`).toBe('');
      }
  });
});
