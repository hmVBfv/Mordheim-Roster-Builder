/* C7: "Suggest" in the rename sheet puts a name of the warrior's people into
   the field; only "Save" keeps it. */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as core from '@mordheim/core';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/App.tsx';
import { db } from '../db/db.ts';
import { data } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { createWarband } from './view.ts';

const NOW = '2026-12-31T10:00:00.000Z';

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

const storedName = async () => (await db.warbands.get('w1'))!.state.models[0]!.name;
const { first, bynames } = core.NAME_LISTS.human;
const isHuman = (name: string) => first.some((f) => name === f || bynames.some((b) => name === `${f} ${b}`));

function show() {
  render(
    <MemoryRouter initialEntries={['/warbands/w1']}>
      <AppRoutes />
    </MemoryRouter>,
  );
  return userEvent.setup();
}

async function renameCaptain(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /^Mercenary Captain/ }));
  await user.click(await screen.findByRole('button', { name: 'Rename Mercenary Captain' }));
  return within(await screen.findByRole('dialog', { name: 'Name of this Mercenary Captain' }));
}

describe('suggesting a name', () => {
  it('puts another name of his people into the field with each tap, and Save keeps it', async () => {
    const user = show();
    const sheet = await renameCaptain(user);
    const field = sheet.getByRole<HTMLInputElement>('textbox', { name: 'Name' });
    const before = await storedName();
    const seen: string[] = [field.value];
    for (let i = 0; i < 5; i++) {
      await user.click(sheet.getByRole('button', { name: 'Suggest' }));
      expect(isHuman(field.value), field.value).toBe(true);
      expect(field.value).not.toBe(seen.at(-1));
      seen.push(field.value);
    }
    expect(await storedName()).toBe(before); // nothing is saved yet
    await user.click(sheet.getByRole('button', { name: 'Save' }));
    await waitFor(async () => expect(await storedName()).toBe(seen.at(-1)));
  });

  it('is not offered for the name of the warband', async () => {
    const user = show();
    await user.click(await screen.findByRole('button', { name: 'Rename the warband' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Name of the warband' }));
    expect(sheet.queryByRole('button', { name: 'Suggest' })).toBeNull();
  });
});
