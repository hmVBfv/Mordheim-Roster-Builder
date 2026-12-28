/* The two choices about a Hero who sat a battle out, as the house rules screen offers them: the wording leaves them open, so they
   are announced as what the app does by default, not as the rules as written. */
import * as core from '@mordheim/core';
import { describe, expect, it } from 'vitest';
import { data } from '../test/data.ts';
import { campaignHouseState, houseView, setRule } from './house.ts';

describe('the choices after a battle', () => {
  it('two switches of their own, both off by default', () => {
    const view = houseView(data, campaignHouseState(data, {}), { campaign: true });
    const after = view.groups.find((g) => g.key === 'after')!;
    expect(after.label).toBe('After a battle');
    expect(after.rules.map((r) => [r.key, r.on, r.stdWord])).toEqual([
      ['satOutExplores', false, 'By default'],
      ['satOutNoSearch', false, 'By default'],
    ]);
  });

  it('each turns on by itself', () => {
    const s = setRule(core.ctxOf(data, campaignHouseState(data, {})), 'satOutNoSearch', true);
    expect([core.houseRules(s).satOutExplores, core.houseRules(s).satOutNoSearch]).toEqual([false, true]);
    expect(core.houseDifferences({}, s.house)).toEqual(['satOutNoSearch']);
  });
});
