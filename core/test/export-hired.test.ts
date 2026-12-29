/* The readable text lists every warrior of the warband: its sections add up to
   the header, and every Hired Sword and Dramatis Persona in the data is named
   with what he costs, counts and carries. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: core.WarbandState) => core.ctxOf(data, s);

function warband(): core.WarbandState {
  let s = core.newWarband(data, 'merc');
  s = core.addUnit(ctx(s), 'capt');
  s = core.addUnit(ctx(s), 'warr');
  return core.setQty(ctx(s), s.models[1]!.uid, 2);
}

/** Rating and gc of every section, added up, against the header line. */
function sums(text: string) {
  const lines = text.split('\n');
  const head = /\[(\d+) Warband Rating, (-?\d+) gc\]/.exec(lines[0]!)!;
  let rating = 0;
  let gc = 0;
  for (const l of lines) {
    const m = /^## .*\[(?:(\d+) Warband Rating, )?(-?\d+) gc\]$/.exec(l);
    if (!m) continue;
    rating += Number(m[1] ?? 0);
    gc += Number(m[2]);
  }
  return { sections: [rating, gc], header: [Number(head[1]), Number(head[2])] };
}

const each = [
  ...Object.keys(data.HIREDSWORDS).map((key) => ({ kind: 'hired' as const, key, e: data.HIREDSWORDS[key]! })),
  ...Object.keys(data.DRAMATIS).map((key) => ({ kind: 'dp' as const, key, e: data.DRAMATIS[key]! })),
];

describe('hired warriors in the readable text', () => {
  it('there are some of both kinds to check', () => {
    expect(Object.keys(data.HIREDSWORDS).length).toBeGreaterThan(20);
    expect(Object.keys(data.DRAMATIS).length).toBeGreaterThan(3);
  });

  it.each(each)('$kind $key is named and counted', ({ kind, key, e }) => {
    const s = { ...warband(), [kind]: [{ key, uid: 'x1', exp: 3, name: 'Grimbald' }] };
    const text = core.buildText(ctx(s));
    const at = text.split('\n').find((l) => l.startsWith(`${e.name} „Grimbald“`));
    expect(at, e.name).toBeDefined();
    expect(text).toContain(kind === 'hired' ? '## Hired Swords [' : '## Dramatis Personae [');
    const { sections, header } = sums(text);
    expect(sections).toEqual(header);
    expect(at).toContain(`Warband Rating`);
    expect(at).toContain('Equipment: ');
  });

  it('gives fee, rating, upkeep, experience, skills, the weapons chosen and extra gear', () => {
    let s = warband();
    s = core.hireHS(ctx(s), 'ogre');
    const uid = s.hired![0]!.uid;
    s = core.setHsExp(ctx(s), uid, 5);
    s = core.addHsSkill(ctx(s), uid, 'Mighty Blow');
    const e = data.HIREDSWORDS.ogre!;
    const opt = e.opts!.choices[1]!;
    s = core.setHsOption(ctx(s), uid, opt);
    const line = core
      .buildText(ctx(s))
      .split('\n')
      .find((l) => l.startsWith(e.name))!;
    expect(line).toContain(`[${core.hsHireCost(ctx(s), 'ogre')} gc, ${e.rating! + 5} Warband Rating]`);
    expect(line).toContain(`Upkeep: ${core.hsUpkeepFor(ctx(s), 'ogre')} gc`);
    expect(line).toContain('5× Experience');
    expect(line).toContain('Skills: Mighty Blow');
    expect(line).toContain(opt);
  });

  it('counts what a Hired Sword bought under the house rule', () => {
    let s = warband();
    s = { ...s, house: { ...core.houseDefaults(), hsEquip: true } };
    s = core.hireHS(ctx(s), 'ogre');
    s = core.setHsEq(ctx(s), s.hired![0]!.uid, 'Dolch', 1);
    const text = core.buildText(ctx(s));
    const { sections, header } = sums(text);
    expect(sections).toEqual(header);
  });

  it('imports back with its hired warriors', () => {
    let s = warband();
    s = core.hireHS(ctx(s), 'ogre');
    const back = core.readSaveText(data, core.buildText(ctx(s)));
    expect(back.ok && back.state.hired?.map((h) => h.key)).toEqual(['ogre']);
  });
});
