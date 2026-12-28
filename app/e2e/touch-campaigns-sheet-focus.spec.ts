/* A sheet of the game night opens on its own form: the focus is in it and stays, what is typed at once is kept. The sheets used to
   open on the form of the time before, which was swapped a moment later: the focus fell to the page and the words with it (seen as
   a test of the correction that failed now and then). React's scheduler is slowed down, so the late swap shows every time. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { playServer, SAVE } from './play.ts';

const LATE = 300;

async function slowReact(page: Page) {
  await page.addInitScript((ms) => {
    const post = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function (this: MessagePort, ...args: unknown[]) {
      setTimeout(() => Reflect.apply(post, this, args), ms);
    } as typeof post;
  }, LATE);
}

/** Once everything React had to do is done: the focus is on the first field of the sheet's form. */
async function focusOnFirstField(page: Page, sheet: Locator) {
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(3 * LATE);
  expect(
    await sheet.evaluate((d) => document.activeElement === d.querySelector('form :is(input, select, textarea)')),
    'the focus is on the first field',
  ).toBe(true);
}

/** Opens a sheet and types at once, without looking: the words are in its text field. */
async function typesAtOnce(page: Page, open: Locator, sheet: Locator) {
  await open.click();
  await page.keyboard.type('Snow, not rain.');
  await focusOnFirstField(page, sheet);
  await expect(sheet.locator('textarea')).toHaveValue('Snow, not rain.');
}

const shut = async (sheet: Locator) => {
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toBeHidden();
  // the step back of the closed sheet has arrived
  await expect.poll(() => sheet.page().evaluate(() => !!history.state?.mordheimSheet)).toBe(false);
};

async function battle(page: Page, role: 'leader' | 'player') {
  await slowReact(page);
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    role,
    others: [
      { player: 'Anna', data: { ...SAVE, name: 'The Grey Penitents' }, role: 'leader' },
      { player: 'Ben', data: { ...SAVE, name: 'Clan Skrittle' } },
    ],
  });
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
  const [penitents, skrittle] = b.participants.map((p) => p.warbandId) as [string, string];
  srv.entryElsewhere(b.id, {
    id: '11111111-1111-4111-8111-111111111111',
    turn: 2,
    kind: 'event',
    payload: { text: 'Rain over the Stir.' },
    author: 'Anna',
  });
  srv.entryElsewhere(b.id, {
    id: '22222222-2222-4222-8222-222222222222',
    turn: 1,
    kind: 'casualty',
    payload: {
      victim: { warbandId: penitents, name: 'Magda' },
      attacker: { warbandId: skrittle, name: 'Clan Skrittle' },
      note: '',
    },
    author: 'Anna',
  });
  await page.goto(`campaign/${c.id}/battles/${b.id}`);
  await expect(page.getByRole('list', { name: 'Protocol' })).toContainText('Rain over the Stir.');
}

test('a leader: every sheet opens on its own form', async ({ page }) => {
  test.slow();
  await battle(page, 'leader');
  const dialog = (name: string | RegExp) => page.getByRole('dialog', { name });
  const button = (name: string) => page.getByRole('button', { name, exact: true });

  const event = dialog('Event · turn 1');
  await typesAtOnce(page, button('+ Event'), event);
  await shut(event);
  // a second time: the form of the first time is gone, not shown again
  await typesAtOnce(page, button('+ Event'), event);
  await shut(event);

  const protocol = page.getByRole('list', { name: 'Protocol' });
  const entry = (text: string) => protocol.getByRole('listitem').filter({ hasText: text });

  const casualty = dialog('Out of action · turn 1');
  await button('+ Casualty').click();
  await focusOnFirstField(page, casualty);
  await shut(casualty);

  const correction = dialog('Correct the casualty');
  await entry('Magda').getByRole('button', { name: 'Correct' }).click();
  await focusOnFirstField(page, correction);
  await shut(correction);

  const eventAgain = dialog('Correct the event');
  await entry('Rain over the Stir.').getByRole('button', { name: 'Correct' }).click();
  await focusOnFirstField(page, eventAgain);
  await shut(eventAgain);

  const picture = dialog('A picture · turn 1');
  await button('+ Picture').click();
  await focusOnFirstField(page, picture);
  await shut(picture);

  const quote = dialog('A quote · turn 1');
  await button('+ Quote').click();
  await focusOnFirstField(page, quote);
  await shut(quote);

  const note = dialog('A note · turn 1');
  await button('+ Note').click();
  await focusOnFirstField(page, note);
  await note.getByLabel('What happened', { exact: true }).fill('The quay is on fire.');
  await note.getByRole('button', { name: 'Save the note' }).click();
  await expect(note).toBeHidden();
  const edit = dialog('Edit the note · turn 1');
  await entry('The quay is on fire.').getByRole('button', { name: 'Edit' }).click();
  await focusOnFirstField(page, edit);
});

test('a player: a correction from below the protocol and from an entry keeps what is typed', async ({ page }) => {
  test.slow();
  await battle(page, 'player');
  const sheet = page.getByRole('dialog', { name: 'Suggest a correction' });
  const below = page.getByRole('button', { name: 'Suggest a correction', exact: true });
  await typesAtOnce(page, below, sheet);
  await shut(sheet);

  await page
    .getByRole('list', { name: 'Protocol' })
    .getByRole('button', { name: /^More for “Rain/ })
    .click();
  const menu = page.getByRole('dialog', { name: 'Turn 2 · Event' });
  await menu.getByRole('button', { name: 'Suggest a correction' }).click();
  // the menu closes first, then the correction opens: typed once it is there
  await expect(sheet).toBeVisible();
  await page.keyboard.type('Snow, not rain.');
  await focusOnFirstField(page, sheet);
  await expect(sheet.locator('textarea')).toHaveValue('Snow, not rain.');
  await expect(sheet).toContainText('About: “Rain over the Stir.”');
});
