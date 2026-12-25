/* A line of tabs that scrolls sideways on a phone (Account.module.css
   `.tabs`: campaign, library, account, admin). The tab of the page shown is
   brought into view, in the middle where there is room, and the line carries
   `data-more` while tabs follow past its right edge, so the style fades it
   there. Give the returned ref to the line itself. */
import { useCallback } from 'react';
import { useLocation } from 'react-router';

export function useTabLine(): (nav: HTMLElement | null) => (() => void) | undefined {
  const { pathname } = useLocation();
  return useCallback(
    (nav: HTMLElement | null) => {
      if (!nav) return undefined;
      nav.dataset.at = pathname;
      const more = () => {
        nav.toggleAttribute('data-more', nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1);
      };
      const show = () => {
        const tab = nav.querySelector('[aria-current="page"]');
        if (tab) {
          const t = tab.getBoundingClientRect(),
            n = nav.getBoundingClientRect();
          // the line only: scrollIntoView would move the page as well
          nav.scrollLeft += t.left + t.width / 2 - (n.left + n.width / 2);
        }
        more();
      };
      show();
      nav.addEventListener('scroll', more, { passive: true });
      // the fonts arrive or the phone turns: the tabs change their width
      const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(show);
      for (const el of [nav, ...nav.children]) sizes?.observe(el);
      return () => {
        nav.removeEventListener('scroll', more);
        sizes?.disconnect();
      };
    },
    [pathname],
  );
}
