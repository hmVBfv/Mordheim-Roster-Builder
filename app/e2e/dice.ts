/* Dice entered with a finger (ui/DiceField.tsx): six keys for each die, no keyboard. */
import { expect, type Locator, type Page } from '@playwright/test';

/** Taps `values` into the dice labelled `label`: one die goes by the label alone, several by "label 1", "label 2", … */
export async function dice(page: Page | Locator, label: string, values: number[]) {
  for (const [i, value] of values.entries()) {
    const name = values.length > 1 ? `${label} ${i + 1}` : label;
    const die = page.getByRole('radiogroup', { name, exact: true });
    const key = die.getByRole('radio', { name: String(value), exact: true });
    await key.click();
    await expect(key).toBeChecked();
    // no field takes the focus, so the phone's keyboard stays away
    await expect(die.page().locator('input:focus')).toHaveCount(0);
  }
}
