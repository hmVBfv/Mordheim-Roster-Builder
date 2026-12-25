/* What the device could not store (docs/ui.md §1.4): says so on top of every
   screen, with the way to the export, and asks before the page is left –
   the change lives in memory only (db/unsaved.ts). */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { doneWith, retryUnsaved, settleUnsaved, useHeld } from '../db/unsaved.ts';
import { requestSync } from '../sync/runner.ts';
import { useUnsaved } from '../sync/local.ts';
import styles from './Shell.module.css';

export function NotSaved() {
  const unsaved = useUnsaved();
  const some = unsaved.length > 0;
  const [busy, setBusy] = useState(false);
  // removed meanwhile, or a newer state came from elsewhere: nothing left to save (a store that cannot be read says nothing)
  const held = useHeld();
  const done = useLiveQuery(() => doneWith(held).catch(() => []), [held]);
  useEffect(() => {
    for (const u of done ?? []) settleUnsaved(u.id, u.fields.updatedAt);
  }, [done]);
  useEffect(() => {
    if (!some) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [some]);
  if (!some) return null;
  const again = () => {
    setBusy(true);
    void retryUnsaved()
      .then((ok) => {
        if (ok) requestSync();
      })
      .finally(() => setBusy(false));
  };
  return (
    <div className={`${styles.banner} ${styles.bannerBad}`} role="alert">
      <span>
        The last change to {unsaved.map((u) => u.fields.name).join(', ')} could not be saved on this device. Export it
        before you close or reload the app, or it is lost.
      </span>
      {unsaved.map((u) => (
        <Link key={u.id} to={`/warbands/${u.id}/export`} className={styles.bannerAction}>
          {unsaved.length > 1 ? `Export ${u.fields.name}` : 'Export'}
        </Link>
      ))}
      <button type="button" className={styles.bannerQuiet} disabled={busy} onClick={again}>
        Try again
      </button>
    </div>
  );
}
