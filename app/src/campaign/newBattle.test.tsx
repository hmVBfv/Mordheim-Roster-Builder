/* "New battle" and the campaign's map: the district field says per district whether the ticked warbands reach it and locks the
   others while the reach rule is on, unless it is the leaders' call; under it what the place brings. The view is written down
   here: the stand-in server has no say in what the sheet draws. */
import { RULEBOOK_SCENARIOS } from '@mordheim/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { data } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadGameData } from '../game/gameData.ts';
import type { CampaignMap, CampaignView, Enrolment } from './api.ts';
import { NewBattleSheet } from './NewBattle.tsx';

const CID = 'c-1',
  RAVENS = 'w-ravens',
  CLAW = 'w-claw',
  TROUPE = 'w-troupe';
const T0 = '2026-12-28T10:00:00.000Z';
const name = (id: string) => data.DISTRICTS.find((d) => d.id === id)!.name;

const enrolment = (warbandId: string, warband: string): Enrolment => ({
  id: `e-${warbandId}`,
  warbandId,
  playerId: `u-${warbandId}`,
  player: warband,
  status: 'active',
  fromRound: 0,
  createdAt: T0,
  confirmedAt: T0,
  name: warband,
  wbType: 'merc',
  wbName: 'Mercenaries',
  headRev: 1,
  updatedAt: T0,
  tag: null,
});

/** The Ravens beat the Claw at the Gaol; the Troupe holds the Middle Bridge by hand and has not fought. */
const map = (over: Partial<CampaignMap> = {}): CampaignMap => ({
  mapReach: true,
  districtBenefits: true,
  battles: [
    {
      id: 'b1',
      round: 1,
      district: 'gaol',
      closedAt: T0,
      sides: [
        { warbandId: RAVENS, outcome: 'victory' },
        { warbandId: CLAW, outcome: 'routed' },
      ],
    },
  ],
  corrections: [],
  holders: {
    gaol: [{ warbandId: RAVENS, by: 'battle', battleId: 'b1', round: 1 }],
    middlebridge: [{ warbandId: TROUPE, by: 'hand' }],
  },
  explored: { [RAVENS]: ['gaol'], [CLAW]: ['gaol'], [TROUPE]: [] },
  suggestions: [],
  history: [],
  ...over,
});
const view = (m?: CampaignMap): CampaignView => ({
  campaign: { id: CID, name: 'The Map', round: 1, houseRules: {}, createdAt: T0, updatedAt: T0 },
  role: 'leader',
  members: [],
  enrolments: [enrolment(RAVENS, 'The Ravens'), enrolment(CLAW, 'The Claw'), enrolment(TROUPE, 'The Troupe')],
  battles: [],
  ...(m ? { map: m } : {}),
});

beforeAll(async () => {
  polyfillDialog();
  await loadGameData();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A server that writes down what a new battle is sent as. */
function server() {
  const sent: Record<string, unknown>[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify({ error: 'invalid', problem: 'kept here' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return sent;
}

async function openSheet(m?: CampaignMap, props: { district?: string; label?: string } = {}) {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <NewBattleSheet id={CID} view={view(m)} {...props} />
    </MemoryRouter>,
  );
  await user.click(await screen.findByRole('button', { name: props.label ?? 'New battle' }));
  const sheet = within(screen.getByRole('dialog'));
  const field = sheet.getByRole('combobox', { name: 'District' });
  await sheet.findByRole('group', { name: 'The Gates' });
  const option = (id: string) =>
    sheet.getByRole<HTMLOptionElement>('option', { name: new RegExp(`^${name(id)}( –|$)`) });
  const tick = (warband: string) => user.click(sheet.getByRole('checkbox', { name: new RegExp(warband) }));
  const start = () => sheet.getByRole<HTMLButtonElement>('button', { name: 'Start the game night' });
  return { user, sheet, field, option, tick, start };
}

describe('the district of a new battle', () => {
  it('is grouped by area and says what the ticked warbands reach, locking the rest', async () => {
    const { option, tick, sheet } = await openSheet(map());
    expect(sheet.getByRole('group', { name: 'The Gates' })).toBeTruthy();
    // all three fight: the Gaol's neighbours are open through the two who fought there
    expect(option('cemetery').textContent).toBe(`${name('cemetery')} – open`);
    expect(option('cemetery').disabled).toBe(false);
    expect(option('marketsquare').textContent).toBe(`${name('marketsquare')} – out of reach`);
    expect(option('marketsquare').disabled).toBe(true);
    // without those two only the gates are left
    await tick('The Ravens');
    await tick('The Claw');
    expect(option('cemetery').textContent).toBe(`${name('cemetery')} – out of reach`);
    expect(option('westgate').textContent).toBe(`${name('westgate')} – open`);
  });

  it('locks nothing while nobody is ticked, with the rule off, or without a map', async () => {
    const first = await openSheet(map());
    for (const w of ['The Ravens', 'The Claw', 'The Troupe']) await first.tick(w);
    expect(first.option('marketsquare').disabled).toBe(false);
    expect(first.option('marketsquare').textContent).toBe(name('marketsquare'));
    cleanup();
    for (const m of [map({ mapReach: false }), undefined]) {
      const s = await openSheet(m);
      expect(s.option('marketsquare').disabled).toBe(false);
      expect(s.sheet.queryByRole('checkbox', { name: /Outside the reach rule/ })).toBeNull();
      cleanup();
    }
  });

  it('opens them all when it is the leaders’ call, and says so to the server', async () => {
    const sent = server();
    const { user, field, option, sheet, start } = await openSheet(map());
    await user.click(sheet.getByRole('checkbox', { name: 'Outside the reach rule (leaders’ call)' }));
    expect(option('marketsquare').disabled).toBe(false);
    await user.selectOptions(field, 'marketsquare');
    await user.click(start());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ district: 'marketsquare', outsideReach: true });
    // a place the rule allows anyway needs no call
    await user.selectOptions(field, 'cemetery');
    await user.click(start());
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).not.toHaveProperty('outsideReach');
  });

  it('does not start a battle at a district the ticks have put out of reach', async () => {
    const { user, field, tick, start, sheet } = await openSheet(map());
    await user.selectOptions(field, 'cemetery');
    expect(start().disabled).toBe(false);
    await tick('The Ravens');
    await tick('The Claw');
    expect(start().disabled).toBe(true);
    expect(sheet.getByText(`${name('cemetery')} is out of reach for the warbands ticked.`)).toBeTruthy();
    await user.click(sheet.getByRole('checkbox', { name: /Outside the reach rule/ }));
    expect(start().disabled).toBe(false);
  });

  it('says under it what the place brings: the scenario, the gate fee, the toll, a first game away from the gates', async () => {
    const { user, field, tick, sheet } = await openSheet(map());
    await tick('The Troupe');
    await user.selectOptions(field, 'gaol');
    const hints = () => sheet.getByRole('list', { name: 'At this district' }).textContent;
    expect(hints()).toContain('Surprise Attack (scenario 9): The Claw attacks, The Ravens defends its ground.');
    expect(hints()).toContain('Gate fee 5 gc for The Ravens and The Claw: no foothold at a gate.');
    expect(hints()).toContain('Toll: The Troupe gains 2D6 gc if The Ravens or The Claw crosses the Middle Bridge.');
    expect(hints()).not.toContain('First game');
    await tick('The Claw');
    await tick('The Troupe');
    expect(hints()).toContain('First game of The Troupe: the map rules set it at a gate.');
    expect(hints()).toContain('Surprise Attack (scenario 9): The Troupe attacks, The Ravens defends its ground.');
  });

  it('says nothing about fees where the districts give nothing, and both hold a foothold', async () => {
    const both = map({
      districtBenefits: false,
      holders: {
        gaol: [
          { warbandId: RAVENS, by: 'hand' },
          { warbandId: CLAW, by: 'hand' },
        ],
      },
    });
    const { user, field, tick, sheet } = await openSheet(both);
    await tick('The Troupe');
    await user.selectOptions(field, 'gaol');
    const hints = sheet.getByRole('list', { name: 'At this district' }).textContent;
    expect(hints).toBe('Defend the Find (scenario 1): both hold a foothold here.Use this');
  });

  it('shows the two switches of the map as every member reads them', async () => {
    const { sheet } = await openSheet(map({ districtBenefits: false }));
    const rules = sheet.getByRole('list', { name: 'The rules of the map' }).textContent;
    expect(rules).toContain('Reach ruleAs written');
    expect(rules).toContain('District benefitsSwitched off');
  });

  it('picks the district on the map, where only what is within reach can be chosen', async () => {
    const { user, sheet, field, tick } = await openSheet(map());
    await tick('The Troupe');
    await user.click(sheet.getByRole('button', { name: 'Pick on the map' }));
    const far = await sheet.findByRole('button', { name: new RegExp(`^${name('marketsquare')},.*out of reach$`) });
    expect(far.getAttribute('aria-disabled')).toBe('true');
    await user.click(sheet.getByRole('button', { name: new RegExp(`^${name('cemetery')},.*within reach$`) }));
    expect((field as HTMLSelectElement).value).toBe('cemetery');
    expect(sheet.queryByRole('button', { name: 'Close the map' })).toBeNull();
  });

  it('opens at the district it is called for, under its own name', async () => {
    const { field } = await openSheet(map(), { district: 'gaol', label: 'New battle here…' });
    expect((field as HTMLSelectElement).value).toBe('gaol');
  });
});

describe('the scenario and the attacker of a new battle (C5)', () => {
  const scenario = (s: Awaited<ReturnType<typeof openSheet>>) =>
    s.sheet.getByLabelText('Scenario (optional)') as HTMLSelectElement;
  const attacker = (s: Awaited<ReturnType<typeof openSheet>>) =>
    s.sheet.queryByLabelText('Attacker (optional)') as HTMLSelectElement | null;

  it('offers a scenario of one’s own and the nine of the rulebook; nothing is set, and nothing is sent of it', async () => {
    const sent = server();
    const s = await openSheet(map({ mapReach: false }));
    expect([...scenario(s).options].map((o) => o.text)).toEqual([
      '– not set –',
      'Your own scenario…',
      ...RULEBOOK_SCENARIOS.map((x) => x.name),
    ]);
    expect(scenario(s).value).toBe('');
    // three fight: nobody can say who defended
    expect(attacker(s)).toBeNull();
    await s.user.click(s.start());
    await waitFor(() => expect(sent).toHaveLength(1));
    for (const k of ['scenario', 'scenarioName', 'attackerId']) expect(sent[0]).not.toHaveProperty(k);
  });

  it('takes a scenario of one’s own by its name alone, and who attacks where two fight', async () => {
    const sent = server();
    const s = await openSheet(map({ mapReach: false }));
    await s.tick('The Troupe');
    await s.user.selectOptions(scenario(s), 'Your own scenario…');
    await s.user.type(s.sheet.getByLabelText('Name of the scenario'), ' The Long Night ');
    await s.user.selectOptions(attacker(s)!, 'The Claw');
    await s.user.click(s.start());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ scenarioName: 'The Long Night', attackerId: CLAW });
    // who no longer fights attacks no more
    await s.tick('The Claw');
    await s.tick('The Troupe');
    expect(attacker(s)!.value).toBe('');
    await s.user.click(s.start());
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).not.toHaveProperty('attackerId');
  });

  it('“Use this” takes the map’s suggestion over; without the tap nothing is chosen', async () => {
    const sent = server();
    const s = await openSheet(map({ mapReach: false }));
    await s.tick('The Troupe');
    await s.user.selectOptions(s.field, 'gaol');
    expect([scenario(s).value, attacker(s)!.value]).toEqual(['', '']);
    await s.user.click(s.sheet.getByRole('button', { name: 'Use this' }));
    expect(scenario(s).selectedOptions[0]!.text).toBe('Surprise Attack');
    expect(attacker(s)!.selectedOptions[0]!.text).toBe('The Claw');
    await s.user.click(s.start());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ scenarioName: 'Surprise Attack', attackerId: CLAW });
  });

  it('offers the released scenarios of the campaign, never a draft', async () => {
    const list = [
      { id: '11111111-1111-4111-8111-111111111111', title: 'Fog on the Stir', visibility: 'public' },
      { id: '22222222-2222-4222-8222-222222222222', title: 'A DRAFT', visibility: 'leader' },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ scenarios: list, seq: 1 }), {
            headers: { 'content-type': 'application/json' },
          }),
      ),
    );
    const s = await openSheet(map());
    expect(await s.sheet.findByRole('option', { name: 'Fog on the Stir' })).toBeTruthy();
    expect(s.sheet.queryByRole('option', { name: 'A DRAFT' })).toBeNull();
  });
});
