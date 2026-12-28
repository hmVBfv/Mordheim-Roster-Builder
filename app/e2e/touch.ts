/* Pulls and holds with a finger. Playwright itself can only tap, so these are Chromium's own touch events (`Input.dispatchTouchEvent`):
   the browser decides as on a phone whether it scrolls, cancels or clicks. */
import type { CDPSession, Locator, Page } from '@playwright/test';

interface Point {
  x: number;
  y: number;
}

/** How far from the row's edge a pull begins: past the 24 px at the screen's sides that belong to the system. */
const INSET = 30;
const MOVES = 10;

/** `time`: when it happened, in ms. The calls themselves take a few ms each, too long for a flick. */
const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', time: number, at?: Point) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [], timestamp: time / 1000 });

/** The head of a row that takes gestures (its opened card does not), else the row itself. */
async function boxOfHead(row: Locator) {
  const head = row.locator('[data-swipe-head]').first();
  const target = (await head.count()) ? head : row;
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error('The row is not on the screen');
  return box;
}

/** One finger from point to point, `ms` for the whole way. */
export async function drag(page: Page, way: Point[], { ms = 300 }: { ms?: number } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const [from, ...rest] = way;
  const step = ms / rest.length / MOVES;
  let time = Date.now();
  await touch(cdp, 'touchStart', time, from);
  let at = from!;
  for (const to of rest) {
    for (let i = 1; i <= MOVES; i++) {
      await page.waitForTimeout(step);
      await touch(cdp, 'touchMove', (time += step), {
        x: at.x + ((to.x - at.x) * i) / MOVES,
        y: at.y + ((to.y - at.y) * i) / MOVES,
      });
    }
    at = to;
  }
  await touch(cdp, 'touchEnd', time);
  await cdp.detach();
}

/** Pulls a row `dx` px aside and lets go; to the left it begins at the right end of the row, to the right at the left end. */
export async function swipe(page: Page, row: Locator, dx: number, opts: { ms?: number } = {}) {
  const b = await boxOfHead(row);
  const from = { x: dx < 0 ? b.x + b.width - INSET : b.x + INSET, y: b.y + b.height / 2 };
  await drag(page, [from, { x: from.x + dx, y: from.y }], opts);
}

/** Holds a finger on a row for `ms` and lifts it again. */
export async function hold(page: Page, row: Locator, ms = 650) {
  const b = await boxOfHead(row);
  const cdp = await page.context().newCDPSession(page);
  await touch(cdp, 'touchStart', Date.now(), { x: b.x + b.width / 2, y: b.y + b.height / 2 });
  await page.waitForTimeout(ms);
  await touch(cdp, 'touchEnd', Date.now());
  await cdp.detach();
}
