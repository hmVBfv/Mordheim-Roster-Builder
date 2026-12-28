/* Installing under "This device": the button where the browser offers it, the way on iPhone, iPad and Firefox on Android, nothing in the
   installed app. */
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

const AGENTS = {
  chrome: 'Mozilla/5.0 (Linux; Android 10) Chrome/140.0 Mobile',
  firefox: 'Mozilla/5.0 (Android 15; Mobile; rv:143.0) Gecko/143.0 Firefox/143.0',
  iphone: 'Mozilla/5.0 (iPhone)',
};

async function visit({ on = 'chrome' as keyof typeof AGENTS, app = false } = {}) {
  vi.resetModules();
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(AGENTS[on]);
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: app && q === '(display-mode: standalone)' }));
  const { startInstall } = await import('./install.ts');
  startInstall();
  const { DeviceSettings } = await import('./DeviceSettings.tsx');
  render(<DeviceSettings />);
}
function offer() {
  const prompt = vi.fn(() => Promise.resolve());
  act(() => void window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt })));
  return prompt;
}
const button = () => screen.queryByRole('button', { name: 'Install the app' });
const way = () => screen.queryByText('On iPhone and iPad: tap Share, then ‘Add to Home Screen’.');
const firefoxWay = () =>
  screen.queryByText('In Firefox: open the ⋮ menu, then ‘Add app to Home screen’ (it may be under ‘More’).');

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('offers to install where the browser does', async () => {
  const user = userEvent.setup();
  await visit();
  expect([button(), way(), firefoxWay()]).toEqual([null, null, null]);
  const prompt = offer();
  expect(screen.getByRole('group', { name: 'This device' }).contains(button())).toBe(true);
  await user.click(button()!);
  expect(prompt).toHaveBeenCalledTimes(1);
  expect(button()).toBeNull();
});

it('says the way on iPhone and iPad', async () => {
  await visit({ on: 'iphone' });
  expect(way()).not.toBeNull();
  expect([button(), firefoxWay()]).toEqual([null, null]);
});

it('says the way in Firefox on Android, which offers nothing', async () => {
  await visit({ on: 'firefox' });
  expect(screen.getByRole('group', { name: 'This device' }).contains(firefoxWay())).toBe(true);
  expect([button(), way()]).toEqual([null, null]);
});

it.each(['chrome', 'firefox', 'iphone'] as const)('says nothing in the installed app (%s)', async (on) => {
  await visit({ on, app: true });
  offer();
  expect([button(), way(), firefoxWay()]).toEqual([null, null, null]);
});
