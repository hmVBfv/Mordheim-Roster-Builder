/* Who stood in a battle and what became of the casualties, for the AI pack (C1): read from a warband's own states, made by the actions a
   player takes. */
import { beforeAll, describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { CastRow, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);
const SERVER = 'battle-on-the-server';
const names = (rows: CastRow[]) => rows.map((r) => r.name);

/** A band with a Captain, two Champions (one still laid up from an earlier battle), a group of three with one named man and an Ogre, after
    battle 2 of its campaign. */
function played() {
  let s: WarbandState = core.newWarband(data, 'merc');
  for (const u of ['capt', 'champ', 'champ', 'warr']) s = core.addUnit(ctx(s), u);
  const [capt, champ, away, group] = s.models.map((m) => m.uid) as [number, number, number, number];
  s = core.setQty(ctx(s), group, 3);
  s = core.hireHS(ctx(s), 'ogre', 'hs1');
  s = structuredClone(s);
  Object.assign(s, { name: 'Silver Caravan', campaign: { on: true, round: 1, districts: {} } });
  Object.assign(s.models[0]!, {
    name: 'Ulrich',
    profile: { name_de: 'Ulrich der Graue', name_en: 'Ulrich the Grey' },
    skills: ['Mighty Blow'],
  });
  s.models[1]!.name = 'Karl';
  s.models[3]!.names = ['', 'Otto', ''];
  // battle 1: everybody fights, one Champion is hurt
  s = core.addBattle(ctx(s), { round: 1, outcome: 'Defeat' });
  s = core.injure(ctx(s), away, { hero: { code: '35', games: 2 } });
  s = core.injure(ctx(s), capt, { hero: { code: '22' } });
  s = core.countBattle(ctx(s), (s.campaign!.battles as { id: number }[])[0]!.id);
  s = core.advanceRound(ctx(s), '2026-12-01');
  // battle 2
  s = core.addBattle(ctx(s), { round: 2, outcome: 'Victory' });
  const battle = (s.campaign!.battles as { id: number }[]).at(-1)!.id;
  s = core.editBattle(ctx(s), battle, { serverId: SERVER });
  const down = (
    victim: Record<string, unknown>,
    attacker: Record<string, unknown> = { name: 'Grot', wb: 'skaven' },
  ) => {
    s = core.addCasualty(ctx(s), { victim, attacker, battleId: battle } as core.CasualtyInput);
    return s.campaign!.casualties!.at(-1)!.id;
  };
  const cas = {
    capt: down({ uid: capt, name: 'Ulrich' }),
    otto: down({ uid: group, name: 'Otto' }),
    third: down({ uid: group, name: 'Warrior 3' }),
    ogre: down({ uid: null, name: 'Ogre Bodyguard', hireUid: 'hs1' }),
    enemy: down({ uid: null, name: 'Grot', wb: 'skaven' }, { uid: champ, name: 'Karl' }),
  };
  s = core.injure(
    ctx(s),
    capt,
    {
      hero: {
        code: '16-21',
        dice: 16,
        more: [
          { code: '35', games: 2 },
          { code: '56', d6: 1, hates: 'Grot' },
        ],
      },
    },
    { casualtyId: cas.capt },
  );
  s = core.injure(ctx(s), group, { d6: 2, member: 1 }, { casualtyId: cas.otto });
  s = core.injure(ctx(s), group, { d6: 4, member: 1 }, { casualtyId: cas.third });
  s = core.resolveCasualtyRoll(ctx(s), cas.ogre, '3-6', 4);
  s = core.countBattle(ctx(s), battle);
  s = core.addEffect(ctx(s), { kind: 'model', uid: group, man: 0 }, { key: 'nurgles-rot' });
  s = core.addUnit(ctx(s), 'young');
  return { s, capt, champ, away, group, cas };
}

describe('castOf', () => {
  let p: ReturnType<typeof played>;
  let rows: CastRow[];
  const row = (name: RegExp) => rows.find((r) => name.test(r.name))!;
  beforeAll(() => {
    p = played();
    rows = core.castOf(data, p.s, 2);
  });
  it('lists Heroes, Henchmen, the hired, then who fell in the battle', () => {
    expect(names(rows)).toEqual([
      'Ulrich',
      'Karl',
      'Champion',
      'Youngblood',
      'Warrior (2 men)',
      'Ogre Bodyguard',
      'Otto',
    ]);
  });

  it('a Hero: what he is, what he bears and knows, his injuries with their effect, his record and his canon names', () => {
    expect(row(/Ulrich/)).toEqual({
      uid: p.capt,
      name: 'Ulrich',
      what: 'Mercenary Captain · leader · Hero',
      arms: 'Dagger · Mighty Blow',
      carries: 'Leg Wound (-1 M) · Bitter Enmity (hates Grot)',
      record: '2nd battle · down twice',
      canon: { de: 'Ulrich der Graue', en: 'Ulrich the Grey' },
      unnamed: 0,
    });
    expect(row(/Karl/).record).toBe('2nd battle · 1 put out of action');
  });

  it('a group: how many men, who of them has a name, an effect of one man by his name', () => {
    expect(row(/2 men/)).toMatchObject({
      uid: p.group,
      what: 'Warrior · Henchmen',
      carries: "Warrior 1: Nurgle's Rot",
      unnamed: 2,
    });
    const s = structuredClone(p.s);
    s.models.find((m) => m.uid === p.group)!.names = ['', 'Ulf'];
    const group = core.castOf(data, s, 2).find((r) => /men/.test(r.name))!;
    expect(group).toMatchObject({ name: 'Warrior (2 men, among them Ulf)', unnamed: 1 });
  });

  it('a Hired Sword: his entry, the arms he chose, his record by his own id', () => {
    expect(row(/Ogre/)).toMatchObject({
      uid: 'hs1',
      what: 'Ogre Bodyguard · Hired Sword',
      arms: 'Two hand weapons (Swords/Axes/Clubs, any mix), Light Armour',
      record: '2nd battle · down once',
      unnamed: 1,
    });
  });

  it('who fell in the battle stays in the list; who fell in another one does not', () => {
    expect(row(/Otto/)).toMatchObject({
      uid: p.group,
      what: 'Warrior · Henchmen',
      record: '2nd battle · down once · fell in this battle',
      unnamed: 0,
    });
    expect(names(core.castOf(data, p.s, 1))).not.toContain('Otto');
  });

  it('who sat it out says so, and so does who joined only after it', () => {
    expect(row(/Champion/).record).toBe('down once · sat this battle out');
    expect(row(/Youngblood/).record).toBe('joined after this battle');
  });

  it('in a state of a later stage the counters are left out: they belong to another battle', () => {
    const later = core.advanceRound(ctx(p.s), '2026-12-20');
    const karl = core.castOf(data, later, 2).find((r) => r.name === 'Karl')!;
    expect(karl.record).toBe('1 put out of action');
  });

  it('a slain Hired Sword is named with his entry, though the roster has nothing left of him', () => {
    const s = structuredClone(p.s);
    s.hired![0]!.name = 'Grumm';
    const c = s.campaign!.casualties!.find((x) => x.id === p.cas.ogre)!;
    Object.assign(c, { result: 'dead', code: '1-2', injury: { d6: 1 } });
    c.victim.name = 'Grumm';
    const gone = core.injure(ctx(s), 'hs1', { d6: 1 });
    expect(core.castOf(data, gone, 2).find((r) => r.name === 'Grumm')).toEqual({
      uid: 'hs1',
      name: 'Grumm',
      what: 'Ogre Bodyguard · Hired Sword',
      arms: '',
      carries: '',
      record: 'down once · fell in this battle',
      unnamed: 0,
    });
  });

  it('a wizard with his spells, a mutant with his gifts, a promoted Henchman; a long list is cut at 120 characters', () => {
    let s: WarbandState = core.newWarband(data, 'possessed');
    for (const u of ['mag', 'mut', 'breth']) s = core.addUnit(ctx(s), u);
    s = structuredClone(s);
    const [magister, mutant, brother] = s.models as [core.Model, core.Model, core.Model];
    magister.spells = [{ name: core.spellLabel(data.SPELLS.chaosRituals!.spells[2]![0]) }];
    mutant.mut = ['Cloven Hooves', 'Cloven Hooves'];
    mutant.skills = Array.from({ length: 12 }, () => 'Strike to Injure');
    brother.promoted = true;
    const cast = core.castOf(data, s, 0);
    expect(cast[0]!.arms).toMatch(/wizard \(Chaos Rituals: .+\)$/);
    expect(cast[1]!.arms).toHaveLength(121);
    expect(cast[1]!.arms.endsWith('…')).toBe(true);
    mutant.skills = [];
    expect(core.castOf(data, s, 0)[1]!.arms).toMatch(/2× Cloven Hooves$/);
    expect(cast[2]!.what).toMatch(/ · Hero · promoted$/);
  });

  it('prayers are no wizardry', () => {
    let s: WarbandState = core.newWarband(data, 'wh');
    s = core.addUnit(ctx(s), 'priest');
    expect(core.castOf(data, s, 0)[0]!.arms).toMatch(/Prayers of Sigmar/);
    expect(core.castOf(data, s, 0)[0]!.arms).not.toContain('wizard');
  });

  it('knows whose profile holds something: a hero, a Hired Sword, one who fell – not an empty one', () => {
    const s = structuredClone(played().s);
    s.models[1]!.profile = {};
    s.hired![0]!.profile = { voice: 'hungry' };
    const told = core.profiled(s);
    expect(told.has(s.models[0]!.uid)).toBe(true);
    expect(told.has(s.models[1]!.uid)).toBe(false);
    expect(told.has(s.hired![0]!.uid)).toBe(true);
  });

  it('names the leader', () => {
    expect(core.leaderName(data, p.s)).toBe('Ulrich');
    expect(core.leaderName(data, core.newWarband(data, 'merc'))).toBe('');
  });
});

describe('the warband as it stands today, for the whole campaign (C6)', () => {
  it('castOf without a battle: who is there, with all he has done so far, and nobody who fell', () => {
    const { s } = played();
    const rows = core.castOf(data, s, null);
    expect(names(rows)).toEqual(['Ulrich', 'Karl', 'Champion', 'Youngblood', 'Warrior (2 men)', 'Ogre Bodyguard']);
    expect(rows.map((r) => r.record)).toEqual([
      '2 battles · down twice',
      '2 battles · 1 put out of action',
      '1 battle · down once',
      '',
      // the group is counted as one, Otto's fall with it
      '2 battles · down twice',
      '2 battles · down once',
    ]);
    // the counters run on with the campaign: here they are the warband's own
    expect(core.castOf(data, core.advanceRound(ctx(s), '2026-12-02'), null)[0]!.record).toBe('2 battles · down twice');
    expect(rows.every((r) => r.first === undefined)).toBe(true);
  });

  it('obituaries: all the dead from the warband’s own records, in the words of the battle’s facts', () => {
    const { s, champ } = played();
    expect(core.obituaries(data, s)).toEqual([
      {
        uid: s.fallen![0]!.m.uid,
        name: 'Otto',
        text: 'Otto (Warrior) fell in their 2nd battle; they had put 0 out of action. Slain by Grot.',
      },
    ]);
    // a Hero with a deed to his name, by nobody known, in the next battle; one from before the app
    let t = core.advanceRound(ctx(s), '2026-12-02');
    t = core.addCasualty(ctx(t), {
      victim: { uid: champ, name: 'Karl' },
      attacker: { name: '' },
      battleId: null,
    } as unknown as core.CasualtyInput);
    t = core.injure(ctx(t), champ, { hero: { code: '11-15' } }, { casualtyId: t.campaign!.casualties!.at(-1)!.id });
    t = structuredClone(t);
    t.fallen!.unshift({ kind: 'hero', m: { ...structuredClone(s.models[1]!), uid: 99, name: 'Old Hans' } });
    expect(core.obituaries(data, t).map((o) => o.text)).toEqual([
      'Old Hans (Champion) fell; no record says how.',
      expect.stringContaining('Otto (Warrior) fell in their 2nd battle'),
      'Karl (Champion) fell in their 2nd battle; they had put 1 out of action. Slain by an unknown hand.',
    ]);
  });
});

describe('casualtyOutcomes', () => {
  const of = (s: WarbandState, victims: { uid?: number | null; name: string }[], id = SERVER) =>
    core.casualtyOutcomes(s, id, victims);

  it('tells what became of each, in the order asked for: a Hero, two men of one group, a Hired Sword', () => {
    const { s, capt, group } = played();
    expect(
      of(s, [
        { uid: group, name: 'Warrior 3' },
        { uid: capt, name: 'Ulrich' },
        { name: 'Ogre Bodyguard' },
        { uid: group, name: 'Otto' },
      ]),
    ).toEqual([
      '4 – fought on',
      '16 – Multiple Injuries: Deep Wound (misses 2 games), Bitter Enmity (hates Grot)',
      '4 – fought on',
      '2 – dead',
    ]);
  });

  it('a man renamed since is found by his uid; somebody the record does not know has a dash', () => {
    const { s, capt } = played();
    expect(of(s, [{ uid: capt, name: 'The old Captain' }, { name: 'Silver Caravan' }])).toEqual([
      expect.stringMatching(/^16 – /),
      '–',
    ]);
  });

  it('before the aftermath, and before his roll, nothing is rolled yet', () => {
    const { s, champ, capt } = played();
    expect(of(s, [{ uid: capt, name: 'Ulrich' }], 'another battle')).toEqual(['not rolled yet']);
    const open = core.addCasualty(ctx(s), {
      victim: { uid: champ, name: 'Karl' },
      battleId: s.campaign!.casualties!.at(-1)!.battleId!,
    });
    expect(of(open, [{ uid: champ, name: 'Karl' }])).toEqual(['not rolled yet']);
  });

  it('a Full Recovery, a capture with its end, a death on the chart, a record without the die', () => {
    const c = (x: Partial<core.Casualty>) => core.outcomeText({ note: '', detail: '', ...x } as core.Casualty);
    const hero = (code: string, dice: number, detail: string, result: string) =>
      c({ victim: { uid: 1 } as never, result, code, detail, injury: { hero: { code, dice } } });
    expect(hero('41-55', 45, 'Full Recovery', 'recovered')).toBe('45 – Full Recovery');
    expect(hero('61', 61, 'Captured, then ransomed for 40 gc', 'injured')).toBe(
      '61 – Captured, then ransomed for 40 gc',
    );
    expect(hero('61', 61, 'Captured, but freed from the Gaol: Full Recovery', 'recovered')).toBe(
      '61 – Captured, but freed from the Gaol: Full Recovery',
    );
    expect(hero('11-15', 12, 'Dead', 'dead')).toBe('12 – dead');
    expect(
      hero(
        '16-21',
        21,
        'Multiple Injuries: Sold to the Pits: lost the fight, weapons and armour gone; then Arm Wound: misses the next game; Leg Wound',
        'injured',
      ),
    ).toBe(
      '21 – Multiple Injuries: Sold to the Pits (lost the fight, weapons and armour gone; then Arm Wound: misses the next game), Leg Wound',
    );
    expect(c({ victim: { uid: null, hireUid: 'h' } as never, result: 'recovered', code: '3-6' })).toBe('fought on');
    expect(c({ victim: { uid: 3 } as never, result: 'injured' })).toBe('injured');
  });
});
