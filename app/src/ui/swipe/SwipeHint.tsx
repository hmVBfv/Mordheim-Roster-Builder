/* Says once per device, over a list whose rows can be swiped, that they can. */
import { useState } from 'react';
import ui from '../ui.module.css';
import { dismissHint, HINT_TEXT, useGestures, useHintSeen } from './gestures.ts';
import styles from './Swipe.module.css';

const hasFinger = () => typeof matchMedia === 'function' && matchMedia('(any-pointer: coarse)').matches;

export function SwipeHint() {
  const on = useGestures();
  const seen = useHintSeen();
  const [finger] = useState(hasFinger);
  if (!on || seen || !finger) return null;
  return (
    <div className={`${ui.message} ${styles.hint}`} role="note">
      <span>{HINT_TEXT}</span>
      <button type="button" className={ui.buttonQuiet} onClick={dismissHint}>
        Got it
      </button>
    </div>
  );
}
