/* A duty stays listed once it is settled, also when its warrior has left with it, and one who is gone before it was settled is named: the
   step of the aftermath must not vanish under the player's hands. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();

const warband = (wb: string, unit: string): WarbandState => {
  const bare = { wb, subtype: null, models: [], hired: [], dp: [] } as unknown as WarbandState;
  const s = core.addUnit(core.ctxOf(data, bare), unit);
  const snapshot = { state: JSON.parse(JSON.stringify(s)) as WarbandState };
  return { ...s, campaign: { on: true, round: 1, snapshots: { '0': snapshot } } };
};

describe('a duty whose warrior is gone', () => {
  it.each(data.PB_DUTIES.map((d) => [d.id, d.wb, d.unit]))('%s: let go, it stays listed as settled', (id, wb, unit) => {
    const s = core.resolveDuty(core.ctxOf(data, warband(wb, unit)), 1, id, 'leave');
    expect(s.models.some((m) => m.uid_def === unit)).toBe(false);
    const line = core.dutiesDue(core.ctxOf(data, s), 1).find((d) => d.id === id)!;
    expect(line.resolved?.option).toBe('leave');
    expect(line.options.find((o) => o.id === 'leave')?.label).toBeTruthy();
    expect(core.dutiesGone(core.ctxOf(data, s), 1)).toEqual([]);
  });

  it.each([...data.PB_DUTIES.map((d) => [d.wb, d.unit]), ['hochland', 'huckster']])(
    '%s: a %s who died since the battle is named',
    (wb, unit) => {
      const s = warband(wb, unit);
      expect(core.dutiesGone(core.ctxOf(data, s), 1)).toEqual([]);
      expect(core.dutiesGone(core.ctxOf(data, { ...s, models: [] }), 1)).toHaveLength(1);
    },
  );
});
