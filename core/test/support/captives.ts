/* Warbands with a man in captivity, for the tests of the captors' side in core, server and app. */
import {
  addUnit,
  ctxOf,
  injure,
  newWarband,
  openLedger,
  setModelName,
  toggleEq,
  type GameData,
  type WarbandState,
} from '../../src/index.ts';

/** A warband with a Hero of that name after its first battle, `bid` on the server; in it he was taken captive, unless `taken` is false. */
export function captiveSave(data: GameData, wb: string, name: string, hero: string, bid: string | null, taken = true) {
  const ctx = (s: WarbandState) => ctxOf(data, s);
  let s = addUnit(ctx(newWarband(data, wb)), data.WARBANDS[wb]!.units[0]!.id);
  s = addUnit(ctx(s), data.WARBANDS[wb]!.units[1]!.id);
  const uid = s.models[1]!.uid;
  s = setModelName(ctx(s), uid, hero);
  s = toggleEq(ctx(s), uid, 'Schwert', true);
  s = structuredClone(s);
  s.name = name;
  s.campaign = {
    ...s.campaign,
    on: true,
    round: 1,
    districts: {},
    battles: [{ id: 900, round: 1, serverId: bid ?? '' }],
  };
  s.campaign.casualties = [
    { id: 901, round: 1, battleId: 900, victim: { uid, name: hero }, attacker: { name: '' }, result: 'pending' },
  ] as never;
  s.campaign.logSeq = 901;
  s = openLedger(ctx(s));
  if (bid && taken) s = injure(ctx(s), uid, { hero: { code: '61', captured: { fate: 'held', by: 'the enemy' } } });
  return { data: { ...JSON.parse(JSON.stringify(s)), format: 2 } as Record<string, unknown>, uid };
}
