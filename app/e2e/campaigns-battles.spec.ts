/* The "Battles" tab in the built campaign app, against the stand-in server
   (e2e/play.ts): as a player on a phone and as a leader on a desktop, with
   the five battles of an invented group of four. */
import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, boxOf, shot, tapTargets, useTheme } from './helpers.ts';
import { playServer, SAVE } from './play.ts';

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('console', (m) => {
    if (m.type() !== 'error' || /net::ERR_/.test(m.text())) return;
    if (m.location().url.includes('/api/v1/') && /status of 4\d\d/.test(m.text())) return;
    errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
});
test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

const NAMES = ['The Iron Ravens', "Clan Rikkit's Claw", 'The Von Drak Retinue', 'The Festering Troupe'];
type Outcome = 'victory' | 'defeat' | 'routed';
/** who (index into NAMES), outcome, models lost, rating before and after */
type Row = [number, Outcome, number, number, number];
const FIVE: { round: number; title: string; district: string; rows: Row[] }[] = [
  {
    round: 1,
    title: 'Skirmish at the Market Square',
    district: 'marketsquare',
    rows: [
      [0, 'victory', 3, 96, 104],
      [1, 'routed', 4, 119, 126],
    ],
  },
  {
    round: 1,
    title: 'Among the graves',
    district: 'cemetery',
    rows: [
      [3, 'victory', 3, 91, 98],
      [2, 'routed', 5, 98, 107],
    ],
  },
  {
    round: 2,
    title: 'The road to the Temple',
    district: 'cemetery',
    rows: [
      [0, 'victory', 2, 104, 109],
      [2, 'routed', 3, 107, 111],
    ],
  },
  {
    round: 2,
    title: 'Rats in the market',
    district: 'marketsquare',
    rows: [
      [3, 'victory', 4, 98, 109],
      [1, 'routed', 2, 126, 110],
    ],
  },
  {
    round: 3,
    title: "The Comet's Shard",
    district: 'marketsquare',
    rows: [
      [3, 'victory', 1, 109, 115],
      [0, 'routed', 2, 109, 101],
      [1, 'routed', 1, 110, 113],
      [2, 'defeat', 2, 111, 120],
    ],
  },
];

async function fiveBattles(page: Page, role: 'leader' | 'player') {
  const srv = await playServer(page, true, { totp: role === 'leader' });
  const c = srv.addCampaign({
    name: 'Ashes over the Stir',
    role,
    round: 3,
    others: NAMES.map((name, i) => ({
      player: ['Anna', 'Bernd', 'Clara', 'Dmitri'][i]!,
      data: { ...SAVE, name },
      role: i === 0 && role === 'player' ? ('leader' as const) : ('player' as const),
    })),
  });
  const totals = (rating: number) => ({ rating, spent: 0, models: 10, heroes: 3, gold: 0, fallen: 0 });
  FIVE.forEach((f, n) => {
    const b = srv.addBattle(c.id, {
      title: f.title,
      round: f.round,
      warbandIds: f.rows.map(([who]) => c.enrolments[who]!.warbandId),
    });
    b.district = f.district;
    b.status = 'closed';
    b.closedAt = `2026-12-${20 + n}T12:00:00.000Z`;
    f.rows.forEach(([who, outcome, lost, before, after], k) => {
      const e = c.enrolments[who]!;
      const p = b.participants.find((x) => x.warbandId === e.warbandId)!;
      p.outcome = outcome;
      p.confirm = { rev: 1, by: 'Anna', at: b.createdAt, totals: totals(before) };
      const tag = {
        id: `t-${n}-${who}`,
        kind: 'after_battle' as const,
        rev: 1,
        round: f.round,
        battleId: b.id,
        totals: totals(after),
        createdBy: 'Anna',
        createdAt: b.createdAt,
      };
      e.tags = [...(e.tags ?? []), tag];
      e.tag = tag;
      const attacker = c.enrolments[f.rows[(k + 1) % f.rows.length]![0]]!.warbandId;
      for (let i = 0; i < lost; i++)
        b.entries.push({
          id: `${b.id}-${who}-${i}`,
          turn: 1,
          kind: 'casualty',
          payload: {
            victim: { warbandId: e.warbandId, name: 'someone' },
            attacker: { warbandId: attacker, name: 'somebody' },
            note: '',
          },
          author: 'u1',
          createdAt: b.createdAt,
          updatedAt: b.createdAt,
        });
    });
  });
  return c;
}

const battles = (page: Page) => page.getByRole('list', { name: 'Battles' }).locator(':scope > li');

for (const theme of ['ashes', 'codex'] as const) {
  test(`a player reads the battles on a phone: standing, a card per battle, filters, who met whom, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    const c = await fiveBattles(page, 'player');
    await page.goto(`campaign/${c.id}`);
    await expect(battles(page)).toHaveCount(3);
    await page.getByRole('link', { name: 'All battles' }).click();
    await expect(page.getByRole('table', { name: 'Standing' }).getByRole('row')).toHaveCount(5);
    await expect(battles(page)).toHaveCount(5);
    await expect(battles(page).first()).toContainText("Battle 3 · The Comet's Shard");
    await expect(battles(page).first().getByRole('row').nth(1)).toContainText('The Festering Troupe');
    await noSideScroll(page);
    await tapTargets(page);
    await expect(page.getByRole('region', { name: 'Suggested battles' })).toContainText('A suggestion only');
    await shot(page, `${theme}-campaign-battles`);

    // folded on a phone
    const matrix = page.getByRole('table', { name: 'Who met whom' });
    await expect(matrix).toBeHidden();
    await page.getByText('Who met whom', { exact: true }).click();
    await expect(matrix).toBeVisible();
    await noSideScroll(page);
    await shot(page, `${theme}-campaign-battles-matrix`);

    await page.getByLabel('Warband').selectOption({ label: 'The Von Drak Retinue' });
    await page.getByLabel('District').selectOption({ label: 'The Cemetery' });
    await expect(battles(page)).toHaveCount(2);
    await noSideScroll(page);
  });

  test(`a leader on a desktop: the last three on the overview, all of them as a table's columns, in ${theme}`, async ({
    page,
  }) => {
    await useTheme(page, theme);
    await page.setViewportSize({ width: 1440, height: 900 });
    const c = await fiveBattles(page, 'leader');
    await page.goto(`campaign/${c.id}`);
    await expect(battles(page)).toHaveCount(3);
    await noSideScroll(page);
    await shot(page, `${theme}-campaign-battles-overview-desktop`);
    await page.getByRole('link', { name: 'All battles' }).click();
    await expect(battles(page)).toHaveCount(5);
    await expect(page.getByRole('table', { name: 'Who met whom' })).toBeVisible();
    // one table to the eye: a battle's name, its place and its warbands side by side
    const first = battles(page).first();
    await expect(async () => {
      const [name, place, who] = [
        await boxOf(first.getByRole('link').first()),
        await boxOf(first.getByText('Market Square', { exact: true })),
        await boxOf(first.getByRole('table')),
      ];
      expect(place!.x).toBeGreaterThan(name!.x + 100);
      expect(who!.x).toBeGreaterThan(place!.x + 100);
      expect(Math.abs(who!.y - name!.y)).toBeLessThan(24);
    }).toPass();
    await noSideScroll(page);
    await shot(page, `${theme}-campaign-battles-desktop`);

    // a suggested pair: "New battle…" opens with both ticked, a place opens the map with the two chosen
    const suggested = page.getByRole('region', { name: 'Suggested battles' });
    await suggested.getByRole('button', { name: 'New battle…' }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Battle 4' });
    await expect(sheet.getByRole('checkbox', { checked: true })).toHaveCount(2);
    await expect(sheet.getByRole('combobox', { name: 'District' })).toHaveValue('marketsquare');
    await noSideScroll(page);
    await sheet.getByRole('button', { name: 'Cancel' }).click();
    await expect(sheet).toBeHidden();
    await expect
      .poll(() => page.evaluate(() => (history.state as { mordheimSheet?: unknown })?.mordheimSheet))
      .toBeFalsy();
    await suggested.getByRole('link', { name: 'Market Square' }).first().click();
    await expect(page.getByRole('combobox', { name: 'One warband' })).toHaveValue(c.enrolments[0]!.warbandId);
    await expect(page.getByRole('combobox', { name: 'The other warband' })).toHaveValue(c.enrolments[3]!.warbandId);
    await noSideScroll(page);
  });
}
