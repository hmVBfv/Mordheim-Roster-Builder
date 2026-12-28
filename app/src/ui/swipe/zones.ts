/* The language of the gestures: three zones a row can be pulled into, the same in every list. A short pull to the right is "more", a
   short one to the left "less", a long one to the left "gone"; far to the right stays free. Only numbers here, no DOM: useSwipe.ts has
   the pointer, SwipeRow.tsx the row. */
export const SLOP = 10; // px the finger may wander before a direction is taken
export const NEAR = 72; // px: the short pull
export const FAR_SHARE = 0.6; // of the row's width: the long pull
export const FAR_MIN = 200;
export const FAR_MAX = 320; // a wide row is not pulled across a tablet
export const FLING = 0.5; // px/ms: a quick flick counts as the short pull
export const FLING_MIN = 24; // px a flick has to cover
export const EDGE = 24; // px at the screen's sides that belong to the system's Back gesture
export const HOLD_MS = 500;

export type Zone = 'none' | 'right' | 'left' | 'farLeft';
export interface Has {
  right: boolean;
  left: boolean;
  farLeft: boolean;
}

export const farAt = (width: number): number => Math.min(FAR_MAX, Math.max(FAR_MIN, Math.round(width * FAR_SHARE)));

/** Which way a touch goes once it has left the slop: ours ('x'), the page's ('y'), or not yet (null). */
export const axisOf = (dx: number, dy: number): 'x' | 'y' | null =>
  Math.abs(dx) < SLOP && Math.abs(dy) < SLOP ? null : Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';

/** The zone the finger is in. `v`: px/ms at release, 0 while dragging. */
export function zoneOf(dx: number, width: number, has: Has, v = 0): Zone {
  if (dx <= -farAt(width) && has.farLeft) return 'farLeft';
  if (dx <= -NEAR && has.left) return 'left';
  if (dx >= NEAR && has.right) return 'right';
  // a flick in the direction of the pull: never the long pull
  if (Math.abs(v) >= FLING && Math.abs(dx) >= FLING_MIN && Math.sign(v) === Math.sign(dx)) {
    if (dx < 0 && has.left) return 'left';
    if (dx > 0 && has.right) return 'right';
  }
  return 'none';
}

/** How far the row follows the finger: 1:1 where an action lies, a third of the way where none does and, to the right, past the
    short pull: nothing lies further out there. */
export function offsetOf(dx: number, width: number, has: Has): number {
  const free = dx > 0 ? has.right : has.left || has.farLeft;
  const x = free ? dx : dx / 3;
  return Math.max(-width, Math.min(x > NEAR ? NEAR + (x - NEAR) / 3 : x, width));
}
