/* The seal beside the sync state (review of 25.12.2026): the app is stored on this device and starts without a connection. */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SyncState } from './SyncState.tsx';

const worker = (ready: Promise<unknown>) =>
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready } });

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('ready to work offline', () => {
  it('is said by a seal once the service worker is there', async () => {
    let done!: (v: unknown) => void;
    worker(
      new Promise((r) => {
        done = r;
      }),
    );
    render(<SyncState />);
    expect(screen.queryByText('Ready to work offline')).toBeNull();
    await act(async () => {
      done({});
    });
    expect(screen.getByText('Ready to work offline').closest('[data-seal]')).toBeTruthy();
    expect(screen.getByText('Saved')).toBeTruthy();
  });

  it('is not said where there is no service worker', async () => {
    expect('serviceWorker' in navigator).toBe(false);
    render(<SyncState />);
    await act(async () => {});
    expect(screen.queryByText('Ready to work offline')).toBeNull();
  });
});
