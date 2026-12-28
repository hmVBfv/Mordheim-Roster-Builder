/* Captives as the stand-in server (fakeSync.ts) keeps them, by the rules of server/src/captives.ts: who is held is read from his warband's
   save with core, who holds him from the protocol; what was asked, answered or done stands once with the battle. The contract test compares
   it with the real server (server/test/contract/captives.contract.test.ts). */
import {
  CAPTIVE_OFFERS,
  captiveGear,
  captiveWays,
  ctxOf,
  heldCaptives,
  loadSave,
  SLAVER_GC,
  type CaptiveWay,
  type GameData,
} from '@mordheim/core';

export interface FakeDeal {
  id: string;
  campaignId: string;
  battleId: string;
  warbandId: string;
  uid: number;
  name: string;
  captorId: string;
  kind: CaptiveWay;
  gold: number;
  swap: { battleId: string; uid: number; name: string } | null;
  gear: unknown[];
  status: 'open' | 'accepted' | 'rejected' | 'replaced';
  authorId: string;
  createdAt: string;
}
interface Shown {
  id: string;
  kind: CaptiveWay;
  gold: number;
  swap: { battleId: string; warbandId: string; uid: number; name: string } | null;
  gear: unknown[];
  status: string;
  createdAt: string;
}
export interface FakeCaptive {
  battleId: string;
  warbandId: string;
  warband: string;
  uid: number;
  name: string;
  captorId: string;
  captor: string;
  held: boolean;
  deal: Shown | null;
}
/** What of a campaign its captives are worked out from. */
export interface FakeCaptivesInput {
  /** The rules; without them nobody is read as held. */
  data?: GameData;
  deals: FakeDeal[];
  battles: {
    id: string;
    status: string;
    takenOver?: boolean;
    participants: { warbandId: string }[];
    entries: { kind: string; payload: unknown; turn: number; createdAt: string; deleted?: boolean }[];
  }[];
  /** The warbands taking part, with their save as the members see it. */
  active: { warbandId: string; save: unknown }[];
  nameOf: (warbandId: string) => string;
}

const rulesOf = (x: FakeCaptivesInput, warbandId: string) => {
  const save = x.active.find((a) => a.warbandId === warbandId)?.save;
  if (!x.data || !save) return null;
  const r = loadSave(x.data, save);
  return r.ok ? ctxOf(x.data, r.state) : null;
};

export function captivesOf(x: FakeCaptivesInput): FakeCaptive[] {
  const battles = x.battles.filter((b) => b.status === 'closed' && !b.takenOver);
  const out: FakeCaptive[] = [];
  const find = (battleId: string, warbandId: string, uid: number) =>
    out.find((c) => c.battleId === battleId && c.warbandId === warbandId && c.uid === uid);
  const add = (c: Pick<FakeCaptive, 'battleId' | 'warbandId' | 'uid' | 'name' | 'captorId' | 'held'>) => {
    const { battleId, warbandId, uid, name, captorId, held } = c;
    const v: FakeCaptive = {
      battleId,
      warbandId,
      warband: x.nameOf(warbandId),
      uid,
      name,
      captorId,
      captor: x.nameOf(captorId),
      held,
      deal: null,
    };
    out.push(v);
    return v;
  };
  for (const { warbandId } of x.active) {
    const ctx = rulesOf(x, warbandId);
    for (const h of ctx ? heldCaptives(ctx) : []) {
      const b = battles.find((q) => q.id === h.battleId);
      const fought = b?.participants.map((p) => p.warbandId) ?? [];
      if (!b || !fought.includes(warbandId)) continue;
      type Payload = { victim: { warbandId?: string; uid?: number }; attacker: { warbandId?: string } | null };
      const by = b.entries
        .filter((e) => e.kind === 'casualty' && !e.deleted)
        .sort((p, q) => p.turn - q.turn || p.createdAt.localeCompare(q.createdAt))
        .map((e) => e.payload as Payload)
        .filter((c) => c.victim.warbandId === warbandId && c.victim.uid === h.uid)
        .map((c) => c.attacker?.warbandId)
        .findLast((w) => !!w && w !== warbandId);
      const others = fought.filter((w) => w !== warbandId);
      const captorId = by ?? (others.length === 1 ? others[0]! : null);
      if (captorId && fought.includes(captorId))
        add({ battleId: b.id, warbandId, uid: h.uid, name: h.name, captorId, held: true });
    }
  }
  const weight: Record<string, number> = { rejected: 0, open: 1, accepted: 2 };
  const stand = (c: FakeCaptive, d: FakeDeal, swap: Shown['swap']) => {
    if (c.deal && weight[c.deal.status]! > weight[d.status]!) return;
    c.deal = {
      id: d.id,
      kind: d.kind,
      gold: d.gold,
      swap,
      gear: d.gear,
      status: d.status,
      createdAt: d.createdAt,
    };
  };
  for (const d of x.deals) {
    const his = find(d.battleId, d.warbandId, d.uid);
    if (d.status === 'replaced' || (!his && d.status !== 'accepted')) continue;
    const swap = d.swap && { ...d.swap, warbandId: d.captorId };
    stand(his ?? add({ ...d, held: false }), d, swap);
    if (swap && d.status === 'accepted')
      stand(find(swap.battleId, swap.warbandId, swap.uid) ?? add({ ...swap, captorId: d.warbandId, held: false }), d, {
        battleId: d.battleId,
        warbandId: d.warbandId,
        uid: d.uid,
        name: d.name,
      });
  }
  return out;
}

export type FakeDealt = { status: number; error?: string; problem?: string };
const GONE = { status: 409, error: 'not_held', problem: 'he is no captive of this warband any more' };
const invalid = (problem: string) => ({ status: 400, error: 'invalid', problem });

function replaceOffers(x: FakeCaptivesInput, battleId: string, warbandId: string, uid: number): void {
  for (const d of x.deals)
    if (
      d.status === 'open' &&
      ((d.battleId === battleId && d.warbandId === warbandId && d.uid === uid) ||
        (d.swap?.battleId === battleId && d.captorId === warbandId && d.swap.uid === uid))
    )
      d.status = 'replaced';
}

/** What the captors ask or did (dealCaptive of the server). */
export function dealCaptive(
  x: FakeCaptivesInput,
  b: { id: string; campaignId: string; status: string; takenOver?: boolean },
  id: string,
  body: Record<string, unknown>,
  authorId: string,
  at: string,
): FakeDealt {
  const kind = body.kind as CaptiveWay;
  const uid = Number(body.uid);
  const there = x.deals.find((d) => d.id === id);
  if (there)
    return there.battleId === b.id && there.authorId === authorId && there.kind === kind && there.uid === uid
      ? { status: 200 }
      : { status: 409, error: 'exists' };
  if (b.takenOver || b.status !== 'closed')
    return { status: 409, error: 'open', problem: 'captives are dealt with once the battle is closed' };
  const by = String(body.by),
    warbandId = String(body.warbandId);
  const all = captivesOf(x);
  const he = all.find((c) => c.battleId === b.id && c.warbandId === warbandId && c.uid === uid && c.captorId === by);
  if (he?.deal?.status === 'accepted') return { status: 409, error: 'decided' };
  if (!he?.held) return GONE;
  const offer = CAPTIVE_OFFERS.includes(kind);
  const captors = rulesOf(x, by);
  if (!offer && (!captors || !captiveWays(captors).includes(kind))) return invalid('this warband may not do that');
  if (kind === 'ransom' && !body.gold) return invalid('a ransom has its price');
  if (kind === 'sold' && !body.d6) return invalid('the slavers pay a D6 times 5 gc');
  const given = body.swap as { battleId: string; uid: number } | undefined;
  const swap =
    kind === 'exchange'
      ? all.find(
          (c) =>
            c.battleId === given?.battleId &&
            c.uid === given.uid &&
            c.warbandId === by &&
            c.captorId === warbandId &&
            c.held &&
            c.deal?.status !== 'accepted',
        )
      : undefined;
  if (kind === 'exchange' && !swap) return invalid('an exchange is for one of theirs whom his warband holds');
  const his = offer ? null : rulesOf(x, warbandId);
  replaceOffers(x, b.id, warbandId, uid);
  x.deals.push({
    id,
    campaignId: b.campaignId,
    battleId: b.id,
    warbandId,
    uid,
    name: he.name,
    captorId: by,
    kind,
    gold: kind === 'ransom' ? Number(body.gold) : kind === 'sold' ? Number(body.d6) * SLAVER_GC : 0,
    swap: swap ? { battleId: swap.battleId, uid: swap.uid, name: swap.name } : null,
    gear: his ? captiveGear(his, uid) : [],
    status: offer ? 'open' : 'accepted',
    authorId,
    createdAt: at,
  });
  return { status: 200 };
}

/** The answer of the captive's player (decideCaptive of the server). */
export function decideCaptive(x: FakeCaptivesInput, d: FakeDeal, accept: boolean): FakeDealt {
  if (d.status !== 'open') return { status: 409, error: 'decided' };
  if (accept) {
    const all = captivesOf(x);
    const held = (battleId: string, warbandId: string, uid: number) =>
      all.some((c) => c.battleId === battleId && c.warbandId === warbandId && c.uid === uid && c.held);
    if (!held(d.battleId, d.warbandId, d.uid)) return GONE;
    if (d.swap && !held(d.swap.battleId, d.captorId, d.swap.uid))
      return { ...GONE, problem: 'the man given for him is no captive any more' };
  }
  d.status = accept ? 'accepted' : 'rejected';
  if (accept) {
    replaceOffers(x, d.battleId, d.warbandId, d.uid);
    if (d.swap) replaceOffers(x, d.swap.battleId, d.captorId, d.swap.uid);
  }
  return { status: 200 };
}
