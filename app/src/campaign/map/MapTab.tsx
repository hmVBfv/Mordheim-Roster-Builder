/* The "Map" tab of a campaign. Its content is loaded when the tab is opened (MapBoard.tsx). */
import { lazy, Suspense } from 'react';
import { LoadingLate } from '../../ui/Loading.tsx';
import type { CampaignView } from '../api.ts';

const MapBoard = lazy(() => import('./MapBoard.tsx').then((m) => ({ default: m.MapBoard })));

export interface MapProps {
  id: string;
  view: CampaignView;
  me: string;
  lead: boolean;
  /** Takes the server's answer to a change made on the tab, so the rest of the campaign shows it too, also without a live connection. */
  onView?: (v: CampaignView) => void;
}

export function MapTab(props: MapProps) {
  return (
    <Suspense fallback={<LoadingLate />}>
      <MapBoard {...props} />
    </Suspense>
  );
}
