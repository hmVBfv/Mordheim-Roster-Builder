/* What touch needs once, when the app starts (main.tsx). */
import { startInstall } from '../../app/install.ts';

export function startTouch(): void {
  startInstall(); // the browser's offer to install comes early (app/install.ts)
  // nothing for the gestures: those of a row belong to the row
}
