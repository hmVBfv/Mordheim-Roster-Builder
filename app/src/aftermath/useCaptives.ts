/* The captives of a campaign as this device knows them: from its overview as last seen, asked anew when the campaign has news. */
import { useLiveQuery } from 'dexie-react-hooks';
import type { CaptiveView } from '../battle/api.ts';
import { captivesIn } from '../battle/captives.ts';
import { cachedCampaign, getCampaign } from '../campaign/api.ts';
import { useOnCampaign } from '../live/live.ts';

const NONE: CaptiveView[] = [];

export function useCaptives(cid: string | null | undefined): CaptiveView[] {
  useOnCampaign(cid ?? undefined, () => getCampaign(cid!).catch(() => undefined));
  return useLiveQuery(async () => (cid ? captivesIn(await cachedCampaign(cid)) : NONE), [cid]) ?? NONE;
}
