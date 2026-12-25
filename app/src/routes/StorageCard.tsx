/* Account: whether the browser keeps what the app stores on this device
   (db/persist.ts), and a reminder to export what exists only here. */
import { useEffect, useState } from 'react';
import { askToKeep, storageKept, type StorageKept } from '../db/persist.ts';
import { useWarbands } from '../sync/local.ts';
import ui from '../ui/ui.module.css';
import styles from './More.module.css';

export function StorageCard() {
  const [kept, setKept] = useState<StorageKept | null>(null);
  const [refused, setRefused] = useState(false);
  const only = (useWarbands() ?? []).filter((w) => w.serverRev === undefined).length;
  useEffect(() => {
    let live = true;
    void storageKept().then((k) => { if (live) setKept(k); });
    return () => { live = false; };
  }, []);
  const ask = () => { void askToKeep().then((k) => { setKept(k); setRefused(k !== 'kept'); }); };
  return (
    <fieldset className={`${ui.card} ${styles.storage}`}>
      <legend>Storage on this device</legend>
      {kept === 'kept' && <p>✓ Protected: the browser does not clear the app’s data by itself.</p>}
      {kept === 'open' && <p>Not protected: the browser may clear the app’s data when space runs short or the app is not used for a while.</p>}
      {kept === 'unknown' && <p>This browser does not say whether it keeps the app’s data. It may clear it when space runs short.</p>}
      {refused && <p role="status">The browser did not agree. It is more likely to once the app is on your home screen and used often.</p>}
      {only > 0 && <p className={ui.muted}>{only === 1 ? 'One warband is' : `${only} warbands are`} only on this device. Save {only === 1 ? 'it' : 'them'} as a file now and then: open the warband, then Export.</p>}
      {kept === 'open' && <div className={ui.row}><button type="button" className={ui.buttonQuiet} onClick={ask}>Ask the browser to keep it</button></div>}
    </fieldset>
  );
}
