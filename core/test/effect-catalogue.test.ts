/* The effects added to the catalogue (Rob, 28.12.2026): whom each can strike, who is immune, what it changes and what it asks to be rolled. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
const d6 = (...value: number[]): core.Rolled => ({ value, by: 'entered' });
const def = (key: string) => core.effectDef(data, key)!;

/** A warband of these units, one of each. */
function band(wb: string, ...units: string[]): core.WarbandState {
  return units.reduce((s, u) => core.addUnit(ctx(s), u), core.newWarband(data, wb));
}
const at = (s: core.WarbandState, unit: string): core.EffectTarget => ({
  kind: 'model',
  uid: s.models.find((m) => m.uid_def === unit)!.uid,
});
const problem = (s: core.WarbandState, unit: string, key: string, mod?: core.Mods) =>
  core.addEffectProblem(ctx(s), at(s, unit), { key, ...(mod ? { mod } : {}) });
const add = (s: core.WarbandState, unit: string, key: string, mod?: core.Mods, round = 1) => {
  expect(problem(s, unit, key, mod)).toBeNull();
  return core.addEffect(ctx(s), at(s, unit), { key, ...(mod ? { mod } : {}) }, round);
};
const profile = (s: core.WarbandState, unit: string) =>
  core.effProfile(
    ctx(s),
    s.models.find((m) => m.uid_def === unit)!,
  )! as Record<string, number>;
const effects = (s: core.WarbandState) => core.allEffects(s).map((x) => x.effect);
const due = (s: core.WarbandState, round = 1) => core.effectTestsDue(ctx(s), round);
const traits = (key: string) => core.effectTraits(data, { id: 1, key });

const FITS = 'This effect does not fit here.';

describe('whom an effect can strike', () => {
  it('names only units and hired ones that exist', () => {
    const lists = [...Object.values(data.CREATURES), ...data.LASTING_EFFECTS.map((d) => d.for?.units ?? [])].flat();
    const hires = { ...data.HIREDSWORDS, ...data.DRAMATIS };
    for (const entry of lists) {
      const [wb, key] = entry.split('/') as [string, string];
      const unit = data.WARBANDS[wb]?.units.some((u) => u.id === key);
      expect(unit || (key in hires && (wb === '*' || wb in data.WARBANDS)), entry).toBe(true);
    }
  });

  it('knows every unit whose own rules call it Undead or a Daemon', () => {
    const says = (sp: string | undefined, name: string) =>
      new RegExp(`${name} are \\w+ Undead creatures|(^|\\. )Undead[.,:]`, 'i').test(sp ?? '')
        ? 'undead'
        : /Daemon(ic Instability|:| \()/.test(sp ?? '')
          ? 'daemon'
          : null;
    let seen = 0;
    for (const [wb, w] of Object.entries(data.WARBANDS))
      for (const u of w.units) {
        const kind = says(u.sp, '\\w+( \\w+)?');
        if (!kind) continue;
        seen++;
        expect(data.CREATURES[kind], `${wb}/${u.id}`).toContain(`${wb}/${u.id}`);
      }
    expect(seen).toBeGreaterThan(10);
  });

  it("keeps Nurgle's Rot from the Undead, Daemons and the Possessed, warrior by warrior", () => {
    const undead = band('undead', 'vamp', 'necro', 'dreg', 'zombie', 'ghoul', 'wolf');
    for (const u of ['vamp', 'zombie', 'wolf'])
      expect(problem(undead, u, 'nurgles-rot'), u).toBe('The Undead are immune.');
    for (const u of ['necro', 'dreg', 'ghoul']) expect(problem(undead, u, 'nurgles-rot'), u).toBeNull();
    const cult = band('possessed', 'mag', 'poss', 'mut');
    expect(problem(cult, 'poss', 'nurgles-rot')).toBe('The Possessed are immune.');
    for (const u of ['mag', 'mut']) expect(problem(cult, u, 'nurgles-rot'), u).toBeNull();
    expect(problem(band('carnival', 'plaguebearer'), 'plaguebearer', 'nurgles-rot')).toBe('Daemons are immune.');
    const hired = core.hireHS(ctx(band('restless', 'liche')), 'bonegoliath', 'h1');
    const goliath: core.EffectTarget = { kind: 'hire', uid: hired.hired![0]!.uid };
    expect(core.addEffectProblem(ctx(hired), goliath, { key: 'nurgles-rot' })).toBe('The Undead are immune.');
    expect(core.addEffectProblem(ctx(hired), goliath, { key: 'mandrake-root' })).toBe('The Undead are immune.');
  });

  it('passes the Rot on to the living only, and to nobody where all others are immune', () => {
    const sick = add(band('undead', 'vamp', 'dreg', 'zombie', 'ghoul'), 'dreg', 'nurgles-rot');
    const line = due(sick)[0]!;
    const to = core.passCandidates(ctx(sick), line.effectId!);
    expect(to.map((c) => c.target)).toEqual([at(sick, 'ghoul')]);
    expect(
      core.effectRollProblem(ctx(sick), 1, line.id, { roll: d6(6), passTo: core.targetKey(at(sick, 'vamp')) }),
    ).toBe('A 6 passes it on: say to whom.');
    const alone = add(band('undead', 'vamp', 'dreg', 'zombie'), 'dreg', 'nurgles-rot');
    const after = core.resolveEffectRoll(ctx(alone), 1, due(alone)[0]!.id, { roll: d6(6) });
    expect(profile(after, 'dreg').T).toBe(profile(alone, 'dreg').T! - 1);
    expect(effects(after)).toHaveLength(1);
  });

  it('keeps the curses of a Sorcerer and of a Liche to them', () => {
    expect(problem(band('blackdwarfs', 'sorcerer', 'bull'), 'sorcerer', 'curse-of-stone')).toBeNull();
    expect(problem(band('blackdwarfs', 'sorcerer', 'bull'), 'bull', 'curse-of-stone')).toBe(FITS);
    expect(problem(band('sonsofhashut', 'sorcerer'), 'sorcerer', 'curse-of-stone')).toBeNull();
    const dead = band('restless', 'liche', 'necromancer');
    for (const key of ['liche-wound-lost', 'liche-wound-gained']) {
      expect(problem(dead, 'liche', key), key).toBeNull();
      expect(problem(dead, 'necromancer', key), key).toBe(FITS);
    }
  });

  it('refuses a warrior what only a Hero can get', () => {
    const s = band('merc', 'capt', 'warr');
    for (const key of ['crone-curse', 'stone-weakened', 'surgery-stupidity', 'surgery-fear']) {
      expect(problem(s, 'warr', key, def(key).pick && { WS: -1 }), key).toBe(FITS);
      expect(problem(s, 'capt', key, def(key).pick && { WS: -1 }), key).toBeNull();
    }
  });
});

describe('special rules an effect brings', () => {
  it('Stupidity, Frenzy and Fear where the rule says so', () => {
    for (const key of ['mad-cap', 'spell-stupidity', 'surgery-stupidity'])
      expect(traits(key), key).toEqual(['Stupidity']);
    for (const key of ['chaos-icon', 'temple-of-skulls']) expect(traits(key), key).toEqual(['Frenzy']);
    expect(traits('surgery-fear')).toEqual(['Fear']);
    expect(core.buildText(ctx(add(band('merc', 'capt'), 'capt', 'chaos-icon')))).toContain('Chaos Icon (Frenzy)');
  });
});

describe('Stupidity after a magical failure', () => {
  it('is rolled for after the battle: a 1 keeps it for the next one, 2 or more ends it', () => {
    const s = add(band('sorcerous', 'magus', 'companion'), 'magus', 'spell-stupidity');
    expect(problem(s, 'companion', 'spell-stupidity')).toBe(FITS);
    expect(due(s).map((l) => [l.when, l.dice])).toEqual([['after', 1]]);
    const id = due(s)[0]!.id;
    const kept = core.resolveEffectRoll(ctx(s), 1, id, { roll: d6(1) });
    expect(effects(kept)).toHaveLength(1);
    expect(due(kept)).toEqual([]);
    expect(due(kept, 2)).toHaveLength(1);
    for (const n of [2, 6]) expect(effects(core.resolveEffectRoll(ctx(s), 1, id, { roll: d6(n) })), `${n}`).toEqual([]);
  });
});

describe('an addiction to Aberrantius Vigortia', () => {
  it('is a note on the Mad Scientist: no value, no roll', () => {
    const s = band('mastersofhorror', 'madscienti', 'hunchback');
    const ill = add(s, 'madscienti', 'aberrantius-addiction');
    expect(problem(s, 'hunchback', 'aberrantius-addiction')).toBe(FITS);
    expect(profile(ill, 'madscienti')).toEqual(profile(s, 'madscienti'));
    expect(due(ill)).toEqual([]);
  });
});

describe('a value the player picks', () => {
  it('lowers the one he names, and another the next time', () => {
    for (const key of ['crone-curse', 'stone-weakened']) {
      const s = band('merc', 'capt');
      const base = profile(s, 'capt');
      let hit = add(s, 'capt', key, { WS: -1 });
      hit = add(hit, 'capt', key, { S: -1 });
      expect(profile(hit, 'capt'), key).toEqual({ ...base, WS: base.WS! - 1, S: base.S! - 1 });
      expect(
        effects(hit).map((e) => e.mod),
        key,
      ).toEqual([{ WS: -1, S: -1 }]);
      const again = core.readSaveText(data, core.buildText(ctx(hit)));
      expect(again.ok && core.allEffects(again.state)).toEqual(core.allEffects(hit));
    }
  });

  it('asks for exactly one value the rule names, by as much as it says', () => {
    const s = band('merc', 'capt');
    for (const mod of [undefined, {}, { WS: -2 }, { WS: 1 }, { WS: -1, S: -1 }]) {
      expect(problem(s, 'capt', 'crone-curse', mod)).toBe('Say which value.');
      expect(core.addEffect(ctx(s), at(s, 'capt'), { key: 'crone-curse', mod })).toBe(s);
    }
    // the Old Crone may take a Wound or an Attack, a stone never does
    for (const mod of [{ W: -1 }, { A: -1 }]) {
      expect(problem(s, 'capt', 'crone-curse', mod)).toBeNull();
      expect(problem(s, 'capt', 'stone-weakened', mod)).toBe('Say which value.');
    }
  });

  it('may take a value to 0, not below', () => {
    let s = band('merc', 'capt');
    for (let n = profile(s, 'capt').S!; n > 0; n--) s = add(s, 'capt', 'stone-weakened', { S: -1 });
    expect(profile(s, 'capt').S).toBe(0);
    expect(problem(s, 'capt', 'stone-weakened', { S: -1 })).toBe('S cannot go below 0.');
  });
});

describe('brain surgery', () => {
  it('costs a point of Initiative, but never the last one', () => {
    let s = band('merc', 'capt');
    const base = profile(s, 'capt').I!;
    s = add(s, 'capt', 'surgery-fear');
    expect(profile(s, 'capt').I).toBe(base - 1);
    const low = core.addEffect(ctx(band('merc', 'capt')), at(s, 'capt'), {
      key: 'custom',
      name: 'Slow',
      mod: { I: 1 - base },
    });
    const mad = add(low, 'capt', 'surgery-fear');
    expect(profile(mad, 'capt').I).toBe(1);
    const e = effects(mad).find((x) => x.key === 'surgery-fear')!;
    expect([e.mod, core.effectChange(data, e)]).toEqual([undefined, 'Fear']);
  });

  it('leaves a warrior stupid once', () => {
    const s = add(band('merc', 'capt'), 'capt', 'surgery-stupidity');
    expect(problem(s, 'capt', 'surgery-stupidity')).toBe('He has it already.');
  });
});

describe('Dehydration', () => {
  const s = add(band('merc', 'capt', 'warr'), 'capt', 'dehydration');
  const line = due(s)[0]!;
  const settle = (n: number) => core.resolveEffectRoll(ctx(s), 1, line.id, { roll: d6(n) });

  it('is a Toughness test before each battle without water', () => {
    expect([line.when, line.toughness]).toEqual(['before', profile(s, 'capt').T]);
    expect(core.effectRolls(ctx(settle(1)), 1)[0]!.text).toContain('passed (rolled 1)');
    expect(due(settle(1), 2)).toHaveLength(1);
  });

  it('sends whoever fails to its own table, costs him nothing for good and is not catching', () => {
    expect(core.passCandidates(ctx(s), line.effectId!)).toEqual([]);
    for (const n of [5, 6]) {
      const after = settle(n);
      expect(core.effectRolls(ctx(after), 1)[0]!.text).toContain(
        `Toughness test failed (rolled ${n}): roll a D6 on the Dehydration table`,
      );
      expect(profile(after, 'capt')).toEqual(profile(s, 'capt'));
      expect(core.allEffects(after)).toHaveLength(1);
      expect(core.allEffects(core.undoEffectRoll(ctx(after), 1, line.id))).toEqual(core.allEffects(s));
    }
  });

  it('spares the Undead, not the living among them', () => {
    const dead = band('undead', 'vamp', 'dreg');
    expect(problem(dead, 'vamp', 'dehydration')).toBe('The Undead are immune.');
    expect(problem(dead, 'dreg', 'dehydration')).toBeNull();
  });
});

describe('the curses of The Empire in Flames', () => {
  it('say who lifts them', () => {
    for (const key of ['gingerbread-curse', 'faerie-curse'])
      for (const who of ['Pilgrims', 'Herdstone', 'Dark Priest', 'Holy Man']) expect(def(key).text, key).toContain(who);
  });
});

describe('an effect that ends by itself', () => {
  it('none of the catalogue also asks for a roll after the battle, which it might not live to see', () => {
    expect(data.LASTING_EFFECTS.filter((d) => d.lasts && d.test?.when === 'after')).toEqual([]);
  });
});

/* Who the rules let an effect strike (Rob, 29.12.2026): the Balewolf's curse takes only man-sized creatures that are not mutants
   (mordheimer.net, The Empire in Flames, Hired Swords), the amulet and the Temple of Skulls only Heroes, a drug does nothing to the Undead
   or the Possessed (mordheimer.net, Poisons and Drugs) and only an Undead or Chaotic warband can anger the faeries. */
describe('the conditions a rule sets on who can get it', () => {
  const NOT_MAN_SIZED = 'Only a man-sized creature can get it.';
  const MUTANT = 'A mutant cannot get it.';
  /** One of this unit, put on the roster without the warband's limits getting in the way. */
  const one = (wb: string, unit: string): core.WarbandState => ({
    ...core.newWarband(data, wb),
    models: [{ uid: 1, uid_def: unit, qty: 1 }],
  });
  const everyUnit = Object.entries(data.WARBANDS).flatMap(([wb, w]) => w.units.map((u) => ({ wb, u })));

  it('keeps Lycanthropy from every large creature, vehicle and animal', () => {
    const animal = /\bAnimals?\b\s*(:|\(|-)|\b(is|are) (an )?animals?\b/i;
    const tiny = ['carnival/nurgling', 'nightgoblins/snotmob', 'undead/wolf'];
    const small = everyUnit.filter(
      ({ wb, u }) =>
        u.large || u.vehicle || animal.test(u.sp ?? '') || tiny.includes(`${wb}/${u.id}`) || /^snotling/.test(u.id),
    );
    expect(small.length).toBeGreaterThanOrEqual(50);
    for (const { wb, u } of small)
      expect(problem(one(wb, u.id), u.id, 'lycanthropy'), `${wb}/${u.id}`).toBe(NOT_MAN_SIZED);
  });

  it('keeps Lycanthropy from every large Hired Sword and Dramatis Persona', () => {
    const hires = Object.entries({ ...data.HIREDSWORDS, ...data.DRAMATIS }).filter(([, e]) =>
      /Large Target|<b>Large[:.]/.test(e.sp ?? ''),
    );
    expect(hires.length).toBeGreaterThanOrEqual(4);
    for (const [key] of hires) {
      const list = key in data.HIREDSWORDS ? 'hired' : 'dp';
      const s: core.WarbandState = { ...core.newWarband(data, 'merc'), [list]: [{ key, uid: 'h1' }] };
      expect(core.addEffectProblem(ctx(s), { kind: 'hire', uid: 'h1' }, { key: 'lycanthropy' }), key).toBe(
        NOT_MAN_SIZED,
      );
    }
  });

  it('keeps Lycanthropy from mutants, and leaves it to everybody else who is man-sized', () => {
    const mutants = everyUnit.filter(({ u }) => u.mutReq && !u.large);
    expect(mutants.map(({ wb, u }) => `${wb}/${u.id}`).sort()).toEqual(['carnival/tainted', 'possessed/mut']);
    for (const { wb, u } of mutants) expect(problem(one(wb, u.id), u.id, 'lycanthropy'), u.id).toBe(MUTANT);
    const cult = band('possessed', 'mag', 'poss');
    expect(problem(cult, 'poss', 'lycanthropy')).toBeNull();
    const horned = core.toggleMutation(ctx(cult), cult.models[1]!.uid, 'Große Klaue', true);
    expect(horned.models[1]!.mut).toHaveLength(1);
    expect(problem(horned, 'poss', 'lycanthropy')).toBe(MUTANT);
    for (const [wb, unit] of [
      ['merc', 'capt'],
      ['merc', 'warr'],
      ['dwarftreasure', 'noble'],
      ['mootlanders', 'halflingwarrior'],
      ['orcmob', 'goblin'],
      ['skaven', 'adept'],
      ['undead', 'vamp'],
    ] as const)
      expect(problem(one(wb, unit), unit, 'lycanthropy'), `${wb}/${unit}`).toBeNull();
  });

  it('gives the amulet and the Temple of Skulls to Heroes only', () => {
    const s = band('merc', 'capt', 'warr');
    for (const key of ['chaos-icon', 'temple-of-skulls']) {
      expect(problem(s, 'warr', key), key).toBe(FITS);
      expect(problem(s, 'capt', key), key).toBeNull();
    }
  });

  const SIDE_EFFECTS = ['mandrake-root', 'mad-cap', 'crimson-addiction', 'crimson-initiative'];

  it('leaves no side effect of a drug on the Undead or the Possessed', () => {
    const dead = band('undead', 'vamp', 'dreg', 'zombie');
    const cult = band('possessed', 'poss', 'mag');
    for (const key of SIDE_EFFECTS) {
      for (const unit of ['vamp', 'zombie']) expect(problem(dead, unit, key), key).toBe('The Undead are immune.');
      expect(problem(dead, 'dreg', key), key).toBeNull();
      expect(problem(cult, 'poss', key), key).toBe('The Possessed are immune.');
      expect(problem(cult, 'mag', key), key).toBeNull();
    }
  });

  it('asks no drug roll of a warrior the drug does nothing to', () => {
    const base = band('undead', 'vamp', 'dreg');
    const s = {
      ...base,
      models: base.models.map((m) => ({ ...m, rare: { Alraunenwurzel: { q: 1 }, Purpurschatten: { q: 1 } } })),
    };
    const who = due(s)
      .filter((l) => l.kind === 'drug')
      .map((l) => l.target);
    expect(who).toEqual([at(s, 'dreg'), at(s, 'dreg')]);
  });

  it('lets only an Undead or Chaotic warband have the curse of the faeries', () => {
    const can = [
      ...['undead', 'restless', 'necrarchs', 'tombguardians', 'strigos', 'mastersofhorror'],
      ...[
        'possessed',
        'carnival',
        'beastmen',
        'maraudersofchaos',
        'sonsofhashut',
        'blackdwarfs',
        'cppleasures',
        'cavalcade',
      ],
    ];
    for (const wb of Object.keys(data.WARBANDS)) {
      const s = core.newWarband(data, wb);
      const why = core.addEffectProblem(ctx(s), { kind: 'warband' }, { key: 'faerie-curse' });
      expect(why, wb).toBe(can.includes(wb) ? null : FITS);
      expect(core.addEffectProblem(ctx(s), { kind: 'warband' }, { key: 'gingerbread-curse' }), wb).toBeNull();
    }
  });
});
