/* A link to a part of a page (`…#next-round`): that part is brought into view and takes the focus. The router does neither by itself.
   What loads above it pushes it down, so it is followed for a moment – until the reader takes over. */
import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router';

const FOLLOW_MS = 1500;
const HANDS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

/** A ref for the part the address names with `#name`; give it `tabIndex={-1}`. */
export function useArrive(name: string): (el: HTMLElement | null) => void {
  const { hash, key } = useLocation();
  // state, not a ref: the part may be drawn after the page is
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!el || hash !== `#${name}`) return;
    const show = () => el.scrollIntoView?.({ block: 'start' });
    const frame = requestAnimationFrame(() => {
      el.focus({ preventScroll: true });
      show();
    });
    const grown = typeof ResizeObserver === 'function' ? new ResizeObserver(show) : null;
    grown?.observe(document.body);
    const stop = () => {
      grown?.disconnect();
      for (const h of HANDS) window.removeEventListener(h, stop);
    };
    const timer = setTimeout(stop, FOLLOW_MS);
    for (const h of HANDS) window.addEventListener(h, stop, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      stop();
    };
  }, [el, hash, key, name]);
  return useCallback((next: HTMLElement | null) => setEl(next), []);
}
