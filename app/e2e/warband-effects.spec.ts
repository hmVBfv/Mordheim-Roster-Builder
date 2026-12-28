/* What lies on the whole warband stands above the first warrior, and a Hero's own advantage on his card – in all three themes, on a phone
   and on a desktop. */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { boxOf, noSideScroll, shot, tapTargets, unit, useTheme } from './helpers.ts';

const SAVE = JSON.parse(readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8')) as {
  campaign: object;
  models: { uid: number; name: string }[];
};
const ulrich = SAVE.models.find((m) => m.name === 'Ulrich the Grey')!;
/* after its third battle, with an advantage of the warband and one of Ulrich's */
const FOUGHT = {
  ...SAVE,
  campaign: {
    ...SAVE.campaign,
    round: 3,
    perks: [
      {
        id: 'catacombs-entrance',
        text: 'From now on you may re-roll one die when you roll on the Exploration chart.',
        round: 2,
        key: '6 6 6 6 6',
        unique: true,
        explore: { reroll: 1 },
      },
      {
        id: 'combat-manual',
        text: 'He may choose Combat skills whenever he gains a new skill.',
        round: 3,
        key: '5 5 5 5 5 5',
        uid: ulrich.uid,
      },
    ],
  },
};
const CURSED = { ...FOUGHT, effects: [{ id: 900, key: 'gingerbread-curse', round: 3 }] };

async function load(page: Page, save: object, theme: string) {
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
  await useTheme(page, theme);
  await page.goto('./');
  await page.getByRole('button', { name: 'Import a warband' }).first().click();
  await page.getByRole('textbox').fill(JSON.stringify(save));
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeVisible();
}

for (const theme of ['ashes', 'codex', 'chronicle']) {
  test(`a curse and two advantages stand above the first warrior in ${theme}`, async ({ page }) => {
    await load(page, CURSED, theme);
    const marks = page.getByLabel('Warband effects and advantages');
    const heroes = (await boxOf(page.getByRole('heading', { level: 2, name: 'Heroes', exact: true })))!;
    for (const name of ['Curse of the hag', 'Entrance to the Catacombs', 'Combat manual']) {
      const chip = marks.locator('summary').getByText(name, { exact: true });
      await expect(chip).toBeVisible();
      const box = (await boxOf(chip))!;
      expect(box.y + box.height, `${name} is above the first warrior`).toBeLessThan(heroes.y);
    }
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-warband-effects`);

    await marks.locator('summary').click();
    await expect(marks.getByText(/re-roll one die/)).toBeVisible();
    await expect(marks.getByText('Ulrich the Grey · Fighting arena, battle 3')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-warband-effects-open`);
    await marks.locator('summary').click();

    const card = await unit(page, 'Ulrich the Grey', 'Skills & injuries');
    const his = card.getByRole('list', { name: 'Standing advantages of Ulrich the Grey' });
    await his.getByRole('button', { name: 'Combat manual' }).click();
    await expect(page.getByRole('tooltip')).toContainText('He may choose Combat skills');
    await noSideScroll(page);
    await shot(page, `${theme}-hero-advantage`);
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 1440, height: 900 });
    await marks.locator('summary').click();
    await expect(marks.getByText(/re-roll one die/)).toBeVisible();
    // the buttons of the head stay level with the figures, whatever opens under them
    const [figures, bar] = [
      (await boxOf(page.getByText('Rating', { exact: true }).first().locator('..')))!,
      (await boxOf(page.getByRole('group', { name: 'Warband actions' })))!,
    ];
    expect(Math.abs(figures.y + figures.height - (bar.y + bar.height)), 'buttons and figures').toBeLessThanOrEqual(1);
    await noSideScroll(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, `${theme}-warband-effects-1440`);
  });
}

test('a long name of its own breaks inside the bar', async ({ page }) => {
  const name = 'Wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww'.slice(0, 60);
  await load(page, { ...SAVE, effects: [{ id: 900, key: 'custom', name, text: 'x', round: 0 }] }, 'ashes');
  const marks = page.getByLabel('Warband effects and advantages');
  await expect(marks.locator('summary').getByText(name)).toBeVisible();
  await noSideScroll(page);
  await marks.locator('summary').click();
  await noSideScroll(page);
});

test('an effect is added from the card at the end and moves to the head', async ({ page }) => {
  await load(page, SAVE, 'ashes');
  await expect(page.getByLabel('Warband effects and advantages')).toHaveCount(0);
  await page.getByText('Warband effects', { exact: true }).click();
  await page.getByRole('button', { name: '+ Add a warband effect' }).click();
  const add = page.getByRole('dialog', { name: /^Lasting effect for/ });
  await add.getByRole('button', { name: /^Curse of the hag/ }).click();
  await add.getByRole('button', { name: 'Add Curse of the hag' }).click();
  await expect(page.getByLabel('Warband effects and advantages').locator('summary')).toContainText('Curse of the hag');
  await expect(page.getByText('Warband effects', { exact: true })).toHaveCount(0);
});
