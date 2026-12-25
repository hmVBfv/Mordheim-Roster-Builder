/* A change the device could not store (T1: no room, a blocked store). The
   header must not say "Saved", the way to the export must be there, and the
   export must hold the change – the store still has the state before it. */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as core from '@mordheim/core';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/App.tsx';
import { warbandCopy } from '../bugs/snapshot.ts';
import { db } from '../db/db.ts';
import { data } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { createWarband } from './view.ts';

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
    state: s,
    format: core.FORMAT,
    createdAt: NOW,
    updatedAt: NOW,
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  // removing the warband also lets go of what was not saved of it
  vi.restoreAllMocks();
  await db.warbands.clear();
  await waitFor(() => expect(screen.queryByText(/could not be saved/)).toBeNull());
  cleanup();
});

const blockWrites = () =>
  vi.spyOn(db.warbands, 'update').mockRejectedValue(new DOMException('full', 'QuotaExceededError'));
const header = () => screen.getAllByRole('banner')[0]!; // the app's, not the roster's own
const storedExp = async () => (await db.warbands.get('w1'))!.state.models[0]!.exp;

/** Opens the Captain and gives him one point of experience (20 → 21). */
async function oneMore(user: ReturnType<typeof userEvent.setup>) {
  if (!screen.queryByRole('article')) {
    await user.click(await screen.findByRole('button', { name: /^Mercenary Captain/ }));
    await user.click(await screen.findByRole('tab', { name: 'Overview' }));
  }
  await user.click(within(await screen.findByRole('article')).getByRole('button', { name: /One experience more/ }));
}

describe('a change the device could not store', () => {
  it('the header says "Not saved" and leads to an export that holds the change', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/warbands/w1']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    blockWrites();
    await oneMore(user);
    const way = await within(header()).findByRole('link', { name: /Not saved/ });
    expect(within(header()).queryByText('Saved')).toBeNull();
    expect(screen.getByRole('alert').textContent).toMatch(/The Grey Company.*could not be saved/);
    expect(await storedExp()).toBe(20);

    await user.click(way);
    expect(await screen.findByRole('heading', { level: 1, name: 'Export' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Show the text' }));
    expect((screen.getByRole('textbox', { name: 'Readable text' }) as HTMLTextAreaElement).value).toMatch(/"exp":21\b/);
  });

  it('the notice of the change does not say "saved" either; its Undo stays', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/warbands/w1']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    blockWrites();
    await user.click(await screen.findByRole('button', { name: 'Rename the warband' }));
    const name = within(await screen.findByRole('dialog', { name: 'Name of the warband' })).getByRole('textbox');
    await user.clear(name);
    await user.type(name, 'The Lost Company{Enter}');
    expect(await screen.findByText('Changed, but not saved on this device.')).toBeTruthy();
    expect(screen.queryByText('Name saved.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
  });

  it('"Try again" saves it once the device takes it, and the header says "Saved" again', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/warbands/w1']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    const blocked = blockWrites();
    await oneMore(user);
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(within(header()).getByText('Not saved')).toBeTruthy();
    blocked.mockRestore();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await within(header()).findByText('Saved')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(await storedExp()).toBe(21);
  });

  it('the next change that is stored takes the failed one along', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/warbands/w1']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    const blocked = blockWrites();
    await oneMore(user);
    await within(header()).findByText('Not saved');
    blocked.mockRestore();
    await oneMore(user);
    expect(await within(header()).findByText('Saved')).toBeTruthy();
    expect(await storedExp()).toBe(22);
  });

  it('the export holds the change even when the store cannot be read either', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/warbands/w1']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    await screen.findByRole('button', { name: /^Mercenary Captain/ });
    blockWrites();
    vi.spyOn(db.warbands, 'get').mockRejectedValue(new DOMException('gone', 'UnknownError'));
    await oneMore(user);
    await user.click(await within(header()).findByRole('link', { name: /Not saved/ }));
    await user.click(await screen.findByRole('button', { name: 'Show the text' }));
    expect((screen.getByRole('textbox', { name: 'Readable text' }) as HTMLTextAreaElement).value).toMatch(/"exp":21\b/);
    // and the store takes it once it works again
    vi.restoreAllMocks();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await within(header()).findByText('Saved')).toBeTruthy();
    expect(await storedExp()).toBe(21);
  });

  it('a problem report carries the change', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/warbands/w1']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    blockWrites();
    await oneMore(user);
    await within(header()).findByText('Not saved');
    expect(((await warbandCopy('w1'))!.save.models as { exp: number }[])[0]!.exp).toBe(21);
  });

  it('a copy that could not be stored says so', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/warbands/w1']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    vi.spyOn(db.warbands, 'add').mockRejectedValue(new DOMException('full', 'QuotaExceededError'));
    await user.click(await screen.findByRole('button', { name: /Make a copy/ }));
    expect(await screen.findByText(/This device could not store it \(QuotaExceededError\)/)).toBeTruthy();
    expect(await db.warbands.count()).toBe(1);
  });

  it('leaving the page is asked about only while something is not saved', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/warbands/w1']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    const leave = () => {
      const e = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    await screen.findByRole('heading', { level: 1, name: 'The Grey Company' });
    expect(leave()).toBe(false);
    blockWrites();
    await oneMore(user);
    await within(header()).findByText('Not saved');
    expect(leave()).toBe(true);
  });
});
