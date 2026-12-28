/* A leader's "New battle here…" on a district's sheet (DistrictSheet.tsx): the sheet "New battle" with that district chosen. It stands
   in a row of buttons, before "Correct the holders…". */
import { NewBattleSheet } from '../NewBattle.tsx';
import type { CampaignView } from '../api.ts';

export interface NewBattleHereProps {
  /** The campaign. */
  id: string;
  view: CampaignView;
  /** The district the sheet is about. */
  district: string;
}

export function NewBattleHere({ id, view, district }: NewBattleHereProps) {
  return <NewBattleSheet id={id} view={view} district={district} label="New battle here…" />;
}
