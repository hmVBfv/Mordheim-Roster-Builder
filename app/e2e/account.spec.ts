/* Accounts in the built campaign app (phase 3g), against a stand-in for the
   campaign server played by the browser itself (page.route): signing in
   with the authenticator, an invite, setting up the authenticator, the
   admin's tools. Runs for the campaign app only (playwright.config.ts);
   app.spec.ts checks that the Quick Build has none of it. */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { noSideScroll, boxOf, shot, tapTargets, useTheme } from './helpers.ts';

const THEMES = ['ashes', 'codex'] as const;

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('console', (m) => {
    if (m.type() !== 'error' || /net::ERR_/.test(m.text())) return;
    // the stand-in refuses on purpose (a wrong password is a 401)
    if (m.location().url.includes('/api/v1/') && /status of 4\d\d/.test(m.text())) return;
    errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
});
test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

interface World {
  stage: 'out' | 'pending' | 'in';
  user: { id: string; username: string; displayName: string; isAdmin: boolean; totp: boolean; mustSetUpTotp: boolean };
}

const now = Date.now();
const iso = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();

/** The campaign server, as far as the screens need it. */
async function playServer(page: Page, w: World) {
  const sessions = [
    { id: 's1', device: 'Chrome on Android', createdAt: iso(60 * 24 * 3), lastSeenAt: iso(1), current: true },
    { id: 's2', device: 'Firefox on Linux', createdAt: iso(60 * 24 * 20), lastSeenAt: iso(60 * 26), current: false },
  ];
  const users = [
    {
      id: 'a1',
      username: 'rob',
      displayName: 'Rob',
      isAdmin: true,
      totp: true,
      createdAt: iso(60 * 24 * 2),
      disabledAt: null,
      lastSeenAt: iso(2),
      sessions: 2,
    },
    {
      id: 'u1',
      username: 'kai',
      displayName: 'Kai',
      isAdmin: false,
      totp: true,
      createdAt: iso(60 * 24),
      disabledAt: null,
      lastSeenAt: iso(60 * 5),
      sessions: 1,
    },
    {
      id: 'u2',
      username: 'ben-the-unlucky',
      displayName: 'Ben',
      isAdmin: false,
      totp: false,
      createdAt: iso(60 * 20),
      disabledAt: iso(60),
      lastSeenAt: null,
      sessions: 0,
    },
  ];
  let invites = [
    {
      id: 'i1',
      kind: 'register',
      note: 'for Chris',
      forUser: null,
      createdAt: iso(60 * 3),
      expiresAt: new Date(now + 6 * 86_400_000).toISOString(),
    },
  ];
  const attempts = [
    { id: 9, username: 'kai', ip: '203.0.113.9', at: iso(5), ok: true, reason: '' },
    { id: 8, username: 'kai', ip: '203.0.113.9', at: iso(6), ok: false, reason: 'code' },
    { id: 7, username: 'admin', ip: '198.51.100.23', at: iso(60 * 4), ok: false, reason: 'unknown' },
    { id: 6, username: 'admin', ip: '198.51.100.23', at: iso(60 * 4 + 1), ok: false, reason: 'braked' },
    { id: 5, username: 'rob', ip: '192.0.2.1', at: iso(60 * 30), ok: true, reason: '' },
  ];
  const audit = [
    {
      seq: 4,
      at: iso(60),
      actor: 'rob',
      action: 'user.disable',
      targetType: 'user',
      target: 'ben-the-unlucky',
      payload: null,
    },
    {
      seq: 3,
      at: iso(60 * 3),
      actor: 'rob',
      action: 'invite.create',
      targetType: 'invite',
      target: 'i1',
      payload: { note: 'for Chris' },
    },
    {
      seq: 2,
      at: iso(60 * 24),
      actor: 'kai',
      action: 'user.register',
      targetType: 'user',
      target: 'kai',
      payload: { admin: false },
    },
    {
      seq: 1,
      at: iso(60 * 48),
      actor: null,
      action: 'invite.create',
      targetType: 'invite',
      target: 'i0',
      payload: { via: 'roster-cli', admin: true, note: 'Rob' },
    },
  ];
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const key = `${req.method()} ${path}`;
    const body = (req.postDataJSON() ?? {}) as Record<string, string>;
    const json = (j: unknown, status = 200) => route.fulfill({ status, json: j });
    switch (key) {
      case 'GET /auth/me':
        return json({ user: w.stage === 'in' ? w.user : null, pending: w.stage === 'pending' });
      case 'POST /auth/login':
        if (body.password !== 'correct horse battery') return json({ error: 'invalid_login' }, 401);
        w.stage = w.user.totp ? 'pending' : 'in';
        return json(w.stage === 'in' ? { stage: 'full', user: w.user } : { stage: 'totp' });
      case 'POST /auth/totp':
        if (body.code !== '123456') return json({ error: 'invalid_code' }, 401);
        w.stage = 'in';
        return json({ stage: 'full', user: w.user });
      case 'POST /auth/logout':
        w.stage = 'out';
        return json({ ok: true });
      case 'GET /auth/sessions':
        return json({ sessions });
      case 'POST /invites/check':
        return body.token === 'tok-123'
          ? json({ kind: 'register', expiresAt: new Date(now + 6 * 86_400_000).toISOString(), username: null })
          : json({ error: 'invalid_link' }, 404);
      case 'POST /invites/accept':
        w.stage = 'in';
        w.user = { ...w.user, username: body.username!, displayName: body.displayName || body.username! };
        return json({ stage: 'full', user: w.user });
      case 'POST /account/display-name':
        w.user = { ...w.user, displayName: body.displayName || w.user.username };
        return json({ user: w.user });
      case 'POST /account/totp/setup':
        return json({
          secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
          uri: `otpauth://totp/Mordheim%20Campaign%3A${w.user.username}?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Mordheim%20Campaign&algorithm=SHA1&digits=6&period=30`,
        });
      case 'POST /account/totp/enable':
        if (body.code !== '123456')
          return json({ error: 'invalid', problem: 'the code is not right – check the time on your phone' }, 400);
        w.user = { ...w.user, totp: true, mustSetUpTotp: false };
        return json({
          recoveryCodes: [
            'k7m2-q9xd',
            'a3fh-7wze',
            'p2rt-x8ka',
            'zm4c-b6yh',
            'h9vd-3qnt',
            'w5ek-r2mf',
            'c8jp-t4xs',
            'n6ub-y3gw',
            'f2qh-m7ec',
            'u4xz-k9pa',
          ],
        });
      case 'GET /admin/users':
        return json({ users });
      case 'GET /admin/users/u1/signins':
        return json({
          located: true,
          signins: [
            {
              at: iso(60),
              kind: 'signin',
              device: 'Safari on iPhone, a long name that wraps on a narrow phone',
              place: 'Sydney, New South Wales, Australia',
              ip: '2001:db8:85a3::8a2e:370:7334',
              firstTime: true,
            },
            {
              at: iso(120),
              kind: 'moved',
              device: 'Firefox on Linux',
              place: 'Paris, France',
              ip: '81.2.69.150',
              firstTime: false,
            },
            {
              at: iso(24 * 60),
              kind: 'signin',
              device: 'Firefox on Linux',
              place: 'Berlin, Berlin, Germany',
              ip: '81.2.69.142',
              firstTime: false,
            },
          ],
          devices: [],
        });
      case 'POST /admin/users/u1/reset':
        return json({ link: `${url.origin}/reset#a-reset-token-only-shown-once`, token: 'x' });
      case 'GET /admin/invites':
        return json({ invites });
      case 'POST /admin/invites':
        invites = [
          {
            id: 'i2',
            kind: 'register',
            note: body.note ?? '',
            forUser: null,
            createdAt: iso(0),
            expiresAt: new Date(now + 7 * 86_400_000).toISOString(),
          },
          ...invites,
        ];
        return json({ id: 'i2', link: `${url.origin}/invite#a-fresh-invite-token-for-one-person`, token: 'y' });
      case 'GET /admin/logins':
        return json({ attempts });
      case 'GET /admin/audit':
        return json({ entries: audit });
      default:
        return json({ error: 'not_found' }, 404);
    }
  });
}

const PLAYER = { id: 'u1', username: 'kai', displayName: 'Kai', isAdmin: false, totp: true, mustSetUpTotp: false };
const ADMIN = { id: 'a1', username: 'rob', displayName: 'Rob', isAdmin: true, totp: true, mustSetUpTotp: false };

for (const theme of THEMES) {
  test(`signing in with the authenticator's code, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await playServer(page, { stage: 'out', user: PLAYER });
    await page.goto('account');
    await expect(
      page.getByRole('region', { name: 'Sign-in and security' }).getByText(/Accounts are by invitation/),
    ).toBeVisible();
    await shot(page, `${theme}-account-signed-out`);
    await page.getByRole('link', { name: 'Sign in' }).click();
    await page.getByLabel('Username').fill('kai');
    await page.getByLabel('Password').fill('wrong password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Username or password is not right.');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-sign-in`);
    await page.getByLabel('Password').fill('correct horse battery');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByLabel('Code from your authenticator app')).toBeVisible();
    await tapTargets(page);
    await shot(page, `${theme}-sign-in-code`);
    // nobody confirms: the sixth digit signs in. A wrong code comes back selected, so the next one replaces it.
    const code = page.getByLabel('Code from your authenticator app');
    await code.pressSequentially('654321');
    await expect(page.getByRole('alert')).toContainText('That code is not right');
    await shot(page, `${theme}-sign-in-code-wrong`);
    await code.pressSequentially('123456');
    // signed in without being sent from anywhere: Home (#76); the account is one tap away
    await expect(page).toHaveURL(/\/home$/);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Account' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Account' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Devices' }).getByText('Firefox on Linux')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-account`);
  });

  test(`the admin's tools, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await playServer(page, { stage: 'in', user: ADMIN });
    await page.goto('account');
    // the admin's tools are a place of their own in the navigation, not a box on Account
    await expect(page.getByRole('region', { name: /Admin/ })).toHaveCount(0);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Admin' }).click();
    await expect(page.getByText('Admin only')).toBeVisible();
    await expect(page.getByRole('table', { name: 'Users' }).getByText('ben-the-unlucky')).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    // "Kai · kai": the name before the dot has its space, in the card of a phone as in the table
    const room = await page
      .getByRole('table', { name: 'Users' })
      .getByText('· kai', { exact: true })
      .evaluate((el) => {
        const before = el.previousElementSibling!.getBoundingClientRect();
        const range = document.createRange();
        const text = el.firstChild!;
        range.setStart(text, text.textContent!.indexOf('·'));
        range.setEnd(text, text.textContent!.indexOf('·') + 1);
        return range.getBoundingClientRect().left - before.right;
      });
    expect(room).toBeGreaterThan(2);
    // a value of two parts stays together at the right end of the card: "Player disabled", not the role adrift in the middle
    const ben = page.getByRole('table', { name: 'Users' }).getByRole('row').filter({ hasText: 'ben-the-unlucky' });
    const [beside, short] = await ben
      .getByRole('cell')
      .filter({ hasText: 'Player' })
      .evaluate((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell.firstChild!);
        const flag = cell.querySelector('span')!.getBoundingClientRect();
        return [flag.left - range.getBoundingClientRect().right, cell.getBoundingClientRect().right - flag.right];
      });
    expect(beside).toBeLessThanOrEqual(12);
    expect(short).toBeLessThanOrEqual(1);
    await shot(page, `${theme}-admin-users`);
    await page.getByRole('button', { name: 'What to do for Kai' }).click();
    const sheet = page.getByRole('dialog', { name: 'Kai' });
    // #69: where they signed in from – a table in the sheet, no sideways scroll at 360 px
    await sheet.getByRole('button', { name: 'Show sign-ins' }).click();
    await expect(
      sheet.getByRole('table', { name: 'Recent sign-ins' }).getByText('Sydney, New South Wales, Australia'),
    ).toBeVisible();
    await expect(sheet.getByText('new device')).toBeVisible();
    await noSideScroll(page);
    await sheet.getByRole('table', { name: 'Recent sign-ins' }).scrollIntoViewIfNeeded();
    await shot(page, `${theme}-admin-signins`);
    await sheet.getByRole('button', { name: 'Make a link' }).click();
    await expect(sheet.getByText(/a-reset-token-only-shown-once/)).toBeVisible();
    await shot(page, `${theme}-admin-reset-link`);
    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/admin(\/users)?$/);

    await page.getByRole('link', { name: 'Invites' }).click();
    await page.getByLabel(/Who is it for/).fill('for Dana');
    await page.getByRole('button', { name: 'Make an invite' }).click();
    await expect(page.getByText(/a-fresh-invite-token-for-one-person/)).toBeVisible();
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-admin-invites`);

    await page.getByRole('link', { name: 'Sign-ins' }).click();
    await expect(page.getByText('failed: held back by the brake')).toBeVisible();
    await noSideScroll(page);
    await shot(page, `${theme}-admin-sign-ins`);
    await page.getByRole('link', { name: 'Audit log' }).click();
    await expect(page.getByText('Raspberry Pi (roster-cli)')).toBeVisible();
    await noSideScroll(page);
    await shot(page, `${theme}-admin-audit`);
  });
}

test('an invite: the account made from the link, the token gone from the address bar', async ({ page }) => {
  await playServer(page, { stage: 'out', user: { ...PLAYER, totp: false } });
  await page.goto('invite#tok-123');
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  await page.getByLabel('Username').fill('dana');
  await page.getByLabel('Name shown to the others (optional)').fill('Dana of Marienburg');
  await page.getByLabel('Password', { exact: true }).fill('correct horse battery');
  await page.getByLabel('The password again').fill('correct horse batterz');
  await expect(page.getByText('Not the same as above.')).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
  await shot(page, 'invite');
  await page.getByLabel('The password again').fill('correct horse battery');
  await page.getByRole('button', { name: 'Create the account' }).click();
  await expect(
    page.getByRole('region', { name: 'Sign-in and security' }).getByText('Dana of Marienburg'),
  ).toBeVisible();
});

for (const theme of THEMES) {
  test(`the name shown to the others, changed under Account, in ${theme}`, async ({ page }) => {
    await useTheme(page, theme);
    await playServer(page, { stage: 'in', user: { ...PLAYER, displayName: 'kai' } });
    await page.goto('account');
    await page.getByRole('button', { name: 'Change the shown name' }).click();
    const sheet = page.getByRole('dialog', { name: 'Name shown to the others' });
    await sheet.getByLabel('Shown name (optional)').fill('Kai of Ulm');
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-shown-name`);
    await sheet.getByRole('button', { name: 'Save the name' }).click();
    await expect(page.getByText('The others now see “Kai of Ulm”.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Sign-in and security' }).getByText('Kai of Ulm')).toBeVisible();
  });
}

test('setting up the authenticator: the QR code, the first code, the recovery codes; Back closes the sheet', async ({
  page,
}) => {
  await playServer(page, { stage: 'in', user: { ...ADMIN, totp: false, mustSetUpTotp: true } });
  await page.goto('account');
  await expect(page.getByText(/Set it up to open the admin tools/)).toBeVisible();
  await shot(page, 'account-admin-without-authenticator');
  await page.getByRole('button', { name: 'Set up' }).click();
  const sheet = page.getByRole('dialog', { name: 'Authenticator' });
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/account$/);
  await page.getByRole('button', { name: 'Set up' }).click();
  await sheet.getByRole('button', { name: 'Set up' }).click();
  await expect(sheet.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible();
  await sheet.getByText('Type the key instead').click();
  await expect(sheet.getByText('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP')).toBeVisible();
  await tapTargets(page);
  await shot(page, 'authenticator-scan');
  await sheet.getByLabel('2. The code the app shows now').fill('123456');
  await sheet.getByRole('button', { name: 'Turn on' }).click();
  await expect(sheet.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem')).toHaveCount(10);
  await shot(page, 'authenticator-codes');
  await sheet.getByRole('button', { name: 'I have kept them' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Authenticator on.' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Admin' })).toBeVisible();
});

test('the admin on a wide screen: the users in a table, the tools in the side navigation', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await playServer(page, { stage: 'in', user: ADMIN });
  await page.goto('admin/users');
  const table = page.getByRole('table', { name: 'Users' });
  await expect(table.getByRole('row')).toHaveCount(4);
  const [a, b] = await Promise.all([boxOf(table.getByRole('row').nth(1)), boxOf(table.getByRole('row').nth(2))]);
  // one row under the other, all columns in one line
  expect(b!.y).toBeGreaterThan(a!.y);
  await expect(table.getByRole('columnheader', { name: 'Last seen' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Audit log' })).toBeVisible();
  // the tabs on top are for the phone
  await expect(page.getByRole('navigation', { name: 'Admin' })).toBeHidden();
  await shot(page, 'admin-users-desktop');
});

/* Report #269 and Rob, 24.12.2026: the text of a warband's card stands where the group choice under it begins – also on a card
   without one (a campaign copy) – and the crest stands centred over the Favourite button. */
for (const theme of ['chronicle', ...THEMES] as const) {
  test(`a warband's card has two columns, crest and button, text and group choice, in ${theme}`, async ({ page }) => {
    const save = readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8');
    await useTheme(page, theme);
    const world: World = { stage: 'out', user: PLAYER };
    await playServer(page, world);
    const favourites: string[] = [];
    await page.route('**/api/v1/library', (r) =>
      r.fulfill({
        json: {
          items: [
            {
              id: 'f1',
              kind: 'warband_favourites',
              name: 'Favourites',
              body: { warbands: favourites },
              seq: 1,
              createdAt: iso(60),
              updatedAt: iso(60),
              deletedAt: null,
            },
          ],
        },
      }),
    );
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      await page.goto('./');
      await page.getByRole('button', { name: 'Import a warband' }).first().click();
      await page.getByRole('textbox').fill(save);
      await page.getByRole('button', { name: 'Import', exact: true }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeVisible();
      ids.push(page.url().split('/').pop()!);
    }
    // one free, one a favourite, one the copy that plays in a campaign (it has no group choice)
    favourites.push(ids[1]!);
    await page.evaluate(
      (id) =>
        new Promise<void>((done, fail) => {
          const open = indexedDB.open('mordheim');
          open.onerror = () => fail(open.error);
          open.onsuccess = () => {
            const tx = open.result.transaction('warbands', 'readwrite');
            const store = tx.objectStore('warbands');
            const get = store.get(id);
            get.onsuccess = () => {
              store.put({ ...get.result, campaignId: 'c1', ownerId: 'u1' });
            };
            tx.oncomplete = () => {
              open.result.close();
              done();
            };
          };
        }),
      ids[2]!,
    );
    world.stage = 'in';
    await page.goto('warbands');
    await expect(page.getByRole('button', { name: /out of the favourites/ }).first()).toBeVisible();
    await expect(page.getByRole('combobox', { name: /^Group of/ }).first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    const cards = await page.locator('li:has(a):has(button[aria-pressed])').evaluateAll((els) =>
      els.map((li) => {
        const box = (e: Element) => e.getBoundingClientRect();
        const crest = box(li.querySelector('a img')!);
        const name = box(li.querySelector('a img')!.closest('a')!.querySelector(':scope > span:last-child')!);
        const button = li.querySelector('button[aria-pressed]')!;
        const select = li.querySelector('select');
        return {
          text: Math.round(name.left),
          choice: select ? Math.round(box(select).left) : null,
          crestMiddle: Math.round(crest.left + crest.width / 2 - box(li).left),
          buttonMiddle: Math.round(box(button).left + box(button).width / 2 - box(li).left),
          overflows: button.scrollWidth > button.clientWidth,
        };
      }),
    );
    // the favourite stands in its own section and again in its place below; that first card and the campaign copy have no group choice
    expect(cards).toHaveLength(4);
    expect(cards.filter((c) => c.choice === null)).toHaveLength(2);
    // one line down the whole page, also for the cards in the boxes of Favourites and In campaigns, which stand further in
    const column = cards.find((c) => c.choice !== null)!.choice;
    for (const c of cards) {
      expect(c.text).toBe(column);
      if (c.choice !== null) expect(c.choice).toBe(column);
      expect(Math.abs(c.crestMiddle - c.buttonMiddle)).toBeLessThanOrEqual(1);
      expect(c.overflows).toBe(false);
    }
    await noSideScroll(page);
    await tapTargets(page);
    await shot(page, `${theme}-warband-cards`);
  });
}

/* Report #269: the pennants (planner, favourite, both) never lie on a card's text, also with a long name on a narrow phone. */
for (const theme of ['chronicle', ...THEMES] as const) {
  test(`no pennant covers the text of a warband's card, in ${theme}`, async ({ page }) => {
    const save = readFileSync(new URL('./fixtures/silver-caravan.json', import.meta.url), 'utf8');
    await useTheme(page, theme);
    const world: World = { stage: 'out', user: PLAYER };
    await playServer(page, world);
    const favourites: string[] = [];
    await page.route('**/api/v1/library', (r) =>
      r.fulfill({
        json: {
          items: [
            {
              id: 'f1',
              kind: 'warband_favourites',
              name: 'Favourites',
              body: { warbands: favourites },
              seq: 1,
              createdAt: iso(60),
              updatedAt: iso(60),
              deletedAt: null,
            },
          ],
        },
      }),
    );
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      await page.goto('./');
      await page.getByRole('button', { name: 'Import a warband' }).first().click();
      await page.getByRole('textbox').fill(save);
      await page.getByRole('button', { name: 'Import', exact: true }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'The Silver Caravan' })).toBeVisible();
      ids.push(page.url().split('/').pop()!);
    }
    // a favourite, a planner, and a planner that is a favourite as well
    favourites.push(ids[0]!, ids[2]!);
    await page.evaluate(
      (all) =>
        new Promise<void>((done, fail) => {
          const open = indexedDB.open('mordheim');
          open.onerror = () => fail(open.error);
          open.onsuccess = () => {
            const tx = open.result.transaction('warbands', 'readwrite');
            const store = tx.objectStore('warbands');
            all.forEach((id, i) => {
              const get = store.get(id);
              get.onsuccess = () => {
                store.put({
                  ...get.result,
                  name: 'The Wandering Silver Caravan of Marienburg',
                  state: { ...get.result.state, planner: i > 0 },
                });
              };
            });
            tx.oncomplete = () => {
              open.result.close();
              done();
            };
          };
        }),
      ids,
    );
    world.stage = 'in';
    await page.goto('warbands');
    await expect(page.getByRole('button', { name: /out of the favourites/ }).first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    /* no line of text may touch the rectangle of a pennant */
    const found = await page.locator('li a:has(> span[aria-hidden])').evaluateAll((links) =>
      links.map((a) => {
        const marks = [...a.querySelectorAll(':scope > span[aria-hidden]')].map((m) => m.getBoundingClientRect());
        const walker = document.createTreeWalker(a.querySelector(':scope > span:last-child')!, NodeFilter.SHOW_TEXT);
        const covered: string[] = [];
        let lines = 0;
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const line of range.getClientRects()) {
            if (line.width <= 1) continue;
            lines++;
            if (
              marks.some(
                (m) => line.right > m.left && line.left < m.right && line.bottom > m.top && line.top < m.bottom,
              )
            )
              covered.push(node.textContent!);
          }
        }
        return { marks: marks.map((m) => [m.width, m.height]), lines, covered };
      }),
    );
    // the favourite (in its own section and in its place below), the planner, and the one that is both
    expect(found.flatMap((c) => c.marks).length).toBeGreaterThanOrEqual(4);
    expect(found.flatMap((c) => c.marks).every(([w, h]) => w === 24 && h === 32)).toBe(true);
    expect(found.some((c) => c.marks.length === 2)).toBe(true);
    expect(found.reduce((n, c) => n + c.lines, 0)).toBeGreaterThan(10);
    expect(found.flatMap((c) => c.covered)).toEqual([]);
    await noSideScroll(page);
    await shot(page, `${theme}-warband-pennants`);
  });
}
