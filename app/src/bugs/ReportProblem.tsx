/* "Report a bug", always one tap away: a beetle with its word in the header of
   every screen (docs/ui.md) and the sheet it opens – it opens the form
   straight away, "Report a problem", where a bug is already the kind chosen. The snapshot of where the
   reporter is, the trail and the settings is taken when the button is
   pressed – a sheet that was open stays closed behind it, the trail
   remembers it. The form itself is loaded when first needed. */
import { lazy, Suspense, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { useSession } from '../account/session.ts';
import { BugIcon } from '../ui/icons.tsx';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import { useMovable } from '../ui/useMovable.ts';
import { useSheet } from '../ui/useSheet.ts';
import styles from './Bugs.module.css';
import { takeSnapshot, type Snapshot } from './snapshot.ts';
import { attempt } from '../ui/attempt.tsx';

const ReportForm = lazy(() => import('./ReportForm.tsx').then((m) => ({ default: m.ReportForm })));

export function ReportProblem() {
  // the report sheet itself leaves no trace in the trail
  const { ref, open, close } = useSheet(false);
  useMovable(ref);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const { pathname } = useLocation();
  const session = useSession();
  // known on this device, the server in reach or not: the form must not start anew when the connection comes and goes
  const who =
    session.status === 'in' ? session.user.id : session.status === 'unreachable' ? (session.user?.id ?? '-') : '-';
  // a report that went out is done with: the next one starts with an empty form and an id of its own
  const [round, setRound] = useState(0);
  const sent = useRef(false);
  const start = () => {
    if (sent.current) {
      sent.current = false;
      setRound((r) => r + 1);
    }
    attempt(
      takeSnapshot(pathname).then((s) => {
        setSnap(s);
        open();
      }),
      'The report form did not open.',
    );
  };
  return (
    <>
      <button
        type="button"
        className={styles.reportButton}
        onClick={start}
        aria-label="Report a bug"
        title="Report a bug – or a wish, or a wrong rule"
      >
        <BugIcon />
        <span aria-hidden="true">Bug</span>
      </button>
      <SheetDialog dialogRef={ref} labelledBy="report-title">
        {/* another account on this device starts with a clean form: a draft never goes out in somebody else's name */}
        {snap && (
          <Suspense fallback={null}>
            <ReportForm
              key={`${who}:${round}`}
              snap={snap}
              close={() => close()}
              onSent={() => {
                sent.current = true;
              }}
            />
          </Suspense>
        )}
      </SheetDialog>
    </>
  );
}
