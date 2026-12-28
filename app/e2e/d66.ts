/* A D66 entered with a finger (roster/InjurySheet.tsx): two dice of six keys, tens first, in a group named like the roll. */
import type { Locator } from '@playwright/test';
import { dice } from './dice.ts';

export async function d66(sheet: Locator, label: string, roll: string) {
  const group = sheet.getByRole('group', { name: label, exact: true });
  await dice(group, 'Tens', [Number(roll[0])]);
  await dice(group, 'Units', [Number(roll[1])]);
}
