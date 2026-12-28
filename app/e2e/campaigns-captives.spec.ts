/* A captive between two players (package S8), each signed in on a phone of their own at the same server: Kai's warband holds Greta, Ben is her
   player. Kai asks a ransom, Ben rejects it, then pays the next one, and both treasuries have it. In the second battle's stead: Kai sells
   her, and Ben reads that she never returned, and why. */
import { ctxOf, goldCurrent, loadSave } from '@mordheim/core';
import { loadGameData } from '@mordheim/core/node';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { captiveSave } from '../../core/test/support/captives.ts';
import { noSideScroll, shot, tapTargets, useTheme } from './helpers.ts';
import { joinServer, playServer } from './play.ts';

const rules = loadGameData();
const BEN = { id: 'user-ben', username: 'ben', displayName: 'Ben' };
const NOBODY = new URLSearchParams();

async function twoPlayers(page: Page, browser: Browser, baseURL: string) {
  const srv = await playServer(page, true, { totp: true });
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign' });
  c.members.push({ userId: BEN.id, displayName: BEN.displayName, role: 'player' });
  const watch = crypto.randomUUID();
  const ravens = crypto.randomUUID();
  const enter = (warbandId: string, wb: string, name: string, hero: string) =>
    srv.handle('POST', `/campaigns/${c.id}/enrolments`, NOBODY, {
      warbandId,
      data: captiveSave(rules, wb, name, hero, null).data,
    });
  enter(watch, 'undead', 'Night Watch', 'Morkar');
  srv.as(BEN);
  enter(ravens, 'merc', 'The Iron Ravens', 'Greta');
  srv.as();
  srv.handle('POST', `/campaigns/${c.id}/enrolments/${c.enrolments[1]!.id}/confirm`, NOBODY, {});
  const b = srv.addBattle(c.id, { title: 'Hel Fenn ferry', warbandIds: [watch, ravens] });
  b.participants[0]!.outcome = 'victory';
  b.participants[1]!.outcome = 'defeat';
  b.status = 'closed';
  // both have been through the injuries: Greta rolled 61
  srv.versionElsewhere(watch, captiveSave(rules, 'undead', 'Night Watch', 'Morkar', b.id, false).data);
  srv.versionElsewhere(ravens, captiveSave(rules, 'merc', 'The Iron Ravens', 'Greta', b.id).data);

  const phone = await browser.newContext({
    baseURL,
    viewport: { width: 360, height: 740 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  const bens = await phone.newPage();
  await joinServer(bens, srv, BEN);
  /** The treasury as the server has it: the newest draft of that warband. */
  const gold = (id: string) => {
    const w = srv.state.warbands.get(id)!;
    const r = loadSave(rules, w.draft?.data ?? w.versions.at(-1)!.data);
    if (!r.ok) throw new Error('the save does not load');
    return goldCurrent(ctxOf(rules, r.state));
  };
  return { srv, watch, ravens, b, bens, phone, gold };
}
const captives = (page: Page) => page.getByRole('region', { name: 'Captives' });

test('a ransom: asked, rejected, asked again and paid; both treasuries have it', async ({ page, browser, baseURL }) => {
  await useTheme(page, 'ashes');
  const w = await twoPlayers(page, browser, baseURL!);
  await useTheme(w.bens, 'parchment');
  const before = { watch: w.gold(w.watch), ravens: w.gold(w.ravens) };
  const ask = async (gc: string) => {
    await captives(page).getByRole('button', { name: 'Decide his fate…' }).click();
    const sheet = page.getByRole('dialog', { name: 'What becomes of Greta?' });
    await sheet.getByRole('radio', { name: /Ask a ransom/ }).check();
    await sheet.getByLabel('Your price, in gc').fill(gc);
    if (gc === '90') await shot(page, 'ashes-captive-fate');
    await sheet.getByRole('button', { name: 'Send the offer' }).click();
    await expect(captives(page)).toContainText(`You ask ${gc} gc. The Iron Ravens have not answered yet.`);
  };

  // Kai finds her under "Open for you"
  await page.goto('');
  await page.getByRole('link', { name: /Captive: Greta \(The Iron Ravens\)/ }).click();
  await expect(captives(page)).toContainText('He is in your hands. What becomes of him?');
  await ask('90');

  // Ben is asked, and declines
  await w.bens.goto('');
  await w.bens.getByRole('link', { name: /Ransom for Greta: 90 gc/ }).click();
  await expect(captives(w.bens)).toContainText('Night Watch ask 90 gc.');
  await noSideScroll(w.bens);
  await tapTargets(w.bens);
  await shot(w.bens, 'parchment-captive-asked');
  await captives(w.bens).getByRole('button', { name: 'Reject' }).click();
  await expect(captives(w.bens)).toContainText('You rejected their offer (90 gc).');
  expect({ watch: w.gold(w.watch), ravens: w.gold(w.ravens) }).toEqual(before);

  // the next price is paid
  await page.reload();
  await expect(captives(page)).toContainText('The Iron Ravens rejected your offer (90 gc).');
  await ask('30');
  await w.bens.reload();
  await captives(w.bens).getByRole('button', { name: 'Pay 30 gc' }).click();
  await expect(w.bens.getByText('Greta ransomed for 30 gc; he is back.')).toBeVisible();
  await expect(captives(w.bens)).toHaveCount(0);
  await expect.poll(() => w.gold(w.ravens)).toBe(before.ravens - 30);

  await page.goto('');
  await page.getByRole('link', { name: /Captive: Greta \(The Iron Ravens\).*to book/ }).click();
  await captives(page).getByRole('button', { name: 'Book the gold' }).click();
  await expect(captives(page)).toContainText('The Iron Ravens paid 30 gc for him.');
  await expect.poll(() => w.gold(w.watch)).toBe(before.watch + 30);
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'ashes-captive-paid');
  await w.phone.close();
});

test('sold to slavers: gold and sword for the captors, "never returned" for his player', async ({
  page,
  browser,
  baseURL,
}) => {
  await useTheme(page, 'parchment');
  const w = await twoPlayers(page, browser, baseURL!);
  await useTheme(w.bens, 'ashes');
  const before = { watch: w.gold(w.watch), ravens: w.gold(w.ravens) };
  await page.goto(`warbands/${w.watch}/aftermath/${w.b.id}`);
  await captives(page).getByRole('button', { name: 'Decide his fate…' }).click();
  const sheet = page.getByRole('dialog', { name: 'What becomes of Greta?' });
  await sheet.getByRole('radio', { name: /Sell him to slavers/ }).check();
  await sheet.getByRole('radiogroup', { name: 'D6 of the slavers' }).getByRole('radio', { name: '4' }).click();
  await expect(sheet).toContainText('They pay 20 gc.');
  await tapTargets(page);
  await shot(page, 'parchment-captive-sold');
  await sheet.getByRole('button', { name: 'Do it' }).click();
  await expect(captives(page)).toContainText('Sold to slavers for 20 gc. His equipment is yours.');
  await expect.poll(() => w.gold(w.watch)).toBe(before.watch + 20);

  await w.bens.goto('');
  const line = w.bens.getByRole('link', { name: /Greta: never returned/ });
  await expect(line).toContainText('sold to slavers by Night Watch');
  await shot(w.bens, 'ashes-captive-never-returned');
  await line.click();
  await captives(w.bens).getByRole('button', { name: 'Write him off' }).click();
  await expect(w.bens.getByRole('button', { name: /^Greta/ })).toHaveCount(0);
  await expect(captives(w.bens)).toHaveCount(0);
  await expect.poll(() => w.gold(w.ravens)).toBe(before.ravens);
  await w.phone.close();
});
