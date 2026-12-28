/* What a mouse reads by resting on something, its `title`, a finger or a pen reads by holding it: half a second in one place, and the
   hint stands in a bubble above it. Listening on the document covers every hint there is and every one to come. The head of a row
   that takes gestures is left out, holding it opens the menu of the row (SwipeRow.tsx). */
import styles from './HoldTitle.module.css';
import { inField, swallowClick } from './touch.ts';
import { HOLD_MS, SLOP } from './zones.ts';

/** The bubble goes by itself after this long. */
const SHOWN_MS = 4000;
const EDGE = 8; // px to the window's sides
const GAP = 6; // px to the element

/** Over the element, or under it where there is more room, and never past the edges of the window. A text that fits neither side
    scrolls inside the bubble, which only then takes touches. */
function place(el: Element, bubble: HTMLElement): void {
  const r = el.getBoundingClientRect();
  const width = bubble.offsetWidth;
  const natural = bubble.offsetHeight;
  const above = r.top - GAP - EDGE;
  const below = window.innerHeight - r.bottom - GAP - EDGE;
  const over = natural <= above || (natural > below && above >= below);
  const room = over ? above : below;
  if (natural > room) {
    bubble.style.maxHeight = `${Math.max(0, Math.floor(room))}px`;
    bubble.style.pointerEvents = 'auto';
  }
  const top = Math.round(over ? r.top - GAP - bubble.offsetHeight : r.bottom + GAP);
  const left = Math.round(Math.min(Math.max(EDGE, r.left), Math.max(EDGE, window.innerWidth - width - EDGE)));
  bubble.style.top = `${top}px`;
  bubble.style.left = `${left}px`;
  // in a sheet that was pushed aside, "fixed" counts from the sheet and not from the window
  const at = bubble.getBoundingClientRect();
  if (at.width && (at.top !== top || at.left !== left)) {
    bubble.style.top = `${2 * top - at.top}px`;
    bubble.style.left = `${2 * left - at.left}px`;
  }
}

/** Starts listening; the returned function ends it. */
export function startHoldTitle(): () => void {
  let bubble: HTMLElement | null = null;
  let touched: Element | null = null; // the element with a hint under the last touch
  let from: { x: number; y: number } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gone: ReturnType<typeof setTimeout> | undefined;

  const disarm = () => {
    from = null;
    clearTimeout(timer);
  };
  const hide = () => {
    clearTimeout(gone);
    bubble?.remove();
    bubble = null;
  };
  const inBubble = (target: EventTarget | null) => target instanceof Node && !!bubble?.contains(target);

  const show = (el: Element) => {
    disarm();
    const text = el.getAttribute('title')?.trim();
    if (!text || !el.isConnected) return;
    // on the window: the click that follows the release must not reach anything
    swallowClick(window, true);
    bubble = document.createElement('div');
    bubble.className = styles.bubble!;
    bubble.setAttribute('role', 'tooltip');
    bubble.textContent = text;
    // <body> lies under a sheet's top layer (as in ui/Tip.tsx)
    (el.closest('dialog') ?? document.body).append(bubble);
    place(el, bubble);
    gone = setTimeout(hide, SHOWN_MS);
  };

  const onDown = (e: PointerEvent) => {
    if (inBubble(e.target)) return; // a long text is being scrolled
    disarm();
    hide();
    touched = null;
    if (e.pointerType === 'mouse' || !e.isPrimary || inField(e.target) || !(e.target instanceof Element)) return;
    const el = e.target.closest('[title]');
    if (!el || e.target.closest('[data-swipe-head]')) return;
    touched = el;
    from = { x: e.clientX, y: e.clientY };
    timer = setTimeout(() => show(el), HOLD_MS);
  };
  const onMove = (e: PointerEvent) => {
    if (from && Math.max(Math.abs(e.clientX - from.x), Math.abs(e.clientY - from.y)) >= SLOP) disarm();
  };
  const onScroll = (e: Event) => {
    if (inBubble(e.target)) return;
    disarm();
    hide();
  };
  // Android opens the menu of a link, or marks a word, after a hold
  const onContextMenu = (e: Event) => {
    if (touched && e.target instanceof Node && touched.contains(e.target)) e.preventDefault();
  };
  // Back leaves the page the hint belongs to
  const onBack = () => {
    disarm();
    hide();
  };

  const listeners = [
    ['pointerdown', onDown],
    ['pointermove', onMove],
    ['pointerup', disarm],
    ['pointercancel', disarm],
    ['scroll', onScroll],
    ['contextmenu', onContextMenu],
  ] as [string, EventListener][];
  for (const [name, on] of listeners) document.addEventListener(name, on, true);
  window.addEventListener('popstate', onBack);

  return () => {
    onBack();
    for (const [name, on] of listeners) document.removeEventListener(name, on, true);
    window.removeEventListener('popstate', onBack);
  };
}
