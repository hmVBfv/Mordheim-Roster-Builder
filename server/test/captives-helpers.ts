/* Warbands with a man in captivity, for the tests of the captors' side. */
import {
  addUnit,
  ctxOf,
  injure,
  newWarband,
  openLedger,
  setModelName,
  toggleEq,
  type WarbandState,
} from '@mordheim/core';
import { loadGameData } from '@mordheim/core/node';

const data = loadGameData();
const ctx = (s: WarbandState) => ctxOf(data, s);

/** A warband with one Hero of that name, who was taken captive in these battles' first – or in none. */
export function save(wb: string, name: string, hero: string, bid: string | null) {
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
  if (bid) s = injure(ctx(s), uid, { hero: { code: '61', captured: { fate: 'held', by: 'the enemy' } } });
  return { data: { ...JSON.parse(JSON.stringify(s)), format: 2 } as Record<string, unknown>, uid };
}
