/* The "Map" tab of a campaign, on the invented test campaign (testView.ts): who holds what, the reach, the district's sheet, the
   corrections, and the small map of the overview. How it looks is Playwright's to show (e2e/campaigns-map.spec.ts). */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useSearchParams } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { data } from '../../test/data.ts';
import { polyfillDialog } from '../../test/dialog.ts';
import type { CampaignView } from '../api.ts';
import { tapRadius } from './city.ts';
import { CityMap } from './CityMap.tsx';
import { MapTab } from './MapTab.tsx';
import { MapTeaser } from './MapTeaser.tsx';
import { mapModel, openDistricts } from './model.ts';
import { CLAW, RAVENS, testView, TROUPE } from './testView.ts';

const ME = 'u-kai';
const Address = () => <output aria-label="address">{useSearchParams()[0].toString()}</output>;
function tab(view: CampaignView, query = '') {
  render(
    <MemoryRouter initialEntries={[`/campaign/c-map/map${query}`]}>
      <MapTab id="c-map" view={view} me={ME} lead={view.role === 'leader'} />
      <Address />
    </MemoryRouter>,
  );
}
const place = (name: string) =>
  screen.findByRole('button', { name: new RegExp(`^${name}, The (West|East|River|Gates), `) });
const sheet = (name: string) => screen.findByRole('region', { name });
const part = (box: HTMLElement, title: string | RegExp) =>
  within(box).getByRole('heading', { name: title }).parentElement!.textContent;

beforeAll(async () => {
  polyfillDialog();
  await import('./MapBoard.tsx');
}, 30_000);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the map', () => {
  it('has a button for every district, which says who holds it', async () => {
    tab(testView({ me: ME }));
    const map = await screen.findByRole('group', { name: 'Map of Mordheim with 30 districts' });
    const names = within(map)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'));
    expect(names).toHaveLength(30);
    expect(names).toContain('Market Square, The East, controlled by The Festering Troupe');
    expect(names).toContain('The Cemetery, The West, footholds of The Festering Troupe and The Iron Ravens');
    expect(names).toContain('Poor Quarter, The East, controlled by Clan Rikkit’s Claw');
    expect(names).toContain('West Gate, The Gates, held by nobody');
    // the roads are drawn as they stand in the data
    expect(map.querySelectorAll('line')).toHaveLength(data.DISTRICT_LINKS.length);
  });

  it('draws control as a ring with one crest, footholds side by side, and what was set by hand with a dashed edge', async () => {
    tab(testView({ me: ME }));
    const crests = (g: HTMLElement) => [...g.querySelectorAll('image')].map((i) => i.getAttribute('href'));
    const market = await place('Market Square');
    expect(market.querySelector('[data-control]')!.getAttribute('data-control')).toBe(TROUPE);
    expect(crests(market)).toEqual(['/crests/carnival-of-chaos.png']);
    expect(market.querySelector('rect')).toBeNull();
    const cemetery = await place('The Cemetery');
    expect(cemetery.querySelector('[data-control]')).toBeNull();
    expect(crests(cemetery)).toEqual(['/crests/carnival-of-chaos.png', '/crests/reikland.png']);
    expect((await place('Poor Quarter')).querySelector('rect')).not.toBeNull();
  });

  it('opens with the last battlefield; the chosen district stands in the address, and the keyboard chooses too', async () => {
    const user = userEvent.setup();
    tab(testView({ me: ME }));
    expect((await place('Market Square')).getAttribute('aria-pressed')).toBe('true');
    await user.click(await place('The Cemetery'));
    expect(await sheet('The Cemetery')).toBeTruthy();
    expect(screen.getByLabelText('address').textContent).toBe('district=cemetery');
    (await place('The Gaol')).focus();
    await user.keyboard('{Enter}');
    expect(await sheet('The Gaol')).toBeTruthy();
  });

  it('opens with the district of the address, and with none for a word it does not know', async () => {
    tab(testView({ me: ME }), '?district=thepit');
    expect(await sheet('The Pit')).toBeTruthy();
    cleanup();
    tab(testView({ me: ME }), '?district=nowhere');
    expect((await sheet('District')).textContent).toContain('Choose a district');
  });

  it('gives a finger as much room as the neighbours leave', () => {
    const r = data.DISTRICTS.map((d) => tapRadius(d, data.DISTRICTS));
    expect(Math.max(...r)).toBe(28);
    expect(Math.min(...r)).toBeGreaterThan(20);
  });
});

describe('the reach', () => {
  it('of a warband: its ten districts are marked, the others are out of reach, on the map and in the list', async () => {
    const user = userEvent.setup();
    tab(testView({ me: ME }));
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Show the reach of' }), CLAW);
    expect(screen.getByText('10 of 30 districts within reach of Clan Rikkit’s Claw.')).toBeTruthy();
    const map = screen.getByRole('group', { name: /^Map of Mordheim/ });
    expect(within(map).getAllByRole('button', { name: /, within reach$/ })).toHaveLength(10);
    expect(within(map).getAllByRole('button', { name: /, out of reach$/ })).toHaveLength(20);
    expect(
      screen.getByRole('button', {
        name: 'Market Square, The East, controlled by The Festering Troupe, within reach',
      }),
    ).toBeTruthy();
    const list = screen.getByText('All districts as a list').parentElement!;
    expect(within(list).getAllByText(/ · within reach$/)).toHaveLength(10);
  });

  it('opens with the two named in the address, and passes over what it does not know', async () => {
    const value = (name: string) => (screen.getByRole('combobox', { name }) as HTMLSelectElement).value;
    tab(testView({ me: ME }), `?district=marketsquare&pair=${RAVENS},${TROUPE}`);
    await screen.findByRole('combobox', { name: 'One warband' });
    expect([value('One warband'), value('The other warband')]).toEqual([RAVENS, TROUPE]);
    expect(screen.getByText(/districts within reach of The Iron Ravens or The Festering Troupe/)).toBeTruthy();
    cleanup();
    tab(testView({ me: ME }), `?pair=nobody,${TROUPE}`);
    await screen.findByRole('combobox', { name: 'One warband' });
    expect([value('One warband'), value('The other warband')]).toEqual(['', TROUPE]);
    cleanup();
    tab(testView({ me: ME }), `?pair=${RAVENS},${RAVENS}`);
    await screen.findByRole('combobox', { name: 'One warband' });
    expect([value('One warband'), value('The other warband')]).toEqual([RAVENS, '']);
  });

  it('of two: where at least one of them comes; the sheet says whether the place is open and which scenario fits', async () => {
    const user = userEvent.setup();
    tab(testView({ me: ME }));
    await user.selectOptions(await screen.findByRole('combobox', { name: 'One warband' }), RAVENS);
    // half a pair says nothing yet
    expect(screen.queryByText(/districts within reach of/)).toBeNull();
    await user.selectOptions(screen.getByRole('combobox', { name: 'The other warband' }), TROUPE);
    expect(
      screen.getByText('14 of 30 districts within reach of The Iron Ravens or The Festering Troupe.'),
    ).toBeTruthy();
    const title = 'The Iron Ravens against The Festering Troupe here';
    const market = part(await sheet('Market Square'), title);
    expect(market).toContain('Open: within reach of The Iron Ravens and The Festering Troupe.');
    expect(market).toContain(
      'Surprise Attack (scenario 9). Attacker: The Iron Ravens. Defender: The Festering Troupe.',
    );
    expect(market).toContain('Gate fee of 5 gc: The Iron Ravens and The Festering Troupe');
    await user.click(await place('The Cemetery'));
    expect(part(await sheet('The Cemetery'), title)).toContain('Defend the Find (scenario 1)');
    await user.click(await place('Little Moot'));
    const moot = part(await sheet('Little Moot'), title);
    expect(moot).toContain('Not yet');
    expect(moot).not.toContain('Gate fee');
  });

  it('is not shown where the campaign plays without the rule: every district is open', async () => {
    const user = userEvent.setup();
    tab(testView({ me: ME, mapReach: false }));
    await user.selectOptions(await screen.findByRole('combobox', { name: 'One warband' }), RAVENS);
    await user.selectOptions(screen.getByRole('combobox', { name: 'The other warband' }), CLAW);
    expect(screen.queryByRole('combobox', { name: 'Show the reach of' })).toBeNull();
    expect(screen.queryByRole('button', { name: /reach$/ })).toBeNull();
    expect((await sheet('Market Square')).textContent).toContain('Open: the reach rule is off.');
    const v = testView({ mapReach: false });
    expect(openDistricts(data, mapModel(v, ME), { one: RAVENS, pair: null })).toBeNull();
  });

  it('can lock what is out of reach, for a screen that chooses a battlefield', async () => {
    const user = userEvent.setup();
    const chosen = vi.fn();
    const m = mapModel(testView(), ME);
    render(
      <CityMap
        view={testView()}
        me={ME}
        selected=""
        onSelect={chosen}
        open={openDistricts(data, m, { one: CLAW, pair: null })}
        locked
      />,
    );
    const moot = await place('Little Moot');
    expect(moot.getAttribute('aria-disabled')).toBe('true');
    await user.click(moot);
    moot.focus();
    await user.keyboard('{Enter}');
    expect(chosen).not.toHaveBeenCalled();
    await user.click(await place('The Pit'));
    expect(chosen).toHaveBeenCalledWith('thepit');
  });
});

describe('the sheet of a district', () => {
  it('says who holds it and since when, what it gives and to whom, who has been there and what was fought there', async () => {
    const user = userEvent.setup();
    tab(testView({ me: ME }));
    const market = await sheet('Market Square');
    expect(market.textContent).toContain('The EastHard foughtAbundance of wyrdstone');
    expect(part(market, 'Held by')).toContain('The Festering Troupe · control · since battle 2');
    const gives = part(market, 'What it gives');
    expect(gives).toContain('controlAdd +2 on the rare items rollIn effect for The Festering Troupe');
    expect(gives).toContain('battle wonAbundance of Wyrdstone');
    expect(gives!.match(/In effect/g)).toHaveLength(1);
    expect(part(market, 'Explored by')).toContain('The Von Drak Retinue');
    const links = within(market).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual([
      'Battle 3 · The Comet’s Shardwon by The Festering Troupe',
      'Battle 2 · Rats in the marketwon by The Festering Troupe',
      'Battle 1 · Skirmish at the Market Squarewon by The Iron Ravens',
    ]);
    expect(links[0]!.getAttribute('href')).toBe('/campaign/c-map/battles/b5');
    // a road leads to the neighbour, and the focus goes along
    await user.click(within(market).getByRole('button', { name: 'City Hall' }));
    const hall = await sheet('City Hall');
    expect(document.activeElement).toBe(within(hall).getByRole('heading', { name: 'City Hall' }));
    expect(part(hall, 'Held by')).toContain('Nobody holds it.');
    await user.click(await place('Poor Quarter'));
    expect(part(await sheet('Poor Quarter'), 'Held by')).toContain(
      'Clan Rikkit’s Claw · controlSet by hand, no battle behind it: carried over',
    );
  });

  it('strikes the benefits through where the campaign has switched them off, and the lines on top say so', async () => {
    tab(testView({ me: ME, districtBenefits: false }));
    const market = await sheet('Market Square');
    expect(part(market, 'What it gives · switched off for this campaign')).not.toContain('In effect');
    expect(market.querySelector('s')!.textContent).toContain('+2 on the rare items roll');
    const rules = within(screen.getByRole('list', { name: 'The rules of the map' })).getAllByRole('listitem');
    expect(rules.map((r) => r.textContent)).toEqual([
      'Reach ruleAs writtenBattles only at a gate, in a district a warband has fought in, or next to one.',
      'District benefitsSwitched offDistricts are held for the story only.',
    ]);
    expect(screen.queryByRole('link', { name: 'House rules' })).toBeNull();
  });
});

describe('corrections', () => {
  function server(answer: CampaignView) {
    const sent: { method: string; path: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        sent.push({
          method: init?.method ?? 'GET',
          path: new URL(String(input), 'http://localhost/').pathname,
          body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
        });
        return new Response(JSON.stringify(answer), { headers: { 'content-type': 'application/json' } });
      }),
    );
    return sent;
  }

  it('a leader without a warband corrects one of somebody else, and the map shows the answer at once', async () => {
    const after = testView({ role: 'leader' });
    after.campaign.updatedAt = '2026-12-27T19:00:00.000Z';
    delete after.map!.holders.poorquarter;
    const sent = server(after);
    const user = userEvent.setup();
    tab(testView({ role: 'leader' }), '?district=poorquarter');
    const poor = await sheet('Poor Quarter');
    await user.click(within(poor).getByRole('button', { name: 'Correct the holders…' }));
    expect(within(poor).getByRole('button', { name: 'Give a foothold: The Iron Ravens' })).toBeTruthy();
    await user.click(within(poor).getByRole('button', { name: 'Take the foothold: Clan Rikkit’s Claw' }));
    const form = await screen.findByRole('dialog', { name: 'Correct the map' });
    expect(form.textContent).toContain('Clan Rikkit’s Claw has no foothold at Poor Quarter.');
    await user.type(within(form).getByRole('textbox', { name: 'Why?' }), 'Nobody fought there.');
    await user.click(within(form).getByRole('button', { name: 'Correct the map' }));
    expect(await screen.findByText('The map is corrected.')).toBeTruthy();
    expect(sent.at(-1)).toMatchObject({
      method: 'PUT',
      body: { district: 'poorquarter', warbandId: CLAW, foothold: false, reason: 'Nobody fought there.' },
    });
    expect(sent.at(-1)!.path).toContain('/campaigns/c-map/map/corrections/');
    expect(await screen.findByRole('button', { name: 'Poor Quarter, The East, held by nobody' })).toBeTruthy();
  });

  it('a player suggests, a viewer only reads', async () => {
    const user = userEvent.setup();
    tab(testView({ me: ME }));
    await user.click(await screen.findByRole('button', { name: 'Suggest a correction…' }));
    await user.click(screen.getByRole('button', { name: 'Give a foothold: The Von Drak Retinue' }));
    expect(await screen.findByRole('dialog', { name: 'Suggest a correction' })).toBeTruthy();
    cleanup();
    tab(testView({ role: 'viewer' }));
    await sheet('Market Square');
    expect(screen.queryByRole('button', { name: /correct/i })).toBeNull();
  });

  it('what players suggest waits for the leaders on the map', async () => {
    const view = testView({ role: 'leader' });
    view.map!.suggestions = [
      {
        id: 's1',
        district: 'gaol',
        districtName: 'The Gaol',
        warbandId: CLAW,
        foothold: true,
        reason: 'We were there.',
        round: 3,
        at: '2026-12-27T18:30:00.000Z',
        authorId: 'u-bernd',
        author: 'Bernd',
        status: 'open',
        decidedBy: null,
      },
    ];
    const after = testView({ role: 'leader' });
    after.campaign.updatedAt = '2026-12-27T19:00:00.000Z';
    after.map!.holders.gaol = [{ warbandId: CLAW, by: 'hand' }];
    server(after);
    const user = userEvent.setup();
    tab(view);
    await user.click(
      await screen.findByRole('button', { name: 'Accept: Clan Rikkit’s Claw has a foothold at The Gaol' }),
    );
    expect(
      await screen.findByRole('button', { name: 'The Gaol, The West, controlled by Clan Rikkit’s Claw' }),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Suggested corrections' })).toBeNull();
  });
});

describe('the small map of the overview', () => {
  const teaser = (view: CampaignView) =>
    render(
      <MemoryRouter>
        <MapTeaser id="c-map" view={view} me={ME} lead={false} />
      </MemoryRouter>,
    );

  it('leads to the tab, has no names on it, and says in words who holds what', async () => {
    teaser(testView({ me: ME }));
    const link = screen.getByRole('link', { name: 'Open the map' });
    expect(link.getAttribute('href')).toBe('/campaign/c-map/map');
    await vi.waitFor(() => expect(link.querySelectorAll('image')).toHaveLength(4));
    expect(link.querySelector('text')).toBeNull();
    expect(
      within(screen.getByRole('list', { name: 'Districts held' }))
        .getAllByRole('listitem')
        .map((x) => x.textContent),
    ).toEqual([
      'Market SquareThe Festering Troupecontrol',
      'Poor QuarterClan Rikkit’s Clawcontrol',
      'The CemeteryThe Iron Ravens, The Festering Troupe2 footholds',
    ]);
  });

  it('also draws a campaign kept from before it had its map', async () => {
    teaser({ ...testView(), map: undefined });
    await vi.waitFor(() => expect(document.querySelectorAll('image')).toHaveLength(4));
  });

  it('shows the way to the map where nobody holds a district yet', () => {
    const empty = testView();
    for (const e of empty.enrolments) e.districts = [];
    teaser(empty);
    expect(screen.getByText('No warband holds a district yet.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the map' })).toBeTruthy();
  });
});
