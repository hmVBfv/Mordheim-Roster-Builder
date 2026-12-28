/* Captives of a campaign's battles (Serious Injuries, 61; core captives.ts): who is held is read from his own warband's save, who holds him
   from the protocol. What his captors ask or did, and the answer, is kept once with the battle (migration 51) and shown to every member
   (ADR 0002). The server moves no gold and no equipment: each player's app books its own side (ADR 0005). Who may is asked in the routes. */
import {
  CAPTIVE_OFFERS,
  captiveGear,
  captiveWays,
  ctxOf,
  heldCaptives,
  loadSave,
  SLAVER_GC,
  type CaptiveWay,
  type Ctx,
} from '@mordheim/core';
import type { DB } from './db.ts';
import { gameData } from './rules.ts';

export const CAPTIVE_KINDS = ['ransom', 'exchange', 'sold', 'zombie', 'sacrificed'] as const satisfies CaptiveWay[];
export const MAX_RANSOM = 10_000;

/** A dealing as it leaves the server. `swap`: the man given for him, seen from the captive it stands with. */
export interface CaptiveDeal {
  id: string;
  kind: CaptiveWay;
  gold: number;
  swap: { battleId: string; warbandId: string; uid: number; name: string } | null;
  gear: unknown[];
  status: 'open' | 'accepted' | 'rejected';
  createdAt: string;
}
/** A captive: whose man, held by whom since which battle. `held`: his warband's save still has him as a captive.
    `deal`: how it ended, else the open offer, else the last one rejected. */
export interface CaptiveView {
  battleId: string;
  warbandId: string;
  warband: string;
  uid: number;
  name: string;
  captorId: string;
  captor: string;
  held: boolean;
  deal: CaptiveDeal | null;
}
export interface DealRow {
  id: string;
  campaign_id: string;
  battle_id: string;
  warband_id: string;
  uid: number;
  name: string;
  captor_id: string;
  kind: CaptiveWay;
  gold: number;
  swap_battle_id: string | null;
  swap_uid: number | null;
  swap_name: string | null;
  gear: string;
  status: 'open' | 'accepted' | 'rejected' | 'replaced';
  author_id: string;
  created_at: string;
}
type BattleRef = { id: string; campaign_id: string; status: string; taken_over: number };

const iso = (d: Date) => d.toISOString();
const NAME_MAX = 120;

export const dealById = (db: DB, id: string) =>
  db.prepare('SELECT * FROM captive_deals WHERE id = ?').get(id) as DealRow | undefined;

/** The save of a warband as the campaign's members see it: its player's work since the last version, else that version. */
function saveOf(db: DB, warbandId: string): string | null {
  const r = db
    .prepare(
      `SELECT coalesce(a.data, v.data) AS data FROM warbands w
      JOIN warband_versions v ON v.warband_id = w.id AND v.rev = w.head_rev
      LEFT JOIN warband_autosaves a ON a.warband_id = w.id AND a.user_id = w.owner_id AND a.base_rev = w.head_rev
      WHERE w.id = ?`,
    )
    .get(warbandId) as { data: string } | undefined;
  return r?.data ?? null;
}
function rulesOf(json: string | null): Ctx | null {
  const r = json ? loadSave(gameData(), JSON.parse(json)) : null;
  return r?.ok ? ctxOf(gameData(), r.state) : null;
}

/** The warband that put him out of action: as the protocol says, else the only other one that fought. */
function captorOf(db: DB, battleId: string, warbandId: string, uid: number, fought: string[]): string | null {
  const rows = db
    .prepare(
      "SELECT payload FROM protocol_entries WHERE battle_id = ? AND kind = 'casualty' AND deleted_at IS NULL ORDER BY turn, created_at",
    )
    .all(battleId) as { payload: string }[];
  type Payload = {
    victim: { warbandId?: string; uid?: number | null };
    attacker: { warbandId?: string } | null;
  };
  const by = rows
    .map((r) => JSON.parse(r.payload) as Payload)
    .filter((c) => c.victim.warbandId === warbandId && c.victim.uid === uid)
    .map((c) => c.attacker?.warbandId)
    .findLast((w) => !!w && w !== warbandId);
  if (by) return by;
  const others = fought.filter((w) => w !== warbandId);
  return others.length === 1 ? others[0]! : null;
}

/** Every captive of the campaign's battles: those held now, and those whose fate was settled between the players. */
export function captivesOf(db: DB, campaignId: string): CaptiveView[] {
  const battles = db
    .prepare("SELECT id FROM battles WHERE campaign_id = ? AND status = 'closed' AND taken_over = 0")
    .all(campaignId) as { id: string }[];
  if (!battles.length) return [];
  const sides = db
    .prepare(
      `SELECT p.battle_id, p.warband_id, coalesce(p.warband_name, w.name) AS name FROM battle_participants p
      JOIN battles b ON b.id = p.battle_id JOIN warbands w ON w.id = p.warband_id WHERE b.campaign_id = ?`,
    )
    .all(campaignId) as { battle_id: string; warband_id: string; name: string }[];
  const fought = new Map(battles.map((b) => [b.id, new Map<string, string>()]));
  for (const p of sides) fought.get(p.battle_id)?.set(p.warband_id, p.name);

  const out = new Map<string, CaptiveView>();
  const keyOf = (battleId: string, warbandId: string, uid: number) => `${battleId}:${warbandId}:${uid}`;
  const add = (c: Omit<CaptiveView, 'warband' | 'captor' | 'deal'>): CaptiveView => {
    const names = fought.get(c.battleId);
    const v = {
      ...c,
      name: c.name.slice(0, NAME_MAX),
      warband: names?.get(c.warbandId) ?? '',
      captor: names?.get(c.captorId) ?? '',
      deal: null,
    };
    out.set(keyOf(c.battleId, c.warbandId, c.uid), v);
    return v;
  };

  const active = db
    .prepare("SELECT warband_id FROM enrolments WHERE campaign_id = ? AND status = 'active' ORDER BY created_at, id")
    .all(campaignId) as { warband_id: string }[];
  for (const { warband_id: warbandId } of active) {
    const json = saveOf(db, warbandId);
    // most warbands have nobody in captivity: their saves are not read with the rules
    if (!json?.includes('"captive":{')) continue;
    const ctx = rulesOf(json);
    for (const h of ctx ? heldCaptives(ctx) : []) {
      const names = h.battleId ? fought.get(h.battleId) : undefined;
      if (!h.battleId || !names?.has(warbandId)) continue;
      const captorId = captorOf(db, h.battleId, warbandId, h.uid, [...names.keys()]);
      if (captorId && names.has(captorId))
        add({ battleId: h.battleId, warbandId, uid: h.uid, name: h.name, captorId, held: true });
    }
  }

  const deals = db
    .prepare("SELECT * FROM captive_deals WHERE campaign_id = ? AND status != 'replaced' ORDER BY created_at, id")
    .all(campaignId) as DealRow[];
  const weight = { rejected: 0, open: 1, accepted: 2 } as const;
  const stand = (c: CaptiveView, d: DealRow, swap: CaptiveDeal['swap']) => {
    const status = d.status as CaptiveDeal['status'];
    if (c.deal && weight[c.deal.status] > weight[status]) return;
    c.deal = {
      id: d.id,
      kind: d.kind,
      gold: d.gold,
      swap,
      gear: JSON.parse(d.gear) as unknown[],
      status,
      createdAt: d.created_at,
    };
  };
  for (const d of deals) {
    const his = out.get(keyOf(d.battle_id, d.warband_id, d.uid));
    // an offer for a man who is free by now is over
    if (!his && d.status !== 'accepted') continue;
    const swap =
      d.swap_battle_id && d.swap_uid != null
        ? { battleId: d.swap_battle_id, warbandId: d.captor_id, uid: d.swap_uid, name: d.swap_name ?? '' }
        : null;
    stand(
      his ??
        add({
          battleId: d.battle_id,
          warbandId: d.warband_id,
          uid: d.uid,
          name: d.name,
          captorId: d.captor_id,
          held: false,
        }),
      d,
      swap,
    );
    if (!swap || d.status !== 'accepted') continue;
    // an exchange ends two captivities
    stand(
      out.get(keyOf(swap.battleId, swap.warbandId, swap.uid)) ?? add({ ...swap, captorId: d.warband_id, held: false }),
      d,
      { battleId: d.battle_id, warbandId: d.warband_id, uid: d.uid, name: d.name },
    );
  }
  return [...out.values()];
}

/* ---- writing; the caller writes the audit entry in the same transaction ---- */

export interface NewDeal {
  id: string;
  /** The captors' warband. */
  by: string;
  warbandId: string;
  uid: number;
  kind: CaptiveWay;
  gold?: number;
  d6?: number;
  swap?: { battleId: string; uid: number };
  author: string;
}
export type Dealt =
  { ok: true; row: DealRow; made: boolean } | { ok: false; status: 400 | 409; error: string; problem?: string };

const invalid = (problem: string): Dealt => ({ ok: false, status: 400, error: 'invalid', problem });
const GONE = { status: 409, error: 'not_held', problem: 'he is no captive of this warband any more' } as const;
const DECIDED = { status: 409, error: 'decided' } as const;

/** Offers made with or for this man that can no longer be taken up. */
function replaceOffers(db: DB, battleId: string, warbandId: string, uid: number): void {
  db.prepare(
    `UPDATE captive_deals SET status = 'replaced' WHERE status = 'open'
    AND ((battle_id = ? AND warband_id = ? AND uid = ?) OR (swap_battle_id = ? AND captor_id = ? AND swap_uid = ?))`,
  ).run(battleId, warbandId, uid, battleId, warbandId, uid);
}

/** What his captors ask for him, or what they did with him. */
export function dealCaptive(db: DB, b: BattleRef, n: NewDeal, now: Date): Dealt {
  const there = dealById(db, n.id);
  // the same one sent twice (an answer lost on the way): it is there
  if (there)
    return there.battle_id === b.id && there.author_id === n.author && there.kind === n.kind && there.uid === n.uid
      ? { ok: true, row: there, made: false }
      : { ok: false, status: 409, error: 'exists' };
  if (b.taken_over || b.status !== 'closed')
    return { ok: false, status: 409, error: 'open', problem: 'captives are dealt with once the battle is closed' };
  const all = captivesOf(db, b.campaign_id);
  const he = all.find(
    (c) => c.battleId === b.id && c.warbandId === n.warbandId && c.uid === n.uid && c.captorId === n.by,
  );
  if (he?.deal?.status === 'accepted') return { ok: false, ...DECIDED };
  if (!he?.held) return { ok: false, ...GONE };
  const offer = CAPTIVE_OFFERS.includes(n.kind);
  if (!offer) {
    const captors = rulesOf(saveOf(db, n.by));
    if (!captors || !captiveWays(captors).includes(n.kind)) return invalid('this warband may not do that');
  }
  if (n.kind === 'ransom' && !n.gold) return invalid('a ransom has its price');
  if (n.kind === 'sold' && !n.d6) return invalid('the slavers pay a D6 times 5 gc');
  const swap =
    n.kind === 'exchange'
      ? all.find(
          (c) =>
            c.battleId === n.swap?.battleId &&
            c.uid === n.swap.uid &&
            c.warbandId === n.by &&
            c.captorId === n.warbandId &&
            c.held &&
            c.deal?.status !== 'accepted',
        )
      : undefined;
  if (n.kind === 'exchange' && !swap) return invalid('an exchange is for one of theirs whom his warband holds');
  const his = offer ? null : rulesOf(saveOf(db, n.warbandId));
  const gear = his ? captiveGear(his, n.uid) : [];
  replaceOffers(db, b.id, n.warbandId, n.uid);
  db.prepare(
    `INSERT INTO captive_deals (id, campaign_id, battle_id, warband_id, uid, name, captor_id, kind, gold, swap_battle_id, swap_uid, swap_name,
      gear, status, author_id, created_at, decided_by, decided_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    n.id,
    b.campaign_id,
    b.id,
    n.warbandId,
    n.uid,
    he.name,
    n.by,
    n.kind,
    n.kind === 'ransom' ? n.gold : n.kind === 'sold' ? n.d6! * SLAVER_GC : 0,
    swap?.battleId ?? null,
    swap?.uid ?? null,
    swap?.name ?? null,
    JSON.stringify(gear),
    offer ? 'open' : 'accepted',
    n.author,
    iso(now),
    offer ? null : n.author,
    offer ? null : iso(now),
  );
  return { ok: true, row: dealById(db, n.id)!, made: true };
}

/** The captive's player accepts or rejects what his captors ask. */
export function decideCaptive(db: DB, d: DealRow, accept: boolean, by: string, now: Date): Dealt {
  if (d.status !== 'open') return { ok: false, ...DECIDED };
  if (accept) {
    const all = captivesOf(db, d.campaign_id);
    const held = (battleId: string | null, warbandId: string, uid: number | null) =>
      all.some((c) => c.battleId === battleId && c.warbandId === warbandId && c.uid === uid && c.held);
    if (!held(d.battle_id, d.warband_id, d.uid)) return { ok: false, ...GONE };
    if (d.kind === 'exchange' && !held(d.swap_battle_id, d.captor_id, d.swap_uid))
      return { ok: false, ...GONE, problem: 'the man given for him is no captive any more' };
  }
  db.prepare('UPDATE captive_deals SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?').run(
    accept ? 'accepted' : 'rejected',
    by,
    iso(now),
    d.id,
  );
  if (accept) {
    replaceOffers(db, d.battle_id, d.warband_id, d.uid);
    if (d.swap_battle_id && d.swap_uid != null) replaceOffers(db, d.swap_battle_id, d.captor_id, d.swap_uid);
  }
  return { ok: true, row: dealById(db, d.id)!, made: true };
}
