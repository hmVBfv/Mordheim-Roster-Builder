/* The campaign's map as the stand-in server (fakeSync.ts) keeps it, by the
   rules of server/src/map.ts and routes-map.ts: holders, control and
   exploring worked out by core from the closed battles and the corrections,
   footholds of a warband's file carried over when a leader confirms it,
   corrections and suggestions by hand, and the two switches of the campaign's
   house rules in the timeline. The contract test compares it with the real
   server (server/test/contract/map.contract.test.ts). */
import {
  districtsOnMap,
  explored,
  holders,
  houseRules,
  mapReach,
  type MapBattle,
  type WarbandState,
} from '@mordheim/core';

export type FakeMapSwitch = 'mapReach' | 'districtBenefits';
export interface FakeCorrection {
  id: string;
  district: string;
  warbandId: string;
  /** The name it had when it left the campaign; while it is in, its own. */
  warbandName: string | null;
  foothold: boolean;
  reason: string;
  status: 'open' | 'accepted' | 'rejected';
  round: number;
  authorId: string | null;
  author: string | null;
  createdAt: string;
  deciderId: string | null;
  decider: string | null;
  decidedAt: string | null;
}
export interface FakeSwitch {
  id: string;
  key: FakeMapSwitch;
  on: boolean;
  round: number;
  by: string;
  at: string;
}
/** What of a campaign the map is worked out from. */
export interface FakeMapInput {
  house: unknown;
  corrections: FakeCorrection[];
  switches: FakeSwitch[];
  battles: {
    id: string;
    round: number;
    district: string;
    status: string;
    takenOver?: boolean;
    closedAt?: string | null;
    createdAt: string;
    participants: { warbandId: string; outcome: string }[];
  }[];
  /** The warbands taking part, in the order they were confirmed. */
  active: string[];
  nameOf: (warbandId: string) => string;
  districtName: (id: string) => string;
}

export const CARRIED_OVER = 'carried over';
const MAX_REASON = 300;
const MAX_OPEN_SUGGESTIONS = 20;
/** An id the server makes up itself (a carried foothold, a switch), in the shape the app expects. */
export const madeId = (n: number) => `${String(n).padStart(8, '0')}-5555-4000-8000-000000000000`;

export const benefitsOf = (house: unknown): boolean => houseRules({ house } as WarbandState).districtBenefits;

function battlesOf(x: FakeMapInput): MapBattle[] {
  return x.battles
    .filter((b) => b.status === 'closed')
    .sort((a, b) => a.round - b.round || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    .map((b) => ({
      id: b.id,
      round: b.round,
      district: b.district,
      // the history goes by its rounds, before everything that happened in the app
      closedAt: b.takenOver ? new Date(b.round * 1000).toISOString() : (b.closedAt ?? ''),
      sides: b.participants
        .filter((p) => x.active.includes(p.warbandId))
        .sort((a, c) => a.warbandId.localeCompare(c.warbandId))
        .map((p) => ({ warbandId: p.warbandId, outcome: p.outcome })),
    }));
}

const byTime = <T>(list: T[], at: (v: T) => string) =>
  [...list].sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0));
const suggestedBy = (r: FakeCorrection) => (r.authorId && r.authorId !== r.deciderId ? r.author : null);
const since = (r: FakeCorrection) => r.decidedAt ?? r.createdAt;

export function mapView(x: FakeMapInput) {
  const battles = battlesOf(x);
  const rows = byTime(x.corrections, since);
  const accepted = rows.filter((r) => r.status === 'accepted');
  const base = (r: FakeCorrection) => ({
    id: r.id,
    district: r.district,
    districtName: x.districtName(r.district),
    warbandId: r.warbandId,
    foothold: r.foothold,
    reason: r.reason,
    round: r.round,
  });
  const corrections = accepted
    .filter((r) => x.active.includes(r.warbandId))
    .map((r) => ({ ...base(r), by: r.decider, suggestedBy: suggestedBy(r), at: since(r) }));
  const history = byTime(
    [
      ...accepted.map((r) => ({
        ...base(r),
        kind: 'correction' as const,
        warband: r.warbandName ?? x.nameOf(r.warbandId),
        by: r.decider,
        suggestedBy: suggestedBy(r),
        at: since(r),
      })),
      ...x.switches.map((s) => ({ ...s, kind: 'switch' as const })),
    ],
    (e) => e.at,
  );
  return {
    mapReach: mapReach(x.house),
    districtBenefits: benefitsOf(x.house),
    battles,
    corrections,
    holders: holders(battles, corrections),
    explored: Object.fromEntries(x.active.map((id) => [id, explored(battles, id)])),
    suggestions: rows
      .filter((r) => x.active.includes(r.warbandId) && r.status !== 'accepted')
      .map((r) => ({
        ...base(r),
        status: r.status as 'open' | 'rejected',
        authorId: r.authorId,
        author: r.author,
        decidedBy: r.decider,
        at: r.createdAt,
      })),
    history,
  };
}

/** The footholds in a warband's file that neither a battle nor a correction explains become corrections (server/src/map.ts carryOver). */
export function carryOver(
  x: FakeMapInput,
  warbandId: string,
  file: unknown,
  by: { id: string; name: string },
  round: number,
  now: string,
  newId: () => string,
  districtOk: (id: string) => boolean,
): void {
  const data = file as { campaign?: { districts?: Record<string, unknown>; battles?: unknown } } | null | undefined;
  const held = Object.entries(data?.campaign?.districts ?? {})
    .filter(([, v]) => v === 'foothold' || v === 'control')
    .map(([id]) => id);
  const seen = new Set(
    (Array.isArray(data?.campaign?.battles) ? (data.campaign.battles as { serverId?: unknown }[]) : []).flatMap((b) =>
      typeof b?.serverId === 'string' ? [b.serverId] : [],
    ),
  );
  const own = new Set(x.battles.filter((b) => !b.takenOver).map((b) => b.id));
  for (const district of held) {
    const map = mapView(x);
    if (districtsOnMap(map.holders, warbandId)[district] || !districtOk(district)) continue;
    const lost = map.battles
      .filter((b) => own.has(b.id) && b.district === district)
      .filter((b) => b.sides.some((s) => s.warbandId === warbandId && /defeat|routed/i.test(s.outcome)))
      .at(-1);
    if (lost && !seen.has(lost.id)) continue;
    x.corrections.push({
      id: newId(),
      district,
      warbandId,
      warbandName: null,
      foothold: true,
      reason: CARRIED_OVER,
      status: 'accepted',
      round,
      authorId: by.id,
      author: by.name,
      createdAt: now,
      deciderId: by.id,
      decider: by.name,
      decidedAt: now,
    });
  }
}

/** A correction or a suggestion as sent: what the server's schema asks of it. */
export interface FakeMapChange {
  district: string;
  warbandId: string;
  foothold: boolean;
  reason: string;
}
export function readChange(body: Record<string, unknown>): FakeMapChange | null {
  const { district, warbandId, foothold, reason } = body;
  if (
    typeof district !== 'string' ||
    !district ||
    district.length > 64 ||
    // the server asks for a UUID; the warbands addCampaign makes up for other players are named otherwise
    typeof warbandId !== 'string' ||
    !warbandId ||
    typeof foothold !== 'boolean' ||
    typeof reason !== 'string' ||
    !reason ||
    reason.length > MAX_REASON
  )
    return null;
  return { district, warbandId: warbandId.toLowerCase(), foothold, reason: reason.trim().replace(/\s+/g, ' ') };
}

export type FakeMapResult = { ok: true } | { ok: false; status: number; body: { error: string; problem?: string } };
const refused = (problem: string): FakeMapResult => ({ ok: false, status: 400, body: { error: 'invalid', problem } });
const taken: FakeMapResult = {
  ok: false,
  status: 409,
  body: { error: 'exists', problem: 'this correction is there already' },
};

function problemOf(x: FakeMapInput, p: FakeMapChange, districtOk: (id: string) => boolean): FakeMapResult | null {
  if (!districtOk(p.district)) return refused('no such district');
  if (!x.active.includes(p.warbandId)) return refused('only a warband of the campaign stands on its map');
  if (!p.reason) return refused('a correction needs a reason');
  const holds = !!mapView(x).holders[p.district]?.some((h) => h.warbandId === p.warbandId);
  if (holds === p.foothold) return refused(holds ? 'it has a foothold there already' : 'it has no foothold there');
  return null;
}
const same = (r: FakeCorrection, p: FakeMapChange, by: string) =>
  r.district === p.district &&
  r.warbandId === p.warbandId &&
  r.foothold === p.foothold &&
  r.reason === p.reason &&
  r.authorId === by;

export interface FakeMapWrite {
  id: string;
  by: { id: string; name: string };
  round: number;
  now: string;
  districtOk: (id: string) => boolean;
  /** Ids are unique across campaigns on the server: one already used in another one is taken. */
  usedElsewhere: boolean;
}

const newRow = (p: FakeMapChange, w: FakeMapWrite, accepted: boolean): FakeCorrection => ({
  id: w.id,
  ...p,
  warbandName: null,
  status: accepted ? 'accepted' : 'open',
  round: w.round,
  authorId: w.by.id,
  author: w.by.name,
  createdAt: w.now,
  deciderId: accepted ? w.by.id : null,
  decider: accepted ? w.by.name : null,
  decidedAt: accepted ? w.now : null,
});

export function correctMap(x: FakeMapInput, p: FakeMapChange, w: FakeMapWrite): FakeMapResult {
  if (w.usedElsewhere) return taken;
  const cur = x.corrections.find((r) => r.id === w.id);
  if (cur)
    return cur.status === 'accepted' && cur.deciderId === w.by.id && same(cur, p, w.by.id) ? { ok: true } : taken;
  const wrong = problemOf(x, p, w.districtOk);
  if (wrong) return wrong;
  x.corrections.push(newRow(p, w, true));
  return { ok: true };
}

export function suggestCorrection(x: FakeMapInput, p: FakeMapChange, w: FakeMapWrite): FakeMapResult {
  if (w.usedElsewhere) return taken;
  const cur = x.corrections.find((r) => r.id === w.id);
  if (cur) {
    if (cur.authorId !== w.by.id) return taken;
    if (same(cur, p, w.by.id)) return { ok: true };
    if (cur.status !== 'open')
      return { ok: false, status: 409, body: { error: 'decided', problem: 'the leaders have decided on it already' } };
  }
  const wrong = problemOf(x, p, w.districtOk);
  if (wrong) return wrong;
  if (cur) Object.assign(cur, p);
  else {
    if (x.corrections.filter((r) => r.status === 'open' && r.authorId === w.by.id).length >= MAX_OPEN_SUGGESTIONS)
      return refused(
        `${MAX_OPEN_SUGGESTIONS} of your suggestions are waiting already – the leaders decide on them first`,
      );
    x.corrections.push(newRow(p, w, false));
  }
  return { ok: true };
}

export function decideSuggestion(x: FakeMapInput, accept: boolean, w: FakeMapWrite): FakeMapResult {
  const r = x.corrections.find((c) => c.id === w.id);
  if (!r) return { ok: false, status: 404, body: { error: 'not_found' } };
  if (r.status !== 'open')
    return { ok: false, status: 409, body: { error: 'decided', problem: 'it has been decided already' } };
  const wrong = accept ? problemOf(x, r, w.districtOk) : null;
  if (wrong) return wrong;
  Object.assign(r, {
    status: accept ? 'accepted' : 'rejected',
    round: w.round,
    deciderId: w.by.id,
    decider: w.by.name,
    decidedAt: w.now,
  });
  return { ok: true };
}
