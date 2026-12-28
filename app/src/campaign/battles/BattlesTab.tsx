/* The "Battles" tab of a campaign: its place only, empty while BATTLES_READY is off. */
import type { ReactNode } from 'react';
import type { CampaignView } from '../api.ts';

export interface BattlesProps {
  id: string;
  view: CampaignView;
  me: string;
  lead: boolean;
}

export const BattlesTab: (props: BattlesProps) => ReactNode = () => null;
