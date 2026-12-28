/* Installing under "This device": the button where the browser offers it, the way on iPhone and iPad, nothing in the installed app. */
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

async function visit({ ios = false, app = false } = {}) {
  vi.resetModules();
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ios ? 'Mozilla/5.0 (iPhone)' : 'Mozilla/5.0 (Android)');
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

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('offers to install where the browser does', async () => {
  const user = userEvent.setup();
  await visit();
  expect([button(), way()]).toEqual([null, null]);
  const prompt = offer();
  expect(screen.getByRole('group', { name: 'This device' }).contains(button())).toBe(true);
  await user.click(button()!);
  expect(prompt).toHaveBeenCalledTimes(1);
  expect(button()).toBeNull();
});

it('says the way on iPhone and iPad', async () => {
  await visit({ ios: true });
  expect(way()).not.toBeNull();
  expect(button()).toBeNull();
});

it.each([{ ios: true }, { ios: false }])('says nothing in the installed app (%o)', async ({ ios }) => {
  await visit({ ios, app: true });
  offer();
  expect([button(), way()]).toEqual([null, null]);
});
