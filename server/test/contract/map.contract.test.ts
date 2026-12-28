/* Contract: the campaign's map (server/src/map.ts, routes-map.ts) – the two switches of the house rules, the footholds a warband brings
   along in its file, a battle's holders and what it has explored, corrections and suggestions by hand. The fake works it out with the same
   core rules (app/src/sync/fakeMap.ts). The signed-in user leads the campaign. */
import { describe, expect, it } from 'vitest';
import { startAccounts } from '../accounts-helpers.ts';
import { gameData, totalsOf } from '../../src/rules.ts';
import { compare, fakeSide, serverSide, type Step } from './driver.ts';

const W1 = '11111111-1111-4111-8111-111111111111';
const B1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = (n: number) => `${n}`.padStart(8, '0') + '-cccc-4ccc-8ccc-cccccccccccc';
const SAVE = {
  wb: 'merc',
  name: 'The Probes',
  models: [],
  format: 2,
  campaign: { on: true, districts: { gaol: 'foothold', artisanquarter: 'control' } },
};
const rules = (name: string, sent: Record<string, unknown>): Step => ({
  name,
  method: 'PUT',
  url: '/campaigns/{c}/house-rules',
  body: { rules: sent },
});
const correction = (name: string, n: number, district: string, foothold: boolean, reason = 'agreed at the table') => ({
  name,
  method: 'PUT' as const,
  url: `/campaigns/{c}/map/corrections/${C(n)}`,
  body: { district, warbandId: W1, foothold, reason },
});
const suggestion = (name: string, n: number, district: string, foothold: boolean) => ({
  ...correction(name, n, district, foothold),
  url: `/campaigns/{c}/map/suggestions/${C(n)}`,
});

const MAP_STEPS: Step[] = [
  {
    name: 'start without the reach rule',
    url: '/campaigns',
    body: { name: 'The Open City', mapReach: false },
    capture: { o: 'campaign.id' },
  },
  { name: 'start a campaign', url: '/campaigns', body: { name: 'The Map' }, capture: { c: 'campaign.id' } },
  {
    name: 'enter a warband with footholds in its file',
    url: '/campaigns/{c}/enrolments',
    body: { warbandId: W1, data: SAVE },
    capture: { e: 'enrolmentId' },
  },
  rules('switch the reach rule off', { mapReach: false }),
  rules('switch the district benefits off', { districtBenefits: false }),
  rules('other rules leave both switches as they are', { freeDagger: true }),
  rules('nothing changes', { freeDagger: true }),
  rules('both on again', { freeDagger: true, mapReach: true, districtBenefits: true }),
  rules('a switch that is no switch', { mapReach: 'yes' }),
  {
    name: 'set up a battle',
    url: '/campaigns/{c}/battles',
    body: { id: B1, title: 'The square', district: 'marketsquare', warbandIds: [W1], outsideReach: true },
  },
  { name: 'it was won', method: 'PATCH', url: `/campaigns/{c}/battles/${B1}`, body: { outcomes: { [W1]: 'victory' } } },
  { name: 'close it', url: `/campaigns/{c}/battles/${B1}/close`, body: {} },
  { name: 'the map after the battle', url: '/campaigns/{c}' },
  correction('take a foothold', 1, 'gaol', false),
  correction('the same again', 1, 'gaol', false),
  correction('the id of another correction', 1, 'gaol', true),
  correction('a foothold it has already', 2, 'marketsquare', true),
  correction('no such district', 3, 'nowhere', true),
  correction('no reason', 4, 'gaol', true, '   '),
  suggestion('suggest a foothold', 5, 'gaol', true),
  suggestion('word it anew', 5, 'eastgate', true),
  { name: 'reject it', method: 'POST', url: `/campaigns/{c}/map/suggestions/${C(5)}/reject`, body: {} },
  { name: 'reject it again', method: 'POST', url: `/campaigns/{c}/map/suggestions/${C(5)}/reject`, body: {} },
  suggestion('suggest another', 6, 'eastgate', true),
  { name: 'accept it', method: 'POST', url: `/campaigns/{c}/map/suggestions/${C(6)}/accept`, body: {} },
  { name: 'decide one there is not', method: 'POST', url: `/campaigns/{c}/map/suggestions/${C(9)}/accept`, body: {} },
  { name: 'withdraw the warband', method: 'DELETE', url: '/campaigns/{c}/enrolments/{e}' },
];

describe('contract: the map', () => {
  it('the fake answers as the server does', async () => {
    const s = await startAccounts();
    const kai = await s.user('kai');
    s.db.prepare('UPDATE users SET display_name = ? WHERE username = ?').run('Kai', 'kai');
    const server = serverSide(
      (r) => s.call(r),
      kai.session(),
      { me: kai.id },
      () => s.clock.advance(1000),
    );
    const district = (id: string) => gameData().DISTRICTS.find((d) => d.id === id);
    const fake = fakeSide(
      {
        me: { id: 'u1', username: 'kai', displayName: 'Kai' },
        totals: (save) => {
          const t = totalsOf(save);
          return {
            rating: t?.rating ?? 0,
            spent: t?.spent ?? 0,
            models: t?.models ?? 0,
            heroes: t?.heroes ?? 0,
            gold: t?.gold ?? 0,
            fallen: t?.fallen ?? 0,
          };
        },
        wbName: (wb) => (gameData().WARBANDS as Record<string, { name?: string }>)[wb]?.name ?? wb,
        districtName: (id) => district(id)?.name ?? id,
        districtOk: (id) => !!district(id),
        mapData: gameData(),
      },
      { me: 'u1' },
    );
    const { found, unused } = await compare(MAP_STEPS, server, fake);
    expect(found).toEqual([]);
    expect(unused).toEqual([]);
  });
});
