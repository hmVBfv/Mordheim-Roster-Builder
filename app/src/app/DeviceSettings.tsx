/* "This device": what is set for this phone, tablet or computer alone and not for the account. In both flavours, under the theme. */
import { HINT_TEXT, setGestures, useGestures } from '../ui/swipe/gestures.ts';
import ui from '../ui/ui.module.css';
import styles from './DeviceSettings.module.css';

export function DeviceSettings() {
  const gestures = useGestures();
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
    </fieldset>
  );
}
