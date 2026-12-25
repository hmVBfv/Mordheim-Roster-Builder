/* The way to the roster of a warband that has just entered a campaign: it
   carries the campaign's name, so the roster can say it once
   (InCampaign.tsx `CampaignName`). Apart and small: the form of a new
   warband loads it too. */
export interface Entered {
  entered: string;
}

export const entered = (v: { campaign: { name: string } }): Entered => ({ entered: v.campaign.name });
