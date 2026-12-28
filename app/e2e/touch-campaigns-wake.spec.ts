/* The screen stays on at the game night and in the aftermath (ui/useWakeLock.ts). Whether the headless browser grants a real lock does
   not matter: a stand-in notes what the pages ask for and give back. */
import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

const SWITCH = 'Keep the screen on during a battle';

/** How many locks have been asked for, and how many of them are still held. */
const locks = (page: Page) =>
  page.evaluate(() => (window as unknown as { locks: { asked: number; held: number } }).locks);

async function watchLocks(page: Page) {
  await page.addInitScript(() => {
    const seen = { asked: 0, held: 0 };
    Object.assign(window, { locks: seen });
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: () => {
          seen.asked++;
          seen.held++;
          return Promise.resolve({ release: () => Promise.resolve(void seen.held--) });
        },
      },
    });
  });
}

/** A battle with a warband of one's own in it, led by oneself. */
async function table(page: Page) {
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: [{ player: 'Anna', data: SAVE }] });
  const mine = crypto.randomUUID();
  srv.handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), {
    warbandId: mine,
    data: { ...SAVE, name: 'The Black Caravan' },
  });
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
  return { c, b };
}

test('held at the game night and in the aftermath, not for a closed battle', async ({ page }) => {
  await watchLocks(page);
  const { c, b } = await table(page);
  await page.goto(`campaign/${c.id}/battles/${b.id}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Battle 1');
  await expect.poll(() => locks(page)).toEqual({ asked: 1, held: 1 });

  // closed: the phone may dim again
  await page.getByRole('button', { name: 'Close the battle…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close the battle', exact: true }).click();
  await expect(page.getByText('This battle is closed')).toBeVisible();
  await expect.poll(() => locks(page)).toEqual({ asked: 1, held: 0 });

  // on to the aftermath: asked for again
  await page.getByRole('link', { name: 'Your aftermath' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'After battle 1' })).toBeVisible();
  await expect.poll(() => locks(page)).toEqual({ asked: 2, held: 1 });
  await page.getByRole('link', { name: 'The Black Caravan' }).click();
  await expect.poll(() => locks(page)).toEqual({ asked: 2, held: 0 });
});

for (const theme of ['ashes', 'codex'] as const) {
  test(`switched off under This device, nothing is asked for, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await watchLocks(page);
    const { c, b } = await table(page);
    await page.goto('account');
    const box = page.getByRole('group', { name: 'This device' }).getByRole('checkbox', { name: SWITCH });
    await expect(box).toBeChecked();
    await box.tap();
    await expect(box).not.toBeChecked();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-screen-on-switch`);
    await page.goto(`campaign/${c.id}/battles/${b.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Battle 1');
    await expect(page.getByRole('button', { name: '+ Event' })).toBeVisible();
    expect(await locks(page)).toEqual({ asked: 0, held: 0 });
  });
}
