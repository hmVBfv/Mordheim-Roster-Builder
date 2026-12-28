/* "This device" on the account screen: the switch for the gestures, on to begin with, kept on this device. */
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import { DeviceSettings } from './DeviceSettings.tsx';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it('turns the gestures off and on again', async () => {
  const user = userEvent.setup();
  render(<DeviceSettings />);
  const box = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Swipe gestures' });
  expect(screen.getByRole('group', { name: 'This device' }).contains(box)).toBe(true);
  expect(box.checked).toBe(true);
  await user.click(box);
  expect([box.checked, localStorage.getItem('mordheim-gestures')]).toEqual([false, 'off']);
  await user.click(box);
  expect([box.checked, localStorage.getItem('mordheim-gestures')]).toEqual([true, null]);
});

it('keeps the screen on to begin with, until that is switched off here', async () => {
  const user = userEvent.setup();
  render(<DeviceSettings />);
  const box = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Keep the screen on during a battle' });
  expect(box.checked).toBe(true);
  await user.click(box);
  expect([box.checked, localStorage.getItem('mordheim-wake')]).toEqual([false, 'off']);
  await user.click(box);
  expect([box.checked, localStorage.getItem('mordheim-wake')]).toEqual([true, null]);
});
