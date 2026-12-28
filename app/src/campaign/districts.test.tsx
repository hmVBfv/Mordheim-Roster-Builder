/* The campaign's map in the app: it goes into the warband's file when a screen of the warband opens (campaign/followMap.ts), and the
   Districts screen shows it without buttons to set it – a player suggests, a leader corrects, with a reason. Against answers written
   down here: the stand-in server (sync/fakeSync.ts) knows no map. */
import type { DistrictHold } from '@mordheim/core';
import { FORMAT, setCampaignOn, ctxOf } from '@mordheim/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSession, signedIn } from '../account/session.ts';
import { ME as KAI } from '../account/testServer.ts';
import { AppRoutes } from '../app/App.tsx';
import { db, type StoredWarband } from '../db/db.ts';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { resetFailure } from '../ui/attempt.tsx';
import type { CampaignMap, CampaignRole, CampaignView, Enrolment, MapSuggestion } from './api.ts';
import { followCampaignMap } from './followMap.ts';

const CID = 'c-1',
  MINE = 'w-ravens',
  CLAW = 'w-claw';
const T0 = '2026-12-27T10:00:00.000Z';
const gaol = data.DISTRICTS.find((d) => d.id === 'gaol')!.name;

type Holds = Record<string, 'foothold' | 'control'>;
const enrolment = (warbandId: string, name: string, holds: Holds): Enrolment => ({
  id: `e-${warbandId}`,
  warbandId,
  playerId: warbandId === MINE ? KAI.id : 'u-ben',
  player: warbandId === MINE ? 'Kai' : 'Ben',
  status: 'active',
  fromRound: 0,
  createdAt: T0,
  confirmedAt: T0,
  name,
  wbType: 'merc',
  wbName: 'Mercenaries',
  headRev: 1,
  updatedAt: T0,
  tag: null,
  houseDiffers: [],
  districts: Object.entries(holds).map(([id, hold]) => ({
    id,
    name: data.DISTRICTS.find((d) => d.id === id)!.name,
    hold,
  })),
});
const emptyMap = (): CampaignMap => ({
  mapReach: true,
  districtBenefits: true,
  battles: [],
  corrections: [],
  holders: {},
  explored: {},
  suggestions: [],
  history: [],
});
/** The Ravens won at the Gaol in battle 1; nobody else stands there. */
function wonTheGaol(role: CampaignRole = 'player'): CampaignView {
  return {
    campaign: { id: CID, name: 'The Map', round: 1, houseRules: {}, createdAt: T0, updatedAt: T0 },
    role,
    members: [],
    enrolments: [enrolment(MINE, 'The Ravens', { gaol: 'control' }), enrolment(CLAW, 'The Claw', {})],
    battles: [],
    map: {
      ...emptyMap(),
      battles: [
        {
          id: 'b1',
          round: 1,
          district: 'gaol',
          closedAt: T0,
          sides: [
            { warbandId: MINE, outcome: 'victory' },
            { warbandId: CLAW, outcome: 'routed' },
          ],
        },
      ],
      holders: { gaol: [{ warbandId: MINE, by: 'battle', battleId: 'b1', round: 1 }] },
      explored: { [MINE]: ['gaol'], [CLAW]: ['gaol'] },
    },
  };
}
const record = (over: Partial<StoredWarband> = {}, districts: Record<string, DistrictHold> = {}): StoredWarband => {
  const s = setCampaignOn(ctxOf(data, sampleSave()), true);
  return {
    id: MINE,
    name: 'The Ravens',
    wb: 'merc',
    wbName: 'Mercenaries',
    state: { ...s, name: 'The Ravens', campaign: { ...s.campaign!, districts } },
    format: FORMAT,
    createdAt: T0,
    updatedAt: T0,
    syncedAt: T0,
    serverRev: 1,
    ownerId: KAI.id,
    origin: 'save',
    campaignId: CID,
    ...over,
  };
};
const districtsOf = async (id = MINE) => (await db.warbands.get(id))!.state.campaign!.districts;

/** A server that answers with `view`, and writes down what it is sent. */
function server(
  view: CampaignView,
  answer: (path: string, body: Record<string, unknown>) => CampaignView = () => view,
) {
  const sent: { method: string; path: string; body: Record<string, unknown> }[] = [];
  let now = view;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), 'http://localhost/').pathname.replace(/^\/api\/v1/, '');
      const method = init?.method ?? 'GET';
      const json = (b: unknown, status = 200) =>
        new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
      if (path === '/auth/me') return json({ user: KAI, pending: false });
      if (method !== 'GET' && path.includes('/map/')) {
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
        sent.push({ method, path, body });
        now = answer(path, body);
        return json(now);
      }
      if (path === `/campaigns/${CID}`) return json(now);
      return json({ error: 'not_found' }, 404);
    }),
  );
  return sent;
}
const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
beforeEach(async () => {
  await db.warbands.clear();
  await db.meta.clear();
  signedIn({ stage: 'full', user: KAI });
});
afterEach(async () => {
  cleanup();
  resetSession();
  resetFailure();
  localStorage.clear();
  await db.warbands.clear();
  await db.meta.clear();
});

describe('the file follows the map', () => {
  it('writes what the map says, with the cause in the chronicle, for the battle marked after next', async () => {
    await db.warbands.add(record({}, { cemetery: 'foothold' }));
    await followCampaignMap(wonTheGaol(), () => new Date('2026-12-27T12:00:00.000Z'));
    const rec = (await db.warbands.get(MINE))!;
    expect(rec.state.campaign!.districts).toEqual({ gaol: 'control', cemetery: 'none' });
    const log = rec.state.campaign!.log!.filter((e) => e.type === 'district');
    expect(log.map((e) => [e.round, e.data!.district])).toEqual([
      [1, 'cemetery'],
      [1, 'gaol'],
    ]);
    expect(log[1]!.text).toContain('after battle 1');
    // it waits for the sync like any change
    expect(rec.updatedAt > rec.syncedAt!).toBe(true);
    await followCampaignMap(wonTheGaol(), () => new Date('2026-12-27T13:00:00.000Z'));
    expect((await db.warbands.get(MINE))!.updatedAt).toBe(rec.updatedAt);
  });

  it('leaves alone what is not this account’s to write, and an answer without a map', async () => {
    const before = { ...wonTheGaol(), map: undefined };
    await db.warbands.add(record());
    await followCampaignMap(before);
    expect(await districtsOf()).toEqual({});
    for (const over of [
      { ownerId: 'somebody-else' },
      { campaignId: 'another' },
      { removedAt: T0 },
      { conflict: { kind: 'removed' as const } },
    ]) {
      await db.warbands.put(record(over));
      await followCampaignMap(wonTheGaol());
      expect(await districtsOf()).toEqual({});
    }
    // one that waits for a leader is not on the map yet
    const pending = wonTheGaol();
    pending.enrolments[0]!.status = 'pending';
    await db.warbands.put(record());
    await followCampaignMap(pending);
    expect(await districtsOf()).toEqual({});
  });

  it('opening the roster does it', async () => {
    server(wonTheGaol());
    await db.warbands.add(record());
    at(`/warbands/${MINE}`);
    await waitFor(async () => expect(await districtsOf()).toEqual({ gaol: 'control' }));
  });
});

describe('the Districts screen in a campaign', () => {
  it('a player sees what the map says and where it comes from, sets nothing, and suggests a correction with a reason', async () => {
    const view = wonTheGaol();
    view.enrolments[1]!.districts = [{ id: 'cemetery', name: 'The Cemetery', hold: 'control' }];
    const sent = server(view, (path, body) => {
      const s = { ...body, id: path.split('/').at(-1), districtName: gaol, round: 1, at: T0 };
      const open = {
        ...s,
        authorId: KAI.id,
        author: 'Kai',
        status: 'open',
        decidedBy: null,
      } as unknown as MapSuggestion;
      return { ...view, map: { ...view.map!, suggestions: [open] } };
    });
    await db.warbands.add(record());
    const user = userEvent.setup();
    at(`/warbands/${MINE}/districts`);
    const row = await screen.findByRole('group', { name: gaol });
    await within(row).findByText('Control');
    expect(row.textContent).toContain('Won in battle 1.');
    expect(screen.queryByRole('button', { name: 'Control' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Foothold' })).toBeNull();
    const cemetery = data.DISTRICTS.find((d) => d.id === 'cemetery')!.name;
    expect(screen.getByRole('group', { name: cemetery }).parentElement!.textContent).toContain(
      'Also a foothold here: The Claw',
    );

    await user.click(within(row).getByRole('button', { name: `Suggest a correction: ${gaol}` }));
    const sheet = await screen.findByRole('dialog', { name: 'Suggest a correction' });
    expect(sheet.textContent).toContain(`The Ravens has no foothold at ${gaol}.`);
    const send = within(sheet).getByRole('button', { name: 'Send to the leaders' });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    await user.type(within(sheet).getByRole('textbox', { name: 'Why?' }), 'We gave it up.');
    await user.click(send);
    expect(await screen.findByText('Sent to the leaders.')).toBeTruthy();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      method: 'PUT',
      body: { district: 'gaol', warbandId: MINE, foothold: false, reason: 'We gave it up.' },
    });
    expect(sent[0]!.path).toMatch(/^\/campaigns\/c-1\/map\/suggestions\/[0-9a-f-]{36}$/);
    // it waits for the leaders: the player has no say in it
    expect(await screen.findByText(/“We gave it up.” – Kai/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Accept/ })).toBeNull();
    expect(await districtsOf()).toEqual({ gaol: 'control' });
  });

  it('a leader corrects at once, and decides on what players suggest', async () => {
    const view = wonTheGaol('leader');
    view.map!.suggestions = [
      {
        id: 's-1',
        district: 'gaol',
        districtName: gaol,
        warbandId: CLAW,
        foothold: true,
        reason: 'We were there too.',
        round: 1,
        at: T0,
        authorId: 'u-ben',
        author: 'Ben',
        status: 'open',
        decidedBy: null,
      },
    ];
    // accepted, both stand there: the control is gone, and the file follows
    const after = wonTheGaol('leader');
    after.enrolments = [
      enrolment(MINE, 'The Ravens', { gaol: 'foothold' }),
      enrolment(CLAW, 'The Claw', { gaol: 'foothold' }),
    ];
    after.map!.corrections = [
      {
        id: 's-1',
        district: 'gaol',
        districtName: gaol,
        warbandId: CLAW,
        foothold: true,
        reason: 'We were there too.',
        round: 1,
        at: '2026-12-28T10:00:00.000Z',
        by: 'Kai',
        suggestedBy: 'Ben',
      },
    ];
    after.map!.holders.gaol!.push({ warbandId: CLAW, by: 'hand' });
    const sent = server(view, () => after);
    await db.warbands.add(record({}, { gaol: 'control' }));
    const user = userEvent.setup();
    at(`/warbands/${MINE}/districts`);
    await user.click(await screen.findByRole('button', { name: `Accept: The Claw has a foothold at ${gaol}` }));
    await waitFor(async () => expect(await districtsOf()).toEqual({ gaol: 'foothold' }));
    expect(sent.map((x) => [x.method, x.path])).toEqual([['POST', '/campaigns/c-1/map/suggestions/s-1/accept']]);
    expect(screen.queryByRole('heading', { name: 'Suggested corrections' })).toBeNull();

    await user.click(screen.getByRole('button', { name: `Correct: ${gaol}` }));
    const sheet = await screen.findByRole('dialog', { name: 'Correct the map' });
    await user.type(within(sheet).getByRole('textbox', { name: 'Why?' }), 'It burnt down.');
    await user.click(within(sheet).getByRole('button', { name: 'Correct the map' }));
    expect(await screen.findByText('The map is corrected.')).toBeTruthy();
    expect(sent.at(-1)).toMatchObject({ method: 'PUT', body: { foothold: false, reason: 'It burnt down.' } });
    expect(sent.at(-1)!.path).toContain('/map/corrections/');
  });

  it('a refusal stays in the sheet with what was written; a viewer’s and a free warband’s screen offer no correction', async () => {
    server(wonTheGaol());
    await db.warbands.add(record());
    const user = userEvent.setup();
    at(`/warbands/${MINE}/districts`);
    await user.click(await screen.findByRole('button', { name: `Suggest a correction: ${gaol}` }));
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: 'invalid', problem: 'it has no foothold there' }), {
            status: 400,
            headers: { 'content-type': 'application/json' },
          }),
      ),
    );
    const sheet = await screen.findByRole('dialog', { name: 'Suggest a correction' });
    await user.type(within(sheet).getByRole('textbox', { name: 'Why?' }), 'Because.');
    await user.click(within(sheet).getByRole('button', { name: 'Send to the leaders' }));
    expect((await within(sheet).findByRole('alert')).textContent).toMatch(/no foothold there/);
    expect((within(sheet).getByRole('textbox') as HTMLTextAreaElement).value).toBe('Because.');
    cleanup();

    await db.warbands.put(record({ campaignId: null }));
    at(`/warbands/${MINE}/districts`);
    const free = await screen.findByRole('group', { name: gaol });
    await user.click(within(free).getByRole('button', { name: 'Control' }));
    await waitFor(async () => expect((await districtsOf())!.gaol).toBe('control'));
    expect(screen.queryByRole('button', { name: /Suggest a correction/ })).toBeNull();
  });

  it('says when the house rules switch the benefits off', async () => {
    server(wonTheGaol());
    const rec = record({}, { gaol: 'control' });
    await db.warbands.add({ ...rec, state: { ...rec.state, house: { districtBenefits: false } as never } });
    at(`/warbands/${MINE}/districts`);
    expect(await screen.findByText(/District benefits are off/)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'In effect' })).toBeNull();
  });
});
