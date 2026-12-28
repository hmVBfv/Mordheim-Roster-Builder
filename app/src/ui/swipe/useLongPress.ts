/* Holding a finger or a pen on an element for half a second. Moving, lifting, scrolling or a second finger is something else. */
import { useEffect, useEffectEvent, type RefObject } from 'react';
import { inField, maySwipe, swallowClick } from './touch.ts';
import { HOLD_MS, SLOP } from './zones.ts';

/** `live` false: the element is left alone. */
export function useLongPress(ref: RefObject<HTMLElement | null>, live: boolean, onHold: () => void): void {
  const held = useEffectEvent(onHold);

  useEffect(() => {
    const el = ref.current;
    if (!el || !live) return;
    let mouse = true;
    let at: { x: number; y: number } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const stop = () => {
      at = null;
      clearTimeout(timer);
      window.removeEventListener('pointerdown', stop, true);
      window.removeEventListener('scroll', stop, true);
    };
    const onDown = (e: PointerEvent) => {
      mouse = e.pointerType === 'mouse';
      stop();
      if (!maySwipe(e)) return;
      at = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => {
        stop();
        navigator.vibrate?.(12);
        // on the window: what the hold opens may lie under the finger when it lifts
        swallowClick(window, true);
        held();
      }, HOLD_MS);
      // this touch has passed the window already: the next one there is a second finger
      window.addEventListener('pointerdown', stop, true);
      window.addEventListener('scroll', stop, true);
    };
    const onMove = (e: PointerEvent) => {
      if (at && Math.max(Math.abs(e.clientX - at.x), Math.abs(e.clientY - at.y)) >= SLOP) stop();
    };
    // Android opens the menu of a link after a hold; in a field it is the way to paste
    const onContextMenu = (e: Event) => {
      if (!mouse && !inField(e.target)) e.preventDefault();
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
    el.addEventListener('contextmenu', onContextMenu);
    return () => {
      stop();
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', stop);
      el.removeEventListener('pointercancel', stop);
      el.removeEventListener('contextmenu', onContextMenu);
    };
  }, [ref, live]);
}
