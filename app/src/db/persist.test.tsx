/* Persistent storage (T2): without it the browser may clear the device's
   store when space runs short, and for a warband without an account that is
   the only copy. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/App.tsx';
import { data, sampleSave } from '../test/data.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { db } from './db.ts';
import { askForNew, askOnce, askToKeep, storageKept } from './persist.ts';
import { importText } from './warbands.ts';

/** A browser that keeps the storage once asked (`grants`), or never does. */
function browser(grants: boolean, already = false) {
  let kept = already;
  const storage = {
    persisted: vi.fn(async () => kept),
    persist: vi.fn(async () => {
      kept = kept || grants;
      return kept;
    }),
  };
  Object.defineProperty(navigator, 'storage', { value: storage, configurable: true });
  return storage;
}

beforeAll(loadScreens, SCREENS_MS);
beforeEach(async () => {
  await db.warbands.clear();
  localStorage.clear();
});
afterEach(async () => {
  cleanup();
  Reflect.deleteProperty(navigator, 'storage');
  await db.warbands.clear();
});

describe('asking for persistent storage', () => {
  it('a new warband asks each time, until the browser agreed', async () => {
    const s = browser(false);
    await askForNew();
    await askForNew();
    expect(s.persist).toHaveBeenCalledTimes(2);
    const yes = browser(true);
    await askForNew();
    await askForNew();
    expect(yes.persist).toHaveBeenCalledTimes(1);
  });

  it('a change asks once per device: Firefox shows a question each time', async () => {
    const s = browser(false);
    await askOnce();
    await askOnce();
    expect(s.persist).toHaveBeenCalledTimes(1);
  });

  it('a browser without it, or one that fails, is no error', async () => {
    expect(await storageKept()).toBe('unknown');
    expect(await askToKeep()).toBe('unknown');
    const s = browser(true);
    s.persist.mockRejectedValue(new TypeError('no'));
    expect(await askToKeep()).toBe('open');
    s.persisted.mockRejectedValue(new TypeError('no'));
    expect(await storageKept()).toBe('unknown');
  });

  it('importing a warband asks', async () => {
    const s = browser(true);
    expect((await importText(data, JSON.stringify(sampleSave()))).ok).toBe(true);
    await waitFor(() => expect(s.persist).toHaveBeenCalledTimes(1));
  });
});

describe('Account', () => {
  const account = () =>
    render(
      <MemoryRouter initialEntries={['/account']}>
        <AppRoutes />
      </MemoryRouter>,
    );

  it('says that the browser may clear the storage, and asks it on a tap', async () => {
    const s = browser(true);
    await importText(data, JSON.stringify(sampleSave()));
    await waitFor(() => expect(s.persist).toHaveBeenCalled());
    browser(true);
    account();
    expect(await screen.findByText(/may clear/)).toBeTruthy();
    expect(await screen.findByText(/One warband is only on this device/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Ask the browser to keep it' }));
    expect(await screen.findByText(/^✓ Protected/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ask the browser to keep it' })).toBeNull();
  });

  it('says so when the browser refuses', async () => {
    browser(false);
    account();
    await userEvent.click(await screen.findByRole('button', { name: 'Ask the browser to keep it' }));
    expect(await screen.findByText(/The browser did not agree/)).toBeTruthy();
    expect(screen.queryByText(/only on this device/)).toBeNull();
  });
});
