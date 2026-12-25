/* A line of tabs wider than the phone brings the tab of the page shown into view and fades where more follows.
   jsdom lays nothing out: the boxes are told to it here; the real layout is checked in e2e/campaigns.spec.ts. */
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, NavLink } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTabLine } from './useTabLine.ts';

const LINE = 328;
const EACH = 100;

beforeEach(() => {
  // ten tabs of 100 px in a line of 328 px; scrollLeft is kept like a browser keeps it (between 0 and the end)
  const at = new WeakMap<Element, number>();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const nav = this.tagName === 'NAV' ? this : this.parentElement!;
    const left = this.tagName === 'NAV' ? 0 : [...nav.children].indexOf(this) * EACH - (at.get(nav) ?? 0);
    return { left, width: this.tagName === 'NAV' ? LINE : EACH } as DOMRect;
  });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => LINE });
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.children.length * EACH;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollLeft', {
    configurable: true,
    get(this: HTMLElement) {
      return at.get(this) ?? 0;
    },
    set(this: HTMLElement, v: number) {
      at.set(this, Math.max(0, Math.min(this.scrollWidth - LINE, v)));
    },
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const k of ['clientWidth', 'scrollWidth', 'scrollLeft'])
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k];
});

function Line() {
  const ref = useTabLine();
  return (
    <nav ref={ref} aria-label="Sections">
      {Array.from({ length: 10 }, (_, i) => (
        <NavLink key={i} to={`/${i}`}>
          Tab {i}
        </NavLink>
      ))}
    </nav>
  );
}
const show = (path: string) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Line />
    </MemoryRouter>,
  );
  return screen.getByRole('navigation');
};

describe('a line of tabs', () => {
  it('brings the current tab into the middle of the line', () => {
    const nav = show('/5');
    expect(nav.scrollLeft).toBe(5 * EACH + EACH / 2 - LINE / 2);
    expect(nav.hasAttribute('data-more')).toBe(true);
  });

  it('stops at the ends, and fades only while more follows on the right', () => {
    const last = show('/9');
    expect(last.scrollLeft).toBe(10 * EACH - LINE);
    expect(last.hasAttribute('data-more')).toBe(false);
    cleanup();
    const first = show('/0');
    expect(first.scrollLeft).toBe(0);
    expect(first.hasAttribute('data-more')).toBe(true);
  });
});
