/* What a player starts must not fail in silence (review of 25.12.2026, finding T3): a notice says what did not work and why, and the
   error stands in the trail of a problem report. */
import { ctxOf, FORMAT, writeSave } from '@mordheim/core';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, errorText } from '../account/api.ts';
import { resetSession, signedIn } from '../account/session.ts';
import { ME as KAI } from '../account/testServer.ts';
import { AppRoutes } from '../app/App.tsx';
import { recentErrors, resetTrail } from '../bugs/trail.ts';
import { db } from '../db/db.ts';
import { createWarband } from '../roster/view.ts';
import { stopSync } from '../sync/runner.ts';
import { data } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { UNREADABLE } from './files.ts';
import { attempt, FailureNotice, inBackground, resetFailure } from './attempt.tsx';

const full = () => new DOMException('no room', 'QuotaExceededError');

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
beforeEach(resetTrail);
afterEach(async () => {
  cleanup();
  stopSync();
  resetSession();
  resetFailure();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await db.warbands.clear();
});

describe('attempt', () => {
  it('says what did not work and why, until it is dismissed, and notes it for a report', async () => {
    render(<FailureNotice />);
    attempt(Promise.reject(new ApiError(0, 'unreachable')), 'The copy was not made.');
    expect((await screen.findByRole('alert')).textContent).toMatch(/^The copy was not made\. The campaign server/);
    expect(recentErrors()).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('names a device that cannot store as such', async () => {
    render(<FailureNotice />);
    attempt(Promise.reject(full()), 'The note was not saved.');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'The note was not saved. This device could not store it (QuotaExceededError). Free some space and try again.',
    );
  });

  it('does not speak of storage when a chosen file cannot be read', () => {
    // moved since it was chosen, or still in a cloud drive
    for (const name of ['NotReadableError', 'NotFoundError'])
      expect(errorText(new DOMException('gone', name)), name).toBe(UNREADABLE);
  });

  it('is silent when it works', async () => {
    render(<FailureNotice />);
    await act(async () => attempt(Promise.resolve(), 'Never said.'));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(recentErrors()).toEqual([]);
  });
});

describe('inBackground', () => {
  it('notes the error for a report and does not disturb the player, who asked for nothing', async () => {
    render(<FailureNotice />);
    inBackground(Promise.reject(new TypeError('Failed to fetch dynamically imported module')));
    await waitFor(() => expect(recentErrors()).toHaveLength(1));
    expect(recentErrors()[0]!.message).toMatch(/^TypeError: Failed to fetch/);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('on a screen', () => {
  it('an import the device cannot store says why, in words', async () => {
    render(
      <MemoryRouter initialEntries={['/warbands']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    await userEvent.click((await screen.findAllByRole('button', { name: 'Import a warband' }))[0]!);
    const sheet = screen.getByRole('dialog', { name: /Import/ });
    fireEvent.change(within(sheet).getByRole('textbox'), {
      target: {
        value: JSON.stringify(writeSave(ctxOf(data, createWarband(data, 'merc', null, 'The Silver Caravan')))),
      },
    });
    vi.spyOn(db.warbands, 'add').mockRejectedValue(full());
    await userEvent.click(within(sheet).getByRole('button', { name: 'Import' }));
    expect((await within(sheet).findByRole('alert')).textContent).toBe(
      'This device could not store it (QuotaExceededError). Free some space and try again.',
    );
  });

  it('“Keep it in my account” says when the device could not store it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ user: KAI, pending: false }), {
            headers: { 'content-type': 'application/json' },
          }),
      ),
    );
    const state = createWarband(data, 'merc', null, 'The Silver Caravan');
    const at = '2026-12-25T10:00:00.000Z';
    await db.warbands.put({
      id: 'w1',
      name: 'The Silver Caravan',
      wb: 'merc',
      wbName: 'Mercenaries',
      state,
      format: FORMAT,
      createdAt: at,
      updatedAt: at,
    });
    signedIn({ stage: 'full', user: KAI });
    render(
      <MemoryRouter initialEntries={['/warbands']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    const keep = await screen.findByRole('button', { name: 'Keep it in my account' });
    vi.spyOn(db.warbands, 'update').mockRejectedValue(full());
    await userEvent.click(keep);
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /not added to your account\. This device could not store it/,
    );
    expect((keep as HTMLButtonElement).disabled).toBe(false);
  });
});
