/* What swiping and holding have in common: which touch may become a gesture, and the click that must not follow one. */
import { EDGE } from './zones.ts';

/** Here a finger writes, chooses or marks text: never a gesture. */
const FIELDS = 'input, textarea, select, [contenteditable], [data-no-swipe]';
export const inField = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(FIELDS) !== null;

/** A finger or a pen, the first one, not at the screen's sides (the system's Back gesture) and not in a field. */
export function maySwipe(e: PointerEvent): boolean {
  if (e.pointerType === 'mouse' || !e.isPrimary) return false;
  if (e.clientX < EDGE || e.clientX > window.innerWidth - EDGE) return false;
  return !inField(e.target);
}

const CLICK_MS = 400;

/** Swallows the click a browser sends after a gesture (a pen always does): the next one on `on`, within 400 ms. A new touch is a new
    intention, its click counts. `held`: the finger is still down, the time runs from its release. */
export function swallowClick(on: EventTarget, held = false): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(stop, CLICK_MS);
  };
  const eat = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    stop();
  };
  const stop = () => {
    clearTimeout(timer);
    on.removeEventListener('click', eat, true);
    window.removeEventListener('pointerdown', stop, true);
    window.removeEventListener('pointerup', wait, true);
    window.removeEventListener('pointercancel', wait, true);
  };
  on.addEventListener('click', eat, true);
  window.addEventListener('pointerdown', stop, true);
  if (held) {
    window.addEventListener('pointerup', wait, true);
    window.addEventListener('pointercancel', wait, true);
  } else wait();
}
