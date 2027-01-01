/* What the records say of a battle at a glance (C2): one case for every line, and what is read from a warband's own files for it, made by
   the actions a player takes. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { FactsCasualty, FactsInput, FactsSide, FactsWarband, WarbandRecords, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);

const records = (r: Partial<WarbandRecords> = {}): WarbandRecords => ({
  debut: [],
  fallen: [],
  returned: [],
  earlier: [],
  ...r,
});
const band = (warbandId: string, name: string, o: Partial<FactsWarband> = {}): FactsWarband => ({
  warbandId,
  name,
  outcome: '',
  rating: null,
  records: records(),
  ...o,
});
const A = band('a', 'Layout-Test Warband');
const K = band('k', 'Test Kult');
const ulrich: FactsSide = { warbandId: 'a', uid: 1, name: 'Ulrich the Grey', grade: 'hero' };
const magister: FactsSide = { warbandId: 'k', uid: 2, name: 'Magister', grade: 'hero' };
const ogre: FactsSide = { warbandId: 'k', name: 'Ogre Bodyguard', grade: 'hench' };
const brother = (name: string): FactsSide => ({ warbandId: 'k', uid: 5, name, grade: 'hench' });
const otto: FactsSide = { warbandId: 'a', uid: 3, name: 'Otto', grade: 'hench' };
const down = (victim: FactsSide, attacker: FactsSide | null, turn = 1): FactsCasualty => ({ turn, victim, attacker });
const input = (o: Partial<FactsInput> = {}): FactsInput => ({
  turns: 0,
  warbands: [A, K],
  casualties: [],
  meetings: [],
  district: null,
  ...o,
});
const facts = (o: Partial<FactsInput> = {}) => core.battleFacts(input(o));

describe('battleFacts', () => {
  it('says nothing where the records carry nothing', () => {
    expect(facts()).toEqual([]);
    expect(facts({ warbands: [] })).toEqual([]);
  });

  it('says how long the battle ran', () => {
    expect(facts({ turns: 2 })).toEqual(['The battle ran 2 turns.']);
    expect(facts({ turns: 1 })).toEqual(['The battle ran 1 turn.']);
  });

  it('names the first blood: the first casualty with an attacker, not a fall nor a blow against one’s own', () => {
    const cas = [
      down(otto, null),
      down(otto, { name: 'The surroundings', env: true }),
      down(brother('Brother 2'), magister, 1),
      down(magister, ulrich, 2),
    ];
    expect(facts({ casualties: cas })).toContain(
      'First blood: Ulrich the Grey (Layout-Test Warband) put Magister out of action in turn 2.',
    );
    expect(facts({ casualties: cas.slice(0, 3) }).join()).not.toMatch(/First blood/);
    expect(facts({ casualties: [down(magister, { name: 'Grot' })] })).toContain(
      'First blood: Grot put Magister out of action in turn 1.',
    );
    expect(facts({ casualties: [down({ warbandId: 'k', name: 'Test Kult' }, ulrich)] })).toContain(
      'First blood: Ulrich the Grey (Layout-Test Warband) put someone of Test Kult out of action in turn 1.',
    );
  });

  it('names whoever put two or more out of action', () => {
    const cas = [down(otto, ogre), down(ulrich, ogre), down(brother('Brother'), ulrich)];
    expect(facts({ casualties: cas }).filter((l) => /put \d/.test(l))).toEqual(['Ogre Bodyguard put 2 out of action.']);
    // "someone of" a warband is nobody in particular, twice or not
    const some: FactsSide = { warbandId: 'k', name: 'Test Kult' };
    expect(facts({ casualties: [down(otto, some), down(ulrich, some)] }).join()).not.toMatch(/put 2/);
  });

  it('tells an underdog’s win from the numbers it went in with', () => {
    const w = (kult: number | null, outcome = 'victory') => [
      { ...A, rating: 94, outcome: 'defeat' },
      { ...K, rating: kult, outcome },
    ];
    expect(facts({ warbands: w(76) })).toContain('Test Kult won from 18 rating points below (76 against 94).');
    expect(facts({ warbands: w(93) })).toContain('Test Kult won from 1 rating point below (93 against 94).');
    expect(facts({ warbands: w(94) })).toEqual([]);
    expect(facts({ warbands: w(120) })).toEqual([]);
    expect(facts({ warbands: w(null) })).toEqual([]);
    expect(facts({ warbands: w(76, 'draw') })).toEqual([]);
  });

  it('says who routed, with the turn where the protocol has it', () => {
    expect(facts({ warbands: [{ ...A, outcome: 'routed' }, K] })).toContain('Layout-Test Warband routed.');
    expect(facts({ warbands: [{ ...A, outcome: 'routed', routTurn: 2 }, K] })).toContain(
      'Layout-Test Warband routed in turn 2.',
    );
  });

  it('counts the meetings of the two', () => {
    const before = { outcomes: { a: 'victory', k: 'defeat' } };
    expect(facts({ meetings: [before] })).toEqual([
      'Second meeting of the two; so far Layout-Test Warband 1 win, Test Kult 0.',
    ]);
    expect(facts({ meetings: [{ outcomes: { a: 'defeat', k: 'victory' } }, before, before] })).toEqual([
      'Fourth meeting of the two; so far Layout-Test Warband 2 wins, Test Kult 1.',
    ]);
    // a battle one of them missed is no meeting
    expect(facts({ meetings: [{ outcomes: { a: 'victory', x: 'defeat' } }] })).toEqual([]);
  });

  it('counts the same two again from whichever records know more', () => {
    const cas = [down(magister, ulrich)];
    const byVictim = [down(magister, { uid: null, name: 'Ulrich the Grey' })];
    const line = 'Ulrich the Grey has now put Magister out of action 2 times.';
    expect(facts({ casualties: cas, warbands: [A, { ...K, records: records({ earlier: byVictim }) }] })).toContain(
      line,
    );
    const byAttacker = [down({ uid: null, name: 'Magister' }, ulrich), down({ uid: null, name: 'Magister' }, ulrich)];
    expect(facts({ casualties: cas, warbands: [{ ...A, records: records({ earlier: byAttacker }) }, K] })).toContain(
      'Ulrich the Grey has now put Magister out of action 3 times.',
    );
    expect(facts({ casualties: cas }).join()).not.toMatch(/has now put/);
  });

  it('marks the 3rd, 5th and 10th enemy of a campaign', () => {
    const earlier = (n: number) => Array.from({ length: n }, () => down({ uid: null, name: 'Someone' }, ulrich));
    const after = (n: number, now = 1) =>
      facts({
        casualties: Array.from({ length: now }, () => down(magister, ulrich)),
        warbands: [{ ...A, records: records({ earlier: earlier(n) }) }, K],
      }).filter((l) => /in this campaign/.test(l));
    expect(after(4)).toEqual(['Ulrich the Grey’s 5th enemy out of action in this campaign.']);
    expect(after(2)).toEqual(['Ulrich the Grey’s 3rd enemy out of action in this campaign.']);
    expect(after(9)).toEqual(['Ulrich the Grey’s 10th enemy out of action in this campaign.']);
    expect(after(3)).toEqual([]);
    // two marks passed at once: the higher one
    expect(after(2, 3)).toEqual(['Ulrich the Grey’s 5th enemy out of action in this campaign.']);
    // without his warband's files nobody knows what he did before
    expect(
      facts({
        casualties: [down(magister, ulrich), down(magister, ulrich), down(magister, ulrich)],
        warbands: [{ ...A, records: null }, K],
      }).join(),
    ).not.toMatch(/in this campaign/);
  });

  it('names those who fought their first battle', () => {
    expect(
      facts({
        warbands: [
          { ...A, records: records({ debut: ['Youngblood'] }) },
          { ...K, records: records({ debut: ['Brethren'] }) },
        ],
      }),
    ).toEqual(['First battle for Youngblood and Brethren.']);
  });

  it('remembers each who fell', () => {
    const fallen: core.FactsFallen = {
      uid: 3,
      name: 'Otto',
      grade: 'hench',
      unit: 'Warrior',
      battles: 2,
      captured: false,
      by: '',
    };
    const of = (f: Partial<core.FactsFallen>, casualties: FactsCasualty[] = []) =>
      facts({ warbands: [{ ...A, records: records({ fallen: [{ ...fallen, ...f }] }) }, K], casualties }).filter((l) =>
        /Slain|Taken/.test(l),
      );
    expect(of({})).toEqual([
      'Otto (Warrior) fell in their 2nd battle; they had put 0 out of action. Slain by an unknown hand.',
    ]);
    expect(of({}, [down(otto, magister)])).toEqual([
      'Otto (Warrior) fell in their 2nd battle; they had put 0 out of action. Slain by Magister (Test Kult).',
    ]);
    expect(of({ battles: null, unit: '', by: 'Grot' }, [down(magister, otto)])).toEqual([
      'Otto fell; they had put 1 out of action. Slain by Grot.',
    ]);
    expect(of({ captured: true }, [down(otto, { name: 'The surroundings', env: true })])).toEqual([
      'Otto (Warrior) was captured in their 2nd battle and never returned; they had put 0 out of action. Taken by the surroundings.',
    ]);
  });

  it('says when a district changes hands', () => {
    const d = (before: string[], after: string[]) => facts({ district: { name: 'Market Square', before, after } });
    expect(d([], ['Test Kult'])).toEqual(['Market Square: from nobody to Test Kult.']);
    expect(d(['A'], ['A', 'B'])).toEqual(['Market Square: from A to A and B.']);
    expect(d(['A'], [])).toEqual(['Market Square: from A to nobody.']);
    expect(d(['A'], ['A'])).toEqual([]);
  });

  it('says who came back', () => {
    const returned: WarbandRecords['returned'] = [
      { name: 'Magister', how: 'captured' },
      { name: 'Ulrich', how: 'odds' },
    ];
    expect(facts({ warbands: [{ ...K, records: records({ returned }) }] })).toEqual([
      'Magister was captured and came back.',
      'Ulrich survived against the odds.',
    ]);
  });

  it('keeps the order of the lines', () => {
    const lines = facts({
      turns: 3,
      casualties: [down(magister, ulrich), down(brother('Brother 2'), ulrich), down(otto, ogre, 2)],
      warbands: [
        {
          ...A,
          rating: 70,
          outcome: 'victory',
          records: records({
            debut: ['Youngblood'],
            fallen: [{ uid: 3, name: 'Otto', grade: 'hench', unit: 'Warrior', battles: 1, captured: false, by: '' }],
            earlier: [down({ uid: null, name: 'Magister' }, ulrich)],
          }),
        },
        {
          ...K,
          rating: 90,
          outcome: 'routed',
          records: records({ returned: [{ name: 'Magister', how: 'captured' }] }),
        },
      ],
      meetings: [{ outcomes: { a: 'draw', k: 'draw' } }],
      district: { name: 'Market Square', before: [], after: ['Layout-Test Warband'] },
    });
    expect(lines.map((l) => l.split(/[ :.]/).slice(0, 2).join(' '))).toEqual([
      'The battle',
      'First blood',
      'Ulrich the',
      'Layout-Test Warband',
      'Test Kult',
      'Second meeting',
      'Ulrich the',
      'Ulrich the',
      'First battle',
      'Otto (Warrior)',
      'Market Square',
      'Magister was',
    ]);
  });
});

const SERVER = 'this-battle';

/** A band with a Captain, a Champion and two Warriors, after its second battle: a Warrior died and the Captain was taken and ransomed. */
function played(fate: 'ransomed' | 'held' = 'ransomed') {
  let s: WarbandState = core.newWarband(data, 'merc');
  for (const u of ['capt', 'champ', 'warr']) s = core.addUnit(ctx(s), u);
  const [capt, champ, group] = s.models.map((m) => m.uid) as [number, number, number];
  s = core.setQty(ctx(s), group, 2);
  s = structuredClone(s);
  Object.assign(s, { name: 'Silver Caravan', campaign: { on: true, round: 1, districts: {} } });
  Object.assign(s.models[0]!, { name: 'Ulrich' });
  const battleOf = (round: number, serverId: string) => {
    s = core.addBattle(ctx(s), { round, outcome: 'Victory' });
    const id = (s.campaign!.battles as { id: number }[]).at(-1)!.id;
    s = core.editBattle(ctx(s), id, { serverId });
    return id;
  };
  const down = (battleId: number, victim: Record<string, unknown>, attacker: Record<string, unknown>) => {
    s = core.addCasualty(ctx(s), { victim, attacker, battleId } as core.CasualtyInput);
    return s.campaign!.casualties!.at(-1)!.id;
  };
  const one = battleOf(1, 'earlier-battle');
  down(one, { uid: null, name: 'Grot', wb: 'skaven' }, { uid: champ, name: 'Champion', grade: 'hero' });
  s = core.countBattle(ctx(s), one);
  s = core.advanceRound(ctx(s), '2026-12-01');
  const two = battleOf(2, SERVER);
  s = core.addUnit(ctx(s), 'young');
  const dies = down(two, { uid: group, name: 'Warrior', grade: 'hench' }, { uid: null, name: 'Grot', wb: 'skaven' });
  const taken = down(two, { uid: capt, name: 'Ulrich' }, { uid: null, name: 'Grot', wb: 'skaven' });
  s = core.injure(ctx(s), group, { d6: 1, member: 0 }, { casualtyId: dies });
  s = core.injure(
    ctx(s),
    capt,
    { hero: { code: '61', captured: fate === 'held' ? { fate, by: 'Grot' } : { fate, gold: 20 } } },
    { casualtyId: taken },
  );
  s = core.countBattle(ctx(s), two);
  return s;
}

describe('warbandRecords', () => {
  const s = played();
  const read = (o: Partial<core.RecordsArgs> = {}) =>
    core.warbandRecords(data, {
      warbandId: 'w',
      now: s,
      marked: s,
      round: 2,
      battleId: SERVER,
      earlier: new Set(['earlier-battle']),
      ...o,
    });

  it('reads who fell, who came back, who was new and what came before', () => {
    const r = read();
    expect(r.fallen).toEqual([
      {
        uid: expect.any(Number) as number,
        name: 'Warrior 1',
        grade: 'hench',
        unit: 'Warrior',
        battles: 2,
        captured: false,
        by: 'Grot',
      },
    ]);
    expect(r.returned).toEqual([{ name: 'Ulrich', how: 'captured' }]);
    expect(r.debut).toEqual(['Youngblood']);
    expect(r.earlier).toHaveLength(1);
    expect(r.earlier[0]!.attacker).toMatchObject({ warbandId: 'w', name: 'Champion' });
    expect(r.earlier[0]!.victim).toEqual(expect.objectContaining({ name: 'Grot' }));
    expect(r.earlier[0]!.victim.warbandId).toBeUndefined();
  });

  it('does not call back who is still held', () => {
    const held = played('held');
    expect(read({ now: held, marked: held }).returned).toEqual([]);
  });

  it('counts no battles of a warband not marked, and nothing of a later battle as earlier', () => {
    const r = read({ marked: null });
    expect(r.debut).toEqual([]);
    expect(r.fallen[0]!.battles).toBeNull();
    const first = read({ battleId: 'earlier-battle', round: 1, earlier: new Set(), marked: null });
    expect(first.earlier).toEqual([]);
    expect(first.fallen).toEqual([]);
  });
});

describe('districtAround', () => {
  const battle = (id: string, at: string, winner: string) => ({
    id,
    round: 1,
    district: 'marketsquare',
    closedAt: at,
    sides: [{ warbandId: winner, outcome: 'victory' }],
  });
  it('compares the holders before the battle and after it', () => {
    const battles = [battle('one', '2026-01-01', 'a'), battle('two', '2026-01-02', 'k')];
    expect(core.districtAround(battles, [], 'one')).toEqual({ district: 'marketsquare', before: [], after: ['a'] });
    expect(core.districtAround(battles, [], 'two')).toEqual({
      district: 'marketsquare',
      before: ['a'],
      after: ['a', 'k'],
    });
    const gone = [{ district: 'marketsquare', warbandId: 'a', foothold: false, at: '2026-01-01T12' }];
    expect(core.districtAround(battles, gone, 'two')).toMatchObject({ before: [], after: ['k'] });
    expect(core.districtAround(battles, [], 'none')).toBeNull();
  });
});
