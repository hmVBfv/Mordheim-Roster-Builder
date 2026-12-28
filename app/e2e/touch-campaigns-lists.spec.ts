/* The other lists swiped with a finger (ui/swipe/): notes and pictures, members, questions, the people, factions and reputation of
   the world, a draft scenario, the background and the groups of warbands. Far left takes a row away after a question – the row's own
   where the button asks none, else the one the button asks. Campaign app only. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, SAVE, serverWarband } from './play.ts';
import { drag, hold, swipe } from './touch.ts';

const id = (n: number) => `${String(n).padStart(8, '0')}-1111-4000-8000-000000000000`;

async function campaign(page: Page) {
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    others: [{ player: 'Anna', data: { ...SAVE, name: 'The Grey Penitents' } }],
  });
  const put = (path: string, body: Record<string, unknown>) => {
    const res = srv.handle('PUT', `/campaigns/${c.id}${path}`, new URLSearchParams(), body);
    expect(res.status, `${path}: the stand-in takes it`).toBeLessThan(300);
  };
  return { srv, c, put };
}

const rows = (page: Page | Locator, text: string | RegExp) =>
  page.locator('[data-swipe-row]').filter({ hasText: text });
const question = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });

/** As `swipe`, with the row in the middle of the screen first: the last rows of a page lie under the navigation bar. */
async function pull(page: Page, row: Locator, dx: number) {
  await row.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await swipe(page, row, dx);
}

/** Far left, the question the row then shows, "Cancel" (or the like) leaves the row, the answer yes takes it away. */
async function farAsks(
  page: Page,
  row: Locator,
  o: { title: string; keep?: string; yes: string; far?: () => Promise<void> },
) {
  const far = o.far ?? (() => pull(page, row, -230));
  await far();
  const ask = question(page, o.title);
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: o.keep ?? 'Cancel', exact: true }).click();
  await expect(ask).toBeHidden();
  await expect(row).toBeVisible();
  await far();
  await ask.getByRole('button', { name: o.yes, exact: true }).click();
  await expect(row).toHaveCount(0);
}

for (const theme of ['ashes', 'codex'] as const) {
  test(`far left takes a note and a picture out after the row's question, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const { c, put } = await campaign(page);
    put(`/notes/${id(1)}`, { text: 'The ferry was rotten.', kind: 'general', visibility: 'public' });
    put(`/attachments/${id(2)}`, { mime: 'image/png', bytes: 10, width: 4, height: 3, caption: 'The ferry' });
    await page.goto(`campaign/${c.id}/notes`);
    const note = rows(page, 'The ferry was rotten.');
    const picture = rows(page, 'The ferry').filter({ has: page.locator('figure') });
    await expect(note).toBeVisible();
    await expect(picture).toBeVisible();
    await expect(page.getByRole('note')).toContainText('Swipe a row');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-lists-notes`);
    await farAsks(page, note, { title: 'Take out?', yes: 'Take out' });
    await farAsks(page, picture, { title: 'Take out?', yes: 'Take out' });
  });
}

test('held, a note offers its actions; with a short pull it stays', async ({ page }) => {
  const { c, put } = await campaign(page);
  put(`/notes/${id(1)}`, { text: 'The ferry was rotten.', kind: 'general', visibility: 'public' });
  await page.goto(`campaign/${c.id}/notes`);
  const note = rows(page, 'The ferry was rotten.');
  await expect(note).toBeVisible();
  await pull(page, note, -100);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(note).toBeVisible();
  await hold(page, note);
  const menu = page.getByRole('dialog', { name: /^A note by / });
  await expect(menu.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Take out' })).toBeVisible();
  await shot(page, 'lists-note-menu');
});

test('far left takes a member out after the row’s question', async ({ page }) => {
  const { c } = await campaign(page);
  await page.goto(`campaign/${c.id}/manage`);
  const anna = page
    .getByRole('list')
    .filter({ hasText: 'Anna' })
    .locator('[data-swipe-row]')
    .filter({ hasText: 'Anna' });
  await expect(anna).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'lists-members');
  await farAsks(page, anna, { title: 'Take out?', yes: 'Take out' });
});

test('far left withdraws a question after the row’s question', async ({ page }) => {
  const { c, put } = await campaign(page);
  put(`/questions/${id(1)}`, { to: 'user-anna', text: 'Why did you cross the ferry?' });
  await page.goto(`campaign/${c.id}/questions`);
  const row = rows(page, 'Why did you cross the ferry?');
  await expect(row).toBeVisible();
  await pull(page, row, -230);
  const ask = question(page, 'Withdraw?');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await pull(page, row, -230);
  await ask.getByRole('button', { name: 'Withdraw' }).click();
  await expect(page.getByText('Question withdrawn.')).toBeVisible();
  // a withdrawn question has nothing to take away any more
  await expect(row).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Questions' })).toContainText('Why did you cross the ferry?');
});

test('far left asks the question of the button for an NPC, a faction and a reputation entry', async ({ page }) => {
  const { srv, c, put } = await campaign(page);
  put(`/world/factions/${id(1)}`, { nameEn: 'The Ferry Guild' });
  put(`/world/npcs/${id(2)}`, { nameEn: 'Old Marta', factionId: id(1) });
  put(`/world/reputation/${id(3)}`, {
    warbandId: c.enrolments[0]!.warbandId,
    factionId: id(1),
    delta: 2,
    reason: 'Paid the toll.',
  });
  expect(srv.state.reputation.size).toBe(1);
  await page.goto(`campaign/${c.id}/world`);
  const npc = rows(page, 'Old Marta');
  const faction = rows(page, /^The Ferry Guild/);
  const entry = rows(page, 'Paid the toll.');
  await expect(npc).toBeVisible();
  await expect(page.getByRole('note')).toHaveCount(1);
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'lists-world');
  await farAsks(page, entry, { title: 'Take this entry out?', yes: 'Remove' });
  await farAsks(page, npc, { title: 'Remove Old Marta?', yes: 'Remove' });
  await farAsks(page, faction, { title: 'Remove The Ferry Guild?', yes: 'Remove' });
});

test('far left removes a draft scenario after the question of the button', async ({ page }) => {
  const { c, put } = await campaign(page);
  put(`/scenarios/${id(1)}`, { title: 'The ferry crossing', body: 'Cross the river.' });
  await page.goto(`campaign/${c.id}/world`);
  const draft = rows(page, 'The ferry crossing');
  await expect(draft).toBeVisible();
  await expect(page.getByRole('note')).toHaveCount(1);
  await farAsks(page, draft, { title: 'Remove The ferry crossing?', yes: 'Remove' });
});

test('far left takes a background entry out after the question of the button', async ({ page }) => {
  const { srv, c } = await campaign(page);
  srv.backgroundFrom(c.id, { kind: 'thread', title: 'The sunken bell' });
  await page.goto(`campaign/${c.id}/background`);
  const row = rows(page, 'The sunken bell');
  await expect(row).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'lists-background');
  await farAsks(page, row, { title: 'Take it out?', keep: 'Keep it', yes: 'Take it out' });
});

test('in the sheet of the groups, far left asks and the sheet stays open', async ({ page }) => {
  const srv = await playServer(page);
  serverWarband(srv, 'The Ardent Caravan');
  srv.handle('PUT', `/library/${id(1)}`, new URLSearchParams(), {
    kind: 'warband_group',
    name: 'Reikland bands',
    body: { warbands: [] },
  });
  await page.goto('warbands');
  await page.getByRole('button', { name: 'Groups', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Groups of warbands' });
  const row = rows(sheet, /^Rename/);
  await expect(row).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'lists-groups');
  // the name's field takes no gesture (a finger writes there): the pull goes along the line of the buttons
  const far = async () => {
    const line = (await row.getByRole('button', { name: /^Remove / }).boundingBox())!;
    const box = (await row.locator('[data-swipe-head]').boundingBox())!;
    const y = line.y + line.height / 2;
    await drag(page, [
      { x: box.x + box.width - 30, y },
      { x: box.x + box.width - 260, y },
    ]);
  };
  await far();
  const ask = question(page, 'Remove?');
  await expect(ask).toContainText('Reikland bands');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(ask).toBeHidden();
  await expect(sheet).toBeVisible();
  await far();
  await ask.getByRole('button', { name: 'Remove' }).click();
  await expect(row).toHaveCount(0);
  await expect(sheet).toBeVisible();
});

test('with swipe gestures off no list takes a pull', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mordheim-gestures', 'off'));
  const { c, put } = await campaign(page);
  put(`/notes/${id(1)}`, { text: 'The ferry was rotten.', kind: 'general', visibility: 'public' });
  put(`/questions/${id(2)}`, { to: 'user-anna', text: 'Why did you cross the ferry?' });
  for (const [path, text] of [
    ['notes', 'The ferry was rotten.'],
    ['manage', 'Anna'],
    ['questions', 'Why did you cross the ferry?'],
  ] as const) {
    await page.goto(`campaign/${c.id}/${path}`);
    const words = page.getByText(text).first();
    await expect(words).toBeVisible();
    await expect(page.locator('[data-swipe-row]')).toHaveCount(0);
    await words.scrollIntoViewIfNeeded();
    const box = (await words.boundingBox())!;
    const y = box.y + box.height / 2;
    await drag(page, [
      { x: 320, y },
      { x: 60, y },
    ]);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(words).toBeVisible();
  }
});

test('the game night takes no swipe (V5)', async ({ page }) => {
  const { srv, c, put } = await campaign(page);
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
  put(`/notes/${id(1)}`, { text: 'The ferry was rotten.', kind: 'general', battleId: b.id, visibility: 'public' });
  await page.goto(`campaign/${c.id}/battles/${b.id}`);
  await expect(page.getByText('The ferry was rotten.')).toBeVisible();
  await expect(page.locator('[data-swipe-row]')).toHaveCount(0);
});
