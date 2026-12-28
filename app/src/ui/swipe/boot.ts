/* What touch needs once, when the app starts (main.tsx). */
import { startInstall } from '../../app/install.ts';
import { startHoldTitle } from './holdTitle.ts';

export function startTouch(): void {
  startInstall(); // the browser's offer to install comes early (app/install.ts)
  startHoldTitle(); // a held hint; the gestures of a row belong to the row
}
