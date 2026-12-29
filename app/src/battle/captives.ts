/* Captives as one's own warband meets them (Serious Injuries, 61): those it holds, and its own men in the hands of others. Who is held and
   what was agreed comes from the campaign on the server; whether this side has it in its book is read from the warband's own save. */
import { captiveBooked, captiveSince, type WarbandState } from '@mordheim/core';
import type { CampaignView } from '../campaign/api.ts';
import type { CaptiveDeal, CaptiveView } from './api.ts';

/** `ours`: one of our own men. What is to do next:
    - decide: we hold him, and nothing is asked
    - asked: we asked, his player has not answered
    - wait: ours, and his captors have not said what they want
    - answer: ours, and his captors ask something
    - book: it is settled, but not in this warband's book yet
    - done */
export interface CaptiveLine {
  key: string;
  c: CaptiveView;
  ours: boolean;
  step: 'decide' | 'asked' | 'wait' | 'answer' | 'book' | 'done';
}
export type Settled = CaptiveView & { deal: CaptiveDeal };

/** A way that ends with him lost to his warband. */
export const isLoss = (d: CaptiveDeal) => d.kind !== 'ransom' && d.kind !== 'exchange';

export const captivesIn = (view: Pick<CampaignView, 'battles'> | null | undefined): CaptiveView[] =>
  (view?.battles ?? []).flatMap((b) => b.captives ?? []);

export function captiveLines(list: readonly CaptiveView[], wid: string, s: WarbandState): CaptiveLine[] {
  return list.flatMap((c): CaptiveLine[] => {
    const { deal } = c;
    const key = `${c.battleId}:${c.warbandId}:${c.uid}`;
    if (c.warbandId === wid) {
      const captive = captiveSince(s, c.uid) === c.battleId;
      const settled = deal?.status === 'accepted';
      // of an exchange, the man given for him is written down with him
      const open = settled && (captive || (deal.kind === 'exchange' && !captiveBooked(s, deal.id)));
      if (!settled && !captive) return [];
      return [
        { key, c, ours: true, step: open ? 'book' : settled ? 'done' : deal?.status === 'open' ? 'answer' : 'wait' },
      ];
    }
    if (c.captorId !== wid) return [];
    // both ends of an exchange stand with our own man
    if (deal?.status === 'accepted' && deal.kind === 'exchange') return [];
    const step =
      deal?.status === 'accepted'
        ? captiveBooked(s, deal.id)
          ? 'done'
          : 'book'
        : deal?.status === 'open'
          ? 'asked'
          : 'decide';
    return [{ key, c, ours: false, step }];
  });
}

/** What of these lines waits for this warband, in a few words each: for the aftermath's "Still open". */
export function captiveMatters(lines: readonly CaptiveLine[]): { key: string; text: string }[] {
  return lines.flatMap(({ key, c, ours, step }) => {
    const { deal, name } = c;
    let text = '';
    if (step === 'decide') text = `Captive: ${name} – decide his fate`;
    else if (step === 'answer') text = `Captive: ${name} – answer what is asked for him`;
    else if (step === 'book' && !ours && deal?.kind === 'ransom')
      text = `Ransom of ${deal.gold} gc for ${name} to book`;
    else if (step === 'book') text = `Captive: ${name} – book what was agreed`;
    return text ? [{ key, text }] : [];
  });
}
