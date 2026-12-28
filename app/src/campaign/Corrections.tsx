/* The campaign's map by hand (server/src/map.ts): the sheet in which a player suggests a foothold to the leaders, or a leader sets it at
   once – always with the reason, which everyone in the campaign reads –, and the list of what waits for the leaders. */
import { useId, useState } from 'react';
import { errorText } from '../account/api.ts';
import { newId } from '../db/ids.ts';
import { attempt } from '../ui/attempt.tsx';
import ui from '../ui/ui.module.css';
import { correctMap, decideSuggestion, suggestCorrection, type CampaignView } from './api.ts';

/** The foothold a sheet is about: given where the warband has none, taken where it has one. */
export interface WantedChange {
  district: string;
  districtName: string;
  warbandId: string;
  warband: string;
  foothold: boolean;
}
export const changeText = (c: Pick<WantedChange, 'foothold' | 'warband' | 'districtName'>) =>
  c.foothold ? `${c.warband} has a foothold at ${c.districtName}` : `${c.warband} has no foothold at ${c.districtName}`;

/** What the sheet holds; give it a new `key` for each change. `onDone` closes it. */
export function CorrectionForm({
  view,
  change,
  titleId,
  onDone,
  onCancel,
}: {
  view: CampaignView;
  change: WantedChange;
  titleId: string;
  onDone: (v: CampaignView) => void;
  onCancel: () => void;
}) {
  const lead = view.role === 'leader';
  const field = useId();
  // one id for the whole sheet: sent again after a lost answer it is still one correction
  const [id] = useState(newId);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setBusy(true);
    setError(null);
    const { district, warbandId, foothold } = change;
    try {
      const put = lead ? correctMap : suggestCorrection;
      onDone(await put(view.campaign.id, { id, district, warbandId, foothold, reason: reason.trim() }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className={ui.page}
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <h2 id={titleId}>{lead ? 'Correct the map' : 'Suggest a correction'}</h2>
      <p>The map should say: {changeText(change)}.</p>
      <label className={ui.field} htmlFor={field}>
        <span>Why?</span>
        <textarea
          id={field}
          className={`${ui.textarea} ${ui.writing}`}
          rows={3}
          maxLength={300}
          required
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <p className={ui.muted}>
        👁 Everyone in the campaign reads the reason.{' '}
        {lead ? 'The next battle here counts on top of it.' : 'The leaders decide.'}
      </p>
      {error && (
        <p className={`${ui.message} ${ui.error}`} role="alert">
          {error}
        </p>
      )}
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={ui.button} disabled={busy || !reason.trim()}>
          {lead ? 'Correct the map' : 'Send to the leaders'}
        </button>
      </div>
    </form>
  );
}

/** What waits for the leaders, with their two buttons; what they declined is shown to the one who suggested it. */
export function Suggestions({
  view,
  me,
  onDone,
}: {
  view: CampaignView;
  me: string | null;
  onDone?: (v: CampaignView) => void;
}) {
  const title = useId();
  const [busy, setBusy] = useState<string | null>(null);
  const all = view.map?.suggestions ?? [];
  const open = all.filter((s) => s.status === 'open');
  const declined = all.filter((s) => s.status === 'rejected' && s.authorId === me).slice(-3);
  if (!open.length && !declined.length) return null;
  const lead = view.role === 'leader';
  const name = (warbandId: string) => {
    const e = view.enrolments.find((x) => x.warbandId === warbandId);
    return e ? e.name || e.wbName : 'A warband';
  };
  const decide = (cid: string, accept: boolean) => {
    setBusy(cid);
    attempt(
      decideSuggestion(view.campaign.id, cid, accept)
        .then((v) => onDone?.(v))
        .finally(() => setBusy(null)),
      'The suggestion was not decided.',
    );
  };
  return (
    <section aria-labelledby={title}>
      <h2 id={title}>Suggested corrections</h2>
      <ul className={ui.list}>
        {[...open, ...declined].map((s) => {
          const what = changeText({ ...s, warband: name(s.warbandId) });
          return (
            <li key={s.id}>
              <b>{what}</b>
              <br />“{s.reason}” – {s.author ?? 'unknown'}
              {s.status === 'rejected' && <span className={ui.muted}> · declined by {s.decidedBy}</span>}
              {lead && s.status === 'open' && (
                <div className={ui.row}>
                  <button
                    type="button"
                    className={ui.button}
                    disabled={busy === s.id}
                    aria-label={`Accept: ${what}`}
                    onClick={() => decide(s.id, true)}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    className={ui.buttonQuiet}
                    disabled={busy === s.id}
                    aria-label={`Decline: ${what}`}
                    onClick={() => decide(s.id, false)}
                  >
                    Decline
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
