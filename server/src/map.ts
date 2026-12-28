/* The campaign's map on the server: who holds and controls which district,
   worked out by core's rules (mapRules.ts) from the closed battles and the
   corrections the leaders made by hand. One source for everybody: the
   overview, the map and the warbands' own files (the app writes it there)
   all follow what `mapOf` answers. Mechanics, open to every member
   (ADR 0002); who may correct and who may suggest is in policy.ts.

   Only warbands taking part now stand on the map. What was corrected for one
   that has left stays in the history, under the name it had then. */
import { randomUUID } from 'node:crypto';
import {
  districtsOnMap,
  explored,
  holders,
  houseRules,
  mapReach,
  type DistrictHolders,
  type MapBattle,
  type WarbandState,
} from '@mordheim/core';
import { audit } from './accounts.ts';
import type { CampaignRow } from './campaigns.ts';
import type { DB } from './db.ts';
import { gameData } from './rules.ts';
import { draftOfUser, versionOf } from './warbands.ts';

const iso = (d: Date) => d.toISOString();

export type MapSwitch = 'mapReach' | 'districtBenefits';
/** The reason of a foothold that stood in a warband's file when the campaign got its map. */
export const CARRIED_OVER = 'carried over';
export const MAX_REASON = 300;
/** So many suggestions of one member may wait for the leaders. */
export const MAX_OPEN_SUGGESTIONS = 20;

/** A correction in force. `by`: the leader who made or accepted it, null for the app itself; `at`: since when it counts. */
export interface Correction {
  id: string;
  district: string;
  /** The district's name, so a screen needs no rules data for it. */
  districtName: string;
  warbandId: string;
  foothold: boolean;
  reason: string;
  round: number;
  by: string | null;
  /** The player who suggested it, if one did. */
  suggestedBy: string | null;
  at: string;
}
export interface Suggestion {
  id: string;
  district: string;
  districtName: string;
  warbandId: string;
  foothold: boolean;
  reason: string;
  round: number;
  authorId: string | null;
  author: string | null;
  status: 'open' | 'rejected';
  decidedBy: string | null;
  at: string;
}
/** What the timeline shows of the map, oldest first. */
export type MapEvent = { id: string; at: string; round: number; by: string | null } & (
  | {
      kind: 'correction';
      district: string;
      districtName: string;
      warbandId: string;
      warband: string;
      foothold: boolean;
      reason: string;
      suggestedBy: string | null;
    }
  | { kind: 'switch'; key: MapSwitch; on: boolean }
);
export interface MapView {
  mapReach: boolean;
  districtBenefits: boolean;
  battles: MapBattle[];
  corrections: Correction[];
  holders: DistrictHolders;
  /** By warband: where it has fought. */
  explored: Record<string, string[]>;
  suggestions: Suggestion[];
  history: MapEvent[];
}

interface CorrectionRow {
  id: string;
  campaign_id: string;
  district: string;
  warband_id: string;
  warband_name: string | null;
  foothold: number;
  reason: string;
  status: 'open' | 'accepted' | 'rejected';
  round: number;
  author_id: string | null;
  created_at: string;
  decided_by: string | null;
  decided_at: string | null;
}

/** The districts' benefits as a campaign plays them. */
export const benefitsOf = (house: unknown): boolean => houseRules({ house } as WarbandState).districtBenefits;

/* ---- reading ---- */

const activeWarbands = (db: DB, campaignId: string): string[] =>
  (
    db
      .prepare(
        "SELECT warband_id FROM enrolments WHERE campaign_id = ? AND status = 'active' ORDER BY confirmed_at, warband_id",
      )
      .all(campaignId) as { warband_id: string }[]
  ).map((r) => r.warband_id);

/** The closed battles as the map reads them, with the warbands still taking part. */
function battlesOf(db: DB, campaignId: string): MapBattle[] {
  const rows = db
    .prepare(
      `SELECT b.id, b.round, b.district, b.closed_at, b.taken_over, p.warband_id, p.outcome FROM battles b
    LEFT JOIN battle_participants p ON p.battle_id = b.id
      AND EXISTS (SELECT 1 FROM enrolments e WHERE e.campaign_id = b.campaign_id AND e.warband_id = p.warband_id AND e.status = 'active')
    WHERE b.campaign_id = ? AND b.status = 'closed' ORDER BY b.round, b.created_at, b.id, p.warband_id`,
    )
    .all(campaignId) as {
    id: string;
    round: number;
    district: string;
    closed_at: string | null;
    taken_over: number;
    warband_id: string | null;
    outcome: string | null;
  }[];
  const out = new Map<string, MapBattle>();
  for (const r of rows) {
    const b = out.get(r.id) ?? {
      id: r.id,
      round: r.round,
      district: r.district,
      // the history is written down in any order, and its closed_at is the time of writing: on the map it goes by its rounds,
      // before everything that happened in the app
      closedAt: r.taken_over ? iso(new Date(r.round * 1000)) : (r.closed_at ?? ''),
      sides: [],
    };
    if (r.warband_id) b.sides.push({ warbandId: r.warband_id, outcome: r.outcome ?? '' });
    out.set(r.id, b);
  }
  return [...out.values()];
}

type NamedRow = CorrectionRow & { name: string; author: string | null; decider: string | null; active: number };
const correctionsOf = (db: DB, campaignId: string): NamedRow[] =>
  db
    .prepare(
      `SELECT d.*, coalesce(d.warband_name, w.name) AS name, a.display_name AS author, u.display_name AS decider,
      EXISTS (SELECT 1 FROM enrolments e WHERE e.campaign_id = d.campaign_id AND e.warband_id = d.warband_id AND e.status = 'active') AS active
    FROM district_corrections d JOIN warbands w ON w.id = d.warband_id
    LEFT JOIN users a ON a.id = d.author_id LEFT JOIN users u ON u.id = d.decided_by
    WHERE d.campaign_id = ? ORDER BY coalesce(d.decided_at, d.created_at), d.rowid`,
    )
    .all(campaignId) as NamedRow[];

const suggestedBy = (r: NamedRow) => (r.author_id && r.author_id !== r.decided_by ? r.author : null);

export function mapOf(db: DB, c: Pick<CampaignRow, 'id' | 'house_rules'>): MapView {
  const house = JSON.parse(c.house_rules) as unknown;
  const battles = battlesOf(db, c.id);
  const rows = correctionsOf(db, c.id);
  const accepted = rows.filter((r) => r.status === 'accepted');
  const base = (r: NamedRow) => ({
    id: r.id,
    district: r.district,
    districtName: gameData().DISTRICTS.find((d) => d.id === r.district)?.name ?? r.district,
    warbandId: r.warband_id,
    foothold: !!r.foothold,
    reason: r.reason,
    round: r.round,
  });
  const corrections = accepted
    .filter((r) => r.active)
    .map((r) => ({ ...base(r), by: r.decider, suggestedBy: suggestedBy(r), at: r.decided_at ?? r.created_at }));
  const switches = db
    .prepare(
      `SELECT s.*, u.display_name AS by FROM map_switches s JOIN users u ON u.id = s.changed_by
    WHERE s.campaign_id = ? ORDER BY s.changed_at, s.rowid`,
    )
    .all(c.id) as { id: string; key: MapSwitch; is_on: number; round: number; changed_at: string; by: string }[];
  const history: MapEvent[] = [
    ...accepted.map((r) => ({
      ...base(r),
      kind: 'correction' as const,
      warband: r.name,
      by: r.decider,
      suggestedBy: suggestedBy(r),
      at: r.decided_at ?? r.created_at,
    })),
    ...switches.map((s) => ({
      id: s.id,
      kind: 'switch' as const,
      key: s.key,
      on: !!s.is_on,
      round: s.round,
      by: s.by,
      at: s.changed_at,
    })),
  ].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  return {
    mapReach: mapReach(house),
    districtBenefits: benefitsOf(house),
    battles,
    corrections,
    holders: holders(battles, corrections),
    explored: Object.fromEntries(activeWarbands(db, c.id).map((id) => [id, explored(battles, id)])),
    suggestions: rows
      .filter((r) => r.active && r.status !== 'accepted')
      .map((r) => ({
        ...base(r),
        status: r.status as 'open' | 'rejected',
        authorId: r.author_id,
        author: r.author,
        decidedBy: r.decider,
        at: r.created_at,
      })),
    history,
  };
}

/* ---- writing ---- */

export type MapWritten =
  | { ok: true }
  | { ok: false; status: 400 | 404 | 409; error: 'invalid' | 'not_found' | 'exists' | 'decided'; problem: string };
export interface MapChange {
  id: string;
  district: string;
  warbandId: string;
  foothold: boolean;
  reason: string;
  by: string;
}

const log = (
  db: DB,
  c: CampaignRow,
  actorId: string | null,
  action: string,
  warbandId: string,
  p: unknown,
  now: Date,
) =>
  audit(
    db,
    {
      actorId,
      action,
      targetType: 'warband',
      targetId: warbandId,
      campaignId: c.id,
      visibility: 'public',
      payload: p,
    },
    now,
  );
const touch = (db: DB, c: CampaignRow, now: Date) =>
  db.prepare('UPDATE campaigns SET updated_at = ? WHERE id = ?').run(iso(now), c.id);
const rowById = (db: DB, id: string) =>
  db.prepare('SELECT * FROM district_corrections WHERE id = ?').get(id) as CorrectionRow | undefined;
const refused = (problem: string): MapWritten => ({ ok: false, status: 400, error: 'invalid', problem });

/** What is wrong with a change of the map, or null. */
function problemOf(
  db: DB,
  c: CampaignRow,
  p: Pick<MapChange, 'district' | 'warbandId' | 'foothold' | 'reason'>,
): MapWritten | null {
  if (!gameData().DISTRICTS.some((d) => d.id === p.district)) return refused('no such district');
  if (!activeWarbands(db, c.id).includes(p.warbandId))
    return refused('only a warband of the campaign stands on its map');
  if (!p.reason) return refused('a correction needs a reason');
  const holds = !!mapOf(db, c).holders[p.district]?.some((h) => h.warbandId === p.warbandId);
  if (holds === p.foothold) return refused(holds ? 'it has a foothold there already' : 'it has no foothold there');
  return null;
}
const sameChange = (r: CorrectionRow, p: MapChange) =>
  r.district === p.district &&
  r.warband_id === p.warbandId &&
  !!r.foothold === p.foothold &&
  r.reason === p.reason &&
  r.author_id === p.by;
const taken: MapWritten = { ok: false, status: 409, error: 'exists', problem: 'this correction is there already' };

function insert(
  db: DB,
  c: CampaignRow,
  p: Omit<MapChange, 'by'> & { by: string | null },
  status: 'open' | 'accepted',
  decidedBy: string | null,
  now: Date,
): void {
  db.prepare(
    `INSERT INTO district_corrections (id, campaign_id, district, warband_id, foothold, reason, status, round, author_id, created_at, decided_by, decided_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    p.id,
    c.id,
    p.district,
    p.warbandId,
    p.foothold ? 1 : 0,
    p.reason,
    status,
    c.round,
    p.by,
    iso(now),
    decidedBy,
    status === 'accepted' ? iso(now) : null,
  );
}

/** A leader gives a foothold or takes one away, with the reason. The same id sent twice is one correction. */
export function correctMap(db: DB, c: CampaignRow, p: MapChange, now: Date): MapWritten {
  return db.transaction((): MapWritten => {
    const cur = rowById(db, p.id);
    if (cur)
      return cur.campaign_id === c.id && cur.status === 'accepted' && cur.decided_by === p.by && sameChange(cur, p)
        ? { ok: true }
        : taken;
    const wrong = problemOf(db, c, p);
    if (wrong) return wrong;
    insert(db, c, p, 'accepted', p.by, now);
    const { district, foothold, reason } = p;
    log(db, c, p.by, 'map.correct', p.warbandId, { correction: p.id, district, foothold, reason }, now);
    touch(db, c, now);
    return { ok: true };
  })();
}

/** A player suggests a correction to the leaders; while it is open its author may word it anew. */
export function suggestCorrection(db: DB, c: CampaignRow, p: MapChange, now: Date): MapWritten {
  return db.transaction((): MapWritten => {
    const cur = rowById(db, p.id);
    if (cur) {
      if (cur.campaign_id !== c.id || cur.author_id !== p.by) return taken;
      if (sameChange(cur, p)) return { ok: true };
      if (cur.status !== 'open')
        return { ok: false, status: 409, error: 'decided', problem: 'the leaders have decided on it already' };
    }
    const wrong = problemOf(db, c, p);
    if (wrong) return wrong;
    if (cur) {
      db.prepare(
        'UPDATE district_corrections SET district = ?, warband_id = ?, foothold = ?, reason = ? WHERE id = ?',
      ).run(p.district, p.warbandId, p.foothold ? 1 : 0, p.reason, p.id);
    } else {
      const open = db
        .prepare(
          "SELECT count(*) AS n FROM district_corrections WHERE campaign_id = ? AND author_id = ? AND status = 'open'",
        )
        .get(c.id, p.by) as { n: number };
      if (open.n >= MAX_OPEN_SUGGESTIONS)
        return refused(
          `${MAX_OPEN_SUGGESTIONS} of your suggestions are waiting already – the leaders decide on them first`,
        );
      insert(db, c, p, 'open', null, now);
    }
    const { district, foothold } = p;
    log(db, c, p.by, 'map.suggest', p.warbandId, { correction: p.id, district, foothold }, now);
    touch(db, c, now);
    return { ok: true };
  })();
}

/** A leader decides on a suggestion; accepted, it is a correction from now on. */
export function decideSuggestion(
  db: DB,
  c: CampaignRow,
  id: string,
  accept: boolean,
  by: string,
  now: Date,
): MapWritten {
  return db.transaction((): MapWritten => {
    const r = rowById(db, id);
    if (!r || r.campaign_id !== c.id)
      return { ok: false, status: 404, error: 'not_found', problem: 'no such suggestion' };
    if (r.status !== 'open')
      return { ok: false, status: 409, error: 'decided', problem: 'it has been decided already' };
    const change = { district: r.district, warbandId: r.warband_id, foothold: !!r.foothold, reason: r.reason };
    const wrong = accept ? problemOf(db, c, change) : null;
    if (wrong) return wrong;
    db.prepare(
      'UPDATE district_corrections SET status = ?, round = ?, decided_by = ?, decided_at = ? WHERE id = ?',
    ).run(accept ? 'accepted' : 'rejected', c.round, by, iso(now), id);
    const { district, foothold, reason } = change;
    log(
      db,
      c,
      by,
      accept ? 'map.accept' : 'map.reject',
      r.warband_id,
      { correction: id, district, foothold, reason },
      now,
    );
    touch(db, c, now);
    return { ok: true };
  })();
}

/** Notes a change of the map's switches for the timeline. */
export function noteSwitch(db: DB, c: CampaignRow, key: MapSwitch, on: boolean, by: string, now: Date): void {
  db.prepare(
    'INSERT INTO map_switches (id, campaign_id, key, is_on, round, changed_by, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(randomUUID(), c.id, key, on ? 1 : 0, c.round, by, iso(now));
}

/* ---- footholds that stood in the warbands' files ---- */

/** The districts a warband's file holds: its draft where that is newer than the last version, so nothing its owner sees is lost. */
function fileOf(db: DB, warbandId: string): { held: string[]; battles: Set<string> } {
  const w = db.prepare('SELECT owner_id, head_rev FROM warbands WHERE id = ?').get(warbandId) as {
    owner_id: string;
    head_rev: number;
  };
  const draft = draftOfUser(db, warbandId, w.owner_id);
  const data = (draft && draft.baseRev === w.head_rev ? draft.data : versionOf(db, warbandId, w.head_rev)?.data) as
    { campaign?: { districts?: Record<string, unknown>; battles?: unknown } } | null | undefined;
  const battles = Array.isArray(data?.campaign?.battles) ? (data.campaign.battles as { serverId?: unknown }[]) : [];
  return {
    held: Object.entries(data?.campaign?.districts ?? {})
      .filter(([, v]) => v === 'foothold' || v === 'control')
      .map(([id]) => id),
    battles: new Set(battles.flatMap((b) => (typeof b?.serverId === 'string' ? [b.serverId] : []))),
  };
}

/** Footholds in the files of these warbands that no battle and no correction explains become corrections, so nothing disappears from a
    running campaign. A foothold lost in a battle whose aftermath the file has not been through yet is none of them: it goes with it. */
export function carryOver(db: DB, c: CampaignRow, warbandIds: string[], by: string | null, now: Date): void {
  const districts = new Set(gameData().DISTRICTS.map((d) => d.id));
  const own = new Set(
    (db.prepare('SELECT id FROM battles WHERE campaign_id = ? AND taken_over = 0').all(c.id) as { id: string }[]).map(
      (b) => b.id,
    ),
  );
  for (const warbandId of warbandIds) {
    const map = mapOf(db, c);
    const onMap = districtsOnMap(map.holders, warbandId);
    const file = fileOf(db, warbandId);
    for (const district of file.held) {
      if (onMap[district] || !districts.has(district)) continue;
      const last = map.battles
        .filter((b) => own.has(b.id) && b.district === district)
        .filter((b) => b.sides.some((x) => x.warbandId === warbandId && /defeat|routed/i.test(x.outcome)))
        .at(-1);
      if (last && !file.battles.has(last.id)) continue;
      const id = randomUUID();
      insert(db, c, { id, district, warbandId, foothold: true, reason: CARRIED_OVER, by }, 'accepted', by, now);
      log(db, c, by, 'map.carry_over', warbandId, { correction: id, district }, now);
    }
  }
}

/** A campaign from before its map: what its warbands' files hold is carried over, once, on the first reading. */
export function startMap(db: DB, c: CampaignRow, now: Date): void {
  if (c.map_since) return;
  db.transaction(() => {
    const cur = db.prepare('SELECT map_since FROM campaigns WHERE id = ?').get(c.id) as { map_since: string | null };
    if (cur.map_since) return;
    db.prepare('UPDATE campaigns SET map_since = ? WHERE id = ?').run(iso(now), c.id);
    carryOver(db, c, activeWarbands(db, c.id), null, now);
  })();
}
