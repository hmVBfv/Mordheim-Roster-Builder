/* Pulling a sheet one only reads down by its handle (SheetHandle.module.css), with a finger or a pen. It closes like with its cross:
   `useSheet` takes its step in the history away. A sheet one writes in never closes by a gesture – the words would be gone.

   The handle has `touch-action: none`, so the browser neither scrolls nor cancels while the finger is on it. */
import { useEffect, type RefObject } from 'react';
import { swallowClick } from './swipe/touch.ts';
import { FLING, FLING_MIN } from './swipe/zones.ts';

/** px: from here on letting go closes the sheet. */
export const PULL = 96;
/** A finger that rested this long before it was lifted did not flick. */
const REST_MS = 100;

/** `on`: whether the sheet has its handle (the gestures of this device are on). */
export function useSheetPull(ref: RefObject<HTMLDialogElement | null>, on: boolean): void {
  useEffect(() => {
    const d = ref.current;
    const handle = d?.querySelector<HTMLElement>(':scope > [data-sheet-handle]');
    if (!d || !handle || !on) return;
    /** Where the finger began, where it was last and when, and how fast it went there (px/ms, down is positive). */
    let pull: { id: number; from: number; y: number; t: number; v: number } | null = null;

    const end = () => {
      pull = null;
      delete d.dataset.pulling;
      d.style.transform = '';
    };
    const onDown = (e: PointerEvent) => {
      if (pull || e.pointerType === 'mouse' || !e.isPrimary || d.dataset.outside === undefined) return;
      pull = { id: e.pointerId, from: e.clientY, y: e.clientY, t: e.timeStamp, v: 0 };
      handle.setPointerCapture?.(e.pointerId);
      d.dataset.pulling = '';
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pull?.id) return;
      const ms = e.timeStamp - pull.t;
      pull = { ...pull, y: e.clientY, t: e.timeStamp, v: ms > 0 ? (e.clientY - pull.y) / ms : pull.v };
      const dy = e.clientY - pull.from;
      d.style.transform = dy > 0 ? `translateY(${dy}px)` : '';
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== pull?.id) return;
      const dy = e.clientY - pull.from;
      const v = e.timeStamp - pull.t > REST_MS ? 0 : pull.v;
      if (dy >= PULL || (dy >= FLING_MIN && v >= FLING)) {
        // a pen sends a click after its pull: it would land on the page behind
        swallowClick(window);
        d.close();
      }
      end();
    };
    const onCancel = (e: PointerEvent) => {
      if (e.pointerId === pull?.id) end();
    };

    handle.addEventListener('pointerdown', onDown);
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onCancel);
    handle.addEventListener('lostpointercapture', onCancel);
    // closed by something else while the finger is on it (Back, Escape)
    d.addEventListener('close', end);
    return () => {
      end();
      handle.removeEventListener('pointerdown', onDown);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onCancel);
      handle.removeEventListener('lostpointercapture', onCancel);
      d.removeEventListener('close', end);
    };
  }, [ref, on]);
}
