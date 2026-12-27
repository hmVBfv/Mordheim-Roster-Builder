/* Reports #279 and #280 (Rob, 27.12.2026): a mutation, a Blessing of Nurgle or the Mark's gift to the leader that changes him for good is
   counted into the profile; an extra attack a mutation gives at other values or without a weapon shows like the Saurus bite ("2+1"); and
   what a warrior has is named wherever he is written out, not only in the readable text. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
const model = (s: core.WarbandState, uid: number) => s.models.find((m) => m.uid === uid)!;

/** What one copy of each mutation or blessing adds. Every entry of every set must stand here, so that a new one is looked at. */
const ADDS: Record<string, Partial<Record<core.StatKey, number>> & { bite?: number }> = {
  Dämonenseele: {},
  'Große Klaue': { bite: 1 },
  'Gespaltene Hufe': { M: 1 },
  Tentakel: {},
  Schwarzblut: {},
  Stacheln: {},
  Skorpionschwanz: { bite: 1 },
  'Zusätzlicher Arm': {},
  Scheußlich: {},
  'Strom der Verderbnis': {},
  'Nurgles Fäule': {},
  Fliegenschwarm: {},
  'Aufgeblähte Fäulnis': { M: -1, T: 1, W: 1 },
  'Mal des Nurgle': { W: 1 },
};

/** Every unit of every warband that buys from a set of mutations. */
const units = Object.entries(data.WARBANDS).flatMap(([wb, w]) =>
  w.units.filter((u) => u.mut).map((u) => [wb, u.id, u.mut!] as const),
);

function one(wb: string, unit: string, mut: string[]) {
  let s = core.newWarband(data, wb);
  s = core.addUnit(ctx(s), unit);
  const m = s.models[0]!;
  return { s: { ...s, models: [{ ...m, mut }] }, m: { ...m, mut } };
}

describe('mutations in the profile', () => {
  it('every mutation of every set is accounted for', () => {
    const all = Object.values(data.MUTSETS).flatMap((set) => set.map(([n]) => n));
    expect([...new Set(all)].filter((n) => !(n in ADDS))).toEqual([]);
  });

  it.each(units)('%s %s: counts what each of the %s set adds, per copy', (wb, unit, kind) => {
    const plain = one(wb, unit, []);
    const base = core.effProfile(ctx(plain.s), plain.m)!;
    const bite = Number(core.unitDef(ctx(plain.s), unit)!.bite) || 0;
    for (const [name] of data.MUTSETS[kind]!)
      for (const n of [1, 2]) {
        const { s, m } = one(wb, unit, Array<string>(n).fill(name));
        const p = core.effProfile(ctx(s), m)!;
        const add = ADDS[name]!;
        for (const k of core.STATS)
          expect([name, k, p[k]]).toEqual([name, k, add[k] ? Number(base[k]) + add[k] * n : base[k]]);
        const extra = bite + (add.bite ?? 0) * n;
        expect([name, core.aDisp(ctx(s), m, p)]).toEqual([name, extra ? `${p.A}+${extra}` : p.A]);
      }
  });

  it('a Hero with the Mutant skill counts them as well', () => {
    let s = core.newWarband(data, 'beastmen');
    s = core.addUnit(ctx(s), 'chief');
    const uid = s.models[0]!.uid;
    const before = core.effProfile(ctx(s), model(s, uid))!;
    s = core.addSkillFromList(ctx(s), uid, 'Mutant');
    s = core.setMutationCount(ctx(s), uid, 'Gespaltene Hufe', 1);
    expect(core.effProfile(ctx(s), model(s, uid))!.M).toBe(Number(before.M) + 1);
  });

  it('the Blessing of Onogal gives the Chieftain who took the Mark +1 Toughness, and nobody else', () => {
    let s = core.newWarband(data, 'maraudersofchaos');
    for (const u of ['chieftain', 'seer']) s = core.addUnit(ctx(s), u);
    const [chief, seer] = s.models.map((m) => m.uid) as [number, number];
    const t = (x: core.WarbandState, uid: number) => core.effProfile(ctx(x), model(x, uid))!.T as number;
    const [c0, s0] = [t(s, chief), t(s, seer)];
    s = core.setMark(ctx(s), 'crow');
    expect(t(s, chief)).toBe(c0);
    s = core.setCaster(ctx(s), chief, true);
    expect([t(s, chief), t(s, seer)]).toEqual([c0 + 1, s0]);
    expect(core.dispMod(ctx(s), model(s, chief)).T).toBe(1);
    for (const [mark] of data.MARAUDER_MARKS.filter(([k]) => k !== 'crow'))
      expect([mark, t(core.setCaster(ctx(core.setMark(ctx(s), mark)), chief, true), chief)]).toEqual([mark, c0]);
  });
});

describe('mutations are named wherever a warrior is written out', () => {
  const band = () => {
    let s: core.WarbandState = one('possessed', 'mut', ['Große Klaue', 'Gespaltene Hufe', 'Gespaltene Hufe']).s;
    s = core.addUnit(ctx(s), 'poss');
    return s;
  };

  it('on the Tabletop Simulator card, with their rules', () => {
    const s = band();
    const text = core.ttsText(ctx(s), s.models[0]!);
    expect(text).toContain('A 1+1');
    expect(text).toContain('• Great Claw: One arm ends in');
    expect(text).toContain('• Cloven Hooves ×2: +1 Movement.');
  });

  it('on the official roster sheet, for Heroes and Henchmen', async () => {
    const s = band();
    let rats = core.newWarband(data, 'moulder');
    rats = core.addUnit(ctx(rats), 'ratogre');
    for (const [x, names] of [
      [s, ['Great Claw', 'Cloven Hooves ×2']],
      [{ ...rats, models: [{ ...rats.models[0]!, mut: ['Gespaltene Hufe'] }] }, ['Cloven Hooves']],
    ] as const) {
      const drawn: string[] = [];
      const font = { widthOfTextAtSize: (t: string, size: number) => t.length * size * 0.5 };
      const lib = {
        PDFDocument: {
          load: async () => ({}),
          create: async () => ({
            embedFont: async () => font,
            copyPages: async (_: unknown, idx: number[]) =>
              idx.map(() => ({ drawText: (t: string) => drawn.push(t), drawRectangle: () => {} })),
            addPage: () => {},
            save: async () => new Uint8Array(),
          }),
        },
        StandardFonts: { Helvetica: 'Helvetica', HelveticaBold: 'Helvetica-Bold' },
        rgb: () => ({}),
      } as unknown as Parameters<typeof core.buildOfficialSheet>[1];
      await core.buildOfficialSheet(ctx(x as core.WarbandState), lib, new Uint8Array());
      const all = drawn.join(' ');
      for (const n of names) expect(all).toContain(n);
    }
  });

  it('in the template of an opponent made from him', () => {
    const t = core.warriorTemplates(ctx(band()), 'w-1', 'The Coven')[0]!;
    expect(t.profile.A).toBe('1+1');
    expect(t.rules).toContain('Great Claw: One arm ends in');
  });
});
