/* What the districts of the campaign map give beyond prices and injuries (K7): the shards of a rich battlefield, the bonus on rare items, the
   leader's Leadership, and the hints about gate fee and toll. Source: the campaign rules of https://mordheim-map.com/campaign-rules. Every one
   of them is off when the campaign plays without "District benefits". */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { DistrictHold, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);
const RICH = data.DISTRICTS.filter((d) => d.abundance).map((d) => d.id);

/** A mercenary warband: what it holds, and the battles it fought in round 1 – [district, its outcome]. */
function band(districts: Record<string, DistrictHold> = {}, battles: [string, string][] = []): WarbandState {
  let s: WarbandState = core.newWarband(data, 'merc');
  for (const u of data.WARBANDS.merc!.units.filter((x) => x.t === 'hero')) s = core.addUnit(ctx(s), u.id);
  return {
    ...s,
    campaign: {
      on: true,
      round: 1,
      districts,
      battles: battles.map(([district, outcome], i) => ({
        id: i + 1,
        round: 1,
        district,
        sides: [
          { key: 'me', outcome },
          { key: 'x', outcome: 'defeat' },
        ],
      })),
    },
  };
}
const off = (s: WarbandState): WarbandState => core.setHouseBool(ctx(s), 'districtBenefits', false);
const leader = (s: WarbandState) => s.models.find((m) => core.isLeaderModel(ctx(s), m))!;
const ld = (s: WarbandState, uid: number) =>
  core.effProfile(
    ctx(s),
    s.models.find((m) => m.uid === uid)!,
  )!.Ld;

describe('the data', () => {
  it('names what a district gives beside its text, and every rich district gives shards', () => {
    const gives = data.DISTRICTS.flatMap((d) => d.effects.filter((e) => e.gives).map((e) => [d.id, e] as const));
    const of = (kind: string) => gives.filter(([, e]) => e.gives === kind).map(([id]) => id);
    expect(of('winShards')).toEqual(RICH);
    expect(of('gateFee')).toEqual(data.DISTRICTS.filter((d) => d.gate).map((d) => d.id));
    expect([of('rareRoll'), of('leaderLd'), of('toll')]).toEqual([
      ['marketsquare'],
      ['statuegotthard'],
      ['middlebridge'],
    ]);
    // the legacy app lists the effects of kind "other" as text: they keep that kind
    for (const [id, e] of gives) expect(e.kind, id).toBe('other');
  });
});

describe('Abundance of Wyrdstone', () => {
  const won = (id = 'marketsquare') => band({}, [[id, 'victory']]);

  it.each(RICH)('the winner of a battle at %s rolls for shards, whoever holds it', (id) => {
    expect(core.winShardsDue(ctx(won(id)), 1)).toEqual([
      { battle: 1, district: id, name: core.districtName(ctx(won()), id), taken: null },
    ]);
  });

  it('not the loser, not after a draw, not at another district, not in another round', () => {
    for (const s of [
      band({}, [['marketsquare', 'defeat']]),
      band({}, [['marketsquare', 'draw']]),
      band({ marketsquare: 'control' }, [['cityhall', 'victory']]),
      band({}, [['', 'victory']]),
      band(),
    ])
      expect(core.winShardsDue(ctx(s), 1)).toEqual([]);
    expect(core.winShardsDue(ctx(won()), 2)).toEqual([]);
  });

  it.each([
    [1, 1],
    [2, 1],
    [3, 2],
    [4, 2],
    [5, 3],
    [6, 3],
  ])('a die of %i gives %i shards, into the stash and into the balance', (die, shards) => {
    const s = core.recordWinShards(ctx(won()), 1, 1, { value: [die], by: 'app' });
    expect(s.stash?.wyrd).toBe(shards);
    expect(core.winShardsDue(ctx(s), 1)[0]!.taken).toEqual({ rolled: { value: [die], by: 'app' }, shards });
    expect(core.postBattleSummary(ctx(s), 1)).toMatchObject({
      wyrd: { found: shards },
      finds: [{ kind: 'wyrd', source: 'district:marketsquare', amount: shards }],
    });
    expect(s.campaign!.log!.at(-1)!.text).toContain('Market Square');
  });

  it('is rolled once for each battle, beside the exploration, and can be taken back', () => {
    let s = band({}, [
      ['marketsquare', 'victory'],
      ['thepit', 'victory'],
    ]);
    s = core.recordExploration(ctx(s), 1, { rolled: [6, 5, 4], by: 'entered' }); // 15: three shards
    const explored = s.stash!.wyrd!;
    s = core.recordWinShards(ctx(s), 1, 1, { value: [6], by: 'entered' });
    expect(core.recordWinShards(ctx(s), 1, 1, { value: [6], by: 'entered' })).toBe(s);
    s = core.recordWinShards(ctx(s), 1, 2, { value: [3], by: 'entered' });
    expect(s.stash!.wyrd).toBe(explored + 5);
    // a second exploration replaces only the first one
    s = core.clearExploration(ctx(s), 1);
    expect(s.stash!.wyrd).toBe(5);
    s = core.clearWinShards(ctx(s), 1, 1);
    expect(s.stash!.wyrd).toBe(2);
    expect(core.winShardsDue(ctx(s), 1).map((x) => x.taken?.shards ?? null)).toEqual([null, 2]);
    expect(core.postBattleSummary(ctx(s), 1).finds.map((f) => f.source)).toEqual(['district:thepit']);
  });

  it('is not taken back once the shards have left the stash, nor recorded without a proper die', () => {
    const s = core.recordWinShards(ctx(won()), 1, 1, { value: [6], by: 'entered' });
    const spent = core.stashAdjust(ctx(s), 'wyrd', -1);
    expect(core.clearWinShards(ctx(spent), 1, 1)).toBe(spent);
    const fresh = won();
    for (const value of [[], [0], [7], [1, 2]])
      expect(core.recordWinShards(ctx(fresh), 1, 1, { value, by: 'entered' })).toBe(fresh);
    expect(core.recordWinShards(ctx(fresh), 1, 9, { value: [3], by: 'entered' })).toBe(fresh);
  });

  it('gives nothing without district benefits, but what was rolled before stays and can be taken back', () => {
    expect(core.winShardsDue(ctx(off(won())), 1)).toEqual([]);
    const s = off(core.recordWinShards(ctx(won()), 1, 1, { value: [6], by: 'entered' }));
    expect(core.winShardsDue(ctx(s), 1)).toMatchObject([{ battle: 1, taken: { shards: 3 } }]);
    expect(core.clearWinShards(ctx(s), 1, 1).stash!.wyrd).toBe(0);
  });
});

describe('Market Square: +2 on the roll for rare items', () => {
  const rare = data.CATALOG.find((x) => x.en === 'Lantern' || /^Rare (\d+)$/.test(String(x.rare)))!.de;
  const modifiers = (s: WarbandState) =>
    core.searchModifiers(ctx(s), leader(s).uid, rare).map((m) => [m.label, m.value]);

  it('for the warband that controls it, and for nobody else', () => {
    expect(modifiers(band({ marketsquare: 'control' }))).toContainEqual(['Market Square', 2]);
    for (const s of [band(), band({ marketsquare: 'foothold' }), off(band({ marketsquare: 'control' }))])
      expect(modifiers(s).map(([label]) => label)).not.toContain('Market Square');
  });
});

describe('Statue of Count Gotthard: the leader gains +1 Ld', () => {
  const held = (hold: DistrictHold) => band({ statuegotthard: hold });

  it('in his profile and in what is shown as changed, for him alone', () => {
    const s = held('control'),
      plain = band();
    const uid = leader(s).uid;
    for (const m of plain.models)
      expect([m.uid, ld(s, m.uid)]).toEqual([m.uid, Number(ld(plain, m.uid)) + (m.uid === uid ? 1 : 0)]);
    expect(core.dispMod(ctx(s), leader(s)).Ld).toBe(core.dispMod(ctx(plain), leader(plain)).Ld + 1);
    expect(core.leaderBoons(ctx(s), leader(s))).toEqual([{ district: 'Statue of Count Gotthard', by: 1 }]);
  });

  it('needs control, and the district benefits', () => {
    for (const s of [held('foothold'), off(held('control'))]) {
      expect(ld(s, leader(s).uid)).toBe(ld(band(), leader(s).uid));
      expect(core.leaderBoons(ctx(s), leader(s))).toEqual([]);
    }
  });

  it('does not decide who leads', () => {
    // two Heroes of one Leadership and experience: the bonus must not make a tie, nor break it
    for (const wb of Object.keys(data.WARBANDS)) {
      let s: WarbandState = core.newWarband(data, wb);
      for (const u of data.WARBANDS[wb]!.units.filter((x) => x.t === 'hero')) s = core.addUnit(ctx(s), u.id);
      const statue = { ...s, campaign: { ...s.campaign, on: true, districts: { statuegotthard: 'control' } } };
      expect([wb, core.leaderUid(ctx(statue as WarbandState)), core.leaderTie(ctx(statue as WarbandState))]).toEqual([
        wb,
        core.leaderUid(ctx(s)),
        core.leaderTie(ctx(s)),
      ]);
    }
  });
});

describe('gate fee and toll are hints', () => {
  it('5 gc for a battle beyond the gates without a foothold at one of them', () => {
    expect(core.gateFeeHint(ctx(band({}, [['cityhall', 'defeat']])), 1)).toEqual({ gc: 5, places: ['City Hall'] });
    for (const s of [
      band({}, [['westgate', 'defeat']]),
      band({ eastgate: 'foothold' }, [['cityhall', 'defeat']]),
      band({}, [['', 'victory']]),
      band(),
      off(band({}, [['cityhall', 'defeat']])),
    ])
      expect(core.gateFeeHint(ctx(s), 1)).toBeNull();
  });

  it('2D6 gc of toll for the warband that controls the Middle Bridge', () => {
    expect(core.tollHint(ctx(band({ middlebridge: 'control' })))).toEqual({ district: 'Middle Bridge', dice: '2D6' });
    for (const s of [band(), band({ middlebridge: 'foothold' }), off(band({ middlebridge: 'control' }))])
      expect(core.tollHint(ctx(s))).toBeNull();
  });
});
