/* Report #267: the Rememberer of the Slayer Cult "may never be warband leader", yet he was marked as the leader when he was the only Hero.
   The words that bar a unit from leading were matched by one phrase, and these units wrote it another way. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: core.WarbandState) => core.ctxOf(data, s);

/** units whose own rules bar them from leading, as each warband words it */
const BARRED: [string, string, string][] = [
  ['slayercult', 'rememberer', 'may never be warband leader'],
  ['norse', 'wulfen', 'can never become the leader'],
  ['nippon', 'shinobi', 'may never become the leader of the warband'],
  ['sorcerous', 'companion', 'may never become the Leader of a warband'],
  ['maneaters', 'guide', 'may never be the warband Leader'],
  ['caravans', 'knight', 'may never become the warband Leader'],
];

describe('a unit that may never lead is never the leader', () => {
  it.each(BARRED)('%s: %s (%s)', (wb, unit) => {
    let s = core.newWarband(data, wb);
    s = core.addUnit(ctx(s), unit);
    const m = s.models.find((x) => x.uid_def === unit)!;
    expect(core.unitDef(ctx(s), unit)!.sp).toMatch(/never/i);
    expect(core.canBeLeader(ctx(s), m)).toBe(false);
    expect(core.isLeaderModel(ctx(s), m)).toBe(false);
  });
});
