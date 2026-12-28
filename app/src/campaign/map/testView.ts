/* The invented test campaign as the server answers it (server/src/map.ts): four warbands, five battles in three rounds, and a foothold at
   the Poor Quarter set by hand. For the tests of the map, in Vitest and in Playwright. */
import { explored, holders, type MapBattle } from '@mordheim/core';
import type { Outcome } from '../../battle/api.ts';
import type { CampaignRole, CampaignView, Enrolment, MapCorrected } from '../api.ts';

export const RAVENS = 'w-ravens',
  CLAW = 'w-claw',
  DRAK = 'w-drak',
  TROUPE = 'w-troupe';
const T0 = '2026-12-27T09:00:00.000Z';

const enrolment = (id: string, playerId: string, name: string, wbType: string, subtype?: string): Enrolment => ({
  id: `e-${id}`,
  warbandId: id,
  playerId,
  player: playerId,
  status: 'active',
  fromRound: 0,
  createdAt: T0,
  confirmedAt: T0,
  name,
  wbType,
  wbName: name,
  headRev: 1,
  updatedAt: T0,
  tag: null,
  subtype: subtype ?? null,
  houseDiffers: [],
  districts: [],
});
type Fought = [id: string, round: number, title: string, district: string, sides: Record<string, Outcome>];
const FOUGHT: Fought[] = [
  ['b1', 1, 'Skirmish at the Market Square', 'marketsquare', { [RAVENS]: 'victory', [CLAW]: 'routed' }],
  ['b2', 1, 'Among the graves', 'cemetery', { [TROUPE]: 'victory', [DRAK]: 'routed' }],
  ['b3', 2, 'The road to the Temple', 'cemetery', { [RAVENS]: 'victory', [DRAK]: 'routed' }],
  ['b4', 2, 'Rats in the market', 'marketsquare', { [TROUPE]: 'victory', [CLAW]: 'routed' }],
  [
    'b5',
    3,
    'The Comet’s Shard',
    'marketsquare',
    { [TROUPE]: 'victory', [RAVENS]: 'routed', [CLAW]: 'routed', [DRAK]: 'defeat' },
  ],
];
const NAMES: Record<string, string> = {
  marketsquare: 'Market Square',
  cemetery: 'The Cemetery',
  poorquarter: 'Poor Quarter',
};

/** `me`: the player of The Iron Ravens. */
export function testView(
  o: { me?: string; role?: CampaignRole; mapReach?: boolean; districtBenefits?: boolean } = {},
): CampaignView {
  const enrolments = [
    enrolment(RAVENS, o.me ?? 'u-anna', 'The Iron Ravens', 'merc', 'reik'),
    enrolment(CLAW, 'u-bernd', 'Clan Rikkit’s Claw', 'skaven'),
    enrolment(DRAK, 'u-clara', 'The Von Drak Retinue', 'undead'),
    enrolment(TROUPE, 'u-dmitri', 'The Festering Troupe', 'carnival'),
  ];
  const name = (id: string) => enrolments.find((e) => e.warbandId === id)!.name;
  const closed = (id: string) => `2026-12-27T1${id.slice(1)}:00:00.000Z`;
  const battles: MapBattle[] = FOUGHT.map(([id, round, , district, sides]) => ({
    id,
    round,
    district,
    closedAt: closed(id),
    sides: Object.entries(sides).map(([warbandId, outcome]) => ({ warbandId, outcome })),
  }));
  const corrections: MapCorrected[] = [
    {
      id: 'c1',
      district: 'poorquarter',
      districtName: 'Poor Quarter',
      warbandId: CLAW,
      foothold: true,
      reason: 'carried over',
      round: 3,
      at: '2026-12-27T18:00:00.000Z',
      by: null,
      suggestedBy: null,
    },
  ];
  const held = holders(battles, corrections);
  for (const e of enrolments)
    e.districts = Object.entries(held)
      .filter(([, here]) => here.some((h) => h.warbandId === e.warbandId))
      .map(([id, here]) => ({ id, name: NAMES[id]!, hold: here.length === 1 ? 'control' : 'foothold' }));
  return {
    campaign: {
      id: 'c-map',
      name: 'Ashes over the Stir',
      round: 3,
      houseRules: {},
      createdAt: T0,
      updatedAt: '2026-12-27T18:00:00.000Z',
    },
    role: o.role ?? 'player',
    members: [],
    enrolments,
    battles: FOUGHT.map(([id, round, title, district, sides]) => ({
      id,
      round,
      title,
      status: 'closed',
      turn: 5,
      warbands: Object.keys(sides).map(name),
      warbandIds: Object.keys(sides),
      createdAt: T0,
      closedAt: closed(id),
      district: { id: district, name: NAMES[district]! },
      outcomes: sides,
    })),
    map: {
      mapReach: o.mapReach ?? true,
      districtBenefits: o.districtBenefits ?? true,
      battles,
      corrections,
      holders: held,
      explored: Object.fromEntries(enrolments.map((e) => [e.warbandId, explored(battles, e.warbandId)])),
      suggestions: [],
      history: [],
    },
  };
}
