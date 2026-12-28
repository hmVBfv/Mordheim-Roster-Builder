/* The tabs of a campaign. "Battles" and "Map" are there once their screens are: each hangs on its own switch, which the
   test sets itself, so it says the same after the switch is turned on for good. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CampaignRole } from './api.ts';
import { campaignTabs } from './tabs.ts';

const ready = vi.hoisted(() => ({ battles: false, map: false }));
vi.mock('./battles/ready.ts', () => ({
  get BATTLES_READY() {
    return ready.battles;
  },
}));
vi.mock('./map/ready.ts', () => ({
  get MAP_READY() {
    return ready.map;
  },
}));

const ROLES: CampaignRole[] = ['leader', 'player', 'viewer'];
const labels = (role: CampaignRole) => campaignTabs('c1', role).map((t) => t.label);

describe('the Battles and Map tabs', () => {
  beforeEach(() => {
    ready.battles = false;
    ready.map = false;
  });

  it.each(ROLES)('are not there while their screens are not ready (%s)', (role) => {
    expect(labels(role)).not.toContain('Battles');
    expect(labels(role)).not.toContain('Map');
    expect(labels(role).slice(0, 3)).toEqual(['Overview', 'Warbands', 'Notes']);
  });

  it.each(ROLES)('stand between Warbands and Notes once ready (%s)', (role) => {
    ready.battles = true;
    ready.map = true;
    expect(labels(role).slice(0, 5)).toEqual(['Overview', 'Warbands', 'Battles', 'Map', 'Notes']);
    expect(campaignTabs('c1', role).slice(2, 4)).toEqual([
      { to: '/campaign/c1/battles', label: 'Battles' },
      { to: '/campaign/c1/map', label: 'Map' },
    ]);
  });

  it('each has its own switch', () => {
    ready.battles = true;
    expect(labels('player').slice(0, 4)).toEqual(['Overview', 'Warbands', 'Battles', 'Notes']);
    ready.battles = false;
    ready.map = true;
    expect(labels('player').slice(0, 4)).toEqual(['Overview', 'Warbands', 'Map', 'Notes']);
  });
});
