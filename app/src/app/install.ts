/* Installing the app. Chromium says with `beforeinstallprompt` that it can be installed; iOS and Firefox on Android say nothing, there
   the way through their menu is written out. The event usually comes while the page loads, long before anyone opens the settings: it is listened for from the start (ui/swipe/boot.ts) and kept until
   "This device" asks. */
import { useSyncExternalStore } from 'react';

interface InstallOffer extends Event {
  prompt(): Promise<unknown>;
}

let offered: InstallOffer | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
function keep(offer: InstallOffer | null): void {
  offered = offer;
  listeners.forEach((l) => l());
}

function onOffer(e: Event): void {
  e.preventDefault(); // the browser's own banner stays away
  keep(e as InstallOffer);
}
const onInstalled = () => keep(null);

export function startInstall(): void {
  window.addEventListener('beforeinstallprompt', onOffer);
  window.addEventListener('appinstalled', onInstalled);
}

/** Asks the browser to install the app. An offer can be shown only once: it is gone afterwards, and the browser sends a new one if the
    player turned it down and it will ask again. */
async function prompt(): Promise<void> {
  const offer = offered;
  if (!offer) return;
  keep(null);
  await offer.prompt();
}

const runsAsApp = (): boolean => typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches;

/** An iPad calls itself a Mac; the touch screen tells them apart. */
const isIos = (): boolean =>
  /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Firefox installs a web app from its menu only; on a computer it does not install at all. */
const isFirefoxAndroid = (): boolean => /Android/.test(navigator.userAgent) && /Firefox\//.test(navigator.userAgent);

export function useInstall() {
  const can = useSyncExternalStore(subscribe, () => offered !== null);
  return { can, prompt, standalone: runsAsApp(), ios: isIos(), firefoxAndroid: isFirefoxAndroid() };
}
