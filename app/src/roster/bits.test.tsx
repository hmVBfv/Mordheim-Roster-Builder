/* The experience bar of a row: one segment per step of the track, filled from
   the left up to where he stands. Rob, 19.10.2026: a Hero who started with
   experience (a Captain at 20) showed dashed segments first and turned green
   only in the middle; the bar now fills from the left whatever he started with. */
import * as core from '@mordheim/core';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { data } from '../test/data.ts';
import { Strip, XpBar } from './Bits.tsx';
import { ModelsTile } from './ModelsTile.tsx';
import bitsCss from './Bits.module.css';
import { createWarband, rosterView } from './view.ts';

afterEach(() => cleanup());

function captainAt(exp: number, advances = 0) {
  let s = createWarband(data, 'merc', null, 'The Grey Company');
  s = core.addUnit(core.ctxOf(data, s), 'capt');
  s = structuredClone(s);
  s.models[0]!.exp = exp;
  if (advances) s.models[0]!.advCount = advances;
  return rosterView(data, s).heroes[0]!.xp!;
}

const segments = (xp: ReturnType<typeof captainAt>) => {
  const { container } = render(<XpBar xp={xp} />);
  return [...container.querySelectorAll('i')].map((i) =>
    i.className === bitsCss.on
      ? 'on'
      : i.className === bitsCss.due
        ? 'due'
        : i.className === bitsCss.next
          ? 'next'
          : '·',
  );
};

describe('the experience bar', () => {
  it('fills from the left for a Hero who started with experience', () => {
    const s = segments(captainAt(26)).map((x) => (x === 'due' ? 'on' : x));
    // 2 … 24 reached (eight of them below his starting 20), 28 the next, the rest open
    expect(s.slice(0, 10)).toEqual(['on', 'on', 'on', 'on', 'on', 'on', 'on', 'on', 'on', 'next']);
    expect(s.slice(10).every((x) => x === '·')).toBe(true);
  });

  it('marks in gold the steps whose advance is still to be taken', () => {
    const xp = captainAt(26);
    expect(xp.owed).toBe(1);
    const s = segments(xp);
    expect(s[8]).toBe('due');
    expect(s.slice(0, 8).every((x) => x === 'on')).toBe(true);
  });
});

describe('the Models tile (#82)', () => {
  it('shows the warband’s own maximum and the bonus beside it, not the sum', () => {
    const { container } = render(<ModelsTile models={8} max={13} bonus={1} />);
    expect(container.querySelector('dd')!.textContent).toBe('8/12(+1)');
    cleanup();
    expect(render(<ModelsTile models={8} max={12} />).container.querySelector('dd')!.textContent).toBe('8/12');
  });
});

describe('the profile strip marks a value better or worse than the start', () => {
  it('colours a better value green and a worse one red, and leaves the rest alone', () => {
    const cells = [
      { key: 'M', value: '4', changed: true, tone: 'worse' as const },
      { key: 'WS', value: '4', changed: false },
      { key: 'S', value: '4', changed: true, tone: 'better' as const },
      { key: 'T', value: 'D6', changed: true },
    ];
    const { container } = render(<Strip cells={cells} save={null} />);
    const spans = [...container.querySelectorAll('[aria-hidden="true"]')];
    // the last is the Sv column, there and empty where no save is shown
    expect(spans.map((e) => e.className)).toEqual([bitsCss.worse, '', bitsCss.better, bitsCss.changed, '']);
  });

  it('lets a dash stand back, not a save that holds only at times', () => {
    const sv = (save: string) => {
      cleanup();
      return render(<Strip cells={[]} save={save} />).container.querySelector('[aria-hidden="true"]')!.className;
    };
    expect(bitsCss.none).toBeTruthy();
    expect([sv('—'), sv('—*'), sv('5+')]).toEqual([bitsCss.none, '', '']);
  });
});
