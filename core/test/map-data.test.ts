/* The campaign map in data/campaign.json: where each district lies and which paths join them. The map rules and
   the map itself are built on these, so a mistyped id or a missing path must fail here. */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ids = data.DISTRICTS.map((d) => d.id);
const gates = data.DISTRICTS.filter((d) => d.gate).map((d) => d.id);

describe('campaign map data', () => {
  it('places all 30 districts, each on its own spot inside the map', () => {
    expect(ids).toHaveLength(30);
    for (const d of data.DISTRICTS) {
      expect(d.coords, d.id).toHaveLength(2);
      for (const v of d.coords) {
        expect(Number.isInteger(v), d.id).toBe(true);
        expect(v, d.id).toBeGreaterThanOrEqual(0);
        expect(v, d.id).toBeLessThanOrEqual(1000);
      }
    }
    expect(new Set(data.DISTRICTS.map((d) => d.coords.join()))).toHaveProperty('size', 30);
  });

  it('has exactly four gates', () => {
    expect([...gates].sort()).toEqual(['eastgate', 'rivergate', 'southgate', 'westgate']);
  });

  it('has 63 paths between districts that exist, none twice and none back to itself', () => {
    expect(data.DISTRICT_LINKS).toHaveLength(63);
    for (const link of data.DISTRICT_LINKS) {
      expect(link).toHaveLength(2);
      expect(ids).toContain(link[0]);
      expect(ids).toContain(link[1]);
      expect(link[0]).not.toBe(link[1]);
    }
    // a path runs both ways, so the reversed pair is the same path
    expect(new Set(data.DISTRICT_LINKS.map((l) => [...l].sort().join('|')))).toHaveProperty('size', 63);
  });

  it('is one connected map, no district more than two steps from a gate', () => {
    const reached = new Set(gates);
    for (let step = 0; step < 2; step++) {
      const from = new Set(reached);
      for (const [a, b] of data.DISTRICT_LINKS) {
        if (from.has(a)) reached.add(b);
        if (from.has(b)) reached.add(a);
      }
    }
    expect(ids.filter((id) => !reached.has(id))).toEqual([]);
  });

  it('names where positions and paths come from', () => {
    expect(data.MAP_SOURCE).toContain('Mordheim Campaign Map');
  });
});
