/* Installing the app: the browser's offer is kept from the start of the app, asked once, and gone when the app is installed. */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/* the offer is kept for the whole visit: each test is a new visit */
async function visit() {
  vi.resetModules();
  return import('./install.ts');
}

/** What Chromium sends when the app can be installed. */
function offer() {
  const prompt = vi.fn(() => Promise.resolve());
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt });
  act(() => void window.dispatchEvent(event));
  return { event, prompt };
}

/** A device: what it calls itself, how many fingers its screen takes, and whether the app runs as an app. */
function device({ agent = 'Mozilla/5.0 (Linux; Android 14)', platform = 'Linux armv8l', fingers = 5, app = false }) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent);
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
  Object.defineProperty(navigator, 'maxTouchPoints', { value: fingers, configurable: true });
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: app && q === '(display-mode: standalone)' }));
}

beforeEach(() => device({}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'maxTouchPoints');
});

it('keeps an offer that came before anyone looked, and asks it once', async () => {
  const { startInstall, useInstall } = await visit();
  startInstall();
  const first = offer();
  // the browser's own banner stays away: the button under "This device" asks
  expect(first.event.defaultPrevented).toBe(true);
  const { result } = renderHook(useInstall);
  expect(result.current.can).toBe(true);
  await act(() => result.current.prompt());
  expect(first.prompt).toHaveBeenCalledTimes(1);
  // an offer can be shown only once
  expect(result.current.can).toBe(false);
  await act(() => result.current.prompt());
  expect(first.prompt).toHaveBeenCalledTimes(1);
});

it('has nothing to offer once the app is installed', async () => {
  const { startInstall, useInstall } = await visit();
  startInstall();
  const { result } = renderHook(useInstall);
  expect(result.current.can).toBe(false);
  offer();
  expect(result.current.can).toBe(true);
  act(() => void window.dispatchEvent(new Event('appinstalled')));
  expect(result.current.can).toBe(false);
});

it('is started with the app (main.tsx calls startTouch)', async () => {
  vi.resetModules();
  const { startTouch } = await import('../ui/swipe/boot.ts');
  const { useInstall } = await import('./install.ts');
  startTouch();
  offer();
  expect(renderHook(useInstall).result.current.can).toBe(true);
});

it.each([
  ['an Android phone', {}, false, false],
  ['an iPhone', { agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: 'iPhone' }, true, false],
  ['an iPad that calls itself a Mac', { agent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel' }, true, false],
  ['a Mac', { agent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', fingers: 0 }, false, false],
  ['the installed app', { app: true }, false, true],
])('knows %s', async (_, what, ios, standalone) => {
  device(what);
  const { useInstall } = await visit();
  const { current } = renderHook(useInstall).result;
  expect([current.ios, current.standalone]).toEqual([ios, standalone]);
});

it.each([
  ['Firefox on an Android phone', 'Mozilla/5.0 (Android 15; Mobile; rv:143.0) Gecko/143.0 Firefox/143.0', true],
  ['Chrome on an Android phone', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/140.0 Mobile', false],
  ['Firefox on a computer', 'Mozilla/5.0 (X11; Linux x86_64; rv:143.0) Gecko/20100101 Firefox/143.0', false],
  ['Firefox on an iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) FxiOS/143.0 Mobile/15E148', false],
])('knows %s', async (_, agent, firefoxAndroid) => {
  device({ agent });
  const { useInstall } = await visit();
  expect(renderHook(useInstall).result.current.firefoxAndroid).toBe(firefoxAndroid);
});
