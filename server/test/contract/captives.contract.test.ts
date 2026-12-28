/* Contract: captives (server/src/captives.ts through routes-battles.ts) – who is held by whom, a ransom asked, rejected and accepted, a
   captive sold, an exchange, and what is refused. The fake works it out with the same core rules (app/src/sync/fakeCaptives.ts). The
   signed-in user leads the campaign and plays both warbands. */
import { describe, expect, it } from 'vitest';
import { startAccounts } from '../accounts-helpers.ts';
import { save } from '../captives-helpers.ts';
import { gameData, totalsOf } from '../../src/rules.ts';
import { compare, fakeSide, serverSide, type Step } from './driver.ts';

const RAVENS = '11111111-1111-4111-8111-111111111111';
const WATCH = '22222222-2222-4222-8222-222222222222';
const B1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const B2 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const D = (n: number) => `${n}`.padStart(8, '0') + '-dddd-4ddd-8ddd-dddddddddddd';
const E = (n: number) => `${n}`.padStart(8, '0') + '-eeee-4eee-8eee-eeeeeeeeeeee';

const greta = (bid: string | null) => save('merc', 'The Iron Ravens', 'Greta', bid);
const morkar = (bid: string | null) => save('undead', 'Night Watch', 'Morkar', bid);
const GRETA = greta(null).uid;
const MORKAR = morkar(null).uid;

const enter = (name: string, ref: string, warbandId: string, data: unknown): Step => ({
  name,
  url: '/campaigns/{c}/enrolments',
  body: { warbandId, data },
  capture: { [ref]: 'enrolmentId' },
});
const version = (name: string, w: string, baseRev: number, data: unknown): Step => ({
  name,
  url: `/warbands/${w}/versions`,
  body: { baseRev, data, source: 'save' },
});
const deal = (name: string, n: number, body: Record<string, unknown>, bid = B1): Step => ({
  name,
  method: 'PUT',
  url: `/campaigns/{c}/battles/${bid}/captives/${D(n)}`,
  body: { by: WATCH, warbandId: RAVENS, uid: GRETA, ...body },
});
const answer = (name: string, n: number, verdict: 'accept' | 'reject', bid = B1): Step => ({
  name,
  method: 'POST',
  url: `/campaigns/{c}/battles/${bid}/captives/${D(n)}/${verdict}`,
  body: {},
});
const taken = (name: string, n: number, bid: string, victim: [string, number], by: string): Step => ({
  name,
  method: 'PUT',
  url: `/campaigns/{c}/battles/${bid}/protocol/${E(n)}`,
  body: {
    turn: 1,
    kind: 'casualty',
    payload: {
      victim: { warbandId: victim[0], uid: victim[1], name: 'x' },
      attacker: { warbandId: by, name: 'y' },
      note: '',
    },
  },
});

const STEPS: Step[] = [
  { name: 'start a campaign', url: '/campaigns', body: { name: 'The Captives' }, capture: { c: 'campaign.id' } },
  enter('enter the first warband', 'e1', RAVENS, greta(null).data),
  enter('enter the second', 'e2', WATCH, morkar(null).data),
  {
    name: 'set up a battle',
    url: '/campaigns/{c}/battles',
    body: { id: B1, title: 'The ferry', warbandIds: [WATCH, RAVENS] },
  },
  taken('Greta goes down', 1, B1, [RAVENS, GRETA], WATCH),
  deal('ask before the battle is closed', 1, { kind: 'ransom', gold: 30 }),
  { name: 'close it', url: `/campaigns/{c}/battles/${B1}/close`, body: {} },
  deal('ask for somebody who is not held', 1, { kind: 'ransom', gold: 30 }),
  version('her injury says: captured', RAVENS, 1, greta(B1).data),
  { name: 'the battle with its captive', url: `/campaigns/{c}/battles/${B1}` },
  { name: 'the list of battles with her', url: '/campaigns/{c}/battles' },
  deal('ask in the name of a warband that is not mine', 1, { by: E(9), kind: 'ransom', gold: 30 }),
  deal('a way there is not', 1, { kind: 'eaten' }),
  deal('a ransom without a price', 1, { kind: 'ransom' }),
  deal('a sale without a die', 1, { kind: 'sold' }),
  deal('a sacrifice by the Undead', 1, { kind: 'sacrificed' }),
  deal('an exchange for nobody', 1, { kind: 'exchange', swap: { battleId: B1, uid: MORKAR } }),
  deal('ask for a ransom', 1, { kind: 'ransom', gold: 90 }),
  deal('the same sent twice', 1, { kind: 'ransom', gold: 90 }),
  deal('the id of another offer', 1, { kind: 'exchange', swap: { battleId: B1, uid: MORKAR } }),
  answer('reject it', 1, 'reject'),
  answer('reject it again', 1, 'reject'),
  answer('an offer there is not', 9, 'accept'),
  deal('ask for less', 2, { kind: 'ransom', gold: 50 }),
  deal('and for less again, in its place', 3, { kind: 'ransom', gold: 40 }),
  answer('accept the one replaced', 2, 'accept'),
  answer('accept the last', 3, 'accept'),
  deal('sell her after that', 4, { kind: 'sold', d6: 3 }),
  version('she is home', RAVENS, 2, greta(null).data),
  { name: 'the battle once she is home', url: `/campaigns/{c}/battles/${B1}` },
  {
    name: 'set up a second battle',
    url: '/campaigns/{c}/battles',
    body: { id: B2, title: 'The mill', warbandIds: [WATCH, RAVENS] },
  },
  taken('Greta again', 2, B2, [RAVENS, GRETA], WATCH),
  taken('and Morkar', 3, B2, [WATCH, MORKAR], RAVENS),
  { name: 'close the second', url: `/campaigns/{c}/battles/${B2}/close`, body: {} },
  version('Greta is captured', RAVENS, 3, greta(B2).data),
  version('Morkar too', WATCH, 1, morkar(B2).data),
  deal('offer an exchange', 5, { kind: 'exchange', swap: { battleId: B2, uid: MORKAR } }, B2),
  answer('agree to it', 5, 'accept', B2),
  { name: 'the battle with both exchanged', url: `/campaigns/{c}/battles/${B2}` },
  version('Greta is home', RAVENS, 4, greta(null).data),
  version('Morkar is not yet, and taken anew says the save', WATCH, 2, morkar(B1).data),
  {
    name: 'the Ravens sell Morkar',
    method: 'PUT',
    url: `/campaigns/{c}/battles/${B1}/captives/${D(6)}`,
    body: { by: RAVENS, warbandId: WATCH, uid: MORKAR, kind: 'sold', d6: 5 },
  },
  { name: 'all battles at the end', url: '/campaigns/{c}/battles' },
];

describe('contract: captives', () => {
  it('the fake answers as the server does', async () => {
    const s = await startAccounts();
    const kai = await s.user('kai');
    s.db.prepare('UPDATE users SET display_name = ? WHERE username = ?').run('Kai', 'kai');
    const server = serverSide(
      (r) => s.call(r),
      kai.session(),
      { me: kai.id },
      () => s.clock.advance(1000),
    );
    const fake = fakeSide(
      {
        me: { id: 'u1', username: 'kai', displayName: 'Kai' },
        totals: (save) => {
          const t = totalsOf(save);
          return {
            rating: t?.rating ?? 0,
            spent: t?.spent ?? 0,
            models: t?.models ?? 0,
            heroes: t?.heroes ?? 0,
            gold: t?.gold ?? 0,
            fallen: t?.fallen ?? 0,
          };
        },
        wbName: (wb) => (gameData().WARBANDS as Record<string, { name?: string }>)[wb]?.name ?? wb,
        data: gameData(),
      },
      { me: 'u1' },
    );
    const { found, unused } = await compare(STEPS, server, fake);
    expect(found).toEqual([]);
    expect(unused).toEqual([]);
  });
});
