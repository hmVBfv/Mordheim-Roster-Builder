/* The screen stays on (useWakeLock.ts): asked for while something needs it, again when the page shows after being hidden (the browser
   takes the lock back then), given back at the end. jsdom has no Screen Wake Lock: a stand-in counts what is asked and released. */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setKeepAwake, useKeepAwake, useWakeLock, WAKE_KEY } from './useWakeLock.ts';

const locks: { release: ReturnType<typeof vi.fn> }[] = [];
let request: ReturnType<typeof vi.fn>;
let visibility: DocumentVisibilityState = 'visible';

beforeEach(() => {
  locks.length = 0;
  visibility = 'visible';
  request = vi.fn(async () => {
    const lock = { release: vi.fn(async () => undefined) };
    locks.push(lock);
    return lock;
  });
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'wakeLock');
  setKeepAwake(true);
  localStorage.clear();
});

const seen = async (state: DocumentVisibilityState) => {
  visibility = state;
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
};
const mounted = async (on = true) => {
  const hook = renderHook((p: { on: boolean }) => useWakeLock(p.on), { initialProps: { on } });
  await act(async () => undefined);
  return hook;
};

describe('useWakeLock', () => {
  it('asks for the screen when it is mounted, and gives it back when it is gone', async () => {
    const hook = await mounted();
    expect(request).toHaveBeenCalledExactlyOnceWith('screen');
    hook.unmount();
    expect(locks[0]!.release).toHaveBeenCalledOnce();
  });

  it('asks again when the page shows again, not when it is hidden', async () => {
    const hook = await mounted();
    await seen('hidden');
    expect(request).toHaveBeenCalledTimes(1);
    await seen('visible');
    expect(request).toHaveBeenCalledTimes(2);
    hook.unmount();
    expect(locks[1]!.release).toHaveBeenCalledOnce();
    // the page shown after that asks for nothing
    await seen('visible');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('waits for a page that is hidden at first', async () => {
    visibility = 'hidden';
    await mounted();
    expect(request).not.toHaveBeenCalled();
    await seen('visible');
    expect(request).toHaveBeenCalledOnce();
  });

  it('gives back a lock that only arrives after it is no longer wanted', async () => {
    let give: (l: { release: () => Promise<void> }) => void = () => undefined;
    request.mockImplementationOnce(() => new Promise((r) => (give = r)));
    const hook = await mounted();
    hook.unmount();
    const release = vi.fn(async () => undefined);
    await act(async () => give({ release }));
    expect(release).toHaveBeenCalledOnce();
  });

  it('follows its argument: nothing while off, given back when switched off', async () => {
    const hook = await mounted(false);
    expect(request).not.toHaveBeenCalled();
    hook.rerender({ on: true });
    await act(async () => undefined);
    expect(request).toHaveBeenCalledOnce();
    hook.rerender({ on: false });
    expect(locks[0]!.release).toHaveBeenCalledOnce();
    await seen('visible');
    expect(request).toHaveBeenCalledOnce();
  });

  it('says nothing when the browser refuses', async () => {
    request.mockRejectedValue(new DOMException('low battery', 'NotAllowedError'));
    const hook = await mounted();
    hook.unmount();
    expect(request).toHaveBeenCalledOnce();
  });

  it('does nothing without the API', async () => {
    Reflect.deleteProperty(navigator, 'wakeLock');
    const hook = await mounted();
    await seen('visible');
    hook.unmount();
    expect(request).not.toHaveBeenCalled();
  });
});

describe('the switch', () => {
  it('is on to begin with and is kept on this device', () => {
    const hook = renderHook(() => useKeepAwake());
    expect(hook.result.current).toBe(true);
    act(() => setKeepAwake(false));
    expect([hook.result.current, localStorage.getItem(WAKE_KEY)]).toEqual([false, 'off']);
    act(() => setKeepAwake(true));
    expect([hook.result.current, localStorage.getItem(WAKE_KEY)]).toEqual([true, null]);
  });
});
