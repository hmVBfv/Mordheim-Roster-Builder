/* "Misses the next game" is the next battle of his own warband (Rob, 28.12.2026). An injury of battle N does not touch battle N: he fought in it, earns his
   experience and – unless he went out of action – searches after it (Campaigns: Experience, Income). He is out of the battles after it, one for
   each game, and each is served when it is counted. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);
const T = '2026-12-28';

/** A Captain, a Champion and two Warriors in a campaign, before its first battle. */
function band() {
  let s = core.newWarband(data, 'merc');
  for (const id of ['capt', 'champ', 'warr']) s = core.addUnit(ctx(s), id);
  const [capt, champ, warr] = s.models.map((m) => m.uid) as [number, number, number];
  s = core.setQty(ctx(s), warr, 2);
  return { s: core.setCampaignOn(ctx(s), true), capt, champ, warr };
}
const model = (s: WarbandState, uid: number) => s.models.find((m) => m.uid === uid)!;
const missed = (s: WarbandState) =>
  (s.campaign!.log ?? []).filter((e) => e.type === 'missed').map((e) => [e.round, e.data?.uid, e.text]);

/** The battle of this round is recorded: the stages up to it closed, as the aftermath does when it takes a battle over. */
function fight(s: WarbandState, round: number): WarbandState {
  while ((s.campaign!.round ?? 0) < round) s = core.advanceRound(ctx(s), T);
  return core.addBattle(ctx(s), { round, outcome: 'Defeat' });
}
const battleId = (s: WarbandState) => (s.campaign!.battles as { id: number }[]).at(-1)!.id;
/** The experience step: awarded, counted, written onto the roster. */
function grant(s: WarbandState): WarbandState {
  const id = battleId(s);
  return core.applyBattleResults(ctx(core.countBattle(ctx(core.awardBattleXp(ctx(s), id)), id)));
}
const injure = (s: WarbandState, uid: number, hero: core.HeroRoll) => core.injure(ctx(s), uid, { hero });
/** What he has: experience, battles, games to miss, and whether he searched after the round's battle. */
const stand = (s: WarbandState, uid: number, round: number) => ({
  exp: Number(model(s, uid).exp) || 0,
  battles: model(s, uid).battles ?? 0,
  miss: model(s, uid).miss ?? 0,
  searches: core.pbSearchingHeroes(ctx(s), round).length,
});

describe('a game to miss is the next battle of the warband', () => {
  it('Smashed Leg in battle 2: the point for battle 2, nothing for battle 3, free in battle 4', () => {
    const { s: s0, champ } = band();
    let s = grant(fight(s0, 1));
    const exp = Number(model(s, champ).exp);

    s = injure(fight(s, 2), champ, { code: '25', d6: 4 });
    expect(model(s, champ).miss).toBe(1);
    expect(core.battleXpPlan(ctx(s), battleId(s)).find((r) => r.uid === champ)).toMatchObject({
      sitsOut: false,
      total: 1,
    });
    s = grant(s);
    // out of action in battle 2: only the Captain searches after it
    expect(stand(s, champ, 2)).toEqual({ exp: exp + 1, battles: 2, miss: 1, searches: 1 });

    s = fight(s, 3);
    expect(core.battleXpPlan(ctx(s), battleId(s)).find((r) => r.uid === champ)).toMatchObject({
      sitsOut: true,
      total: 0,
    });
    // no die for him, before the experience is granted and after it, when his game is served
    expect(core.pbExploreDice(ctx(s), 3).survivors).toBe(1);
    s = grant(s);
    expect(stand(s, champ, 3)).toEqual({ exp: exp + 1, battles: 2, miss: 0, searches: 1 });
    expect(core.battleXpPlan(ctx(s), battleId(s)).find((r) => r.uid === champ)!.sitsOut).toBe(true);
    expect(missed(s)).toEqual([[3, champ, 'Champion sat out the battle (Smashed Leg).']]);

    s = fight(s, 4);
    expect(core.participation(ctx(s), model(s, champ)).takesPart).toBe(true);
    s = grant(s);
    expect(stand(s, champ, 4)).toEqual({ exp: exp + 2, battles: 3, miss: 0, searches: 2 });
  });

  it('Deep Wound for 2 games in battle 1: the point for battle 1, out of battles 2 and 3, free in battle 4', () => {
    const { s: s0, champ } = band();
    const exp = Number(model(s0, champ).exp);
    let s = grant(injure(fight(s0, 1), champ, { code: '35', games: 2 }));
    expect(stand(s, champ, 1)).toEqual({ exp: exp + 1, battles: 1, miss: 2, searches: 1 });
    s = grant(fight(s, 2));
    expect(stand(s, champ, 2)).toEqual({ exp: exp + 1, battles: 1, miss: 1, searches: 1 });
    s = grant(fight(s, 3));
    expect(stand(s, champ, 3)).toEqual({ exp: exp + 1, battles: 1, miss: 0, searches: 1 });
    s = grant(fight(s, 4));
    expect(stand(s, champ, 4)).toEqual({ exp: exp + 2, battles: 2, miss: 0, searches: 2 });
    expect(missed(s).map((x) => x[0])).toEqual([2, 3]);
    expect(model(s, champ)).not.toHaveProperty('missFrom');
  });

  it('the Well after battle 2, once its experience is granted: he keeps his die for battle 2 and is out of battle 3', () => {
    const { s: s0, champ } = band();
    let s = grant(fight(grant(fight(s0, 1)), 2));
    const exp = Number(model(s, champ).exp);
    s = core.applyLocation(ctx(s), 2, { key: '1 1', answers: wellFor(s, champ) });
    expect(stand(s, champ, 2)).toEqual({ exp, battles: 2, miss: 1, searches: 2 });
    s = grant(fight(s, 3));
    expect(stand(s, champ, 3)).toEqual({ exp, battles: 2, miss: 0, searches: 1 });
  });

  it('taking the Well back and taking it again in the same round leaves him the same', () => {
    const { s: s0, champ } = band();
    let s = grant(fight(s0, 1));
    const well = (x: WarbandState) => core.applyLocation(ctx(x), 1, { key: '1 1', answers: wellFor(x, champ) });
    const back = core.undoLocation(ctx(well(s)), 1);
    expect(stand(back, champ, 1)).toMatchObject({ miss: 0, searches: 2 });
    // taken back for good: he fights battle 2
    expect(stand(grant(fight(back, 2)), champ, 2)).toMatchObject({ battles: 2, miss: 0, searches: 2 });
    s = well(back);
    expect(stand(s, champ, 1)).toMatchObject({ miss: 1, searches: 2 });
    expect(stand(grant(fight(s, 2)), champ, 2)).toMatchObject({ battles: 1, miss: 0, searches: 1 });
  });

  it('taken back while he still misses a game of an earlier battle: that game stays with its battle', () => {
    const { s: s0, champ, capt } = band();
    // Deep Wound in battle 1, two games; the Well after battle 2, taken back in the same round
    let s = grant(fight(grant(injure(fight(s0, 1), champ, { code: '35', games: 2 })), 2));
    const well = core.applyLocation(ctx(s), 2, { key: '1 1', answers: wellFor(s, champ) });
    expect(model(well, champ).miss).toBe(2);
    s = core.undoLocation(ctx(well), 2);
    expect(stand(s, champ, 2)).toMatchObject({ battles: 1, miss: 1, searches: 1 });
    s = grant(fight(s, 3));
    expect(stand(s, champ, 3)).toMatchObject({ battles: 1, miss: 0 });
    expect(model(s, capt).battles).toBe(3);
  });

  it('the leader who was hurt in the battle he won still leads it; the one who sat it out does not', () => {
    const { s: s0, capt } = band();
    const won = (s: WarbandState) =>
      core.battleXpPlan(ctx(s), battleId(s), { won: true }).find((r) => r.uid === capt)!.leader;
    let s = injure(fight(s0, 1), capt, { code: '25', d6: 4 });
    expect(won(s)).toBe(1);
    s = fight(grant(s), 2);
    expect(won(s)).toBe(0);
    const held = core.awardBattleXp(ctx(s), battleId(s), { won: true, underdog: 1 }).campaign!.xp ?? [];
    expect(held.filter((x) => x.uid === capt && x.round === 2)).toEqual([]);
  });

  it('a round the warband does not play costs nobody a game', () => {
    const { s: s0, champ } = band();
    let s = grant(injure(fight(s0, 1), champ, { code: '25', d6: 4 }));
    // battles 2 and 3 were fought by others: the stages close, the game is still to miss
    s = core.advanceRound(ctx(core.advanceRound(ctx(s), T)), T);
    expect(model(s, champ).miss).toBe(1);
    expect(missed(s)).toEqual([]);
    s = grant(fight(s, 4));
    expect(stand(s, champ, 4)).toMatchObject({ battles: 1, miss: 0 });
    expect(missed(s).map((x) => x[0])).toEqual([4]);
  });

  it('is served once per battle, however often it is counted', () => {
    const { s: s0, champ } = band();
    let s = fight(grant(injure(fight(s0, 1), champ, { code: '35', games: 3 })), 2);
    s = core.countBattle(ctx(s), battleId(s));
    expect(model(s, champ).miss).toBe(2);
    s = core.serveSitOuts(ctx(core.countBattle(ctx(s), battleId(s))), 2);
    expect(model(s, champ).miss).toBe(2);
    expect(missed(s)).toHaveLength(1);
  });

  it('marked by hand between the battles: the next one, and taken back again he fights', () => {
    const { s: s0, champ } = band();
    const s = grant(fight(s0, 1));
    const out = core.setParticipation(ctx(s), champ, { miss: 1 });
    expect(stand(grant(fight(out, 2)), champ, 2)).toMatchObject({ battles: 1, miss: 0 });
    // the battle is there already, and he did fight in it: put right by hand
    const fought = core.setParticipation(ctx(fight(out, 2)), champ, { miss: 0 });
    expect(stand(grant(fought), champ, 2)).toMatchObject({ battles: 2, miss: 0 });
    // and hurt in it after all: the battle after it
    const hurt = grant(injure(fought, champ, { code: '25', d6: 4 }));
    expect(stand(hurt, champ, 2)).toMatchObject({ battles: 2, miss: 1 });
    // the counter of the injury sheet does the same
    expect(model(core.adjustMiss(ctx(fight(out, 2)), champ, -1), champ)).not.toHaveProperty('missFrom');
  });

  it('one kept away until he is switched back is in the chronicle under the battle he missed, once', () => {
    const { s: s0, champ } = band();
    let s = grant(fight(core.setParticipation(ctx(s0), champ, { sitsOut: true }), 1));
    expect(missed(s)).toEqual([[1, champ, 'Champion sat out the battle (not taking part).']]);
    s = core.serveSitOuts(ctx(core.advanceRound(ctx(s), T)), 1);
    expect(missed(s)).toHaveLength(1);
    expect(model(s, champ).sitsOut).toBe(true);
  });
});

describe('what a Hero who sat the battle out does not do', () => {
  it('his skill gives no extra exploration die', () => {
    const rule = data.PB_EXPLORE_RULES.find((r) => r.from.skill)!;
    const { s: s0, champ } = band();
    const s1 = structuredClone(s0);
    model(s1, champ).skills = [rule.from.skill!];
    const has = (s: WarbandState, round: number) => core.exploreAllowances(ctx(s), round).some((a) => a.id === rule.id);
    let s = fight(s1, 1);
    expect(has(s, 1)).toBe(true);
    // marked by hand after battle 1 (no casualty): battle 1 is untouched, battle 2 is missed, before and after it is counted
    s = core.setParticipation(ctx(grant(s)), champ, { miss: 1 });
    expect(has(s, 1)).toBe(true);
    s = fight(s, 2);
    expect(has(s, 2)).toBe(false);
    s = grant(s);
    expect(has(s, 2)).toBe(false);
  });

  it('the leader hurt in the battle fought in it, the Eye of the Gods is told', () => {
    let s = core.newWarband(data, 'maraudersofchaos');
    s = core.setCampaignOn(ctx(core.addUnit(ctx(s), 'chieftain')), true);
    const lead = core.leaderUid(ctx(s))!;
    s = injure(fight(s, 1), lead, { code: '25', d6: 4 });
    expect(core.eyeSuggest(ctx(s), 1).leaderFought).toBe(true);
    s = fight(grant(s), 2);
    expect(core.eyeSuggest(ctx(s), 2).leaderFought).toBe(false);
    expect(core.eyeSuggest(ctx(grant(s)), 2).leaderFought).toBe(false);
  });
});

describe('a save from before missFrom', () => {
  /** As an older version wrote it: games to miss and no word where they come from. */
  const older = (s: WarbandState, games: Record<number, number>) => {
    const o = structuredClone(s);
    for (const [uid, n] of Object.entries(games)) {
      const m = model(o, Number(uid));
      m.miss = n;
      m.missWhy = 'Deep Wound';
      delete m.missFrom;
    }
    return o;
  };
  const loaded = (s: WarbandState) => {
    const r = core.loadSave(data, core.writeSave(ctx(s)));
    if (!r.ok) throw new Error(r.msg);
    return r;
  };

  it('loads without a note, its games counted from the stage it stands at; loading it again changes nothing', () => {
    const { s: s0, champ, warr } = band();
    const r = loaded(older(grant(fight(s0, 1)), { [champ]: 1, [warr]: 3 }));
    expect(r.notes).toEqual([]);
    expect(model(r.state, champ)).toMatchObject({ miss: 1, missFrom: 1, missWhy: 'Deep Wound' });
    expect(model(r.state, warr)).toMatchObject({ miss: 3, missFrom: 1 });
    // whoever has none to miss gets no key
    expect(r.state.models.filter((m) => 'missFrom' in m)).toHaveLength(2);
    expect(loaded(r.state).state).toEqual(r.state);
  });

  for (const [how, open] of [
    ['loaded from a file', (s: WarbandState) => loaded(s).state],
    ['read from the device as it is', (s: WarbandState) => s],
  ] as const)
    it(`${how}: several warriors with several games to miss each serve theirs, from the next battle on`, () => {
      const { s: s0, capt, champ, warr } = band();
      let s = open(older(grant(fight(s0, 1)), { [champ]: 1, [warr]: 3 }));
      const battles: number[][] = [];
      for (const round of [2, 3, 4, 5]) {
        s = grant(fight(s, round));
        battles.push([capt, champ, warr].map((u) => model(s, u).battles ?? 0));
      }
      expect(battles).toEqual([
        [2, 1, 1],
        [3, 2, 1],
        [4, 3, 1],
        [5, 4, 2],
      ]);
      expect(missed(s).map(([round, uid]) => [round, uid])).toEqual([
        [2, champ],
        [2, warr],
        [3, warr],
        [4, warr],
      ]);
    });

  it('standing at Setup, he misses the first battle', () => {
    const { s: s0, champ } = band();
    const s = grant(fight(loaded(older(s0, { [champ]: 1 })).state, 1));
    expect(stand(s, champ, 1)).toMatchObject({ battles: 0, miss: 0, searches: 1 });
  });
});

/** The answers that send this Hero down the Well and let him fail its test. */
function wellFor(s: WarbandState, uid: number): Record<string, number | number[] | boolean | string> {
  const answers: Record<string, number | number[] | boolean | string> = {};
  for (let i = 0; i < 10; i++) {
    const r = core.resolveLocation(ctx(s), '1 1', answers);
    if (r.done) return answers;
    answers[r.question!.id] = r.question!.kind === 'hero' ? uid : false;
  }
  throw new Error('no end');
}

describe('why a warrior sits out, set by hand (#296)', () => {
  /** A warband after its first battle, its Captain carrying an Old Battle Wound. */
  const wounded = () =>
    core.update(ctx(grant(fight(band().s, 1))), (d) => {
      d.models[0]!.inj = [{ code: '32', name: 'Old Battle Wound' }];
    });
  /** The next battle is played and its experience granted. */
  const serve = (s: core.WarbandState) => grant(fight(s, 2));
  const line = (s: core.WarbandState) => (s.campaign!.log ?? []).filter((e) => e.type === 'missed').map((e) => e.text);
  const set = (s: core.WarbandState, why?: string) =>
    core.setParticipation(ctx(s), s.models[0]!.uid, { miss: 1, ...(why !== undefined ? { why } : {}) });

  it('is never guessed from an Old Battle Wound he carries', () => {
    expect(line(serve(set(wounded())))[0]).toMatch(/sat out the battle \(not taking part\)\.$/);
  });

  it('is what the player says it was', () => {
    expect(line(serve(set(wounded(), 'Old Battle Wound')))[0]).toMatch(/\(Old Battle Wound\)\.$/);
    expect(line(serve(set(wounded(), core.ownReason(' at the tavern '))))[0]).toMatch(/\(“at the tavern”\)\.$/);
  });

  it('is forgotten with the games', () => {
    const s = set(wounded(), 'Old Battle Wound');
    const back = core.setParticipation(ctx(s), s.models[0]!.uid, { miss: 0 });
    expect(back.models[0]!.missWhy).toBeUndefined();
  });

  it('in the player’s own words leaves a cleaned save without them', () => {
    const s = serve(set(wounded(), core.ownReason('Secret reason')));
    const waiting = set(wounded(), core.ownReason('Another secret'));
    for (const state of [s, waiting]) {
      const clean = JSON.stringify(core.sanitizeSave(data, state));
      expect(clean).not.toMatch(/secret/i);
    }
  });
});
