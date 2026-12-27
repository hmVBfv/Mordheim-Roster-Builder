/* Dice entered with a finger (ui/DiceField.tsx): six keys for each die, no keyboard. */
import { expect, type Locator, type Page } from '@playwright/test';

/* The CI's Chromium (153) forgets the emulated touch screen when it takes a picture of the whole page (`shot` in helpers.ts): from
   then on the page has a mouse, and a die is a field. Say again that there is a finger; the session stays open, or it is forgotten. */
async function fingerAgain(page: Page) {
  if (await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches)) return;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
}

/** Taps `values` into the dice labelled `label`: one die goes by the label alone, several by "label 1", "label 2", … */
export async function dice(page: Page | Locator, label: string, values: number[]) {
  await fingerAgain('page' in page ? page.page() : page);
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
