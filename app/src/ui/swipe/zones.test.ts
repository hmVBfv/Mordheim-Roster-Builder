/* The measures of the gestures (docs/ui.md): where a pull begins to mean something, and how the row follows it. */
import { describe, expect, it } from 'vitest';
import { axisOf, farAt, NEAR, offsetOf, zoneOf, type Has } from './zones.ts';

const ALL: Has = { right: true, left: true, farLeft: true };
const only = (h: Partial<Has>): Has => ({ right: false, left: false, farLeft: false, ...h });
const PHONE = 328; // a row on a phone of 360 px

describe('the zone a pull ends in', () => {
  it.each([
    ['90 px to the right', 90, 0, 'right'],
    ['90 px to the left', -90, 0, 'left'],
    ['230 px to the left', -230, 0, 'farLeft'],
    ['230 px to the left and back to 40', -40, 0, 'none'],
    ['a flick: 40 px in 30 ms to the right', 40, 40 / 30, 'right'],
    ['a flick to the left', -40, -40 / 30, 'left'],
    ['40 px to the right, slowly', 40, 0.1, 'none'],
    ['a flick that is too short', 20, 2, 'none'],
    ['pulled out and flicked back', 40, -2, 'none'],
    ['a flick is never the long pull', -190, -3, 'left'],
    ['just short of the short pull', NEAR - 1, 0, 'none'],
    ['at the short pull', NEAR, 0, 'right'],
  ] as const)('%s', (_, dx, v, zone) => {
    expect(zoneOf(dx, PHONE, ALL, v)).toBe(zone);
  });

  it('is none where the row has no action', () => {
    expect(zoneOf(300, PHONE, only({ left: true, farLeft: true }), 3)).toBe('none');
    expect(zoneOf(-120, PHONE, only({ farLeft: true }), -3)).toBe('none');
    expect(zoneOf(-230, PHONE, only({ farLeft: true }))).toBe('farLeft');
    expect(zoneOf(-230, PHONE, only({ left: true }))).toBe('left');
  });

  it('the long pull is 60 % of the row, from 200 to 320 px', () => {
    expect([PHONE, 380, 1000].map(farAt)).toEqual([200, 228, 320]);
  });
});

describe('the direction', () => {
  it('stands once the finger has gone 10 px: across is the row’s, down the page’s', () => {
    expect(axisOf(9, -9)).toBeNull();
    expect(axisOf(10, 3)).toBe('x');
    expect(axisOf(-14, 13)).toBe('x');
    expect(axisOf(3, 10)).toBe('y');
    expect(axisOf(12, 12)).toBe('y');
  });
});

describe('how far the row follows', () => {
  it('goes with the finger where an action lies, from the first pixel', () => {
    for (const dx of [1, 12, 40, NEAR, -12, -90, -230]) expect(offsetOf(dx, PHONE, ALL)).toBe(dx);
  });

  it('goes a third of the way where none lies', () => {
    expect(offsetOf(30, PHONE, only({ left: true }))).toBe(10);
    expect(offsetOf(-60, PHONE, only({ right: true }))).toBe(-20);
  });

  it('gives way past the short pull to the right: nothing lies further out', () => {
    expect(offsetOf(NEAR + 90, PHONE, ALL)).toBe(NEAR + 30);
  });

  it('never leaves the row’s own width', () => {
    expect(offsetOf(-900, PHONE, ALL)).toBe(-PHONE);
    expect(offsetOf(9000, PHONE, ALL)).toBe(PHONE);
  });
});
