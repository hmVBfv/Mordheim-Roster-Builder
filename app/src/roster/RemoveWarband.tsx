/* Removing a warband from its roster. One the campaign server has goes at
   once, with Undo. One that is only on this device is gone for good after
   that, so it is asked about by its name first (docs/ui.md §1.6). */
import { useNavigate } from 'react-router';
import type { StoredWarband } from '../db/db.ts';
import { removeWarband } from '../sync/local.ts';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import { useSheet } from '../ui/useSheet.ts';

export function RemoveWarband({ rec, onNotice }: { rec: StoredWarband; onNotice: (t: string) => void }) {
  const navigate = useNavigate();
  const { ref, open, close } = useSheet('remove warband');
  const remove = () => {
    removeWarband(rec).then(
      () => navigate('/warbands', { replace: true, state: { removed: rec } }),
      () => onNotice('The warband could not be removed.'),
    );
  };
  const ask = rec.serverRev === undefined;
  return (
    <>
      <button type="button" className={ui.buttonQuiet} onClick={ask ? open : remove}>
        {rec.ownerId ? 'Remove the warband' : 'Remove from this device'}
        {ask ? '…' : ''}
      </button>
      {/* always there: the sync may bring the warband to the server while the question is open */}
      <SheetDialog dialogRef={ref} labelledBy="remove-title">
        <div className={ui.page}>
          <h2 id="remove-title">Remove {rec.name}?</h2>
          <p className={ui.muted}>
            It is only on this device, so nothing can bring it back later. To keep a copy, save it as a file under
            Export first.
          </p>
          <div className={ui.actions}>
            <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
              Cancel
            </button>
            {/* the sheet closes first: the roster it belongs to is gone afterwards */}
            <button type="button" className={ui.button} onClick={() => close(remove)}>
              Remove the warband
            </button>
          </div>
        </div>
      </SheetDialog>
    </>
  );
}
