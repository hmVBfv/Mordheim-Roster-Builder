/* T10: every single die that is typed has the six keys on a phone – the exploration's dice, the Merchant's D6, the D66 and D6 of the
   injury sheet and the D6 of an advance – none of them calls up the keyboard, and none reaches out of its box at 360 px. */
import { readFileSync } from 'node:fs';
import { loadSave } from '@mordheim/core';
import { loadGameData } from '@mordheim/core/node';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { d66 } from './d66.ts';
import { dice } from './dice.ts';
import { noSideScroll, shot, tapTargets, unit, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

const rules = loadGameData();
const SAMPLE = readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8');

/* six keys of a finger's size in one row, inside whatever frames them */
async function sixKeys(die: Locator) {
  await expect(die.getByRole('radio')).toHaveText(['1', '2', '3', '4', '5', '6']);
  const boxes = await die.getByRole('radio').evaluateAll((keys) => keys.map((k) => k.getBoundingClientRect().toJSON()));
  for (const b of boxes) {
    expect(b.width).toBeGreaterThanOrEqual(44);
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.y).toBe(boxes[0]!.y);
  }
  // the nearest frame or sheet around the keys holds them
  const spill = await die.evaluate((el) => {
    const keys = [...el.querySelectorAll('button')].at(-1)!.getBoundingClientRect();
    const frame = el.closest('fieldset, dialog, li')!.getBoundingClientRect();
    return keys.right - frame.right;
  });
  expect(spill, 'the keys reach out of their box').toBeLessThanOrEqual(0);
}

const fits = (sheet: Locator) =>
  sheet.evaluate((el) => el.scrollWidth - el.clientWidth).then((over) => expect(over).toBeLessThanOrEqual(0));

const radios = (scope: Page | Locator, name: string) => scope.getByRole('radiogroup', { name, exact: true });

function merchant() {
  const loaded = loadSave(rules, {
    ...SAVE,
    name: 'The Silver Caravan',
    hired: [{ key: 'cathayanmerchant', uid: 'hs1' }],
    dp: [],
    stash: { wyrd: 3 },
  });
  if (!loaded.ok) throw new Error('the fixture does not load');
  return loaded.state;
}

for (const theme of ['ashes', 'codex'] as const) {
  test(`dice of the aftermath are six keys each, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page, true, { totp: true });
    const c = srv.addCampaign({ name: 'The Hel Fenn Campaign' });
    const mine = crypto.randomUUID();
    srv.handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), { warbandId: mine, data: merchant() });
    const b = srv.addBattle(c.id, { title: 'The market', warbandIds: [mine] });
    b.participants[0]!.outcome = 'victory';
    b.status = 'closed';
    await page.goto(`campaign/${c.id}`);
    await expect(page.getByRole('region', { name: 'Open for you' })).toBeVisible();
    await page.goto(`warbands/${mine}/aftermath/${b.id}`);
    await page.getByRole('button', { name: 'Start the aftermath' }).click();

    const step = page.locator('li[aria-current="step"]');
    const title = step.getByRole('heading', { level: 3 }).first();
    const next = page.getByRole('button', { name: /^(Done|Skip) – next step$/ });
    const goTo = async (name: RegExp) => {
      await expect(title).toBeVisible();
      for (let i = 0; i < 8 && !name.test((await title.textContent()) ?? ''); i++) await next.click();
      await expect(title).toHaveText(name);
    };

    await goTo(/^Exploration$/);
    await dice(step, 'Die', [1, 2, 3, 4]); // one for each Hero and one for the win
    for (const i of [1, 2, 3, 4]) await sixKeys(radios(step, `Die ${i}`));
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-dice-exploration`);
    await page.reload(); // the picture drops the emulated touch screen

    await goTo(/wyrdstone/i);
    await dice(step, 'Merchant D6', [4]);
    await sixKeys(radios(step, 'Merchant D6'));
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-dice-merchant`);
  });

  test(`dice of the injury and advance sheets are six keys each, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await page.route('**/api/v1/**', (r) => r.fulfill({ json: { user: null, pending: false } }));
    await page.goto('./');
    await page.getByRole('button', { name: 'Import a warband' }).first().click();
    await page.getByRole('textbox').fill(SAMPLE);
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeVisible();
    const sheet = page.locator('dialog[open]');

    // a Hero's D66: tens and units; Multiple Injuries asks for more of them
    await (await unit(page, 'Magda')).getByRole('button', { name: 'Injury for Magda' }).click();
    await d66(sheet, 'D66 as rolled', '16');
    await sheet
      .getByRole('group', { name: 'D6: how many more' })
      .getByRole('button', { name: '1', exact: true })
      .click();
    await d66(sheet, 'Further result 1, D66', '22');
    for (const roll of ['D66 as rolled', 'Further result 1, D66'])
      for (const die of ['Tens', 'Units']) await sixKeys(radios(sheet.getByRole('group', { name: roll }), die));
    await fits(sheet);
    await tapTargets(page);
    await shot(page, `${theme}-dice-d66`);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(sheet).toHaveCount(0);

    // a Henchman's D6
    await (await unit(page, 'Warrior')).getByRole('button', { name: 'Injury for Warrior' }).click();
    await dice(sheet, 'D6 as rolled', [4]);
    await sixKeys(radios(sheet, 'D6 as rolled'));
    await fits(sheet);
    await tapTargets(page);
    await shot(page, `${theme}-dice-d6`);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(sheet).toHaveCount(0);

    // the D6 of an advance (a 2D6 of 6 is Strength or Attack)
    await (await unit(page, 'Ulrich the Grey')).getByRole('button', { name: 'Advance' }).click();
    await sheet.getByRole('textbox', { name: '2D6 as rolled' }).fill('6');
    await dice(sheet, 'D6 as rolled', [2]);
    await sixKeys(radios(sheet, 'D6 as rolled'));
    await fits(sheet);
    await tapTargets(page);
    await shot(page, `${theme}-dice-advance`);
  });
}
