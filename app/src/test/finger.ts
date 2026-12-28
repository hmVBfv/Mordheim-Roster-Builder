/* A finger, a pen or a mouse on an element, for the tests of the gestures: pointer events with a kind, a place and a time. jsdom lays
   nothing out and measures no speed, so both are given. */
import { createEvent, fireEvent } from '@testing-library/react';

export type Kind = 'touch' | 'pen' | 'mouse';
export interface At {
  x: number;
  y: number;
  /** ms since the first touch */
  t?: number;
}

type Name = 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel' | 'lostPointerCapture';

export function point(el: Element, name: Name, at: At, kind: Kind = 'touch', more: PointerEventInit = {}) {
  const e = createEvent[name](el, {
    pointerType: kind,
    pointerId: 1,
    isPrimary: true,
    clientX: at.x,
    clientY: at.y,
    ...more,
  });
  Object.defineProperty(e, 'timeStamp', { value: 1000 + (at.t ?? 0) });
  fireEvent(el, e);
}

/** Down at the first place, over all others, and up at the last. */
export function pullOver(el: Element, way: At[], kind: Kind = 'touch') {
  point(el, 'pointerDown', way[0]!, kind);
  for (const at of way.slice(1)) point(el, 'pointerMove', at, kind);
  point(el, 'pointerUp', way.at(-1)!, kind);
}

/** The element is `width` px wide on a phone of 360 px. */
export function onPhone(el: Element, width = 328) {
  window.innerWidth = 360;
  el.getBoundingClientRect = () => new DOMRect(16, 100, width, 80);
}
