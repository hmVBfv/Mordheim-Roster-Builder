/* What a warband has of the districts, in words: control and a foothold are not the same, and "holds" said neither. */
import { describe, expect, it } from 'vitest';
import type { CampaignView, Enrolment } from './api.ts';
import { holdingsText } from './map.ts';

const e = (id: string, districts: [string, 'foothold' | 'control'][]): Enrolment =>
  ({
    id,
    status: 'active',
    name: id,
    wbName: 'Mercenaries',
    districts: districts.map(([d, hold]) => ({ id: d, name: d, hold })),
  }) as Enrolment;
const view = (...enrolments: Enrolment[]) => ({ enrolments }) as CampaignView;

describe('the districts of a warband', () => {
  it('a sole foothold is control, a shared one a foothold', () => {
    const a = e('a', [
      ['The Cemetery', 'foothold'],
      ['Market Square', 'foothold'],
    ]);
    const b = e('b', [['Market Square', 'foothold']]);
    expect(holdingsText(view(a, b), a)).toBe('controls The Cemetery · foothold at Market Square');
    expect(holdingsText(view(a, b), b)).toBe('foothold at Market Square');
  });

  it('says nothing where it holds nothing', () => {
    const a = e('a', []);
    expect(holdingsText(view(a), a)).toBe('');
  });
});
