/* Taking a closed battle over into the save (phase 4a4, ADR 0016) and the
   post-battle sequence read from it: the Roster Builder's battle form and
   rules, once per battle. */
import * as core from '@mordheim/core';
import type { WarbandState } from '@mordheim/core';
import { describe, expect, it } from 'vitest';
import type { BattleView, Entry, Side } from '../battle/api.ts';
import { data, sampleSave } from '../test/data.ts';
import { groupChanges, lineOf, previewChanges } from './changes.ts';
import { draftOf, localBattle, takeOverBattle } from './takeover.ts';
import { aftermathView, grantBattleXp } from './view.ts';

const ME = 'w-caravan',
  SK = 'w-skrittle',
  GP = 'w-penitents';
const T = '2026-10-05T20:00:00.000Z';
const ours = (uid: number, name: string, grade: 'hero' | 'hench', idx = 0): Side => ({
  warbandId: ME,
  uid,
  idx,
  name,
  grade,
  wb: 'merc',
});
const theirs = (warbandId: string, uid: number, name: string, wb: string): Side => ({
  warbandId,
  uid,
  idx: 0,
  name,
  grade: 'hench',
  wb,
});
let n = 0;
const cas = (victim: Side, attacker: Side | null, turn = 2): Entry => ({
  id: `e${++n}`,
  turn,
  kind: 'casualty',
  payload: { victim, attacker, note: '' },
  author: 'Anna',
  createdAt: T,
  updatedAt: T,
});

/** One of ours out of action by a Skaven, the Captain putting a Skaven out of action, a Swordsman by the surroundings – and two others' business. */
const ENTRIES = (): Entry[] => [
  cas(ours(2, 'Champion', 'hero'), theirs(SK, 7, 'Skritch', 'skaven')),
  cas(theirs(SK, 9, 'Gnawer', 'skaven'), ours(1, 'Mercenary Captain', 'hero')),
  cas(ours(4, 'Swordsman', 'hench'), { name: 'The surroundings', env: true }),
  // nobody of ours: not this warband's chronicle
  cas(theirs(GP, 3, 'Sister Ada', 'sos'), theirs(SK, 7, 'Skritch', 'skaven')),
  {
    id: 'ev',
    turn: 3,
    kind: 'event',
    payload: { text: 'The ferry burns.' },
    author: 'Anna',
    createdAt: T,
    updatedAt: T,
  },
];

function battle(entries: Entry[] = ENTRIES()): BattleView {
  return {
    battle: {
      id: 'b-1',
      campaignId: 'c-1',
      round: 1,
      title: 'Hel Fenn ferry',
      scenario: '',
      district: 'artisanquarter',
      status: 'closed',
      turn: 6,
      createdAt: T,
      updatedAt: T,
      closedAt: T,
    },
    seq: 9,
    participants: [
      {
        warbandId: ME,
        name: 'The Silver Caravan',
        wbType: 'merc',
        wbName: 'Mercenaries',
        playerId: 'u1',
        player: 'Kai',
        outcome: 'victory',
        revBefore: 1,
      },
      {
        warbandId: SK,
        name: 'Clan Skrittle',
        wbType: 'skaven',
        wbName: 'Skaven',
        playerId: 'u2',
        player: 'Ben',
        outcome: 'defeat',
        revBefore: 1,
      },
      {
        warbandId: GP,
        name: 'The Grey Penitents',
        wbType: 'sos',
        wbName: 'Sisters of Sigmar',
        playerId: 'u3',
        player: 'Anna',
        outcome: 'defeat',
        revBefore: 1,
      },
    ],
    entries,
    proposals: [],
  };
}

const ctx = (s: WarbandState) => core.ctxOf(data, s);

describe('taking a battle over', () => {
  it('after a history (4a5): a save still at Setup takes the history’s last stage first – no stages closed before it, only the one before the battle', () => {
    const s0 = sampleSave();
    s0.models[0]!.miss = 1;
    const view = battle();
    view.battle.round = 5;
    const s = takeOverBattle(data, s0, view, ME, '2026-10-05', 4);
    expect(s.campaign!.round).toBe(5);
    // the stage "After battle 4" closed with its snapshot – none before; the game to miss is battle 5 itself, served when it is counted
    expect(Object.keys(s.campaign!.snapshots ?? {})).toEqual(['4']);
    expect(s.models[0]!).toMatchObject({ miss: 1, missFrom: 4 });
    const after = grantBattleXp(data, ctx(s), localBattle(s, 'b-1')!.id);
    expect(after.models[0]!.miss).toBe(0);
    expect(after.models[0]!.battles ?? 0).toBe(0);
    expect((after.campaign!.log ?? []).filter((e) => e.type === 'missed').map((e) => e.round)).toEqual([5]);
    // without the history, each stage up to the battle closes, as the Roster Builder's "Next stage" did
    expect(Object.keys(takeOverBattle(data, sampleSave(), view, ME, '2026-10-05').campaign!.snapshots ?? {})).toEqual([
      '0',
      '1',
      '2',
      '3',
      '4',
    ]);
  });

  it('records it as the battle form would: the stage moved on, every side, the casualties this warband was part of, the map', () => {
    const s0 = sampleSave();
    const s = takeOverBattle(data, s0, battle(), ME, '2026-10-05');
    const camp = s.campaign!;
    expect(camp.round).toBe(1);
    expect(Object.keys(camp.snapshots ?? {})).toEqual(['0']);
    const b = localBattle(s, 'b-1')!;
    expect(b).toMatchObject({ round: 1, serverId: 'b-1' });
    expect(camp.battles![0]).toMatchObject({
      outcome: 'Victory',
      notes: 'Hel Fenn ferry',
      district: 'artisanquarter',
      sides: [
        { key: 'me', outcome: 'Victory' },
        { key: '', name: 'Clan Skrittle', outcome: 'Defeat' },
        { key: '', name: 'The Grey Penitents' },
      ],
    });
    const mine = (camp.casualties ?? []).filter((c) => c.battleId === b.id);
    expect(mine.map((c) => [c.victim.name, c.victim.uid, c.attacker.name, c.result])).toEqual([
      ['Champion', 2, 'Skritch', 'pending'],
      ['Gnawer', null, 'Mercenary Captain', 'pending'],
      ['Swordsman', 4, 'The surroundings', 'pending'],
    ]);
    // the Captain holds +1 for Gnawer; the surroundings earn nobody anything
    expect(core.pendingXp(ctx(s)).map((x) => [x.uid, x.amount, x.reason])).toEqual([
      [1, 1, 'put Gnawer out of action'],
    ]);
    // won there: a foothold
    expect(camp.districts?.artisanquarter).toBe('foothold');
    // once per battle
    expect(takeOverBattle(data, s, battle(), ME, '2026-10-06')).toBe(s);
  });

  it('an enemy model of no warband carries no warband’s type behind its name, as victim or as attacker', () => {
    const foe = (name: string): Side => ({ name, grade: 'hench' });
    const view = battle([
      cas(foe('Skeleton'), ours(1, 'Mercenary Captain', 'hero')),
      cas(ours(2, 'Champion', 'hero'), foe('Grave Guard')),
      cas(theirs(SK, 9, 'Gnawer', 'skaven'), ours(1, 'Mercenary Captain', 'hero')),
    ]);
    const s = takeOverBattle(data, sampleSave(), view, ME, '2026-10-05');
    const [skeleton, guard, gnawer] = s.campaign!.casualties!;
    expect(skeleton!.victim).toMatchObject({ name: 'Skeleton', uid: null, wb: '' });
    expect(guard!.attacker).toMatchObject({ name: 'Grave Guard', uid: null, wb: '' });
    expect(gnawer!.victim).toMatchObject({ name: 'Gnawer', wb: 'skaven' });
    // the experience for it stays
    expect(core.pendingXp(ctx(s)).map((x) => [x.uid, x.reason])).toEqual([
      [1, 'put Skeleton out of action'],
      [1, 'put Gnawer out of action'],
    ]);
  });

  it('a warrior picked from the Fallen is recorded dead and tied to his entry; one fallen since the game night is found by name', () => {
    const s0 = core.killHero(ctx(sampleSave()), 2);
    const view = battle([
      cas({ ...ours(2, 'Champion', 'hero'), idx: undefined, fallenIdx: 0 }, theirs(SK, 7, 'Skritch', 'skaven')),
    ]);
    const s = takeOverBattle(data, s0, view, ME, '2026-10-05');
    const [c] = s.campaign!.casualties!.filter((x) => x.battleId === localBattle(s, 'b-1')!.id);
    expect(c).toMatchObject({ result: 'dead', fallenId: 0, fallenRef: s.fallen![0]!.id });
    // picked alive at the table, fallen on the roster since: the pick falls back to his name
    expect(draftOf(data, s0, battle([cas(ours(2, 'Champion', 'hero'), null)]), ME).cas[0]).toMatchObject({
      vPick: 'f0',
    });
  });
});

describe('a warrior who misses the next battle', () => {
  const at = (round: number, id: string) => {
    const v = battle();
    return { ...v, battle: { ...v.battle, id, round }, entries: [] };
  };
  /** Battle 1 taken over, the Champion's leg smashed in it. */
  const hurt = () =>
    core.injure(ctx(takeOverBattle(data, sampleSave(), at(1, 'b-1'), ME, '2026-12-28')), 2, {
      hero: { code: '25', d6: 4 },
    });
  const champion = (s: WarbandState) => s.models.find((m) => m.uid === 2)!;

  it('keeps his part in the battle he was hurt in; the next one is served by its experience step, not by opening its aftermath', () => {
    let s = hurt();
    const exp = Number(champion(s).exp);
    s = core.applyBattleResults(ctx(grantBattleXp(data, ctx(s), localBattle(s, 'b-1')!.id)));
    expect(champion(s)).toMatchObject({ exp: exp + 1, battles: 1, miss: 1 });

    s = takeOverBattle(data, s, at(2, 'b-2'), ME, '2026-12-28');
    // the roster still says so while the aftermath of battle 2 is open
    expect(core.participation(ctx(s), champion(s)).text).toBe('Misses next battle');
    const heroes = aftermathView(data, s, 'b-1')!.explore.searching.length;
    expect(aftermathView(data, s, 'b-2')!.explore.searching).not.toContain('Champion');
    s = core.applyBattleResults(ctx(grantBattleXp(data, ctx(s), localBattle(s, 'b-2')!.id)));
    expect(champion(s)).toMatchObject({ exp: exp + 1, battles: 1, miss: 0 });
    const a = aftermathView(data, s, 'b-2')!;
    expect(a.explore.searching).not.toContain('Champion');
    // battle 1 is as it was, seen from here
    expect(aftermathView(data, s, 'b-1')!.explore.searching).toHaveLength(heroes);

    s = takeOverBattle(data, s, at(3, 'b-3'), ME, '2026-12-28');
    expect(aftermathView(data, s, 'b-3')!.explore.searching).toContain('Champion');
  });

  it('is free again after a battle whose experience was skipped, and granting it late serves nothing twice', () => {
    let s = hurt();
    s = grantBattleXp(data, ctx(s), localBattle(s, 'b-1')!.id);
    s = takeOverBattle(data, s, at(2, 'b-2'), ME, '2026-12-28');
    s = takeOverBattle(data, s, at(3, 'b-3'), ME, '2026-12-28');
    expect(champion(s).miss).toBe(0);
    expect(aftermathView(data, s, 'b-3')!.explore.searching).toContain('Champion');
    const late = grantBattleXp(data, ctx(s), localBattle(s, 'b-2')!.id);
    expect(champion(late)).toMatchObject({ miss: 0, battles: 1 });
    expect((late.campaign!.log ?? []).filter((e) => e.type === 'missed').map((e) => e.round)).toEqual([2]);
    expect(core.pendingXp(ctx(late)).filter((x) => x.uid === 2 && x.round === 2)).toEqual([]);
  });
});

describe('the post-battle sequence on the save', () => {
  it('starts with the injuries; experience is granted once; the dice and the sale read the roster', () => {
    const s0 = sampleSave();
    expect(aftermathView(data, s0, 'b-1')).toBeNull();
    let s = takeOverBattle(data, s0, battle(), ME, '2026-10-05');
    let a = aftermathView(data, s, 'b-1')!;
    expect(a.steps.map((x) => [x.key, x.active, x.locked])[0]).toEqual(['injuries', true, false]);
    expect(a.steps[1]).toMatchObject({ key: 'experience', active: false, locked: true });
    expect(a.casualties.map((c) => [c.ours, c.open])).toEqual([
      [true, true],
      [false, false],
      [true, true],
    ]);
    expect(a.toRoll).toBe(2);
    // the Champion is out of action: the Captain and the Youngblood search, one die for the win
    expect(a.explore).toMatchObject({ survivors: 2, winDie: 1, capped: 3 });

    s = core.injure(ctx(s), 2, { hero: { code: '41-55' } });
    s = core.injure(ctx(s), 4, { d6: 5, member: 0 });
    s = core.setPostBattleStep(ctx(s), 'injuries', true, 1);
    a = aftermathView(data, s, 'b-1')!;
    expect(a.toRoll).toBe(0);
    expect(a.steps[1]).toMatchObject({ key: 'experience', active: true });
    s = grantBattleXp(data, ctx(s), a.local.id);
    a = aftermathView(data, s, 'b-1')!;
    expect(a.xpAwarded).toBe(true);
    // #166: the same step counts the battle for each who took part (the Captain did, once)
    expect(s.models.find((m) => m.uid === 1)!.battles).toBe(1);
    // everyone survived, the Hired Sword too (S3); the leader won
    expect(s.hired).toHaveLength(1);
    expect(a.pendingXp.filter((x) => x.reason === 'survived the battle')).toHaveLength(s.models.length + 1);
    expect(a.pendingXp.filter((x) => x.reason === 'led the winning warband')).toHaveLength(1);
    s = core.applyBattleResults(ctx(s));
    expect(aftermathView(data, s, 'b-1')!.pendingXp).toEqual([]);
    expect(s.models.find((m) => m.uid === 1)!.exp).toBe(42 + 2);

    s = core.stashAdjust(ctx(s), 'wyrd', 3);
    a = aftermathView(data, s, 'b-1')!;
    expect(a.wyrd).toMatchObject({ shards: 3, sold: null });
    expect(a.wyrd.price(3)).toBe(core.wyrdPrice(ctx(s), 3));
  });
});

describe('the result line of each step', () => {
  it('says what a step has brought, from the save – and nothing for a step with nothing yet', () => {
    let s = takeOverBattle(data, sampleSave(), battle(), ME, '2026-10-05');
    const sum = () => Object.fromEntries(aftermathView(data, s, 'b-1')!.steps.map((x) => [x.key, x.summary]));
    expect(sum()).toMatchObject({
      injuries: '0 of 2 rolled',
      experience: null,
      exploration: null,
      wyrdstone: null,
      veterans: null,
      rare: null,
      recruits: null,
    });
    expect(sum().rating).toMatch(/^Rating \d+$/);

    s = core.injure(ctx(s), 2, { hero: { code: '41-55' } });
    s = core.injure(ctx(s), 4, { d6: 5, member: 0 });
    expect(sum().injuries).toBe('2 of 2 rolled');

    const a = aftermathView(data, grantBattleXp(data, ctx(s), aftermathView(data, s, 'b-1')!.local.id), 'b-1')!;
    expect(a.steps[1]!.summary).toMatch(/^\d+ points? held$/);
    s = core.applyBattleResults(ctx(grantBattleXp(data, ctx(s), a.local.id)));
    expect(sum().experience).toBe('Written onto the roster');

    s = core.stashAdjust(ctx(s), 'wyrd', 3);
    expect(sum().exploration).toBe('3 shards in the stash');
    s = core.sellWyrdstone(ctx(s), 1, 3);
    expect(sum().wyrdstone).toBe(
      `Sold 3 shards for ${core.wyrdPrice(ctx(s), 3, aftermathView(data, s, 'b-1')!.wyrd.sold!.size)} gc`,
    );
    expect(sum().exploration).toBeNull(); // none left in the stash
  });
});

describe('the injuries of the aftermath as a table (N3)', () => {
  it("one row for each casualty: who, the roll, the result, what it means – open ones still to roll, the other players' apart", () => {
    let s = takeOverBattle(data, sampleSave(), battle(), ME, '2026-10-05');
    let rows = aftermathView(data, s, 'b-1')!.casualties;
    expect(rows.map((r) => [r.name, r.ours, r.roll, r.result])).toEqual([
      ['Champion', true, '', 'pending'],
      ['Gnawer', false, '', 'pending'],
      ['Swordsman', true, '', 'pending'],
    ]);
    s = core.injure(ctx(s), 2, { hero: { code: '23', d6: 3 } });
    s = core.injure(ctx(s), 4, { d6: 5, member: 0 });
    rows = aftermathView(data, s, 'b-1')!.casualties;
    const champ = rows.find((r) => r.name === 'Champion')!;
    expect(champ.roll).toBe('23');
    expect(champ.result).not.toBe('pending');
    expect(champ.meaning).toMatch(/\S/);
    const sword = rows.find((r) => r.name === 'Swordsman')!;
    expect(sword.result).not.toBe('pending');
    expect(sword.roll).toMatch(/^\d/);
    // the other player's casualty stays theirs to roll
    expect(rows.find((r) => r.name === 'Gnawer')).toMatchObject({ ours: false, open: false, result: 'pending' });
  });
});

describe('two hired as one', () => {
  it('Marquand out of action is a casualty of the hire “Ulli & Marquand”', () => {
    const s = { ...sampleSave(), dp: [{ key: 'ulli_marquand', uid: 'dp0' }] } as WarbandState;
    const marquand: Side = { warbandId: ME, name: 'Marquand', grade: 'hench', wb: 'merc' };
    const gnawer = theirs(SK, 9, 'Gnawer', 'skaven');
    const d = draftOf(data, s, battle([cas(marquand, gnawer), cas(gnawer, marquand)]), ME);
    expect([d.cas[0]!.vName, d.cas[1]!.aName]).toEqual(['Ulli & Marquand', 'Ulli & Marquand']);
    expect([d.cas[0]!.aName, d.cas[1]!.vName]).toEqual(['Gnawer', 'Gnawer']);
  });
});

describe('the duties phase in the sequence (Rob, 14.11.2026)', () => {
  it('the upkeep of Hired Swords is in the same phase: a warband with only a hireling gets it, named for what it holds', () => {
    const hired = takeOverBattle(
      data,
      { ...sampleSave(), hired: [{ key: 'elfranger', uid: 'hs0' }], dp: [] } as WarbandState,
      battle(),
      ME,
      '2026-10-05',
    );
    const step = aftermathView(data, hired, 'b-1')!.steps.find((x) => x.key === 'duties')!;
    expect(step).toMatchObject({ title: 'Upkeep', summary: 'upkeep 0 of 1 paid' });
    // a warband with both: one phase, both named
    let s = core.addUnit(ctx({ ...core.newWarband(data, 'blackorcs'), budget: 5000 } as WarbandState), 'bboss');
    s = core.addUnit(ctx(s), 'botroll');
    s = takeOverBattle(
      data,
      { ...s, hired: [{ key: 'elfranger', uid: 'hs0' }] } as WarbandState,
      battle(),
      ME,
      '2026-10-05',
    );
    expect(aftermathView(data, s, 'b-1')!.steps.find((x) => x.key === 'duties')).toMatchObject({
      title: 'Upkeep and duties',
      summary: '0 of 1 duties settled · upkeep 0 of 1 paid',
    });
  });

  it('is there after the wyrdstone sale for a warband with such a rule, and not for others', () => {
    // without hirelings in the battle: one who was there and is gone since would keep the step (#288)
    const merc = takeOverBattle(
      data,
      { ...sampleSave(), hired: [], dp: [] } as WarbandState,
      battle(),
      ME,
      '2026-10-05',
    );
    expect(aftermathView(data, merc, 'b-1')!.steps.map((x) => x.key)).not.toContain('duties');
    let s = core.addUnit(ctx({ ...core.newWarband(data, 'blackorcs'), budget: 5000 } as WarbandState), 'bboss');
    s = core.addUnit(ctx(s), 'botroll');
    s = takeOverBattle(data, s, battle(), ME, '2026-10-05');
    let a = aftermathView(data, s, 'b-1')!;
    const keys = a.steps.map((x) => x.key);
    expect(keys.indexOf('duties')).toBe(keys.indexOf('wyrdstone') + 1);
    expect(a.steps.find((x) => x.key === 'duties')).toMatchObject({
      active: false,
      locked: true,
      summary: '0 of 1 duties settled',
    });
    // the steps up to the sale done: the duties are next, and the veterans wait for them
    for (const k of ['injuries', 'experience', 'exploration', 'wyrdstone'])
      s = core.setPostBattleStep(ctx(s), k, true, 1);
    a = aftermathView(data, s, 'b-1')!;
    expect(a.steps.find((x) => x.key === 'duties')).toMatchObject({ active: true });
    expect(a.steps.find((x) => x.key === 'veterans')).toMatchObject({ active: false, locked: true });
    s = core.setDutiesDone(ctx(s), 1, true);
    a = aftermathView(data, s, 'b-1')!;
    expect(a.steps.find((x) => x.key === 'veterans')).toMatchObject({ active: true });
  });
});

describe('what changed', () => {
  it('found and explained as the server freezes it; in words, by warrior, the warband last', () => {
    const before = sampleSave();
    let s = takeOverBattle(data, before, battle(), ME, '2026-10-05');
    s = core.applyPendingXp(ctx(s));
    // a characteristic risen with no advance rolled
    s = {
      ...s,
      models: s.models.map((m) =>
        m.uid === 2 ? { ...m, adv: { ...(m.adv ?? {}), WS: (Number(m.adv?.WS) || 0) + 1 } } : m,
      ),
    };
    const changes = previewChanges(data, before, s, 1);
    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'experience',
          uid: 1,
          unexplained: false,
          eventRef: expect.stringMatching(/^evt:/),
        }),
        expect.objectContaining({ kind: 'stat', uid: 2, unexplained: true }),
        expect.objectContaining({ kind: 'district', unexplained: false }),
      ]),
    );
    const groups = groupChanges(changes, s, data);
    expect(groups.map((g) => g.name)).toEqual(['Mercenary Captain', 'Champion', 'The warband']);
    expect(groups[0]!.lines[0]).toMatchObject({
      what: 'Experience',
      from: '42',
      to: '43',
      why: 'Mercenary Captain gained 1 experience.',
    });
    expect(groups[1]!.lines[0]).toMatchObject({ what: 'WS', to: '+1', unexplained: true, why: null });
    // a change of the story can be explained by its player; what is said is kept under its key
    const key = groups[1]!.lines[0]!.key;
    expect(groups[1]!.lines[0]).toMatchObject({ story: true, said: null });
    expect(groups[0]!.lines[0]).toMatchObject({ story: false });
    const told = groupChanges(changes, core.setExplanation(ctx(s), key, 'Years in the cellar.'), data);
    expect(told[1]!.lines[0]).toMatchObject({ story: true, said: 'Years in the cellar.', unexplained: false });
    // K12: a death in words that say where the warrior went, not "Death fell"
    const died = (memberName: string | null) =>
      lineOf({
        kind: 'died',
        uid: 1,
        name: 'Gorbag',
        changeKey: 'k',
        payload: { memberName },
        eventRef: null,
        unexplained: false,
      });
    expect(died(null)).toEqual({ what: 'Died', from: null, to: 'now among the Fallen' });
    expect(died('Kaspar')).toEqual({ what: 'Kaspar', from: null, to: 'died, now among the Fallen' });
    expect(
      lineOf({
        kind: 'gold',
        uid: null,
        name: '',
        changeKey: 'k',
        payload: { before: 35, after: 55 },
        eventRef: null,
        unexplained: false,
      }),
    ).toEqual({ what: 'Gold', from: '35 gc', to: '55 gc' });
  });
});
