/* Removing a warband, from its roster or from the list. One the campaign
   server has goes at once, with Undo. One that is only on this device is gone
   for good after that, so it is asked about by its name first (docs/ui.md
   §1.6). */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { db, type StoredWarband } from '../db/db.ts';
import { removeWarband } from '../sync/local.ts';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import { useSheet } from '../ui/useSheet.ts';

/** What the button says, and what the gesture in the list says for it. */
export const removeLabel = (rec: StoredWarband) => (rec.ownerId ? 'Remove the warband' : 'Remove from this device');

/** `remove` takes it at once, `ask` asks first; `asks` says which of the two is due. The page renders `sheet` once. */
export function useRemoveWarband(onNotice: (t: string) => void) {
  const navigate = useNavigate();
  const { ref, open, close } = useSheet('remove warband');
  const [asked, setAsked] = useState<StoredWarband | null>(null);
  const remove = (rec: StoredWarband) => {
    db.warbands
      .get(rec.id)
      .then((stored) => {
        // the sync may have taken it to the server since it was looked at (while the question was open): then it must hear of it
        const now = { ...rec, serverRev: stored?.serverRev ?? rec.serverRev };
        return removeWarband(now).then(() => navigate('/warbands', { replace: true, state: { removed: now } }));
      })
      .catch(() => onNotice('The warband could not be removed.'));
  };
  const asks = (rec: StoredWarband) => rec.serverRev === undefined;
  const ask = (rec: StoredWarband) => {
    setAsked(rec);
    open();
  };
  const sheet = (
    <SheetDialog dialogRef={ref} labelledBy="remove-title">
      <div className={ui.page}>
        <h2 id="remove-title">Remove {asked?.name}?</h2>
        <p className={ui.muted}>
          It is only on this device, so nothing can bring it back later. To keep a copy, save it as a file under Export
          first.
        </p>
        <div className={ui.actions}>
          <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
            Cancel
          </button>
          {/* the sheet closes first: what it belongs to is gone afterwards */}
          <button type="button" className={ui.button} onClick={() => close(() => asked && remove(asked))}>
            Remove the warband
          </button>
        </div>
      </div>
    </SheetDialog>
  );
  return { remove, asks, ask, sheet };
}

export function RemoveWarband({ rec, onNotice }: { rec: StoredWarband; onNotice: (t: string) => void }) {
  const { remove, asks, ask, sheet } = useRemoveWarband(onNotice);
  const asked = asks(rec);
  return (
    <>
      <button type="button" className={ui.buttonQuiet} onClick={() => (asked ? ask(rec) : remove(rec))}>
        {removeLabel(rec)}
        {asked ? '…' : ''}
      </button>
      {/* always there: the sync may bring the warband to the server while the question is open */}
      {sheet}
    </>
  );
}
