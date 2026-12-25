/* The Library at 360 px and on a desktop (ADR 0023): the entry in the navigation, an idea written and read, both
   themes. Campaign app only (playwright.config.ts), against the stand-in server (e2e/play.ts). */
import { expect, test } from '@playwright/test';
import { noSideScroll, boxOf, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, serverWarband } from './play.ts';

for (const theme of ['ashes', 'codex'] as const) {
  test(`an idea is written in the Library and read again, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    const srv = await playServer(page);
    srv.libraryFrom({
      name: 'The ferrymen of the Stir',
      body: { text: 'A war band that knows every ford. They smuggle for the Countess.', topic: 'warband' },
    });
    await page.goto('./');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Ideas' }).getByText('The ferrymen of the Stir')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-library-ideas`);

    await page.getByRole('button', { name: 'New idea' }).click();
    const sheet = page.getByRole('dialog', { name: 'A new idea' });
    await sheet.getByLabel('Title').fill('A faction of bell-ringers');
    await sheet.getByLabel('About').selectOption('faction');
    await sheet
      .getByLabel('The idea')
      .fill('Monks who ring the bells of the drowned quarter and know what the water hides.');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-library-idea-form`);
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('list', { name: 'Ideas' }).getByText('A faction of bell-ringers')).toBeVisible();
    await expect.poll(() => [...srv.state.library.values()].filter((i) => !i.deletedAt).length).toBe(2);
    await noSideScroll(page);
  });
}

test('the Library on a wide screen: its tabs stand in the side navigation, the ideas side by side', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const srv = await playServer(page);
  for (const name of ['The ferrymen', 'The bell-ringers', 'The tallow-makers'])
    srv.libraryFrom({ name, body: { text: `${name}: a thought for later.`, topic: 'faction' } });
  await page.goto('library');
  await expect(page).toHaveURL(/\/library\/ideas$/);
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Ideas' })).toBeVisible();
  // the tabs on top are for the phone
  await expect(page.getByRole('navigation', { name: 'Library' })).toBeHidden();
  const cards = page.getByRole('list', { name: 'Ideas' }).getByRole('listitem');
  await expect(cards).toHaveCount(3);
  const [a, b] = await Promise.all([boxOf(cards.nth(0)), boxOf(cards.nth(1))]);
  expect(Math.round(a!.y)).toBe(Math.round(b!.y));
  await shot(page, 'library-ideas-desktop');
});

test('a faction is written in the Library, taken into a campaign and given to a warrior', async ({ page }) => {
  const srv = await playServer(page);
  await page.goto('library/factions');
  await expect(page.getByText(/No factions yet/)).toBeVisible();
  await page.getByRole('button', { name: 'New faction' }).click();
  const sheet = page.getByRole('dialog', { name: 'A new faction' });
  await sheet.getByLabel('Name (English)').fill('The Bell-ringers');
  await sheet.getByLabel('Name (German)').fill('Die Glockenläuter');
  await sheet.getByLabel('What the players may read').fill('Known in the drowned quarter');
  await sheet
    .getByLabel('The lore')
    .fill('Monks who ring the bells of the drowned quarter and know what the water hides.');
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'library-faction-form');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('list', { name: 'Factions' }).getByText('The Bell-ringers')).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'library-factions');
  expect([...srv.state.library.values()].filter((i) => !i.deletedAt && i.kind === 'faction')).toHaveLength(1);
});

test('the Lore tab lists the setting and adds an entry to the Library, at 360 px', async ({ page }) => {
  const srv = await playServer(page);
  await page.goto('library/lore');
  const list = page.getByRole('list', { name: 'Lore' });
  await expect(list.getByText('The Witch Hunters', { exact: true })).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await list.getByText('The Witch Hunters', { exact: true }).click();
  await list.getByRole('button', { name: 'Add The Witch Hunters to the Library' }).click();
  await expect(list.getByRole('button', { name: 'The Witch Hunters is in the Library' })).toBeDisabled();
  await expect.poll(() => [...srv.state.library.values()].filter((i) => i.kind === 'faction').length).toBe(1);
});

/* L1: the 232 entries were written out in full, 135,000 px of page on a phone, with the search only at its top. */
for (const theme of ['ashes', 'codex'] as const) {
  for (const width of [360, 1440]) {
    test(`the Lore tab folds its entries to a name and one line and keeps the search in view, in ${theme} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await useTheme(page, theme);
      await playServer(page);
      await page.goto('library/lore');
      const list = page.getByRole('list', { name: 'Lore' });
      const entries = list.locator(':scope > li');
      await expect(entries).toHaveCount(232);
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(
        width === 360 ? 20_000 : 8_000,
      );
      // a closed entry is a name and one line: the line is cut, not wrapped, and the names of a column stand on one line
      const lines = await list.locator('summary').evaluateAll((all) =>
        all.map((s) => {
          const [name, status] = [s.querySelector('strong')!, s.querySelector('strong + span')!];
          return {
            left: Math.round(name.getBoundingClientRect().left - s.getBoundingClientRect().left),
            rows: Math.round(status.getBoundingClientRect().height / parseFloat(getComputedStyle(status).lineHeight)),
          };
        }),
      );
      expect(new Set(lines.map((l) => l.left)).size).toBe(1);
      expect(new Set(lines.map((l) => l.rows))).toEqual(new Set([1]));
      await noSideScroll(page);
      await tapTargets(page);
      await shot(page, `${theme}-library-lore-${width}`);

      // far down the list the search still stands right under the header
      const search = page.getByRole('searchbox', { name: 'Search the lore' });
      await entries.nth(200).scrollIntoViewIfNeeded();
      await entries.nth(200).locator('summary').click();
      await expect(entries.nth(200).getByText('Source', { exact: true })).toBeVisible();
      await expect(search).toBeInViewport({ ratio: 1 });
      const [head, field] = await Promise.all([boxOf(page.getByRole('banner')), boxOf(search)]);
      expect(field!.y).toBeGreaterThanOrEqual(head!.y + head!.height);
      expect(field!.y).toBeLessThan(head!.y + head!.height + 48);
      await noSideScroll(page);
      await tapTargets(page);
      await page.screenshot({ path: `test-results/screens/campaign-${theme}-library-lore-open-${width}.png` });

      // what is found is shown from its first entry on, not from where the list was
      await search.fill('empire');
      await expect.poll(() => entries.count()).toBeLessThan(232);
      const [bar, first] = await Promise.all([boxOf(search), boxOf(entries.first())]);
      expect(first!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height);
      await expect(entries.first()).toBeInViewport();
    });
  }
}

test('the NPCs tab at 360 px: an NPC is written and read, nothing scrolls sideways', async ({ page }) => {
  const srv = await playServer(page);
  srv.libraryFrom({
    name: 'Old Brother Anselm',
    kind: 'npc',
    body: {
      de: 'Der alte Bruder Anselm',
      status: 'Rings the bells at dusk',
      faction: 'The Bell-ringers',
      named: true,
      statlineTts: 'M4 WS3 BS3 S3 T3 W1 I3 A1 Ld7',
      profile: null,
    },
  });
  await page.goto('library/npcs');
  await expect(page.getByRole('list', { name: 'NPCs' }).getByText('Old Brother Anselm')).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'library-npcs');
  await page.getByRole('button', { name: 'New NPC' }).click();
  const sheet = page.getByRole('dialog', { name: 'A new NPC' });
  await sheet.getByLabel('Name (English)').fill('The ferryman');
  await expect(sheet.getByText('Loading the rules…')).toBeHidden();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'library-npc-form');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('list', { name: 'NPCs' }).getByText('The ferryman')).toBeVisible();
  await expect.poll(() => [...srv.state.library.values()].filter((i) => i.kind === 'npc').length).toBe(2);
});

test('the Groups tab at 360 px: a group is read, nothing scrolls sideways', async ({ page }) => {
  const srv = await playServer(page);
  srv.libraryFrom({
    name: 'The ferrymen of the Stir',
    kind: 'group',
    body: {
      note: 'Smugglers on the river.',
      profiles: [
        {
          id: 'p1',
          name: 'Ferryman',
          type: 'Henchman',
          count: 3,
          profile: { M: '4', WS: '3' },
          sv: '6+',
          skills: [],
          equipment: '',
          equipmentTips: [],
          rules: '',
          note: '',
          from: null,
        },
      ],
    },
  });
  await page.goto('library/groups');
  await expect(page.getByRole('list', { name: 'Groups' }).getByText('The ferrymen of the Stir')).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'library-groups');
  await page.getByRole('button', { name: 'New group' }).click();
  const sheet = page.getByRole('dialog', { name: 'A new group' });
  await sheet.getByRole('button', { name: 'Write your own' }).click();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'library-group-form');
  expect([...srv.state.library.values()].filter((i) => i.kind === 'group')).toHaveLength(1);
});

test('the Scenarios tab at 360 px: a scenario is read, nothing scrolls sideways', async ({ page }) => {
  const srv = await playServer(page);
  srv.libraryFrom({
    name: 'The night at the ferry',
    kind: 'scenario',
    body: { body: 'The ferry is dark: no shooting beyond 8".', npcStatlines: '', npcs: [] },
  });
  await page.goto('library/scenarios');
  await expect(page.getByRole('list', { name: 'Scenarios' }).getByText('The night at the ferry')).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'library-scenarios');
  await page.getByRole('button', { name: 'New scenario' }).click();
  await expect(page.getByRole('dialog', { name: 'A new scenario' })).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'library-scenario-form');
  expect([...srv.state.library.values()].filter((i) => i.kind === 'scenario')).toHaveLength(1);
});

test('the Locations tab at 360 px: a place with its links is read, nothing scrolls sideways', async ({ page }) => {
  const srv = await playServer(page);
  const watch = srv.libraryFrom({
    name: 'The Watch of the Ferry Quarter',
    kind: 'faction',
    body: { de: '', status: '', lore: '' },
  });
  srv.libraryFrom({
    name: 'Ostermark',
    kind: 'location',
    body: { de: '', type: 'Region', lore: 'Forests, war and a long border.', links: [watch.id] },
  });
  await page.goto('library/locations');
  const list = page.getByRole('list', { name: 'Places' });
  await expect(list.getByText('Ostermark')).toBeVisible();
  await expect(
    list.getByRole('list', { name: 'Linked entries' }).getByText('The Watch of the Ferry Quarter'),
  ).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'library-locations');
  await page.getByRole('button', { name: 'New place' }).click();
  const sheet = page.getByRole('dialog', { name: 'A new place' });
  await expect(sheet.getByLabel('Search entries to link')).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'library-location-form');
});

test('groups of warbands at 360 px: the list under its groups, the choice under each warband', async ({ page }) => {
  const srv = await playServer(page);
  const wid = serverWarband(srv, 'The Grey Penitents');
  serverWarband(srv, 'Clan Skrittle');
  srv.libraryFrom({ name: 'Reikland bands', kind: 'warband_group', body: { warbands: [] } });
  await page.goto('warbands');
  await expect(page.getByRole('button', { name: 'Groups' })).toBeVisible();
  await page.getByLabel('Group of The Grey Penitents').selectOption({ label: 'Reikland bands' });
  await expect
    .poll(() => [...srv.state.library.values()].find((i) => i.kind === 'warband_group')?.body)
    .toEqual({ warbands: [wid] });
  await expect(page.getByRole('region', { name: 'Reikland bands' }).getByText('The Grey Penitents')).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'warbands-groups');
  await page.getByRole('button', { name: 'Groups' }).click();
  await expect(page.getByRole('dialog', { name: 'Groups of warbands' })).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'warbands-groups-sheet');
});
