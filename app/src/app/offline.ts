/* Whether the app starts without a connection: its service worker is active, which it only is once everything it needs is stored on
   the device. Never so where there is none (a plain http address, the dev server). */
import { useEffect, useState } from 'react';
import { inBackground } from '../ui/attempt.tsx';

export function useOfflineReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    let live = true;
    inBackground(
      navigator.serviceWorker.ready.then(() => {
        if (live) setReady(true);
      }),
    );
    return () => {
      live = false;
    };
  }, []);
  return ready;
}
