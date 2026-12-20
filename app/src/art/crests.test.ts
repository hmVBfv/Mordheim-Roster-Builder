/* Every warband of the data has its crest, every crest is used, and every file exists. */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { data } from '../test/data.ts';
import { CRESTS, SPARE_CRESTS, SUBTYPE_CRESTS, crestFor } from './crests.ts';

const dir = join(import.meta.dirname, '../../public/crests');

describe('the warband crests', () => {
  it('has a crest for every warband of the data', () => {
    expect(Object.keys(data.WARBANDS).filter((k) => !CRESTS[k])).toEqual([]);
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
    expect(crestFor('nope')).toBeUndefined();
    expect(crestFor(undefined)).toBeUndefined();
  });
});
