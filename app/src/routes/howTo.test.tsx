/* Hints that tell the way to a function name the way there is today: the ⋯ menu of a warrior and the warband's menu are gone (B6). */
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/App.tsx';
import { db } from '../db/db.ts';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
const T0 = '2026-10-05T10:00:00.000Z';

async function add(extra: { planner?: boolean }) {
  // no battle fought yet: the warband still buys from its lists
  const s = {
    ...sampleSave(),
    ...extra,
    models: sampleSave().models.map((m) => ({ ...m, battles: 0 })),
    campaign: undefined,
  };
  await db.warbands.add({
    id: 'w',
    name: s.name!,
    wb: s.wb as string,
    wbName: data.WARBANDS[s.wb as string]!.name,
    state: s,
    format: 1,
    createdAt: T0,
    updatedAt: T0,
  });
}

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
beforeEach(async () => {
  await db.warbands.clear();
  await db.meta.clear();
});
afterEach(async () => {
  cleanup();
  localStorage.clear();
  await db.warbands.clear();
  await db.meta.clear();
});

describe('the way to a function, as the screens tell it', () => {
  it('the Trading Post before the first battle: the button on the warrior’s card, without a note of ours', async () => {
    await add({});
    at('/warbands/w/trade');
    const hint = await screen.findByText(/From the first battle on, common items are bought here/);
    expect(hint.textContent).toMatch(/^On a warrior’s card: “Equipment & rare items” \(on a phone under Gear\)\./);
    expect(hint.textContent).toMatch(/\(rulebook p\. 46 and 104\)\.$/);
    expect(hint.textContent).not.toMatch(/⋯|Rob/);
  });

  it('a planner opens its Trading Post on the roster, under Warband', async () => {
    await add({ planner: true });
    at('/warbands/w/trade');
    const hint = await screen.findByText(/A planner trades once its Trading Post is opened/);
    expect(hint.textContent).toMatch(/on the roster, under Warband, Trading Post\./);
    expect(hint.textContent).not.toMatch(/menu/);
  });

  it('New warband says where the Trading Post of a planner is switched later', async () => {
    at('/warbands/new');
    await userEvent.click(await screen.findByRole('radio', { name: 'Mercenaries' }));
    await userEvent.click(screen.getByRole('checkbox', { name: /A planner/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Open the Trading Post/ }));
    const hint = screen.getByText(/it can be switched later/);
    expect(hint.textContent).toMatch(/switched later on the roster, under Warband\./);
    expect(hint.textContent).not.toMatch(/menu/);
  });
});
