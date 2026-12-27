/* The name of the browser tab (Rob, 25.12.2026): the page's heading before the app's name. It is set again after every step
   inside the app, too: Chrome on Android names a pushed history entry by its address until a title is set on it. */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { resetSession } from '../account/session.ts';
import { stopSync } from '../sync/runner.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { AppRoutes } from './App.tsx';

beforeAll(loadScreens, SCREENS_MS);
afterEach(() => {
  cleanup();
  stopSync();
  resetSession();
  vi.restoreAllMocks();
});

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );

describe('the title of the browser tab', () => {
  it('names the page one is on, and Home by the app alone', async () => {
    const user = userEvent.setup();
    at('/warbands');
    await waitFor(() => expect(document.title).toBe('Warbands · Mordheim Campaign'));
    const nav = screen.getByRole('navigation', { name: 'Main' });
    await user.click(within(nav).getByRole('link', { name: 'Rules' }));
    await waitFor(() => expect(document.title).toBe('Rules · Mordheim Campaign'));
    await user.click(within(nav).getByRole('link', { name: 'Home' }));
    await waitFor(() => expect(document.title).toBe('Mordheim Campaign'));
  });

  it('is set again after a step that keeps the words', async () => {
    const user = userEvent.setup();
    at('/home');
    await waitFor(() => expect(document.title).toBe('Mordheim Campaign'));
    const set = vi.spyOn(document, 'title', 'set');
    await user.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Mordheim Campaign' }));
    await waitFor(() => expect(set).toHaveBeenLastCalledWith('Mordheim Campaign'));
  });
});
