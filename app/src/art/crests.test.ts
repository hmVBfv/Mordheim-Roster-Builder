/* Every warband of the data has its crest, every crest is used, and every file exists. */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { data } from '../test/data.ts';
import { CRESTS, LORE_CRESTS, SPARE_CRESTS, SUBTYPE_CRESTS, crestFor } from './crests.ts';

const dir = join(import.meta.dirname, '../../public/crests');

describe('the warband crests', () => {
  it('has a crest for every warband of the data', () => {
    // a warband of cities has the crest of its city: every one of them must have one
    const bare = Object.keys(data.WARBANDS).filter((k) => !CRESTS[k]);
    expect(bare).toEqual(['merc']);
    const cities = (data.WARBANDS.merc?.subtypes ?? []).map((t: { key: string }) => t.key);
    expect(cities.filter((c: string) => !SUBTYPE_CRESTS.merc?.[c])).toEqual([]);
  });

  it('names no warband the data does not have', () => {
    expect(Object.keys(CRESTS).filter((k) => !data.WARBANDS[k])).toEqual([]);
  });

  it('names only subtypes the warband has', () => {
    for (const [wb, subs] of Object.entries(SUBTYPE_CRESTS)) {
      const keys = (data.WARBANDS[wb]?.subtypes ?? []).map((s: { key: string }) => s.key);
      for (const k of Object.keys(subs)) expect(keys, `${wb}/${k}`).toContain(k);
    }
  });

  it('points only at files that exist, and leaves no file unused', () => {
    const used = new Set([...Object.values(CRESTS), ...Object.values(SUBTYPE_CRESTS).flatMap((s) => Object.values(s)), ...SPARE_CRESTS]);
    for (const slug of used) expect(existsSync(join(dir, `${slug}.png`)), slug).toBe(true);
    expect(readdirSync(dir).map((f) => f.replace(/\.png$/, '')).filter((f) => !used.has(f))).toEqual([]);
  });

  it('prefers the crest of a subtype and falls back to the warband', () => {
    expect(crestFor('tileans', 'remas')).toBe('remas');
    expect(crestFor('tileans', 'nope')).toBe('tileans');
    expect(crestFor('merc', 'midd')).toBe('middenheim');
    expect(crestFor('merc')).toBeUndefined();
    expect(crestFor('nope')).toBeUndefined();
    expect(crestFor(undefined)).toBeUndefined();
  });
});

describe('the crests of the lore', () => {
  it('names only entries the lore has, and only crests that exist', async () => {
    const { readFileSync } = await import('node:fs');
    const lore = JSON.parse(readFileSync(join(import.meta.dirname, '../../../data/lore.json'), 'utf8')) as { LORE: { id: string }[] };
    const ids = new Set(lore.LORE.map((e) => e.id));
    for (const [id, slug] of Object.entries(LORE_CRESTS)) {
      expect(ids.has(id), id).toBe(true);
      expect(existsSync(join(dir, `${slug}.png`)), slug).toBe(true);
    }
  });
});
