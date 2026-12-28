/* What a step still waits for (ADR 0034), read from the round's record alone: nothing new is stored in the save. */
import * as core from '@mordheim/core';
import type { WarbandState } from '@mordheim/core';
import { describe, expect, it } from 'vitest';
import type { BattleView } from '../battle/api.ts';
import { data, sampleSave } from '../test/data.ts';
import { takeOverBattle } from './takeover.ts';
import { aftermathView, grantBattleXp, stepStateOf } from './view.ts';

const ME = 'w-me',
  T = '2026-12-25T20:00:00.000Z';
const battle = {
  battle: {
    id: 'b-1',
    campaignId: 'c-1',
    round: 1,
    title: 'Ferry',
    scenario: '',
    district: '',
    status: 'closed',
    turn: 3,
    createdAt: T,
    updatedAt: T,
    closedAt: T,
  },
  seq: 1,
  proposals: [],
  entries: [2, 3].map((uid, i) => ({
    id: `e${i}`,
    seq: i,
    turn: 1,
    kind: 'casualty',
    payload: {
      victim: { warbandId: ME, uid, idx: 0, name: `W${uid}`, grade: 'hero', wb: 'merc' },
      attacker: null,
      note: '',
    },
  })),
  participants: [
    {
      warbandId: ME,
      name: 'Us',
      wbType: 'merc',
      wbName: 'Mercenaries',
      playerId: 'u1',
      player: 'Kai',
      outcome: 'victory',
      revBefore: 1,
    },
  ],
} as unknown as BattleView;
const ctx = (s: WarbandState) => core.ctxOf(data, s);
/** The sample warband with its advances rolled: an open advance is named with the experience step (see below). */
const rolledUp = (s: WarbandState): WarbandState =>
  ({ ...s, models: s.models.map((m) => ({ ...m, adv: { ...m.adv, I: 99 } })) }) as WarbandState;
const start = (hired: string[] = [], add: Partial<WarbandState> = {}) =>
  takeOverBattle(
    data,
    { ...rolledUp(sampleSave()), hired: hired.map((key, i) => ({ key, uid: `hs${i + 1}` })), ...add } as WarbandState,
    battle,
    ME,
    '2026-12-25',
  );
const view = (s: WarbandState) => aftermathView(data, s, 'b-1')!;
const open = (s: WarbandState) =>
  Object.fromEntries(
    view(s)
      .steps.filter((x) => x.open)
      .map((x) => [x.key, x.open]),
  );
const stateOf = (s: WarbandState, key: string) => {
  const x = view(s).steps.find((y) => y.key === key);
  return x && stepStateOf(x);
};
const doneAll = (s: WarbandState) =>
  core.PB_ORDER.reduce(
    (x, k) =>
      k === 'veterans'
        ? core.setPostBattleStep(ctx(core.setDutiesDone(ctx(x), 1, true)), k, true, 1)
        : core.setPostBattleStep(ctx(x), k, true, 1),
    s,
  );

describe('what a step still waits for', () => {
  it('nothing entered: injuries, experience, exploration and upkeep are open; to sell, search or buy nothing is a choice', () => {
    expect(open(start(['elfranger']))).toEqual({
      injuries: { text: '2 injuries to roll', begun: false },
      experience: { text: 'not granted', begun: false },
      exploration: { text: 'not rolled', begun: false },
      duties: { text: '1 not paid', begun: false },
    });
  });

  it('a step not reached is no skipped step; one gone past is, and the save holds no new key for it', () => {
    const s = start(['elfranger']);
    expect(stateOf(s, 'exploration')).toBe('');
    const past = doneAll(s);
    expect(
      ['injuries', 'experience', 'exploration', 'duties', 'wyrdstone', 'recruits', 'rating'].map((k) =>
        stateOf(past, k),
      ),
    ).toEqual(['skipped', 'skipped', 'skipped', 'skipped', 'done', 'done', 'done']);
    expect(Object.keys(core.postbattleState(ctx(past), 1)).sort()).toEqual(['done', 'duties', 'wyrd']);
  });

  it('a step entered in part is not finished', () => {
    let s = start(['elfranger', 'beggar']);
    s = core.injure(ctx(s), 2, { hero: { code: '41-55' } });
    s = doneAll(core.payUpkeep(ctx(s), 1, ['hs1']));
    expect(open(s)).toMatchObject({
      injuries: { text: '1 injury to roll', begun: true },
      duties: { text: '1 not paid', begun: true },
    });
    expect(stateOf(s, 'duties')).toBe('not finished');
  });

  it('everything entered: done', () => {
    let s = start(['elfranger']);
    s = core.applyBattleResults(ctx(grantBattleXp(data, ctx(s), view(s).local.id)));
    s = core.recordExploration(ctx(s), 1, { rolled: [1, 2, 4], by: 'entered' });
    s = doneAll(core.payUpkeep(ctx(s), 1, ['hs1']));
    expect(Object.keys(open(s))).toEqual(['injuries']);
    expect(['experience', 'exploration', 'duties'].map((k) => stateOf(s, k))).toEqual(['done', 'done', 'done']);
  });

  it('the rolls after a battle stand with the injuries; those before the next one are not asked here', () => {
    let s = start(['elfranger']);
    s = core.addEffect(ctx(s), { kind: 'model', uid: 2 }, { key: 'nurgles-rot' });
    expect(open(s).duties).toEqual({ text: '1 not paid', begun: false });
    s = core.addEffect(ctx(s), { kind: 'model', uid: 3 }, { key: 'lycanthropy' });
    expect(open(s).injuries).toEqual({ text: '2 injuries to roll, 1 roll to make', begun: false });
  });

  it('counts the searches of the rare items step in words', () => {
    const summary = (found: boolean[]) => {
      const ledger = found.map((f, i) => ({
        id: i + 1,
        kind: 'search',
        round: 1,
        amount: 0,
        text: '',
        uid: i + 2,
        found: f,
      }));
      return view({ ...start(), ledger } as WarbandState).steps.find((x) => x.key === 'rare')!.summary;
    };
    expect(summary([false])).toBe('1 search, 0 found');
    expect(summary([true, false])).toBe('2 searches, 1 found');
  });

  it('the shards of a battle won at a rich district are named with the exploration until they are rolled', () => {
    const won = { ...battle, battle: { ...battle.battle, district: 'marketsquare' } } as BattleView;
    let s = takeOverBattle(data, rolledUp(sampleSave()), won, ME, '2026-12-25');
    const name = core.districtName(ctx(s), 'marketsquare');
    expect(open(s).exploration).toEqual({ text: `not rolled, shards for ${name} not rolled`, begun: false });
    s = core.recordExploration(ctx(s), 1, { rolled: [1, 2, 3], by: 'entered' });
    expect(open(s).exploration).toEqual({ text: `shards for ${name} not rolled`, begun: true });
    const [line] = core.winShardsDue(ctx(s), 1);
    s = core.recordWinShards(ctx(s), 1, line!.battle, { value: [4], by: 'entered' });
    expect(open(s).exploration).toBeUndefined();
  });

  it('an unusual place found but not settled leaves the exploration unfinished', () => {
    const s = core.recordExploration(ctx(start()), 1, { rolled: [3, 3, 5], by: 'entered' });
    expect(open(s).exploration).toEqual({ text: 'the unusual place is not settled', begun: true });
  });

  it('experience held after the step – from a place of the chart – is named until it is on the roster', () => {
    let s = start();
    s = core.applyBattleResults(ctx(grantBattleXp(data, ctx(s), view(s).local.id)));
    expect(open(s).experience).toBeUndefined();
    s = {
      ...s,
      campaign: {
        ...s.campaign,
        xp: [...(s.campaign?.xp ?? []), { id: 999, uid: 1, amount: 2, reason: 'a place', applied: false, round: 1 }],
      },
    } as WarbandState;
    expect(open(s).experience).toEqual({ text: '2 points of experience not on the roster yet', begun: true });
  });

  it('hiring after the battle does not send the sequence back to an upkeep nobody owes', () => {
    let s = start();
    for (const k of ['injuries', 'experience', 'exploration', 'wyrdstone', 'veterans', 'rare', 'dramatis'])
      s = core.setPostBattleStep(ctx(s), k, true, 1);
    const keys = (x: WarbandState) => view(x).steps.map((y) => (y.active ? `${y.key}*` : y.key));
    const before = keys(s);
    expect(before).toContain('recruits*');
    expect(keys({ ...s, hired: [{ key: 'elfranger', uid: 'hs1' }] } as WarbandState)).toEqual(before);
  });

  it('a hireling who joined after the battle owes nothing for it, one sent away neither', () => {
    let s = core.payUpkeep(ctx(start(['elfranger'])), 1, ['hs1']);
    s = { ...s, hired: [...(s.hired ?? []), { key: 'beggar', uid: 'hs2' }] } as WarbandState;
    expect(open(doneAll(s)).duties).toBeUndefined();
    expect(open(doneAll(core.dismissUpkeep(ctx(start(['elfranger'])), 1, 'hs1'))).duties).toBeUndefined();
  });
});

describe('advances that are not rolled', () => {
  it('are named with the experience step, so the mark lists them', () => {
    const s = takeOverBattle(data, sampleSave(), battle as unknown as BattleView, ME, '2026-12-25');
    const granted = core.applyBattleResults(ctx(grantBattleXp(data, ctx(s), view(s).local.id)));
    const a = aftermathView(data, granted, 'b-1')!;
    const due = a.advanceList.length;
    expect(due).toBeGreaterThan(0);
    const xp = a.steps.find((x) => x.key === 'experience')!;
    expect(xp.open?.text).toMatch(/^Advances: \d+ not rolled$/);
    expect(xp.open?.begun).toBe(true);
    expect(view(start()).steps.find((x) => x.key === 'experience')!.open?.text).toBe('not granted');
  });
});
