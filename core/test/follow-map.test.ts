/* A warband's file follows the campaign's map (core/src/campaign/followMap.ts), and the house rules around the map:
   "District benefits" and the reach rule. Warbands and battles are invented. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { CampaignMapSource, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);
const RAVENS = 'ravens',
  CLAW = 'claw';

/** A mercenary warband in a campaign, marked after `round` battles. */
function band(round = 0, districts: Record<string, 'foothold' | 'control'> = {}): WarbandState {
  const s = core.addUnit(ctx(core.setCampaignOn(ctx(core.newWarband(data, 'merc')), true)), 'capt');
  return { ...s, campaign: { ...s.campaign!, round, districts } };
}
const battle = (round: number, district: string, sides: Record<string, string>) => ({
  id: `b${round}`,
  round,
  district,
  closedAt: `2026-12-2${round}T10:00:00.000Z`,
  sides: Object.entries(sides).map(([warbandId, outcome]) => ({ warbandId, outcome })),
});
const map = (
  battles: CampaignMapSource['battles'],
  corrections: CampaignMapSource['corrections'] = [],
): CampaignMapSource => ({ battles, corrections });
const districtEvents = (s: WarbandState) =>
  (s.campaign?.log ?? [])
    .filter((e) => e.type === 'district')
    .map((e) => ({ round: e.round, text: e.text, data: e.data }));

describe('a warband’s file follows the map', () => {
  it('the only one at a district controls it, and the chronicle names the battle', () => {
    const s = core.followMap(
      ctx(band()),
      map([battle(1, 'gaol', { [RAVENS]: 'victory', [CLAW]: 'routed' })]),
      RAVENS,
      1,
    );
    expect(s.campaign!.districts).toEqual({ gaol: 'control' });
    expect(districtEvents(s)).toEqual([
      {
        round: 1,
        text: `Gained control of ${core.districtName(ctx(s), 'gaol')}, alone there – after battle 1.`,
        data: { district: 'gaol', before: 'none', after: 'control' },
      },
    ]);
  });

  it('a second warband at the same place takes the control, not the foothold', () => {
    const both = map([
      battle(1, 'gaol', { [RAVENS]: 'victory', [CLAW]: 'routed' }),
      battle(2, 'gaol', { [CLAW]: 'victory', other: 'routed' }),
    ]);
    const ravens = core.followMap(ctx(band(1, { gaol: 'control' })), both, RAVENS, 2);
    expect(ravens.campaign!.districts).toEqual({ gaol: 'foothold' });
    expect(districtEvents(ravens).map((e) => [e.round, e.text])).toEqual([
      [2, `No longer the only one at ${core.districtName(ctx(ravens), 'gaol')} – after battle 2.`],
    ]);
    const claw = core.followMap(ctx(band(1)), both, CLAW, 2);
    expect(claw.campaign!.districts).toEqual({ gaol: 'foothold' });
    // the control's own effects go with it: the Gaol frees captives only for who controls it
    expect(core.injuryDistricts(ctx(band(1, { gaol: 'control' }))).gaol).toBe(true);
    expect(core.injuryDistricts(ctx(ravens)).gaol).toBe(false);
  });

  it('a correction by the leaders is the cause, with their reason', () => {
    const s = core.followMap(
      ctx(band(1, { gaol: 'control' })),
      map(
        [battle(1, 'gaol', { [RAVENS]: 'victory', [CLAW]: 'routed' })],
        [
          {
            district: 'gaol',
            warbandId: RAVENS,
            foothold: false,
            at: '2026-12-22T00:00:00.000Z',
            reason: 'It burnt down.',
          },
        ],
      ),
      RAVENS,
      2,
    );
    expect(s.campaign!.districts).toEqual({ gaol: 'none' });
    expect(districtEvents(s)[0]!.text).toBe(
      `Lost the foothold at ${core.districtName(ctx(s), 'gaol')} – the leaders corrected the map: It burnt down.`,
    );
  });

  it('the change of a district is explained in the list of changes; one set past the map is not', () => {
    const before = band(1, { gaol: 'control' });
    const both = map([
      battle(1, 'gaol', { [RAVENS]: 'victory', [CLAW]: 'routed' }),
      battle(2, 'gaol', { [CLAW]: 'victory', other: 'routed' }),
    ]);
    const why = (after: WarbandState) =>
      core
        .reconcile(core.diffWarbands(data, before, after, 2), core.battleEvidence(after, 'b2', 2))
        .filter((c) => c.kind === 'district');
    const after = core.followMap(ctx(before), both, RAVENS, 2);
    const event = after.campaign!.log!.find((e) => e.type === 'district')!;
    expect(why(after)).toEqual([expect.objectContaining({ eventRef: `evt:${event.id}`, unexplained: false })]);
    expect(why(core.setDistrict(ctx(before), 'gaol', 'foothold'))).toEqual([
      expect.objectContaining({ unexplained: true }),
    ]);
  });

  it('a file that agrees already stays the same object', () => {
    const s = band(1, { gaol: 'control' });
    const m = map([battle(1, 'gaol', { [RAVENS]: 'victory', [CLAW]: 'routed' })]);
    expect(core.followMap(ctx(s), m, RAVENS, 2)).toBe(s);
    const once = core.followMap(ctx(band()), m, RAVENS, 1);
    expect(core.followMap(ctx(once), m, RAVENS, 1)).toBe(once);
    // "none" written down is nothing held
    const none = { ...s, campaign: { ...s.campaign!, districts: { gaol: 'none' as const } } };
    expect(core.followMap(ctx(none), map([]), RAVENS, 2)).toBe(none);
  });

  it('switches the campaign layer on, or neither the chronicle nor the injuries would know', () => {
    const off = core.addUnit(ctx(core.newWarband(data, 'merc')), 'capt');
    const s = core.followMap(ctx(off), map([battle(1, 'gaol', { [RAVENS]: 'victory', x: 'routed' })]), RAVENS, 1);
    expect(s.campaign!.on).toBe(true);
    expect(districtEvents(s)).toHaveLength(1);
    expect(off.campaign?.districts?.gaol).toBeUndefined();
  });
});

describe('the house rule "District benefits"', () => {
  const at = (id: string, on: boolean) => {
    const s = band(1, Object.fromEntries(data.DISTRICTS.map((d) => [d.id, id === d.id ? 'control' : 'none'])) as never);
    return on ? s : core.setHouseBool(ctx(s), 'districtBenefits', false);
  };
  const half = (kind: string) => {
    for (const d of data.DISTRICTS)
      for (const e of d.effects) if (e.kind === kind && e.keys?.length) return { district: d.id, key: e.keys[0]! };
    throw new Error(`no district with ${kind}`);
  };

  it('is on by default, and declared on the export when off', () => {
    expect(core.houseRules(band()).districtBenefits).toBe(true);
    expect(core.houseDeviations(ctx(band())).map((d) => d.key)).not.toContain('districtBenefits');
    expect(core.houseDeviations(ctx(at('gaol', false))).map((d) => d.key)).toContain('districtBenefits');
    expect(core.houseDifferences({}, { districtBenefits: false })).toEqual(['districtBenefits']);
  });

  it('off, no district changes a price', () => {
    const item = half('itemHalf'),
      hire = half('hireHalf');
    expect(core.priceMod(ctx(at(item.district, true)), 'item', item.key)).toBe(0.5);
    expect(core.priceMod(ctx(at(item.district, false)), 'item', item.key)).toBe(1);
    expect(core.itemHalfActive(ctx(at(item.district, false)), item.key)).toBe(false);
    expect(core.priceMod(ctx(at(hire.district, true)), 'hire', hire.key)).toBe(0.5);
    expect(core.priceMod(ctx(at(hire.district, false)), 'hire', hire.key)).toBe(1);
    expect(core.activeDistrictEffects(ctx(at(item.district, false)))).toEqual([]);
  });

  it('off, no district changes an injury', () => {
    const on = at('templemorr', true),
      off = at('templemorr', false);
    const capt = on.models[0]!;
    expect(core.heroRollProblem(ctx(on), capt, { code: '11-15', saved: 'morr' })).toBeNull();
    expect(core.heroRollProblem(ctx(off), capt, { code: '11-15', saved: 'morr' })).toMatch(/Temple of Morr/);
    expect(core.injuryDistricts(ctx(at('gaol', true))).gaol).toBe(true);
    expect(Object.values(core.injuryDistricts(ctx(at('gaol', false)))).some(Boolean)).toBe(false);
  });
});

describe('the reach rule of a campaign', () => {
  it('is off where nothing is said, and no warband differs in it', () => {
    expect(core.mapReach({})).toBe(false);
    expect(core.mapReach(null)).toBe(false);
    expect(core.mapReach({ mapReach: 'yes' })).toBe(false);
    expect(core.mapReach({ mapReach: true })).toBe(true);
    expect(core.HOUSE_RULE_KEYS).not.toContain('mapReach');
    expect(core.houseDifferences({ mapReach: true }, {})).toEqual([]);
  });
});
