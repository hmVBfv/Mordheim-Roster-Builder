/* Every warband of the data has its crest, every crest is used, and every file exists. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { data } from '../test/data.ts';
import { CRESTS, LORE_CRESTS, SPARE_CRESTS, SUBTYPE_CRESTS, crestFor } from './crests.ts';

const dir = join(import.meta.dirname, '../../public/crests');

/* The alpha of the four corners of a palette PNG (tRNS holds the alpha of each palette entry). */
function cornerAlphas(file: string): number[] {
  const png = readFileSync(file);
  const chunks: Record<string, Buffer[]> = {};
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) {
    (chunks[png.toString('latin1', at + 4, at + 8)] ??= []).push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  }
  const head = chunks.IHDR![0]!;
  const [width, height] = [head.readUInt32BE(0), head.readUInt32BE(4)];
  expect([head[8], head[9], head[12]], `${file}: 8-bit palette, not interlaced`).toEqual([8, 3, 0]);
  const raw = inflateSync(Buffer.concat(chunks.IDAT!));
  const rows: Uint8Array[] = [];
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (width + 1)]!;
    const row = new Uint8Array(width);
    for (let x = 0; x < width; x++) {
      const a = x ? row[x - 1]! : 0,
        b = y ? rows[y - 1]![x]! : 0,
        c = x && y ? rows[y - 1]![x - 1]! : 0;
      const p = a + b - c,
        pa = Math.abs(p - a),
        pb = Math.abs(p - b),
        pc = Math.abs(p - c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      row[x] = raw[y * (width + 1) + 1 + x]! + [0, a, b, (a + b) >> 1, paeth][filter]!;
    }
    rows.push(row);
  }
  const alpha = chunks.tRNS?.[0];
  return [rows[0]![0]!, rows[0]![width - 1]!, rows[height - 1]![0]!, rows[height - 1]![width - 1]!].map(
    (i) => alpha?.[i] ?? 255,
  );
}

describe('the warband crests', () => {
  it('has no ground of its own: the card or page of the theme shows around the banner', () => {
    const boxed = readdirSync(dir).filter((f) => cornerAlphas(join(dir, f)).some((a) => a !== 0));
    expect(boxed).toEqual([]);
  });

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
    const used = new Set([
      ...Object.values(CRESTS),
      ...Object.values(SUBTYPE_CRESTS).flatMap((s) => Object.values(s)),
      ...SPARE_CRESTS,
    ]);
    for (const slug of used) expect(existsSync(join(dir, `${slug}.png`)), slug).toBe(true);
    expect(
      readdirSync(dir)
        .map((f) => f.replace(/\.png$/, ''))
        .filter((f) => !used.has(f)),
    ).toEqual([]);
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
    const lore = JSON.parse(readFileSync(join(import.meta.dirname, '../../../data/lore.json'), 'utf8')) as {
      LORE: { id: string }[];
    };
    const ids = new Set(lore.LORE.map((e) => e.id));
    for (const [id, slug] of Object.entries(LORE_CRESTS)) {
      expect(ids.has(id), id).toBe(true);
      expect(existsSync(join(dir, `${slug}.png`)), slug).toBe(true);
    }
  });
});
