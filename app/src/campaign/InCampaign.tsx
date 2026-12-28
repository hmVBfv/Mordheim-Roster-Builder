/* On the roster of a warband entered in a campaign (phase 4a1): where it is
   entered, and leaving – the warband is then free again; what the campaign
   marked of it stays in the campaign's history. Its own house rules where
   they differ from the campaign's (4a4), to take them over; its own stage
   where it lags behind the campaign's history (4a5); a change since it was
   marked after the round's battle. */
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { errorText } from '../account/api.ts';
import { db, type StoredWarband } from '../db/db.ts';
import { requestSync } from '../sync/runner.ts';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import { useSheet } from '../ui/useSheet.ts';
import { campaignKey, getCampaign, roundName, withdrawEnrolment, type CampaignView } from './api.ts';
import { MarkNote } from './MarkNote.tsx';
import { useCampaignName } from './name.ts';
import { differingRules } from '../roster/house.ts';
import headCss from '../roster/Head.module.css';
import type { Entered } from './entered.ts';
import { useCampaignRules } from './rules.ts';
import { stageBehind } from './stage.ts';
import type { WarbandState } from '@mordheim/core';
import { attempt } from '../ui/attempt.tsx';

/** The warband fought battles before the app, and its save still stands before them (4a5): one tap takes the campaign's stage. */
export function CampaignStage({
  rec,
  state,
  onTake,
}: {
  rec: StoredWarband;
  state: WarbandState;
  onTake: (round: number) => void;
}) {
  const camp = useCampaignRules(rec.campaignId);
  const behind = camp ? stageBehind(state, rec.id, camp.history) : null;
  return (
    <>
      <MarkNote rec={rec} state={state} />
      {behind != null && (
        <div className={`${ui.card} ${ui.page}`} role="status">
          <p>
            {camp!.name} stands after battle {behind}, which {rec.name} fought before the app; its own stage is{' '}
            {roundName(Number(state.campaign?.round) || 0)}. Taking the campaign’s stage switches the campaign layer on:
            from now on equipment changes at the Trading Post.
          </p>
          <div className={ui.row}>
            <button type="button" className={ui.button} onClick={() => onTake(behind)}>
              Take the campaign’s stage
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** In the head of the roster: the campaign the warband is entered in – the copy looks like its original otherwise. Right after it
   entered (entered.ts) a notice says so, once. */
export function CampaignName({ id, onNotice }: { id: string; onNotice: (t: string) => void }) {
  const name = useCampaignName(id);
  const location = useLocation();
  const navigate = useNavigate();
  const fresh = (location.state as Partial<Entered> | null)?.entered;
  useEffect(() => {
    if (!fresh) return;
    onNotice(`Entered in ${fresh}. This is the campaign’s copy.`);
    void navigate('.', { replace: true, state: null });
  }, [fresh, navigate, onNotice]);
  if (!name) return null;
  // a line of its own inside the subtitle: a row more in the head would lift the toolbar off the tiles on a desktop
  return (
    <span className={headCss.campaignLine}>
      In{' '}
      <Link to={`/campaign/${id}`} className={headCss.houseLink}>
        {name}
      </Link>
    </span>
  );
}

export function InCampaign({ rec, onNotice }: { rec: StoredWarband; onNotice: (t: string) => void }) {
  const id = rec.campaignId!;
  const name = useCampaignName(id);
  const camp = useCampaignRules(id);
  const differs = camp ? differingRules(camp.rules, rec.state.house) : [];
  const { ref, open, close } = useSheet();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const leave = async () => {
    setBusy(true);
    setError(null);
    try {
      const view = (await db.meta.get(campaignKey(id)))?.value as CampaignView | undefined;
      const e = (view?.enrolments.find((x) => x.warbandId === rec.id) ? view : await getCampaign(id)).enrolments.find(
        (x) => x.warbandId === rec.id,
      );
      if (e) await withdrawEnrolment(id, e.id);
      // the sheet closes first: free again, the roster shows no sheet of this kind
      close(() => {
        attempt(
          db.warbands.update(rec.id, { campaignId: null }).then(() => {
            requestSync();
            onNotice('The warband has left the campaign.');
          }),
          'The warband has left the campaign, but this device still shows it there.',
        );
      });
    } catch (x) {
      setError(errorText(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Link to={`/campaign/${id}`} className={ui.buttonQuiet}>
        In {name ?? 'a campaign'}
      </Link>
      {differs.length > 0 && (
        <Link to={`/warbands/${rec.id}/house`} className={ui.buttonQuiet}>
          ⚠ House rules differ from the campaign’s
        </Link>
      )}
      <button
        type="button"
        className={ui.buttonQuiet}
        onClick={() => {
          setError(null);
          open();
        }}
      >
        Leave the campaign…
      </button>
      <SheetDialog dialogRef={ref} labelledBy="leave-title">
        <div className={ui.page}>
          <h2 id="leave-title">Leave {name ?? 'the campaign'}?</h2>
          <p className={ui.muted}>
            {rec.name} takes no further part. It stays yours, free again; what the campaign marked of it stays in its
            history. To take part again it is entered anew.
          </p>
          {error && (
            <p className={`${ui.message} ${ui.error}`} role="alert">
              {error}
            </p>
          )}
          <div className={ui.actions}>
            <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
              Stay
            </button>
            <button type="button" className={ui.button} disabled={busy} onClick={() => void leave()}>
              Leave the campaign
            </button>
          </div>
        </div>
      </SheetDialog>
    </>
  );
}
