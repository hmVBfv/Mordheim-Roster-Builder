/* The name of the browser tab: the page's own heading, then the app's (Rob, 25.12.2026). Chrome on Android shows the address
   instead of the name for a history entry the app pushed itself, until a title is set on that entry. So it is set after every
   such step, not only when the words change. */
import { useEffect, type RefObject } from 'react';
import { APP_NAME } from '../flavour.ts';

/** What a page with this heading is called; a page without one is the app itself (Home). */
export function titleFor(heading: string | null | undefined): string {
  const words = heading?.replace(/\s+/g, ' ').trim();
  return words && words !== APP_NAME ? `${words} · ${APP_NAME}` : APP_NAME;
}

/** Sets the title even where the words stay the same: the browser only hears of a change. */
export function announceTitle(title: string = document.title): void {
  if (document.title === title) document.title = `${title} ·`;
  document.title = title;
}

/** Names the tab after the first heading inside `main`, also one that comes later (a screen still loading, a warband renamed).
    `entry`: the history entry one is on (the location's key). */
export function usePageTitle(main: RefObject<HTMLElement | null>, entry: string): void {
  useEffect(() => {
    const el = main.current;
    if (!el) return;
    const wanted = () => titleFor(el.querySelector('h1')?.textContent);
    announceTitle(wanted());
    const watch = new MutationObserver(() => {
      const title = wanted();
      if (document.title !== title) document.title = title;
    });
    watch.observe(el, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [main, entry]);
}
