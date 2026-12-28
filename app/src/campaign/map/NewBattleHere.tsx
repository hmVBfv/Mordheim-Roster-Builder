/* The place of a leader's "New battle here…" on a district's sheet (DistrictSheet.tsx): empty until the sheet "New battle" takes a
   district (package K6). It stands in a row of buttons, before "Correct the holders…". */
import type { ReactNode } from 'react';
import type { CampaignView } from '../api.ts';

export interface NewBattleHereProps {
  /** The campaign. */
  id: string;
  view: CampaignView;
  /** The district the sheet is about. */
  district: string;
}

export const NewBattleHere: (props: NewBattleHereProps) => ReactNode = () => null;
