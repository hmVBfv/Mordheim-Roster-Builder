/* The shards in the stash are part of the warband: their change is in the list, with where they came from and where they went. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);
const changes = (before: WarbandState, after: WarbandState) => core.changesSinceMark(data, { before, after }, 1);

function start(): WarbandState {
  let s: WarbandState = {
    ...core.newWarband(data, 'merc'),
    name: 'Silver Caravan',
    campaign: { on: true, round: 1, districts: {}, battles: [{ id: 1, round: 1, outcome: 'Victory' }] },
  };
  for (const u of ['capt', 'champ']) s = core.addUnit(ctx(s), u);
  return s;
}

describe('wyrdstone in what changed', () => {
  const a = start();
  const found = core.recordExploration(ctx(a), 1, { rolled: [4, 6], by: 'entered' });
  const shards = Number(found.stash?.wyrd);

  it('shows the shards found, with the exploration as their cause', () => {
    expect(shards).toBeGreaterThan(0);
    const c = changes(a, found).find((x) => x.kind === 'wyrd')!;
    expect(c).toMatchObject({ payload: { before: 0, after: shards }, unexplained: false });
    expect(c.payload.cause).toBe(`Found ${shards} shards exploring.`);
    expect(core.describeChange(data, c)).toBe(`wyrdstone 0 → ${shards}`);
  });

  it('shows them sold, with the sale as their cause', () => {
    const sold = core.sellWyrdstone(ctx(found), 1, shards);
    const c = changes(found, sold).find((x) => x.kind === 'wyrd')!;
    expect(c.payload).toMatchObject({ before: shards, after: 0 });
    expect(c.payload.cause).toMatch(/^Sold \d+ wyrdstone shards? for \d+ gc\.$/);
  });

  it('names both in a round that found and sold', () => {
    const c = changes(a, core.sellWyrdstone(ctx(found), 1, 1)).find((x) => x.kind === 'wyrd')!;
    expect(String(c.payload.cause).split('\n')).toHaveLength(2);
  });

  it('says nothing where the stash holds what it held', () => {
    expect(changes(a, a).filter((x) => x.kind === 'wyrd')).toEqual([]);
  });
});
