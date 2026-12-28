/* Pulling a row aside with a finger or a pen. The listeners sit on the row's head itself and not in React: `touchmove` has to be able to
   say no to the page's scrolling, and React's is passive.

   `touch-action: pan-y` (Swipe.module.css) alone does not hold the direction: a finger that begins across and then drifts up would make
   Chromium scroll and send `pointercancel`. So once the direction is ours, every `touchmove` is prevented. */
import { useCallback, useEffect, useEffectEvent, useRef, type RefObject } from 'react';
import { maySwipe, swallowClick } from './touch.ts';
import { axisOf, offsetOf, zoneOf, type Has, type Zone } from './zones.ts';

/** A pull as it goes: which side of the row it opens, and the zone it is in. */
export interface Pull {
  side: 'right' | 'left';
  zone: Zone;
}
export interface SwipeOn {
  /** A pull began or came into another zone; null: it is over and the row goes back. */
  pull: (p: Pull | null) => void;
  /** Let go in a zone that has an action. */
  act: (zone: Exclude<Zone, 'none'>) => void;
}

/** A finger that rested this long before it was lifted did not flick. */
const REST_MS = 100;

interface Touch {
  id: number;
  x: number;
  y: number;
  width: number;
  /** The direction is ours. */
  ours: boolean;
  /** Where the finger was last, when, and how fast it went there (px/ms). */
  last: { x: number; t: number; v: number };
  pull: Pull | null;
}

/** Gives a function that drops the pull that may be going on (the hold has taken the touch). */
export function useSwipe(ref: RefObject<HTMLElement | null>, has: Has, on: SwipeOn): () => void {
  const live = has.right || has.left || has.farLeft;
  const hasNow = useEffectEvent(() => has);
  const pulled = useEffectEvent((p: Pull | null) => on.pull(p));
  const act = useEffectEvent((zone: Exclude<Zone, 'none'>) => on.act(zone));
  const dropRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !live) return;
    let touch: Touch | null = null;
    let mouse = true;

    /** The finger is no longer ours, whatever it did: the row goes back. */
    const end = () => {
      const was = touch;
      touch = null;
      window.removeEventListener('pointerdown', onOther, true);
      if (!was?.ours) return;
      delete el.dataset.swiping;
      delete el.dataset.zone;
      el.style.setProperty('--dx', '0px');
      pulled(null);
    };
    // a second finger, wherever it lands: two fingers zoom
    const onOther = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') end();
    };
    const onDown = (e: PointerEvent) => {
      mouse = e.pointerType === 'mouse';
      if (touch || !maySwipe(e)) return;
      touch = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        width: el.getBoundingClientRect().width,
        ours: false,
        last: { x: e.clientX, t: e.timeStamp, v: 0 },
        pull: null,
      };
      window.addEventListener('pointerdown', onOther, true);
    };
    const onMove = (e: PointerEvent) => {
      if (!touch || e.pointerId !== touch.id) return;
      const dx = e.clientX - touch.x;
      if (!touch.ours) {
        const axis = axisOf(dx, e.clientY - touch.y);
        if (axis === 'y') end();
        if (axis !== 'x') return;
        touch.ours = true;
        el.setPointerCapture?.(e.pointerId);
        el.dataset.swiping = '';
      }
      const { last } = touch;
      const ms = e.timeStamp - last.t;
      touch.last = { x: e.clientX, t: e.timeStamp, v: ms > 0 ? (e.clientX - last.x) / ms : last.v };
      const now = hasNow();
      const zone = zoneOf(dx, touch.width, now);
      const side = dx < 0 ? 'left' : 'right';
      el.style.setProperty('--dx', `${offsetOf(dx, touch.width, now)}px`);
      const { pull } = touch;
      if (pull?.zone === zone && pull.side === side) return;
      if (zone !== (pull?.zone ?? 'none')) navigator.vibrate?.(8);
      el.dataset.zone = zone;
      touch.pull = { side, zone };
      pulled(touch.pull);
    };
    const onUp = (e: PointerEvent) => {
      if (!touch || e.pointerId !== touch.id) return;
      const { ours, width, x, last } = touch;
      end();
      if (!ours) return;
      swallowClick(el);
      const v = e.timeStamp - last.t > REST_MS ? 0 : last.v;
      const zone = zoneOf(e.clientX - x, width, hasNow(), v);
      if (zone !== 'none') act(zone);
    };
    const onCancel = (e: PointerEvent) => {
      // a finger is captured by what it touches; taking it over tells that element so, and the word passes here on its way up
      if (e.type === 'lostpointercapture' && e.target !== el) return;
      if (touch && e.pointerId === touch.id) end();
    };
    const onTouchMove = (e: TouchEvent) => {
      if (touch?.ours && e.cancelable) e.preventDefault();
    };
    // a link or a picture under a pen would be dragged away, and the pull with it
    const onDrag = (e: Event) => {
      if (!mouse) e.preventDefault();
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    el.addEventListener('lostpointercapture', onCancel);
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('dragstart', onDrag);
    dropRef.current = end;
    return () => {
      end();
      dropRef.current = null;
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onCancel);
      el.removeEventListener('lostpointercapture', onCancel);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('dragstart', onDrag);
    };
  }, [ref, live]);

  return useCallback(() => dropRef.current?.(), []);
}
