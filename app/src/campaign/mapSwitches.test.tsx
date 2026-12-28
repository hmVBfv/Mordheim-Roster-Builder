/* The two switches of the campaign map (K5): on the campaign's House rules,
   where leaders move them and everybody reads them; on the overview until the
   round moves on; in the timeline; and the reach rule chosen when a campaign
   starts. Against the stand-in server (sync/fakeSync.ts). */
import { ctxOf, stageTotals, writeSave } from '@mordheim/core';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSession, signedIn } from '../account/session.ts';
import { ME as KAI } from '../account/testServer.ts';
import { AppRoutes } from '../app/App.tsx';
import { db } from '../db/db.ts';
import { readSave } from '../sync/engine.ts';
import { createFakeSync, type FakeRole } from '../sync/fakeSync.ts';
import { stopSync } from '../sync/runner.ts';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
const saveOf = (name: string) => writeSave(ctxOf(data, { ...sampleSave(), name }));

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
beforeEach(async () => {
  await db.warbands.clear();
  await db.meta.clear();
});
afterEach(async () => {
  cleanup();
  stopSync();
  resetSession();
  localStorage.clear();
  await db.warbands.clear();
  await db.meta.clear();
});

function server() {
  const me = { ...KAI, totp: true };
  const srv = createFakeSync({
    me: { id: KAI.id, username: KAI.username, displayName: KAI.displayName },
    totals: (save) => stageTotals(ctxOf(data, readSave(data, save)!)),
    wbName: (wb) => data.WARBANDS[wb]?.name ?? wb,
    districtName: (id) => data.DISTRICTS.find((d) => d.id === id)?.name ?? id,
  });
  const sent: { path: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost/');
      const path = url.pathname.replace(/^\/api\/v1/, '');
      if (path === '/auth/me')
        return new Response(JSON.stringify({ user: me, pending: false }), {
          headers: { 'content-type': 'application/json' },
        });
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      if (init?.method && init.method !== 'GET') sent.push({ path, body });
      return srv.handle(init?.method ?? 'GET', path, url.searchParams, body);
    }),
  );
  signedIn({ stage: 'full', user: me });
  return { ...srv, sent };
}

/** A campaign as the signed-in user sees it in the given role, with another leader if not one. */
function campaign(srv: ReturnType<typeof server>, role: FakeRole = 'leader') {
  return srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    role,
    others: [{ player: 'Anna', data: saveOf('The Grey Penitents'), role: 'leader' }],
  });
}
const theMap = async () => screen.findByRole('region', { name: 'The map' });
const reachSwitch = () => screen.getByRole('checkbox', { name: 'Reach rule switched off' }) as HTMLInputElement;
const benefitsSwitch = () =>
  screen.getByRole('checkbox', { name: 'District benefits switched off' }) as HTMLInputElement;

describe('the switches of the map on the campaign’s House rules', () => {
  it('a leader switches both off and on again; they are written down and shown in the timeline', async () => {
    const srv = server();
    const c = campaign(srv);
    const user = userEvent.setup();
    at(`/campaign/${c.id}/house-rules`);
    await theMap();
    expect([reachSwitch().checked, benefitsSwitch().checked]).toEqual([false, false]);
    await user.click(reachSwitch());
    await waitFor(() => expect(c.houseRules).toMatchObject({ mapReach: false, districtBenefits: true }));
    await user.click(benefitsSwitch());
    await waitFor(() => expect(c.houseRules).toMatchObject({ mapReach: false, districtBenefits: false }));
    expect([reachSwitch().checked, benefitsSwitch().checked]).toEqual([true, true]);
    // the reach rule is a setting of the campaign's map, not a house rule of its warbands
    expect(screen.getByText('House rules on').parentElement!.textContent).toBe('House rules on1');
    expect(screen.getByText(/^House rules: /).textContent).toBe('House rules: District benefits: off');

    cleanup();
    at(`/campaign/${c.id}/timeline`);
    const line = await screen.findByRole('list', { name: 'Timeline' });
    expect(await within(line).findByText('Reach rule of the map: off · Kai')).toBeTruthy();
    expect(within(line).getByText('District benefits: off · Kai')).toBeTruthy();
  });

  it('Undo puts a switch back, also where the campaign never said anything about it', async () => {
    const srv = server();
    const c = campaign(srv);
    const user = userEvent.setup();
    at(`/campaign/${c.id}/house-rules`);
    await theMap();
    await user.click(benefitsSwitch());
    await waitFor(() => expect(c.houseRules).toMatchObject({ districtBenefits: false }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(c.houseRules).toMatchObject({ districtBenefits: true, mapReach: true }));
    expect(benefitsSwitch().checked).toBe(false);
  });

  it('a campaign from before the map plays without the reach rule until a leader switches it on', async () => {
    const srv = server();
    const c = campaign(srv);
    c.houseRules = {};
    const user = userEvent.setup();
    at(`/campaign/${c.id}/house-rules`);
    await theMap();
    expect(reachSwitch().checked).toBe(true);
    // nothing a warband plays differently: no house rule is counted for it
    expect(screen.getByText('House rules on').parentElement!.textContent).toBe('House rules on0');
    await user.click(reachSwitch());
    await waitFor(() => expect(c.houseRules).toMatchObject({ mapReach: true }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(c.houseRules).toMatchObject({ mapReach: false }));
  });

  it('“All back to the rules as written” leaves the reach rule of the map as it is', async () => {
    const srv = server();
    const c = campaign(srv);
    c.houseRules = { freeDagger: true, mapReach: false };
    const user = userEvent.setup();
    at(`/campaign/${c.id}/house-rules`);
    await user.click(await screen.findByRole('button', { name: 'All back to the rules as written' }));
    await waitFor(() => expect(c.houseRules).toMatchObject({ freeDagger: false, mapReach: false }));
  });

  it.each(['player', 'viewer'] as const)('a %s reads both, with no switch to move', async (role) => {
    const srv = server();
    const c = campaign(srv, role);
    c.houseRules = { mapReach: true, districtBenefits: false };
    at(`/campaign/${c.id}/house-rules`);
    const map = await theMap();
    expect(within(map).getByText('Reach rule').parentElement!.textContent).toBe('Reach rule as written');
    expect(within(map).getByText('District benefits').parentElement!.textContent).toBe(
      'District benefits switched off',
    );
    expect(map.textContent).toContain(
      'As written: battles only at a gate, in a district a warband has fought in, or next to one',
    );
    expect(map.textContent).toContain('districts are held for the story only');
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('a reader is told that there are no house rules only when there are none', async () => {
    const srv = server();
    const c = campaign(srv, 'player');
    at(`/campaign/${c.id}/house-rules`);
    await theMap();
    expect(screen.getByText('No house rules: everything is played as written.')).toBeTruthy();
    cleanup();
    c.houseRules = { districtBenefits: false };
    at(`/campaign/${c.id}/house-rules`);
    // the page first shows the campaign as this device saw it last, then as the server has it
    expect(await screen.findByText('Everything else is played as written.')).toBeTruthy();
  });
});

describe('a switch moved, on the overview', () => {
  it.each(['leader', 'player', 'viewer'] as const)('a %s reads it until the round moves on', async (role) => {
    const srv = server();
    const c = campaign(srv, role);
    c.switches = [
      { id: 's1', key: 'mapReach', on: false, round: 0, by: 'Anna', at: '2026-12-27T18:00:00.000Z' },
      { id: 's2', key: 'districtBenefits', on: false, round: 0, by: 'Anna', at: '2026-12-27T18:05:00.000Z' },
      { id: 's3', key: 'districtBenefits', on: true, round: 0, by: 'Anna', at: '2026-12-28T09:00:00.000Z' },
    ];
    at(`/campaign/${c.id}`);
    const news = await screen.findByRole('region', { name: 'Changes to the map’s rules' });
    expect([...news.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
      'Reach rule switched off · Anna · 27 Dec',
      'District benefits switched on again · Anna · 28 Dec',
    ]);
    cleanup();
    c.round = 1;
    at(`/campaign/${c.id}`);
    await screen.findByRole('list', { name: 'Warbands' });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Changes to the map’s rules' })).toBeNull());
  });
});

describe('a change made on the Map tab', () => {
  it('shows on the overview at once, without a live connection', async () => {
    const srv = server();
    const c = campaign(srv);
    const user = userEvent.setup();
    at(`/campaign/${c.id}/map?district=marketsquare`);
    const market = await screen.findByRole('region', { name: 'Market Square' }, { timeout: 10_000 });
    await user.click(within(market).getByRole('button', { name: 'Correct the holders…' }));
    await user.click(within(market).getByRole('button', { name: 'Give a foothold: The Grey Penitents' }));
    const form = await screen.findByRole('dialog', { name: 'Correct the map' });
    await user.type(within(form).getByRole('textbox', { name: 'Why?' }), 'They were there first.');
    await user.click(within(form).getByRole('button', { name: 'Correct the map' }));
    expect(await screen.findByText('The map is corrected.')).toBeTruthy();
    // the overview loads its drawing when first shown: in act() the whole way, or React waits for the test
    await act(() => user.click(screen.getByRole('link', { name: 'Overview' })));
    const held = await screen.findByRole('list', { name: 'Districts held' });
    expect(held.textContent).toBe('Market SquareThe Grey Penitentscontrol');
  });
});

describe('the reach rule of a new campaign', () => {
  async function start(off: boolean) {
    const srv = server();
    const user = userEvent.setup();
    at('/campaign');
    await user.click(await screen.findByRole('button', { name: 'Start a campaign' }));
    const sheet = screen.getByRole('dialog', { name: 'Start a campaign' });
    await user.type(within(sheet).getByRole('textbox', { name: 'Name of the campaign' }), 'The Ashes');
    const box = within(sheet).getByRole('checkbox', { name: /^Reach rule of the map/ }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    if (off) await user.click(box);
    await user.click(within(sheet).getByRole('button', { name: 'Start it' }));
    await waitFor(() => expect(srv.state.campaigns.size).toBe(1));
    return [...srv.state.campaigns.values()][0]!;
  }

  it('is played as written unless the leader unticks it', async () => {
    expect((await start(false)).houseRules).toMatchObject({ mapReach: true });
  });

  it('can be left out from the start', async () => {
    expect((await start(true)).houseRules).toMatchObject({ mapReach: false });
  });
});
