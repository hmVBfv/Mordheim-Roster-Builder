/* S3 (Rob, 28.12.2026, R8): Hired Swords earn experience "in exactly the same way as Henchmen" (mordheimer.net, Hired Swords): the point for
   surviving, the underdog bonus and the scenario's points, never a point for an enemy put out of action or for leading. Dramatis Personae and
   those whose own entry says they gain none earn nothing. The battle's protocol knows them by name. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { Casualty, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);

/** A Captain and two Warriors with a Halfling Scout (hs1), in a campaign, in the aftermath of battle 1. */
function band(wb = 'merc') {
  let s = core.newWarband(data, wb);
  for (const u of data.WARBANDS[wb]!.units.filter((x) => x.req)) s = core.addUnit(ctx(s), u.id);
  s = core.hireHS(ctx(s), 'halfling', 'hs1');
  s = core.setCampaignOn(ctx(s), true);
  s = core.advanceRound(ctx(s), '2026-12-28');
  s = core.addBattle(ctx(s), { round: 1, outcome: 'Victory' });
  const battle = (s.campaign!.battles as { id: number }[])[0]!.id;
  return { s, battle };
}
const hire = (s: WarbandState, uid = 'hs1') => (s.hired ?? []).find((h) => h.uid === uid)!;
const row = (s: WarbandState, battle: number, uid: string, opts: core.BattleXpOptions = {}) =>
  core.battleXpPlan(ctx(s), battle, opts).find((r) => r.uid === uid);
const grant = (s: WarbandState, battle: number, opts: core.BattleXpOptions = {}) =>
  core.applyBattleResults(ctx(core.countBattle(ctx(core.awardBattleXp(ctx(s), battle, opts)), battle)));

describe('experience of a Hired Sword', () => {
  it('has a line with the point for surviving, the underdog bonus and the scenario, none for leading', () => {
    const { s, battle } = band();
    expect(
      row(s, battle, 'hs1', { underdog: 2, scenario: [{ uid: 'hs1', amount: 1, reason: 'held the gate' }] }),
    ).toMatchObject({
      name: 'Halfling Scout',
      hero: false,
      survives: 1,
      leader: 0,
      kills: 0,
      underdog: 2,
      scenario: 1,
      total: 4,
      exp: 0,
      sitsOut: false,
      dead: false,
    });
  });

  it('is written onto him with the warriors, and counts his battle', () => {
    const { s: s0, battle } = band();
    const s = grant(s0, battle, { underdog: 2, scenario: [{ uid: 'hs1', amount: 1, reason: 'held the gate' }] });
    expect(hire(s)).toMatchObject({ exp: 4, battles: 1 });
    expect((s.campaign!.log ?? []).filter((e) => e.type === 'xp' && e.data?.uid === 'hs1')).toHaveLength(1);
    // 2 experience: an advance is due (on the Heroes' table)
    expect(core.hsAdvancesDue(hire(s))).toBe(1);
    // the warriors' points are what they were: survived and, the leader, the win
    expect(s.models.map((m) => Number(m.exp))).toEqual(s0.models.map((m, i) => Number(m.exp) + (i === 0 ? 4 : 3)));
  });

  it('is held until applied, and can be cleared with the rest', () => {
    const { s: s0, battle } = band();
    const held = core.awardBattleXp(ctx(s0), battle);
    expect(held.campaign!.xp!.filter((x) => x.hireUid === 'hs1')).toMatchObject([{ amount: 1, applied: false }]);
    expect(hire(held).exp).toBe(0);
    expect(hire(core.clearPendingXp(ctx(held))).exp).toBe(0);
    expect(core.schemaNotes(core.warbandSaveSchema, core.writeSave(ctx(held)))).toEqual([]);
  });

  it('is none for a Dramatis Persona or for one whose entry says he gains none', () => {
    const { s: s0, battle } = band();
    let s = core.hireDP(ctx(s0), Object.keys(data.DRAMATIS)[0]!, 'dp1');
    s = core.hireHS(ctx(s), 'ninja', 'hs2');
    expect(row(s, battle, 'dp1')).toBeUndefined();
    expect(row(s, battle, 'hs2')).toBeUndefined();
    s = grant(s, battle);
    expect(hire(s, 'hs2').exp).toBe(0);
    expect((s.dp ?? [])[0]).not.toHaveProperty('exp');
  });

  it('knows every Hired Sword whose own entry says he gains none', () => {
    const says = Object.entries(data.HIREDSWORDS)
      .filter(([, e]) => /no experience|never gains? experience/i.test(String(e.sp)))
      .map(([k]) => k)
      .sort();
    // these three say it of a companion (a bodyguard, snakes, a wolf), not of themselves
    const own = says.filter((k) => !['cathayanmerchant', 'snakecharmer', 'wolfpriest'].includes(k));
    expect(own).toEqual(['bonegoliath', 'chaosfury', 'clanskryreratogre', 'ninja']);
    for (const key of own) expect(core.hireEarnsXp(ctx(band().s), { key, uid: 'hs9' }), key).toBe(false);
    for (const key of ['cathayanmerchant', 'snakecharmer', 'wolfpriest', 'halfling'])
      expect(core.hireEarnsXp(ctx(band().s), { key, uid: 'hs9' }), key).toBe(true);
  });

  it('is none for one who died in the battle and is still listed', () => {
    const { s: s0, battle } = band();
    const s = core.addCasualty(ctx(s0), { victim: { name: 'Halfling Scout', grade: 'hench', hireUid: 'hs1' } });
    const cas = s.campaign!.casualties!.at(-1) as Casualty;
    const dead = core.resolveCasualtyRoll(ctx(s), cas.id, '1-2');
    expect(row(dead, battle, 'hs1')).toMatchObject({ dead: true, total: 0 });
    expect(hire(grant(dead, battle)).exp).toBe(0);
  });
});

describe('a Hired Sword in the battle form', () => {
  it('is our man by his name, as victim and as attacker', () => {
    const { s: s0 } = band();
    const d = {
      round: 1,
      district: '',
      notes: '',
      sides: [
        { key: 'me', name: 'Us', wb: 'merc', outcome: 'Defeat' },
        { key: '', name: 'Them', wb: 'skaven', outcome: 'Victory' },
      ],
      cas: [
        { vSide: 0, vPick: '', vName: 'Halfling Scout', aSide: 1, aPick: '', aName: 'Clawlord', note: '' },
        { vSide: 1, vPick: '', vName: 'Verminkin', aSide: 0, aPick: '', aName: 'Halfling Scout', note: '' },
      ],
    };
    const s = core.saveBattleDraft(ctx(s0), null, d as core.BattleDraft).s;
    const [down, took] = s.campaign!.casualties! as Casualty[];
    expect(down!.victim).toMatchObject({ uid: null, hireUid: 'hs1', grade: 'hench', name: 'Halfling Scout' });
    expect(took!.attacker).toMatchObject({ uid: null, hireUid: 'hs1' });
    expect(took!.victim).not.toHaveProperty('hireUid');
    // a Henchman earns nothing for putting an enemy out of action, and so does he
    expect((s.campaign!.xp ?? []).length).toBe(0);
    expect(core.schemaNotes(core.warbandSaveSchema, core.writeSave(ctx(s)))).toEqual([]);
  });

  it('is not taken for ours on the other side', () => {
    const { s: s0 } = band();
    const d = {
      round: 1,
      district: '',
      notes: '',
      sides: [
        { key: 'me', name: 'Us', wb: 'merc', outcome: 'Defeat' },
        { key: '', name: 'Them', wb: 'merc', outcome: 'Victory' },
      ],
      cas: [{ vSide: 1, vPick: '', vName: 'Halfling Scout', aSide: '', aPick: '', aName: '', note: '' }],
    };
    const s = core.saveBattleDraft(ctx(s0), null, d as core.BattleDraft).s;
    expect(s.campaign!.casualties![0]!.victim).not.toHaveProperty('hireUid');
  });
});
