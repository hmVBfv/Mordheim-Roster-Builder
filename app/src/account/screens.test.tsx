/* The account screens as a player and the admin reach them, against a
   stand-in for the campaign server. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/App.tsx';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { stopSync } from '../sync/runner.ts';
import { resetSession } from './session.ts';
import { ADMIN, fakeServer, ME } from './testServer.ts';

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
afterEach(() => {
  cleanup();
  stopSync();
  resetSession();
  localStorage.clear();
});

describe('signing in', () => {
  it('password, then the authenticator’s code, then the account', async () => {
    let stage: 'out' | 'pending' | 'in' = 'out';
    const s = fakeServer({
      'GET /auth/me': () => ({ user: stage === 'in' ? { ...ME, totp: true } : null, pending: stage === 'pending' }),
      'POST /auth/login': (b) =>
        b.password === 'correct horse battery'
          ? ((stage = 'pending'), { stage: 'totp' })
          : [401, { error: 'invalid_login' }],
      'POST /auth/totp': (b) =>
        b.code === '123456'
          ? ((stage = 'in'), { stage: 'full', user: { ...ME, totp: true } })
          : [401, { error: 'invalid_code' }],
      'GET /auth/sessions': () => ({
        sessions: [
          {
            id: 's1',
            device: 'Chrome on Android',
            createdAt: new Date().toISOString(),
            lastSeenAt: new Date().toISOString(),
            current: true,
          },
        ],
      }),
    });
    const user = userEvent.setup();
    at('/sign-in');
    await user.type(await screen.findByLabelText('Username'), 'kai');
    await user.type(screen.getByLabelText('Password'), 'wrong password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Username or password is not right.');
    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'correct horse battery');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    const code = await screen.findByLabelText('Code from your authenticator app');
    expect(s.calls.find((c) => c.path === '/auth/login')!.body).toMatchObject({
      username: 'kai',
      device: expect.any(String),
    });
    // the sixth digit sends the code; nobody presses Confirm (Rob, 20.10.2026)
    await user.type(code, '654321');
    expect((await screen.findByRole('alert')).textContent).toMatch(/That code is not right/);
    await user.click(screen.getByRole('button', { name: 'Use a recovery code' }));
    expect(screen.getByLabelText('One of your recovery codes')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Use the app’s code' }));
    await user.type(screen.getByLabelText('Code from your authenticator app'), '123456');
    // signed in without being sent from anywhere: Home (#76); the account is one tap away
    expect(await screen.findByRole('heading', { name: 'Your latest warbands' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBe('page');
    await user.click(screen.getByRole('link', { name: 'Account' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Account' })).toBeTruthy();
    const account = await screen.findByRole('region', { name: 'Sign-in and security' });
    expect(within(account).getByText('Kai')).toBeTruthy();
    expect(within(account).getByText(/On – a code after the password/)).toBeTruthy();
    expect(await screen.findByText('Chrome on Android')).toBeTruthy();
  });

  /** The stand-in for the step after the password: the code 123456 is the right one. */
  const codeStage = () => {
    let stage: 'pending' | 'in' = 'pending';
    const s = fakeServer({
      'GET /auth/me': () => ({ user: stage === 'in' ? { ...ME, totp: true } : null, pending: stage === 'pending' }),
      'POST /auth/totp': (b) =>
        b.code === '123456' || b.code === '123 456' || b.code === 'abcd-efgh'
          ? ((stage = 'in'), { stage: 'full', user: { ...ME, totp: true } })
          : [401, { error: 'invalid_code' }],
      'GET /auth/sessions': () => ({ sessions: [] }),
    });
    return { sent: () => s.calls.filter((c) => c.path === '/auth/totp').map((c) => (c.body as { code: string }).code) };
  };

  it('the app’s code signs in on the sixth digit, once; a wrong one is sent again only after the player changed it', async () => {
    const { sent } = codeStage();
    const user = userEvent.setup();
    at('/sign-in');
    const code = await screen.findByLabelText('Code from your authenticator app');
    // the player is told before typing: a change of context nobody announced would be wrong (WCAG 3.2.2)
    expect(code.getAttribute('aria-describedby')).toBeTruthy();
    expect(document.getElementById(code.getAttribute('aria-describedby')!)!.textContent).toMatch(
      /signs you in as soon as the sixth digit is in/i,
    );
    await user.type(code, '12345');
    expect(sent()).toEqual([]);
    expect((screen.getByRole('button', { name: 'Confirm' }) as HTMLButtonElement).disabled).toBe(false);
    await user.type(code, '7');
    expect((await screen.findByRole('alert')).textContent).toMatch(/That code is not right/);
    expect(sent()).toEqual(['123457']);
    // the wrong code is selected: typing replaces it, and nothing goes out before the sixth digit
    expect(document.activeElement).toBe(code);
    await user.keyboard('12345');
    expect(sent()).toEqual(['123457']);
    await user.keyboard('6');
    expect(await screen.findByRole('heading', { name: 'Your latest warbands' })).toBeTruthy();
    expect(sent()).toEqual(['123457', '123456']);
  });

  it('a code pasted with its space signs in once, and Confirm still works for whoever prefers it', async () => {
    const { sent } = codeStage();
    const user = userEvent.setup();
    at('/sign-in');
    await user.click(await screen.findByLabelText('Code from your authenticator app'));
    await user.paste('123 456');
    expect(await screen.findByRole('heading', { name: 'Your latest warbands' })).toBeTruthy();
    expect(sent()).toEqual(['123 456']);
  });

  it('a recovery code is never sent by itself – its length is not six – the player confirms it', async () => {
    const { sent } = codeStage();
    const user = userEvent.setup();
    at('/sign-in');
    await user.click(await screen.findByRole('button', { name: 'Use a recovery code' }));
    await user.type(screen.getByLabelText('One of your recovery codes'), 'abcd-efgh');
    expect(sent()).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('heading', { name: 'Your latest warbands' })).toBeTruthy();
    expect(sent()).toEqual(['abcd-efgh']);
  });

  it('six digits in the recovery field are no reason to send either', async () => {
    const { sent } = codeStage();
    const user = userEvent.setup();
    at('/sign-in');
    await user.click(await screen.findByRole('button', { name: 'Use a recovery code' }));
    await user.type(screen.getByLabelText('One of your recovery codes'), '123456');
    expect(sent()).toEqual([]);
  });

  it('Account, signed in: the theme comes before the devices', async () => {
    fakeServer({
      'GET /auth/me': () => ({ user: ME, pending: false }),
      'GET /auth/sessions': () => ({
        sessions: [
          {
            id: 's1',
            device: 'Firefox on Linux',
            createdAt: '2026-10-20T10:00:00.000Z',
            lastSeenAt: '2026-10-20T10:00:00.000Z',
            current: true,
          },
        ],
      }),
    });
    at('/account');
    const devices = await screen.findByRole('region', { name: 'Devices' });
    const theme = screen.getByRole('group', { name: 'Theme' });
    expect(theme.compareDocumentPosition(devices) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Account, signed out: the way to sign in, no devices, no admin', async () => {
    fakeServer({ 'GET /auth/me': () => ({ user: null, pending: false }) });
    at('/account');
    const account = await screen.findByRole('region', { name: 'Sign-in and security' });
    expect(await within(account).findByRole('link', { name: 'Sign in' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Devices' })).toBeNull();
    expect(screen.queryByRole('region', { name: /Admin/ })).toBeNull();
  });

  it('Account, the server unreachable: the warbands still work, the last user is named', async () => {
    localStorage.setItem('mordheim-me', JSON.stringify(ME));
    // Caddy's answer while the app is down: no JSON
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 502, headers: { 'content-type': 'text/plain' } })),
    );
    at('/account');
    expect(await screen.findByText(/does not answer right now/)).toBeTruthy();
    expect(screen.getByText('Kai')).toBeTruthy();
  });
});

describe('a link from the admin', () => {
  it('an invite: the token leaves the address bar and goes in the body; the account is made', async () => {
    window.history.replaceState(null, '', '/invite#tok-123');
    const s = fakeServer({
      'GET /auth/me': () => ({ user: null, pending: false }),
      'POST /invites/check': () => ({ kind: 'register', expiresAt: '2026-10-10T12:00:00.000Z', username: null }),
      'POST /invites/accept': (b) =>
        b.username === 'taken'
          ? [400, { error: 'invalid', problem: 'that username is taken' }]
          : { stage: 'full', user: { ...ME, username: String(b.username) } },
      'GET /auth/sessions': () => ({ sessions: [] }),
    });
    const user = userEvent.setup();
    at('/invite');
    expect(await screen.findByRole('heading', { name: 'Create your account' })).toBeTruthy();
    expect(window.location.hash).toBe('');
    expect(s.calls.find((c) => c.path === '/invites/check')!.body).toEqual({ token: 'tok-123' });
    // optional, and it says what the others see without it (Rob, 28.12.2026)
    expect(screen.getByText(/Left empty, the others see your username/)).toBeTruthy();
    await user.type(screen.getByLabelText('Username'), 'taken');
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.type(screen.getByLabelText('The password again'), 'short');
    await user.click(screen.getByRole('button', { name: 'Create the account' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The password needs at least 12 characters.');
    await user.clear(screen.getByLabelText('Password'));
    await user.clear(screen.getByLabelText('The password again'));
    await user.type(screen.getByLabelText('Password'), 'correct horse battery');
    await user.type(screen.getByLabelText('The password again'), 'correct horse battery');
    await user.click(screen.getByRole('button', { name: 'Create the account' }));
    expect((await screen.findByRole('alert')).textContent).toBe('That username is taken.');
    await user.clear(screen.getByLabelText('Username'));
    await user.type(screen.getByLabelText('Username'), 'kai');
    await user.click(screen.getByRole('button', { name: 'Create the account' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Account' })).toBeTruthy();
    expect(s.calls.filter((c) => c.path === '/invites/accept').at(-1)!.body).toMatchObject({
      token: 'tok-123',
      username: 'kai',
      displayName: '',
      password: 'correct horse battery',
    });
  });

  it('a used link says so', async () => {
    window.history.replaceState(null, '', '/reset#gone');
    fakeServer({
      'GET /auth/me': () => ({ user: null, pending: false }),
      'POST /invites/check': () => [404, { error: 'invalid_link' }],
    });
    at('/reset');
    expect((await screen.findByRole('alert')).textContent).toMatch(/no longer valid/);
  });

  it('a reset link names the account', async () => {
    window.history.replaceState(null, '', '/reset#tok-9');
    fakeServer({
      'GET /auth/me': () => ({ user: null, pending: false }),
      'POST /invites/check': () => ({ kind: 'reset', expiresAt: '2026-10-04T12:00:00.000Z', username: 'kai' }),
    });
    at('/reset');
    expect(await screen.findByRole('heading', { name: 'A new password' })).toBeTruthy();
    expect(screen.getByText('kai')).toBeTruthy();
  });
});

describe('the account', () => {
  it('sets up the authenticator: QR code, the first code, the recovery codes', async () => {
    let totp = false;
    const s = fakeServer({
      'GET /auth/me': () => ({ user: { ...ME, totp }, pending: false }),
      'GET /auth/sessions': () => ({ sessions: [] }),
      'POST /account/totp/setup': () => ({
        secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
        uri: 'otpauth://totp/Mordheim%20Campaign%3Akai?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Mordheim%20Campaign',
      }),
      'POST /account/totp/enable': (b) =>
        b.code === '123456'
          ? ((totp = true), { recoveryCodes: ['abcd-efgh', 'jkmn-pqrs'] })
          : [400, { error: 'invalid', problem: 'the code is not right – check the time on your phone' }],
    });
    const user = userEvent.setup();
    at('/account');
    await user.click(await screen.findByRole('button', { name: 'Set up' }));
    const sheet = screen.getByRole('dialog', { name: 'Authenticator' });
    await user.click(within(sheet).getByRole('button', { name: 'Set up' }));
    expect(await within(sheet).findByRole('img', { name: 'QR code for your authenticator app' })).toBeTruthy();
    expect(within(sheet).getByRole('link', { name: 'Open in the app' }).getAttribute('href')).toMatch(
      /^otpauth:\/\/totp\//,
    );
    expect(within(sheet).getByText('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP')).toBeTruthy();
    await user.type(within(sheet).getByLabelText('2. The code the app shows now'), '000000');
    await user.click(within(sheet).getByRole('button', { name: 'Turn on' }));
    expect((await within(sheet).findByRole('alert')).textContent).toBe(
      'The code is not right – check the time on your phone.',
    );
    await user.clear(within(sheet).getByLabelText('2. The code the app shows now'));
    await user.type(within(sheet).getByLabelText('2. The code the app shows now'), '123456');
    await user.click(within(sheet).getByRole('button', { name: 'Turn on' }));
    const codes = await within(sheet).findByRole('list', { name: 'Recovery codes' });
    expect(
      within(codes)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['abcd-efgh', 'jkmn-pqrs']);
    await user.click(within(sheet).getByRole('button', { name: 'I have kept them' }));
    expect(await screen.findByText(/On – a code after the password/)).toBeTruthy();
    expect(s.calls.filter((c) => c.path === '/auth/me').length).toBeGreaterThan(1);
  });

  it('a new phone in place of the old: a code of the current authenticator goes with it; turning it off takes the password and a code (security review AUTH-3, AUTH-15)', async () => {
    let totp = true;
    const s = fakeServer({
      'GET /auth/me': () => ({ user: { ...ME, totp }, pending: false }),
      'GET /auth/sessions': () => ({ sessions: [] }),
      'POST /account/totp/setup': () => ({
        secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
        uri: 'otpauth://totp/Mordheim%20Campaign%3Akai?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Mordheim%20Campaign',
      }),
      'POST /account/totp/enable': (b) =>
        b.current === '654321'
          ? { recoveryCodes: ['abcd-efgh'] }
          : [
              400,
              { error: 'invalid', problem: 'a code from your current authenticator (or a recovery code) is needed' },
            ],
      'POST /account/totp/disable': (b) =>
        b.password === 'correct horse battery' && b.code === '111111'
          ? ((totp = false), { ok: true })
          : [400, { error: 'invalid', problem: 'the code is not right' }],
    });
    const user = userEvent.setup();
    at('/account');
    await user.click(await screen.findByRole('button', { name: 'Manage' }));
    const sheet = screen.getByRole('dialog', { name: 'Authenticator' });
    await user.click(within(sheet).getByRole('button', { name: 'Set up on a new phone' }));
    await user.type(await within(sheet).findByLabelText('2. The code the new app shows now'), '123456');
    await user.type(
      within(sheet).getByLabelText('3. A code from your current authenticator – or a recovery code'),
      '654321',
    );
    await user.click(within(sheet).getByRole('button', { name: 'Switch to the new phone' }));
    expect(await within(sheet).findByRole('list', { name: 'Recovery codes' })).toBeTruthy();
    expect(s.calls.find((c) => c.path === '/account/totp/enable')!.body).toEqual({ code: '123456', current: '654321' });
    await user.click(within(sheet).getByRole('button', { name: 'I have kept them' }));

    await user.click(await screen.findByRole('button', { name: 'Manage' }));
    const again = screen.getByRole('dialog', { name: 'Authenticator' });
    await user.type(within(again).getByLabelText('Your password'), 'correct horse battery');
    await user.type(within(again).getByLabelText('A code from the authenticator – or a recovery code'), '111111');
    await user.click(within(again).getByRole('button', { name: 'Turn off' }));
    expect(await screen.findByText('Authenticator turned off.')).toBeTruthy();
    expect(s.calls.find((c) => c.path === '/account/totp/disable')!.body).toEqual({
      password: 'correct horse battery',
      code: '111111',
    });
  });

  it('changes the password and signs out other devices', async () => {
    const now = new Date().toISOString();
    let sessions = [
      { id: 's1', device: 'Firefox on Linux', createdAt: now, lastSeenAt: now, current: true },
      { id: 's2', device: 'Chrome on Android', createdAt: now, lastSeenAt: now, current: false },
      { id: 's3', device: 'Safari on iPad', createdAt: now, lastSeenAt: now, current: false },
    ];
    const s = fakeServer({
      'GET /auth/me': () => ({ user: ME, pending: false }),
      'GET /auth/sessions': () => ({ sessions }),
      'DELETE /auth/sessions/s2': () => {
        sessions = sessions.filter((x) => x.id !== 's2');
        return { revoked: 1 };
      },
      'DELETE /auth/sessions/others': () => {
        sessions = sessions.filter((x) => x.current);
        return { revoked: 1 };
      },
      'POST /account/password': (b) =>
        b.current === 'correct horse battery'
          ? { ok: true, signedOut: 0 }
          : [400, { error: 'invalid', problem: 'the current password is not right' }],
    });
    const user = userEvent.setup();
    at('/account');
    const devices = await screen.findByRole('region', { name: 'Devices' });
    expect(await within(devices).findByText('Chrome on Android')).toBeTruthy();
    expect(within(devices).getByText(/This device/)).toBeTruthy();
    await user.click(within(devices).getAllByRole('button', { name: 'Sign out' })[0]!);
    expect(await screen.findByText('Signed out there.')).toBeTruthy();
    await user.click(within(devices).getByRole('button', { name: 'Sign out everywhere else' }));
    expect(await screen.findByText('Signed out on one other device.')).toBeTruthy();
    expect(within(devices).queryByRole('button', { name: 'Sign out everywhere else' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Change' }));
    const sheet = screen.getByRole('dialog', { name: 'Password' });
    await user.type(within(sheet).getByLabelText('Current password'), 'not it');
    await user.type(within(sheet).getByLabelText('New password'), 'a much longer passphrase');
    await user.type(within(sheet).getByLabelText('The new password again'), 'a much longer passphrase');
    await user.click(within(sheet).getByRole('button', { name: 'Change the password' }));
    expect((await within(sheet).findByRole('alert')).textContent).toBe('The current password is not right.');
    await user.clear(within(sheet).getByLabelText('Current password'));
    await user.type(within(sheet).getByLabelText('Current password'), 'correct horse battery');
    await user.click(within(sheet).getByRole('button', { name: 'Change the password' }));
    expect(await screen.findByText('Password changed.')).toBeTruthy();
    expect(
      s.calls.find((c) => c.path === '/account/password' && c.body.current === 'correct horse battery')!.body.next,
    ).toBe('a much longer passphrase');
  });

  it('the name shown to the others: set, refused when taken, cleared to the username', async () => {
    let me = { ...ME, displayName: 'kai' };
    const s = fakeServer({
      'GET /auth/me': () => ({ user: me, pending: false }),
      'GET /auth/sessions': () => ({ sessions: [] }),
      'POST /account/display-name': (b) => {
        if (b.displayName === 'Anna') return [400, { error: 'invalid', problem: 'that shown name is taken' }];
        me = { ...me, displayName: String(b.displayName) || me.username };
        return { user: me };
      },
    });
    const user = userEvent.setup();
    at('/account');
    expect(await screen.findByText('None of its own: the others see your username')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Change the shown name' }));
    const sheet = screen.getByRole('dialog', { name: 'Name shown to the others' });
    const field = within(sheet).getByLabelText('Shown name (optional)');
    // the username is not offered as if it were a chosen name
    expect(field).toHaveProperty('value', '');
    await user.type(field, 'Anna');
    await user.click(within(sheet).getByRole('button', { name: 'Save the name' }));
    expect((await within(sheet).findByRole('alert')).textContent).toBe('That shown name is taken.');
    await user.clear(field);
    await user.type(field, 'Kai of Ulm');
    await user.click(within(sheet).getByRole('button', { name: 'Save the name' }));
    expect(await screen.findByText('The others now see “Kai of Ulm”.')).toBeTruthy();
    const account = screen.getByRole('region', { name: 'Sign-in and security' });
    expect(within(account).getAllByText('Kai of Ulm').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Change the shown name' }));
    const again = screen.getByRole('dialog', { name: 'Name shown to the others' });
    expect(within(again).getByLabelText('Shown name (optional)')).toHaveProperty('value', 'Kai of Ulm');
    await user.clear(within(again).getByLabelText('Shown name (optional)'));
    await user.click(within(again).getByRole('button', { name: 'Save the name' }));
    expect(await screen.findByText('The others now see your username.')).toBeTruthy();
    expect(s.calls.filter((c) => c.path === '/account/display-name').map((c) => c.body)).toEqual([
      { displayName: 'Anna' },
      { displayName: 'Kai of Ulm' },
      { displayName: '' },
    ]);
  });

  it('an admin without the authenticator is told to set it up; the admin tools stay closed', async () => {
    fakeServer({
      'GET /auth/me': () => ({ user: { ...ADMIN, totp: false, mustSetUpTotp: true }, pending: false }),
      'GET /auth/sessions': () => ({ sessions: [] }),
    });
    at('/account');
    expect(await screen.findByText(/Set it up to open the admin tools/)).toBeTruthy();
    // the admin tools have their own place in the navigation, no box on the Account screen
    expect(screen.queryByRole('region', { name: /Admin/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Users' })).toBeNull();
  });
});

describe('the admin', () => {
  const users = [
    {
      id: 'a1',
      username: 'rob',
      displayName: 'Rob',
      isAdmin: true,
      totp: true,
      createdAt: '2026-10-01T10:00:00Z',
      disabledAt: null,
      lastSeenAt: '2026-10-03T10:00:00Z',
      sessions: 2,
    },
    {
      id: 'u1',
      username: 'kai',
      displayName: 'Kai',
      isAdmin: false,
      totp: true,
      createdAt: '2026-10-02T10:00:00Z',
      disabledAt: null,
      lastSeenAt: null,
      sessions: 1,
    },
  ];

  it('the users are a table; the admin tools have no way back to Account, they are a place of their own', async () => {
    fakeServer({
      'GET /auth/me': () => ({ user: ADMIN, pending: false }),
      'GET /admin/users': () => ({ users }),
    });
    at('/admin/users');
    const table = await screen.findByRole('table', { name: 'Users' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['User', 'Role', 'Authenticator', 'Last seen', 'Devices', 'Joined', 'What to do']);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[1]!).getByText('Kai')).toBeTruthy();
    expect(within(rows[1]!).getByText('Never signed in')).toBeTruthy();
    expect(screen.queryByRole('link', { name: '‹ Account' })).toBeNull();
  });

  it('users: a reset link for a player, shown once; not for oneself', async () => {
    const s = fakeServer({
      'GET /auth/me': () => ({ user: ADMIN, pending: false }),
      'GET /admin/users': () => ({ users }),
      'POST /admin/users/u1/reset': () => ({ link: 'https://mordheim.test/reset#abc', token: 'abc' }),
      'POST /admin/users/u1/totp-reset': () => ({ ok: true, signedOut: 1 }),
    });
    const user = userEvent.setup();
    at('/admin/users');
    expect(await screen.findByText('Kai')).toBeTruthy();
    expect(screen.getByText('you')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'What to do for Rob' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'What to do for Kai' }));
    const sheet = screen.getByRole('dialog', { name: 'Kai' });
    await user.click(within(sheet).getByRole('button', { name: 'Make a link' }));
    expect(await within(sheet).findByText('https://mordheim.test/reset#abc')).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: 'Done' }));
    await user.click(screen.getByRole('button', { name: 'What to do for Kai' }));
    await user.click(within(sheet).getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText('Kai’s authenticator removed; signed out everywhere.')).toBeTruthy();
    expect(s.calls.map((c) => `${c.method} ${c.path}`)).toContain('POST /admin/users/u1/totp-reset');
  });

  it('users: the last sign-ins of one person, with device and place, the first time of a device marked (#69)', async () => {
    const s = fakeServer({
      'GET /auth/me': () => ({ user: ADMIN, pending: false }),
      'GET /admin/users': () => ({ users }),
      'GET /admin/users/u1/signins': () => ({
        located: true,
        signins: [
          {
            at: '2026-10-03T10:00:00Z',
            kind: 'signin',
            device: 'Safari on iPhone',
            place: 'Sydney, Australia',
            ip: '203.0.113.7',
            firstTime: true,
          },
          {
            at: '2026-10-02T20:00:00Z',
            kind: 'moved',
            device: 'Firefox on Linux',
            place: 'Paris, France',
            ip: '81.2.69.150',
            firstTime: false,
          },
          {
            at: '2026-10-02T10:00:00Z',
            kind: 'signin',
            device: 'Firefox on Linux',
            place: 'Berlin, Germany',
            ip: '81.2.69.142',
            firstTime: false,
          },
        ],
        devices: [
          {
            device: 'Firefox on Linux',
            firstAt: '2026-10-01T10:00:00Z',
            firstIp: '81.2.69.142',
            firstPlace: 'Berlin, Germany',
          },
        ],
      }),
    });
    const user = userEvent.setup();
    at('/admin/users');
    await user.click(await screen.findByRole('button', { name: 'What to do for Kai' }));
    const sheet = screen.getByRole('dialog', { name: 'Kai' });
    expect(s.calls.map((c) => c.path)).not.toContain('/admin/users/u1/signins');
    await user.click(within(sheet).getByRole('button', { name: 'Show sign-ins' }));
    const table = await within(sheet).findByRole('table', { name: 'Recent sign-ins' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['When', 'Device', 'Place', 'Address']);
    // the addresses wait to be asked for (#72)
    expect(within(table).queryByText('203.0.113.7')).toBeNull();
    await user.click(within(sheet).getByRole('button', { name: 'Show addresses' }));
    const rows = within(table).getAllByRole('row').slice(1);
    expect(
      rows.map((r) =>
        within(r)
          .getAllByRole('cell')
          .map((c) => c.textContent),
      ),
    ).toEqual([
      [expect.stringMatching(/^3 Oct/), 'Safari on iPhone new device', 'Sydney, Australia', '203.0.113.7'],
      [expect.stringMatching(/^2 Oct/), 'Firefox on Linux session used from here', 'Paris, France', '81.2.69.150'],
      [expect.stringMatching(/^2 Oct/), 'Firefox on Linux', 'Berlin, Germany', '81.2.69.142'],
    ]);
  });

  it('users: without a database of places the table says so instead of showing empty cells (#69)', async () => {
    fakeServer({
      'GET /auth/me': () => ({ user: ADMIN, pending: false }),
      'GET /admin/users': () => ({ users }),
      'GET /admin/users/u1/signins': () => ({
        located: false,
        signins: [
          {
            at: '2026-10-03T10:00:00Z',
            kind: 'signin',
            device: 'Firefox on Linux',
            place: '',
            ip: '81.2.69.142',
            firstTime: false,
          },
        ],
        devices: [],
      }),
    });
    const user = userEvent.setup();
    at('/admin/users');
    await user.click(await screen.findByRole('button', { name: 'What to do for Kai' }));
    const sheet = screen.getByRole('dialog', { name: 'Kai' });
    await user.click(within(sheet).getByRole('button', { name: 'Show sign-ins' }));
    expect(await within(sheet).findByText(/no database of places/i)).toBeTruthy();
  });

  it('invites: make one with a note, revoke an open one', async () => {
    let open = [
      {
        id: 'i1',
        kind: 'register',
        note: 'for Ben',
        forUser: null,
        createdAt: '2026-10-03T09:00:00Z',
        expiresAt: '2026-10-10T09:00:00Z',
      },
    ];
    const s = fakeServer({
      'GET /auth/me': () => ({ user: ADMIN, pending: false }),
      'GET /admin/invites': () => ({ invites: open }),
      'POST /admin/invites': () => ({ id: 'i2', link: 'https://mordheim.test/invite#xyz', token: 'xyz' }),
      'DELETE /admin/invites/i1': () => {
        open = [];
        return { ok: true };
      },
    });
    const user = userEvent.setup();
    at('/admin/invites');
    expect(await screen.findByText('for Ben')).toBeTruthy();
    await user.type(screen.getByLabelText(/Who is it for/), 'for Chris');
    await user.click(screen.getByRole('button', { name: 'Make an invite' }));
    expect(await screen.findByText('https://mordheim.test/invite#xyz')).toBeTruthy();
    expect(s.calls.find((c) => c.method === 'POST' && c.path === '/admin/invites')!.body).toEqual({
      note: 'for Chris',
    });
    await user.click(screen.getByRole('button', { name: 'Revoke' }));
    expect(await screen.findByText('None open.')).toBeTruthy();
  });

  it('sign-ins and the audit log, page by page', async () => {
    const attempts = Array.from({ length: 50 }, (_, i) => ({
      id: 100 - i,
      username: 'kai',
      ip: '203.0.113.9',
      at: '2026-10-03T10:00:00Z',
      ok: i % 2 === 0,
      reason: i % 2 ? 'password' : '',
    }));
    const s = fakeServer({
      'GET /auth/me': () => ({ user: ADMIN, pending: false }),
      'GET /admin/logins': (_b, url) => ({
        attempts: url.searchParams.get('before')
          ? [{ id: 1, username: 'ben', ip: '198.51.100.7', at: '2026-10-01T10:00:00Z', ok: false, reason: 'braked' }]
          : attempts,
      }),
      'GET /admin/audit': () => ({
        entries: [
          {
            seq: 3,
            at: '2026-10-03T10:00:00Z',
            actor: 'rob',
            action: 'invite.create',
            targetType: 'invite',
            target: 'i1',
            payload: { note: 'for Ben' },
          },
        ],
      }),
    });
    const user = userEvent.setup();
    at('/admin/logins');
    const log = await screen.findByRole('table', { name: 'Sign-ins' });
    expect(await within(log).findAllByText('failed: wrong password')).toHaveLength(25);
    await user.click(screen.getByRole('button', { name: 'Older' }));
    expect(await within(log).findByText('failed: held back by the brake')).toBeTruthy();
    expect(s.calls.find((c) => c.url.searchParams.get('before'))!.url.searchParams.get('before')).toBe('51');
    expect(screen.queryByRole('button', { name: 'Older' })).toBeNull();
    await user.click(screen.getByRole('link', { name: 'Audit log' }));
    const audit = await screen.findByRole('table', { name: 'Audit log' });
    expect(within(audit).getByText('made an invite')).toBeTruthy();
    expect(within(audit).getByText('“for Ben”')).toBeTruthy();
  });

  /* Wish #72: addresses are hidden until asked for (and hidden again on the next visit), the device is shown, and the log is filtered by person, kind and day. */
  it('the sign-in log hides the addresses, shows the device and filters on the server (#72)', async () => {
    const attempts = [
      {
        id: 2,
        username: 'kai',
        ip: '203.0.113.9',
        device: 'Firefox on Linux',
        at: '2026-10-03T10:00:00Z',
        ok: true,
        reason: '',
      },
      {
        id: 1,
        username: 'mia',
        ip: '198.51.100.7',
        device: 'Safari on iPhone',
        at: '2026-10-02T10:00:00Z',
        ok: false,
        reason: 'password',
      },
    ];
    const s = fakeServer({
      'GET /auth/me': () => ({ user: ADMIN, pending: false }),
      'GET /admin/logins': () => ({ attempts }),
      'GET /admin/audit': () => ({ entries: [] }),
    });
    const user = userEvent.setup();
    at('/admin/logins');
    const log = await screen.findByRole('table', { name: 'Sign-ins' });
    expect(await within(log).findByText('Firefox on Linux')).toBeTruthy();
    expect(within(log).getByText('Safari on iPhone')).toBeTruthy();
    expect(within(log).queryByText('203.0.113.9')).toBeNull();
    expect(within(log).queryByText('198.51.100.7')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show addresses' }));
    expect(within(log).getByText('203.0.113.9')).toBeTruthy();
    expect(within(log).getByText('198.51.100.7')).toBeTruthy();
    // the next visit starts hidden again
    await user.click(screen.getByRole('link', { name: 'Audit log' }));
    await screen.findByRole('table', { name: 'Audit log' });
    await user.click(screen.getByRole('link', { name: 'Sign-ins' }));
    const again = await screen.findByRole('table', { name: 'Sign-ins' });
    expect(await within(again).findByText('Firefox on Linux')).toBeTruthy();
    expect(within(again).queryByText('203.0.113.9')).toBeNull();
    // the filter goes to the server, which narrows the log (and its pages)
    await user.selectOptions(screen.getByLabelText('Kind'), 'failed');
    await user.type(screen.getByLabelText('Person'), 'mi');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-10-02' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-10-03' } });
    await waitFor(() => {
      const q = s.calls.filter((c) => c.path === '/admin/logins').at(-1)!.url.searchParams;
      expect([q.get('type'), q.get('user'), q.get('from'), q.get('to')]).toEqual([
        'failed',
        'mi',
        '2026-10-02',
        '2026-10-03',
      ]);
    });
  });

  /* Wish #101: the audit log is filtered and sorted like the sign-ins and the reports – by a word, by day, newest or oldest first. */
  it('the audit log is filtered by a word and by day and read oldest first, on the server (#101)', async () => {
    const s = fakeServer({
      'GET /auth/me': () => ({ user: ADMIN, pending: false }),
      'GET /admin/audit': () => ({
        entries: [
          {
            seq: 3,
            at: '2026-10-03T10:00:00Z',
            actor: 'rob',
            action: 'invite.create',
            targetType: 'invite',
            target: 'i1',
            payload: null,
          },
        ],
      }),
    });
    const user = userEvent.setup();
    at('/admin/audit');
    await screen.findByRole('table', { name: 'Audit log' });
    const last = () => s.calls.filter((c) => c.path === '/admin/audit').at(-1)!.url.searchParams;
    expect(last().get('q')).toBeNull();
    await user.type(screen.getByLabelText('Search'), 'invite');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-10-02' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-10-03' } });
    await user.selectOptions(screen.getByLabelText('Order'), 'Oldest first');
    await waitFor(() =>
      expect([last().get('q'), last().get('from'), last().get('to'), last().get('order')]).toEqual([
        'invite',
        '2026-10-02',
        '2026-10-03',
        'old',
      ]),
    );
    await user.click(screen.getByRole('button', { name: 'Clear filter' }));
    await waitFor(() => expect([last().get('q'), last().get('from'), last().get('order')]).toEqual([null, null, null]));
  });

  it('the audit log reads again when its tab is opened again', async () => {
    const entries = [
      {
        seq: 3,
        at: '2026-10-03T10:00:00Z',
        actor: 'rob',
        action: 'invite.create',
        targetType: 'invite',
        target: 'i1',
        payload: { note: 'for Ben' },
      },
    ];
    const s = fakeServer({
      'GET /auth/me': () => ({ user: ADMIN, pending: false }),
      'GET /admin/audit': () => ({ entries: [...entries] }),
    });
    const user = userEvent.setup();
    at('/admin/audit');
    const audit = await screen.findByRole('table', { name: 'Audit log' });
    expect(await within(audit).findByText('“for Ben”')).toBeTruthy();
    entries.unshift({
      seq: 4,
      at: '2026-10-03T11:00:00Z',
      actor: 'rob',
      action: 'invite.create',
      targetType: 'invite',
      target: 'i2',
      payload: { note: 'for Mia' },
    });
    await user.click(screen.getByRole('link', { name: 'Audit log' }));
    expect(await within(screen.getByRole('table', { name: 'Audit log' })).findByText('“for Mia”')).toBeTruthy();
    expect(s.calls.filter((c) => c.path === '/admin/audit')).toHaveLength(2);
  });

  it('a player at /admin is told it is the admin’s', async () => {
    fakeServer({ 'GET /auth/me': () => ({ user: ME, pending: false }) });
    at('/admin');
    expect(await screen.findByText('Only the admin sees this.')).toBeTruthy();
  });
});
