/* The sections of a campaign, in one place: the tabs on top of the campaign
   on a phone, and the campaign's entries in the side navigation from tablet
   width on (docs/ui.md §2). Who sees which follows the rules of the screens
   themselves: Questions not for viewers, Background and Manage for leaders
   (with or without the authenticator, ADR 0030). */
import type { CampaignRole } from './api.ts';
import { BATTLES_READY } from './battles/ready.ts';
import { MAP_READY } from './map/ready.ts';

export interface CampaignTab {
  to: string;
  label: string;
  end?: boolean;
}

export function campaignTabs(id: string, role: CampaignRole): CampaignTab[] {
  const at = (t: string) => `/campaign/${id}${t}`;
  const lead = role === 'leader';
  return [
    { to: at(''), label: 'Overview', end: true },
    { to: at('/warbands'), label: 'Warbands' },
    ...(BATTLES_READY ? [{ to: at('/battles'), label: 'Battles' }] : []),
    ...(MAP_READY ? [{ to: at('/map'), label: 'Map' }] : []),
    { to: at('/notes'), label: 'Notes' },
    { to: at('/timeline'), label: 'Timeline' },
    { to: at('/chronicle'), label: 'Chronicle' },
    { to: at('/statistics'), label: 'Statistics' },
    { to: at('/world'), label: 'World' },
    ...(role !== 'viewer' ? [{ to: at('/questions'), label: 'Questions' }] : []),
    ...(lead ? [{ to: at('/background'), label: 'Background ⚑' }] : []),
    ...(lead ? [{ to: at('/manage'), label: 'Manage' }] : []),
  ];
}
