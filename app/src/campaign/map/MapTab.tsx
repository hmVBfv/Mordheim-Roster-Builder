/* The "Map" tab of a campaign: its place only, empty while MAP_READY is off. */
import type { ReactNode } from 'react';
import type { CampaignView } from '../api.ts';

export interface MapProps {
  id: string;
  view: CampaignView;
  me: string;
  lead: boolean;
}

export const MapTab: (props: MapProps) => ReactNode = () => null;
