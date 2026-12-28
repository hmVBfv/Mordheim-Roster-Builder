/* "This device": what is set for this phone, tablet or computer alone and not for the account. In both flavours, under the theme. */
import { FLAVOUR } from '../flavour.ts';
import { attempt } from '../ui/attempt.tsx';
import { HINT_TEXT, setGestures, useGestures } from '../ui/swipe/gestures.ts';
import ui from '../ui/ui.module.css';
import { setKeepAwake, useKeepAwake } from '../ui/useWakeLock.ts';
import styles from './DeviceSettings.module.css';
import { useInstall } from './install.ts';

export function DeviceSettings() {
  const gestures = useGestures();
  const awake = useKeepAwake();
  const install = useInstall();
  return (
    <fieldset className={`${ui.card} ${ui.stack} ${styles.device}`} aria-labelledby="device-h">
      <h2 id="device-h">This device</h2>
      <div>
        <label className={styles.option}>
          <input
            type="checkbox"
            checked={gestures}
            aria-describedby="gestures-d"
            onChange={(e) => setGestures(e.target.checked)}
          />
          Swipe gestures
        </label>
        <p id="gestures-d" className={ui.muted}>
          {HINT_TEXT}
        </p>
      </div>
      {/* the Quick Build has no battles */}
      {FLAVOUR === 'campaign' && (
        <label className={styles.option}>
          <input type="checkbox" checked={awake} onChange={(e) => setKeepAwake(e.target.checked)} />
          Keep the screen on during a battle
        </label>
      )}
      {!install.standalone && install.can && (
        <button
          type="button"
          className={ui.buttonQuiet}
          onClick={() => attempt(install.prompt(), 'The app could not be installed.')}
        >
          Install the app
        </button>
      )}
      {!install.standalone && install.ios && (
        <p className={ui.muted}>On iPhone and iPad: tap Share, then ‘Add to Home Screen’.</p>
      )}
      {!install.standalone && install.firefoxAndroid && (
        <p className={ui.muted}>In Firefox: open the ⋮ menu, then ‘Add app to Home screen’ (it may be under ‘More’).</p>
      )}
    </fieldset>
  );
}
