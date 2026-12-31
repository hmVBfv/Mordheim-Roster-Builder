/* Campaigns in the database (phase 4a; concept.md 3, 4.1, 4.2, 4.4): a
   campaign, its members with their roles, and the warbands entered in it.
   Plain functions over the database; who may is asked in the routes through
   can() with the actor's role. Every change is in the audit log with the
   campaign and visibility "public": mechanics are open to all members
   (ADR 0002). Changing a warband's enrolment gives the warband a new seq, so
   its owner's devices learn it on the next sync. */
import { randomUUID } from 'node:crypto';
import { districtsOnMap, effectiveHouse, houseDifferences, mapReach, type StageTotals } from '@mordheim/core';
import { z } from 'zod';
import { audit } from './accounts.ts';
import { listBattles, type BattleSummary } from './battles.ts';
import type { DB } from './db.ts';
import { benefitsOf, carryOver, mapOf, noteSwitch, startMap, type MapView } from './map.ts';
import { gameData, metricsOf, totalsOf, warriorsOf } from './rules.ts';
import { createWarband, versionOf, warbandById, type WarbandRow } from './warbands.ts';

export const ROLES = ['leader', 'player', 'viewer'] as const;
export type CampaignRole = (typeof ROLES)[number];
export type EnrolmentStatus = 'pending' | 'active' | 'declined' | 'left';

const iso = (d: Date) => d.toISOString();

export interface CampaignRow {
  id: string;
  name: string;
  round: number;
  place: string;
  vanilla: number;
  opening: string;
  house_rules: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
  /** Since when the map is worked out here; null: its warbands' footholds are still to be carried over (map.ts). */
  map_since: string | null;
}
interface MemberRow {
  campaign_id: string;
  user_id: string;
  role: CampaignRole;
  joined_at: string;
  left_at: string | null;
  added_by: string | null;
}
export interface EnrolmentRow {
  id: string;
  campaign_id: string;
  warband_id: string;
  player_id: string;
  status: EnrolmentStatus;
  from_round: number | null;
  created_at: string;
  confirmed_by: string | null;
  confirmed_at: string | null;
  ended_by: string | null;
  ended_at: string | null;
}
interface TagRow {
  id: string;
  warband_id: string;
  rev: number;
  kind: string;
  campaign_id: string;
  battle_id: string | null;
  round: number;
  totals: string;
  created_by: string;
  created_at: string;
  superseded_by: string | null;
}

/* ---- what leaves the server ---- */

/** archived: filed away by this member for themselves (migration 24) – the list shows it in its own section. */
export interface CampaignSummary {
  id: string;
  name: string;
  round: number;
  role: CampaignRole;
  members: number;
  warbands: number;
  createdAt: string;
  archived: boolean;
}
export interface Member {
  userId: string;
  displayName: string;
  role: CampaignRole;
  joinedAt: string;
}
export interface Tag {
  id: string;
  kind: string;
  rev: number;
  round: number;
  battleId: string | null;
  totals: StageTotals;
  createdBy: string;
  createdAt: string;
}
export interface Enrolment {
  id: string;
  warbandId: string;
  playerId: string;
  player: string;
  status: EnrolmentStatus;
  fromRound: number | null;
  createdAt: string;
  confirmedAt: string | null;
  /** wbName: the warband type's name, so a list needs no rules on the device. */
  name: string;
  wbType: string;
  wbName: string;
  headRev: number;
  updatedAt: string;
  /** The warband's subtype (a Mercenaries city, a Tilean city, …) from its newest version: it picks the crest. Mechanics, open to all (ADR 0002). */
  subtype: string | null;
  /** The latest tag in this campaign (start, after a battle), with its frozen totals. */
  tag: Tag | null;
  /** The house rules in which its newest version differs from the campaign's (keys), and the districts it holds: on the campaign's map,
      or in its own file while it waits for a leader. */
  houseDiffers: string[];
  districts: { id: string; name: string; hold: string }[];
}
export interface CampaignView {
  campaign: {
    id: string;
    name: string;
    round: number;
    place: string;
    /** Plays Vanilla Mordheim: only the rulebook (#167). */ vanilla: boolean;
    /** What a leader wrote of the opening scene; empty: the Lore's text of the place is shown (#169). */ opening: string;
    houseRules: unknown;
    createdAt: string;
    updatedAt: string;
  };
  role: CampaignRole;
  members: Member[];
  enrolments: Enrolment[];
  battles: BattleSummary[];
  /** Who holds which district, worked out from the battles and the leaders' corrections. */
  map: MapView;
}

const tagOf = (t: TagRow & { by: string }): Tag => ({
  id: t.id,
  kind: t.kind,
  rev: t.rev,
  round: t.round,
  battleId: t.battle_id,
  totals: JSON.parse(t.totals) as StageTotals,
  createdBy: t.by,
  createdAt: t.created_at,
});

/* ---- reading ---- */

/** A campaign that exists: a deleted one (a tombstone, migration 24) is gone for every route. */
export const campaignById = (db: DB, id: string) =>
  db.prepare('SELECT * FROM campaigns WHERE id = ? AND archived_at IS NULL AND deleted_at IS NULL').get(id) as
    CampaignRow | undefined;
export const enrolmentById = (db: DB, id: string) =>
  db.prepare('SELECT * FROM enrolments WHERE id = ?').get(id) as EnrolmentRow | undefined;

/** The user's role in the campaign, or null when not (or no longer) a member. */
export function roleIn(db: DB, campaignId: string, userId: string): CampaignRole | null {
  const m = db
    .prepare('SELECT role FROM members WHERE campaign_id = ? AND user_id = ? AND left_at IS NULL')
    .get(campaignId, userId) as { role: CampaignRole } | undefined;
  return m?.role ?? null;
}

export function listCampaigns(db: DB, userId: string): CampaignSummary[] {
  const rows = db
    .prepare(
      `SELECT c.*, m.role, m.archived_at AS filed_at,
      (SELECT count(*) FROM members x WHERE x.campaign_id = c.id AND x.left_at IS NULL) AS n_members,
      (SELECT count(*) FROM enrolments e WHERE e.campaign_id = c.id AND e.status = 'active') AS n_warbands
    FROM campaigns c JOIN members m ON m.campaign_id = c.id AND m.user_id = ? AND m.left_at IS NULL
    WHERE c.archived_at IS NULL AND c.deleted_at IS NULL ORDER BY c.updated_at DESC`,
    )
    .all(userId) as (CampaignRow & {
    role: CampaignRole;
    filed_at: string | null;
    n_members: number;
    n_warbands: number;
  })[];
  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    round: c.round,
    role: c.role,
    members: c.n_members,
    warbands: c.n_warbands,
    createdAt: c.created_at,
    archived: c.filed_at != null,
  }));
}

/** The latest tag of a warband in a campaign that no correction replaced. */
export function latestTag(db: DB, warbandId: string, campaignId: string): Tag | null {
  const t = db
    .prepare(
      `SELECT t.*, u.display_name AS by FROM tags t JOIN users u ON u.id = t.created_by
    WHERE t.warband_id = ? AND t.campaign_id = ? AND t.superseded_by IS NULL ORDER BY t.round DESC, t.created_at DESC LIMIT 1`,
    )
    .get(warbandId, campaignId) as (TagRow & { by: string }) | undefined;
  return t ? tagOf(t) : null;
}

export function tagsOf(db: DB, warbandId: string, campaignId: string): Tag[] {
  const rows = db
    .prepare(
      `SELECT t.*, u.display_name AS by FROM tags t JOIN users u ON u.id = t.created_by
    WHERE t.warband_id = ? AND t.campaign_id = ? AND t.superseded_by IS NULL ORDER BY t.round, t.created_at`,
    )
    .all(warbandId, campaignId) as (TagRow & { by: string })[];
  return rows.map(tagOf);
}

/** Does the campaign know this version of a warband: marked in it (a corrected mark counts), or taken into one of its battles? */
export function knownVersion(db: DB, campaignId: string, warbandId: string, rev: number): boolean {
  if (!Number.isInteger(rev)) return false;
  return !!db
    .prepare(
      `SELECT 1 FROM tags WHERE warband_id = @w AND campaign_id = @c AND rev = @rev
    UNION ALL
    SELECT 1 FROM battle_participants p JOIN battles b ON b.id = p.battle_id
    WHERE p.warband_id = @w AND b.campaign_id = @c AND p.rev_before = @rev LIMIT 1`,
    )
    .get({ w: warbandId, c: campaignId, rev });
}

const districtsNamed = (held: [string, unknown][]): Enrolment['districts'] =>
  held.map(([id, hold]) => ({
    id,
    name: gameData().DISTRICTS.find((d) => d.id === id)?.name ?? id,
    hold: String(hold),
  }));

/** What every member sees of a warband's newest version beside its tag: where its house rules differ from the campaign's, the districts in its file. */
function standing(
  db: DB,
  warbandId: string,
  rev: number,
  house: unknown,
): Pick<Enrolment, 'houseDiffers' | 'districts' | 'subtype'> {
  const r = db
    .prepare(
      "SELECT json_extract(data, '$.house') AS house, json_extract(data, '$.campaign.districts') AS districts, json_extract(data, '$.subtype') AS subtype FROM warband_versions WHERE warband_id = ? AND rev = ?",
    )
    .get(warbandId, rev) as { house: string | null; districts: string | null; subtype: string | null } | undefined;
  const parse = (x: string | null | undefined): unknown => {
    try {
      return x ? (JSON.parse(x) as unknown) : null;
    } catch {
      return null;
    }
  };
  const held = Object.entries((parse(r?.districts) ?? {}) as Record<string, unknown>).filter(
    ([, v]) => v === 'foothold' || v === 'control',
  );
  return {
    subtype: typeof r?.subtype === 'string' ? r.subtype : null,
    houseDiffers: houseDifferences(house, parse(r?.house)),
    districts: districtsNamed(held),
  };
}

export function campaignView(db: DB, c: CampaignRow, role: CampaignRole, now: Date): CampaignView {
  startMap(db, c, now);
  const map = mapOf(db, c);
  const house = JSON.parse(c.house_rules) as unknown;
  const members = (
    db
      .prepare(
        `SELECT m.*, u.display_name FROM members m JOIN users u ON u.id = m.user_id
    WHERE m.campaign_id = ? AND m.left_at IS NULL ORDER BY CASE m.role WHEN 'leader' THEN 0 WHEN 'player' THEN 1 ELSE 2 END, u.display_name COLLATE NOCASE`,
      )
      .all(c.id) as (MemberRow & { display_name: string })[]
  ).map((m) => ({
    userId: m.user_id,
    displayName: m.display_name,
    role: m.role,
    joinedAt: m.joined_at,
  }));
  const enrolments = (
    db
      .prepare(
        `SELECT e.*, u.display_name AS player, w.name, w.wb_type, w.head_rev, w.updated_at AS w_updated FROM enrolments e
    JOIN users u ON u.id = e.player_id JOIN warbands w ON w.id = e.warband_id
    WHERE e.campaign_id = ? AND e.status IN ('pending', 'active') ORDER BY e.created_at`,
      )
      .all(c.id) as (EnrolmentRow & {
      player: string;
      name: string;
      wb_type: string;
      head_rev: number;
      w_updated: string;
    })[]
  ).map((e) => ({
    id: e.id,
    warbandId: e.warband_id,
    playerId: e.player_id,
    player: e.player,
    status: e.status,
    fromRound: e.from_round,
    createdAt: e.created_at,
    confirmedAt: e.confirmed_at,
    name: e.name,
    wbType: e.wb_type,
    wbName: gameData().WARBANDS[e.wb_type]?.name ?? e.wb_type,
    headRev: e.head_rev,
    updatedAt: e.w_updated,
    tag: latestTag(db, e.warband_id, c.id),
    ...standing(db, e.warband_id, e.head_rev, house),
    ...(e.status === 'active'
      ? { districts: districtsNamed(Object.entries(districtsOnMap(map.holders, e.warband_id))) }
      : {}),
  }));
  return {
    campaign: {
      id: c.id,
      name: c.name,
      round: c.round,
      place: c.place,
      vanilla: c.vanilla === 1,
      opening: c.opening,
      houseRules: house,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    },
    role,
    members,
    enrolments,
    battles: listBattles(db, c.id),
    map,
  };
}

/** The open enrolment of a warband in this campaign. */
export function openEnrolment(db: DB, campaignId: string, warbandId: string): EnrolmentRow | undefined {
  return db
    .prepare("SELECT * FROM enrolments WHERE campaign_id = ? AND warband_id = ? AND status IN ('pending', 'active')")
    .get(campaignId, warbandId) as EnrolmentRow | undefined;
}

/* ---- writing; each in one transaction, each with its audit entry ---- */

const log = (
  db: DB,
  actorId: string,
  action: string,
  campaignId: string,
  target: { type: string; id: string },
  payload: unknown,
  now: Date,
) =>
  audit(
    db,
    { actorId, action, targetType: target.type, targetId: target.id, campaignId, visibility: 'public', payload },
    now,
  );

const touch = (db: DB, campaignId: string, now: Date) =>
  db.prepare('UPDATE campaigns SET updated_at = ? WHERE id = ?').run(iso(now), campaignId);

/** A new campaign plays its map with the reach rule, as the map's rules are written, unless it is started without (`mapReach: false`). */
export function createCampaign(
  db: DB,
  c: { name: string; place?: string; vanilla?: boolean; mapReach?: boolean; by: string },
  now: Date,
): CampaignRow {
  const id = randomUUID();
  db.transaction(() => {
    db.prepare(
      'INSERT INTO campaigns (id, name, place, vanilla, house_rules, map_since, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(
      id,
      c.name,
      c.place ?? '',
      c.vanilla ? 1 : 0,
      JSON.stringify({ mapReach: c.mapReach !== false }),
      iso(now),
      c.by,
      iso(now),
      iso(now),
    );
    db.prepare(
      "INSERT INTO members (campaign_id, user_id, role, joined_at, added_by) VALUES (?, ?, 'leader', ?, ?)",
    ).run(id, c.by, iso(now), c.by);
    log(
      db,
      c.by,
      'campaign.create',
      id,
      { type: 'campaign', id },
      { name: c.name, ...(c.place ? { place: c.place } : {}), ...(c.vanilla ? { vanilla: true } : {}) },
      now,
    );
  })();
  return campaignById(db, id)!;
}

/** A leader writes the opening scene of the campaign (empty: the Lore's description of its place stands in for it). */
export function setOpening(db: DB, c: CampaignRow, text: string, by: string, now: Date): void {
  if (c.opening === text) return;
  db.transaction(() => {
    db.prepare('UPDATE campaigns SET opening = ?, updated_at = ? WHERE id = ?').run(text, iso(now), c.id);
    log(db, by, 'campaign.opening', c.id, { type: 'campaign', id: c.id }, { chars: text.length }, now);
  })();
}

/** A leader turns Vanilla off, for good: a running campaign is never turned to it (wish #167). */
export function endVanilla(db: DB, c: CampaignRow, by: string, now: Date): void {
  if (c.vanilla !== 1) return;
  db.transaction(() => {
    db.prepare('UPDATE campaigns SET vanilla = 0, updated_at = ? WHERE id = ?').run(iso(now), c.id);
    log(db, by, 'campaign.vanilla_off', c.id, { type: 'campaign', id: c.id }, {}, now);
  })();
}

export function renameCampaign(db: DB, c: CampaignRow, name: string, by: string, now: Date): void {
  db.transaction(() => {
    db.prepare('UPDATE campaigns SET name = ?, updated_at = ? WHERE id = ?').run(name, iso(now), c.id);
    log(db, by, 'campaign.rename', c.id, { type: 'campaign', id: c.id }, { from: c.name, to: name }, now);
  })();
}

/* ---- deleting and archiving (Rob, 19.10.2026; migration 24) ---- */

/** A leader deletes the campaign: a tombstone, gone for every member. The
    warbands entered in it (waiting or taking part) go back to their owners
    as free warbands; the enrolments stay as they were, for a restore. */
export function deleteCampaign(db: DB, c: CampaignRow, by: string, now: Date): void {
  db.transaction(() => {
    db.prepare('UPDATE campaigns SET deleted_at = ?, deleted_by = ?, updated_at = ? WHERE id = ?').run(
      iso(now),
      by,
      iso(now),
      c.id,
    );
    const seq = log(db, by, 'campaign.delete', c.id, { type: 'campaign', id: c.id }, { name: c.name }, now);
    const entered = db
      .prepare("SELECT warband_id FROM enrolments WHERE campaign_id = ? AND status IN ('pending', 'active')")
      .all(c.id) as { warband_id: string }[];
    for (const e of entered)
      db.prepare('UPDATE warbands SET campaign_id = NULL, seq = ? WHERE id = ? AND campaign_id = ?').run(
        seq,
        e.warband_id,
        c.id,
      );
  })();
}

/** The deleted campaigns, newest first (roster-cli). */
export function deletedCampaigns(db: DB): CampaignRow[] {
  return db
    .prepare('SELECT * FROM campaigns WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC')
    .all() as CampaignRow[];
}

/** The admin brings a deleted campaign back (roster-cli): its warbands that
    are still free rejoin it; one entered elsewhere since stays there. */
export function restoreCampaign(
  db: DB,
  id: string,
  now: Date,
): { ok: true; warbands: number; elsewhere: number } | { ok: false } {
  return db.transaction(() => {
    const c = db.prepare('SELECT * FROM campaigns WHERE id = ? AND deleted_at IS NOT NULL').get(id) as
      CampaignRow | undefined;
    if (!c) return { ok: false as const };
    db.prepare('UPDATE campaigns SET deleted_at = NULL, deleted_by = NULL, updated_at = ? WHERE id = ?').run(
      iso(now),
      id,
    );
    const seq = audit(
      db,
      {
        actorId: null,
        action: 'campaign.restore',
        targetType: 'campaign',
        targetId: id,
        campaignId: id,
        visibility: 'public',
        payload: { name: c.name, via: 'roster-cli' },
      },
      now,
    );
    let warbands = 0,
      elsewhere = 0;
    const entered = db
      .prepare("SELECT warband_id FROM enrolments WHERE campaign_id = ? AND status IN ('pending', 'active')")
      .all(id) as { warband_id: string }[];
    for (const e of entered) {
      const r = db
        .prepare(
          'UPDATE warbands SET campaign_id = ?, seq = ? WHERE id = ? AND campaign_id IS NULL AND archived_at IS NULL',
        )
        .run(id, seq, e.warband_id);
      if (r.changes) warbands++;
      else elsewhere++;
    }
    return { ok: true as const, warbands, elsewhere };
  })();
}

/** A member files the campaign away for themselves, or takes it back into the list. */
export function setArchived(db: DB, campaignId: string, userId: string, archived: boolean, now: Date): void {
  db.prepare('UPDATE members SET archived_at = ? WHERE campaign_id = ? AND user_id = ? AND left_at IS NULL').run(
    archived ? iso(now) : null,
    campaignId,
    userId,
  );
}

/* ---- the campaign's house rules (phase 4a4) ---- */

const grades = (keys: string[]) =>
  z
    .object(Object.fromEntries(keys.map((k) => [k, z.boolean()])))
    .partial()
    .strict();
const int = (min: number, max: number) => z.number().int().min(min).max(max);
const orNone = (min: number, max: number) => z.union([z.literal(''), int(min, max)]);
/** House rules as a leader sends them: the Roster Builder's keys, each within the bounds the app offers. */
export const HouseRulesBody = z
  .object({
    startGold: orNone(0, 10_000),
    startGoldPlus: orNone(0, 10_000),
    startGoldPct: orNone(0, 500),
    min: orNone(1, 40),
    max: orNone(1, 40),
    heroes: int(1, 20),
    priceAll: int(25, 200),
    priceArmour: int(25, 200),
    priceBP: int(25, 200),
    priceMissile: int(25, 200),
    clubSurcharge: int(0, 50),
    slingSurcharge: int(0, 50),
    rangedCap: int(0, 100),
    armourBodyOnly: z.boolean(),
    freeDagger: z.boolean(),
    miscHench: z.boolean(),
    freeMarket: z.boolean(),
    allSkills: z.boolean(),
    showRarity: z.boolean(),
    rangedCapOn: z.boolean(),
    rerollOne: z.boolean(),
    eqLimitOn: z.boolean(),
    hireNewLeader: z.boolean(),
    noRacialMax: z.boolean(),
    districtBenefits: z.boolean(),
    satOutExplores: z.boolean(),
    satOutNoSearch: z.boolean(),
    hsEquip: z.boolean(),
    hsGrades: grades(['1a', '1b', '1c', '2a']),
    dpGrades: grades(['core', '1a', '1b', '1c', '2a']),
    notes: z.string().max(2000),
    /** The campaign's own: whether its map plays with the reach rule. */
    mapReach: z.boolean(),
  })
  .partial()
  .strict();

/** Sets the campaign's house rules – for every warband in it; "Show rarity" is each player's own display. Logged with the rules that changed.
    The map's two switches stay as they are where the rules sent do not name them: an app from before them must not turn them. */
export function setHouseRules(
  db: DB,
  c: CampaignRow,
  rules: z.infer<typeof HouseRulesBody>,
  by: string,
  now: Date,
): void {
  const was = JSON.parse(c.house_rules) as unknown;
  const kept = effectiveHouse(was);
  const next = {
    ...effectiveHouse({
      ...rules,
      districtBenefits: rules.districtBenefits ?? benefitsOf(was),
      // as with the map's switches: an app from before them must not turn them
      satOutExplores: rules.satOutExplores ?? kept.satOutExplores,
      satOutNoSearch: rules.satOutNoSearch ?? kept.satOutNoSearch,
    }),
    showRarity: false,
    mapReach: rules.mapReach ?? mapReach(was),
  };
  const reach = next.mapReach !== mapReach(was);
  const changed = [...houseDifferences(was, next), ...(reach ? ['mapReach'] : [])];
  const notes = (effectiveHouse(was).notes ?? '') !== next.notes;
  if (!changed.length && !notes) return;
  db.transaction(() => {
    db.prepare('UPDATE campaigns SET house_rules = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(next),
      iso(now),
      c.id,
    );
    if (reach) noteSwitch(db, c, 'mapReach', next.mapReach, by, now);
    if (next.districtBenefits !== benefitsOf(was))
      noteSwitch(db, c, 'districtBenefits', next.districtBenefits, by, now);
    log(db, by, 'campaign.house_rules', c.id, { type: 'campaign', id: c.id }, { changed, notes }, now);
  })();
}

const leaders = (db: DB, campaignId: string) =>
  (
    db
      .prepare("SELECT count(*) AS n FROM members WHERE campaign_id = ? AND role = 'leader' AND left_at IS NULL")
      .get(campaignId) as { n: number }
  ).n;

/** Adds a member, brings a former one back, or changes a role. False when it would leave the campaign without a leader. */
export function setMember(
  db: DB,
  campaignId: string,
  userId: string,
  role: CampaignRole,
  by: string,
  now: Date,
): boolean {
  return db.transaction(() => {
    const cur = db.prepare('SELECT * FROM members WHERE campaign_id = ? AND user_id = ?').get(campaignId, userId) as
      MemberRow | undefined;
    if (cur && !cur.left_at && cur.role === role) return true;
    if (cur && !cur.left_at && cur.role === 'leader' && leaders(db, campaignId) <= 1) return false;
    if (cur)
      db.prepare(
        'UPDATE members SET role = ?, left_at = NULL, joined_at = CASE WHEN left_at IS NULL THEN joined_at ELSE ? END, added_by = ? WHERE campaign_id = ? AND user_id = ?',
      ).run(role, iso(now), by, campaignId, userId);
    else
      db.prepare('INSERT INTO members (campaign_id, user_id, role, joined_at, added_by) VALUES (?, ?, ?, ?, ?)').run(
        campaignId,
        userId,
        role,
        iso(now),
        by,
      );
    log(
      db,
      by,
      cur && !cur.left_at ? 'member.role' : 'member.add',
      campaignId,
      { type: 'user', id: userId },
      { role },
      now,
    );
    touch(db, campaignId, now);
    return true;
  })();
}

/** A member leaves (or is taken out): their open enrolments end with them. False for the last leader. */
export function removeMember(db: DB, campaignId: string, userId: string, by: string, now: Date): boolean {
  return db.transaction(() => {
    const role = roleIn(db, campaignId, userId);
    if (!role) return true;
    if (role === 'leader' && leaders(db, campaignId) <= 1) return false;
    db.prepare('UPDATE members SET left_at = ? WHERE campaign_id = ? AND user_id = ?').run(
      iso(now),
      campaignId,
      userId,
    );
    log(db, by, 'member.remove', campaignId, { type: 'user', id: userId }, { role }, now);
    const open = db
      .prepare("SELECT * FROM enrolments WHERE campaign_id = ? AND player_id = ? AND status IN ('pending', 'active')")
      .all(campaignId, userId) as EnrolmentRow[];
    for (const e of open) endEnrolment(db, e, e.status === 'pending' ? 'declined' : 'left', by, now);
    touch(db, campaignId, now);
    return true;
  })();
}

function setWarbandCampaign(db: DB, warbandId: string, campaignId: string | null, seq: number): void {
  db.prepare('UPDATE warbands SET campaign_id = ?, seq = ? WHERE id = ?').run(campaignId, seq, warbandId);
}

export interface NewEnrolment {
  campaign: CampaignRow;
  playerId: string;
  warbandId: string;
  data: Record<string, unknown>;
  json: string;
  copiedFrom: { id: string; rev: number } | null;
  appVersion: string;
}

/** A warband entered in the campaign: a new warband of the player's own (the copy), waiting for a leader. */
export function enrol(db: DB, e: NewEnrolment, now: Date): { enrolment: EnrolmentRow; warband: WarbandRow } {
  return db.transaction(() => {
    createWarband(
      db,
      {
        id: e.warbandId,
        ownerId: e.playerId,
        data: e.data,
        json: e.json,
        source: e.copiedFrom ? 'copy' : 'import',
        note: `entered in ${e.campaign.name}`.slice(0, 200),
        appVersion: e.appVersion,
        copiedFrom: e.copiedFrom,
      },
      now,
    );
    const id = randomUUID();
    db.prepare(
      "INSERT INTO enrolments (id, campaign_id, warband_id, player_id, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)",
    ).run(id, e.campaign.id, e.warbandId, e.playerId, iso(now));
    const seq = log(
      db,
      e.playerId,
      'enrolment.create',
      e.campaign.id,
      { type: 'warband', id: e.warbandId },
      { enrolment: id },
      now,
    );
    setWarbandCampaign(db, e.warbandId, e.campaign.id, seq);
    touch(db, e.campaign.id, now);
    return { enrolment: enrolmentById(db, id)!, warband: warbandById(db, e.warbandId)! };
  })();
}

export type Confirmed = { ok: true; enrolment: EnrolmentRow; tag: Tag } | { ok: false; error: 'unreadable' };

/** A leader confirms: the warband takes part from the current round, and its latest version is marked "start" with frozen totals. */
export function confirmEnrolment(db: DB, c: CampaignRow, e: EnrolmentRow, by: string, now: Date): Confirmed {
  return db.transaction((): Confirmed => {
    const w = warbandById(db, e.warband_id)!;
    const totals = totalsOf(versionOf(db, w.id, w.head_rev)?.data);
    if (!totals) return { ok: false, error: 'unreadable' };
    db.prepare(
      "UPDATE enrolments SET status = 'active', from_round = ?, confirmed_by = ?, confirmed_at = ? WHERE id = ?",
    ).run(c.round, by, iso(now), e.id);
    const tagId = randomUUID();
    db.prepare(
      "INSERT INTO tags (id, warband_id, rev, kind, campaign_id, round, totals, created_by, created_at) VALUES (?, ?, ?, 'start', ?, ?, ?, ?, ?)",
    ).run(tagId, w.id, w.head_rev, c.id, c.round, JSON.stringify(totals), by, iso(now));
    const seq = log(
      db,
      by,
      'enrolment.confirm',
      c.id,
      { type: 'warband', id: w.id },
      { enrolment: e.id, tag: tagId, rev: w.head_rev, totals },
      now,
    );
    setWarbandCampaign(db, w.id, c.id, seq);
    // the footholds it brings along stand on the map by the word of the leader who confirms it
    carryOver(db, c, [w.id], by, now);
    touch(db, c.id, now);
    return { ok: true, enrolment: enrolmentById(db, e.id)!, tag: latestTag(db, w.id, c.id)! };
  })();
}

/** Declined (by a leader, while pending) or left (withdrawn by the player, or taken out by a leader): the warband is free again. */
export function endEnrolment(db: DB, e: EnrolmentRow, status: 'declined' | 'left', by: string, now: Date): void {
  db.transaction(() => {
    db.prepare('UPDATE enrolments SET status = ?, ended_by = ?, ended_at = ? WHERE id = ?').run(
      status,
      by,
      iso(now),
      e.id,
    );
    const seq = log(
      db,
      by,
      status === 'declined' ? 'enrolment.decline' : 'enrolment.leave',
      e.campaign_id,
      { type: 'warband', id: e.warband_id },
      { enrolment: e.id },
      now,
    );
    setWarbandCampaign(db, e.warband_id, null, seq);
    // what its owner calls it from now on is theirs: the battles and marks of this campaign keep the name it has now (AUTHZ-6)
    db.prepare(
      'UPDATE battle_participants SET warband_name = (SELECT name FROM warbands WHERE id = ?) WHERE warband_id = ? AND battle_id IN (SELECT id FROM battles WHERE campaign_id = ?)',
    ).run(e.warband_id, e.warband_id, e.campaign_id);
    db.prepare(
      'UPDATE tags SET warband_name = (SELECT name FROM warbands WHERE id = ?) WHERE warband_id = ? AND campaign_id = ?',
    ).run(e.warband_id, e.warband_id, e.campaign_id);
    db.prepare(
      'UPDATE district_corrections SET warband_name = (SELECT name FROM warbands WHERE id = ?) WHERE warband_id = ? AND campaign_id = ?',
    ).run(e.warband_id, e.warband_id, e.campaign_id);
    touch(db, e.campaign_id, now);
  })();
}

/** The rating of every warband of a campaign over its marks (the start, after each battle, a round sat out): mechanics, so every member reads them
    (ADR 0002). A warband that left is in it under the name it had when it left (AUTHZ-6); `active` says whether it is in the campaign now. */
export interface RatingPoint {
  round: number;
  kind: string;
  rating: number;
  at: string;
}
export interface WarbandRatings {
  warbandId: string;
  name: string;
  active: boolean;
  points: RatingPoint[];
}
export function campaignRatings(db: DB, campaignId: string): WarbandRatings[] {
  const rows = db
    .prepare(
      `SELECT t.warband_id, coalesce(t.warband_name, w.name) AS name, t.kind, t.round, t.created_at, json_extract(t.totals, '$.rating') AS rating,
      EXISTS (SELECT 1 FROM enrolments e WHERE e.campaign_id = t.campaign_id AND e.warband_id = t.warband_id AND e.status IN ('pending', 'active')) AS active
    FROM tags t JOIN warbands w ON w.id = t.warband_id WHERE t.campaign_id = ? AND t.superseded_by IS NULL ORDER BY t.warband_id, t.round, t.created_at`,
    )
    .all(campaignId) as {
    warband_id: string;
    name: string;
    kind: string;
    round: number;
    created_at: string;
    rating: number | null;
    active: number;
  }[];
  const by = new Map<string, WarbandRatings>();
  for (const r of rows) {
    if (typeof r.rating !== 'number') continue;
    const w = by.get(r.warband_id) ?? { warbandId: r.warband_id, name: r.name, active: !!r.active, points: [] };
    w.points.push({ round: r.round, kind: r.kind, rating: r.rating, at: r.created_at });
    by.set(r.warband_id, w);
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** What a statistics chart plots (plan P14): for each warband of the campaign, the numbers of every mark – worth, wealth, experience, wyrdstone,
    income by source … – in the order of the rounds. Mechanics, open to every member (ADR 0002); no notes, no names but the warband's.
    The numbers are core's `stageMetrics` of the marked version, frozen in the tag on the first read (a tag points at one version, and versions
    only grow: ADR 0003). */
export interface StatPoint {
  round: number;
  kind: string;
  at: string;
  metrics: Record<string, number>;
}
export interface WarbandStatistics {
  warbandId: string;
  name: string;
  active: boolean;
  points: StatPoint[];
}
export function campaignStatistics(db: DB, campaignId: string): WarbandStatistics[] {
  const rows = db
    .prepare(
      `SELECT t.id, t.warband_id, t.rev, t.metrics, t.totals, coalesce(t.warband_name, w.name) AS name, t.kind, t.round, t.created_at,
      EXISTS (SELECT 1 FROM enrolments e WHERE e.campaign_id = t.campaign_id AND e.warband_id = t.warband_id AND e.status IN ('pending', 'active')) AS active
    FROM tags t JOIN warbands w ON w.id = t.warband_id WHERE t.campaign_id = ? AND t.superseded_by IS NULL ORDER BY t.warband_id, t.round, t.created_at`,
    )
    .all(campaignId) as {
    id: string;
    warband_id: string;
    rev: number;
    metrics: string | null;
    totals: string;
    name: string;
    kind: string;
    round: number;
    created_at: string;
    active: number;
  }[];
  const freeze = db.prepare('UPDATE tags SET metrics = ? WHERE id = ?');
  const by = new Map<string, WarbandStatistics>();
  for (const r of rows) {
    let metrics = r.metrics ? (JSON.parse(r.metrics) as Record<string, number>) : null;
    if (!metrics) {
      metrics = metricsOf(versionOf(db, r.warband_id, r.rev)?.data) as Record<string, number> | null;
      if (!metrics) continue;
      freeze.run(JSON.stringify(metrics), r.id);
    }
    const w = by.get(r.warband_id) ?? { warbandId: r.warband_id, name: r.name, active: !!r.active, points: [] };
    // the numbers frozen since the beginning (rating, spent, models, heroes, gold, fallen) come with them: one place for a chart to read
    w.points.push({
      round: r.round,
      kind: r.kind,
      at: r.created_at,
      metrics: { ...(JSON.parse(r.totals) as Record<string, number>), ...metrics },
    });
    by.set(r.warband_id, w);
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** Experience per roster entry and the dead by unit at every mark (plan P14, stage 4). Computed from the marked version, which never changes (ADR 0003),
    so nothing is stored. Mechanics: the names are the roster's own, open to the campaign (ADR 0002); no notes, no background. */
export interface WarriorPoint {
  round: number;
  kind: string;
  at: string;
  warriors: { uid: number; label: string; unit: string; hero: boolean; exp: number }[];
  fallen: { unit: string; count: number }[];
}
export interface WarbandWarriors {
  warbandId: string;
  name: string;
  active: boolean;
  points: WarriorPoint[];
}
export function campaignWarriorStats(db: DB, campaignId: string): WarbandWarriors[] {
  const rows = db
    .prepare(
      `SELECT t.warband_id, t.rev, coalesce(t.warband_name, w.name) AS name, t.kind, t.round, t.created_at,
      EXISTS (SELECT 1 FROM enrolments e WHERE e.campaign_id = t.campaign_id AND e.warband_id = t.warband_id AND e.status IN ('pending', 'active')) AS active
    FROM tags t JOIN warbands w ON w.id = t.warband_id WHERE t.campaign_id = ? AND t.superseded_by IS NULL ORDER BY t.warband_id, t.round, t.created_at`,
    )
    .all(campaignId) as {
    warband_id: string;
    rev: number;
    name: string;
    kind: string;
    round: number;
    created_at: string;
    active: number;
  }[];
  const by = new Map<string, WarbandWarriors>();
  for (const r of rows) {
    const at = warriorsOf(versionOf(db, r.warband_id, r.rev)?.data) as {
      warriors: WarriorPoint['warriors'];
      fallen: WarriorPoint['fallen'];
    } | null;
    if (!at) continue;
    const w = by.get(r.warband_id) ?? { warbandId: r.warband_id, name: r.name, active: !!r.active, points: [] };
    w.points.push({ round: r.round, kind: r.kind, at: r.created_at, warriors: at.warriors, fallen: at.fallen });
    by.set(r.warband_id, w);
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** The battles of a campaign by warband (plan P14, stage 3): how each ended for it, and the casualties the protocol records – dealt and taken – with
    who dealt the most, and how many of its warriors the marks after the battles hold as dead (`fallen`: out of action is not dead). Mechanics
    only, open to every member (ADR 0002): outcomes, the protocol's casualty entries and the marks' changes, never notes or sealed text. */
export interface BattleStats {
  warbandId: string;
  name: string;
  active: boolean;
  battles: number;
  victory: number;
  defeat: number;
  draw: number;
  routed: number;
  inflicted: number;
  suffered: number;
  fallen: number;
}
export interface Killer {
  warbandId: string;
  warband: string;
  name: string;
  count: number;
}
export function campaignBattleStats(db: DB, campaignId: string): { warbands: BattleStats[]; killers: Killer[] } {
  const rows = db
    .prepare(
      `SELECT p.warband_id AS id, coalesce((SELECT t.warband_name FROM tags t WHERE t.warband_id = p.warband_id AND t.campaign_id = b.campaign_id AND t.warband_name IS NOT NULL LIMIT 1), w.name) AS name,
      EXISTS (SELECT 1 FROM enrolments e WHERE e.campaign_id = b.campaign_id AND e.warband_id = p.warband_id AND e.status IN ('pending', 'active')) AS active,
      count(*) AS battles, sum(p.outcome = 'victory') AS victory, sum(p.outcome = 'defeat') AS defeat, sum(p.outcome = 'draw') AS draw, sum(p.outcome = 'routed') AS routed
    FROM battle_participants p JOIN battles b ON b.id = p.battle_id JOIN warbands w ON w.id = p.warband_id
    WHERE b.campaign_id = ? AND b.status = 'closed' GROUP BY p.warband_id`,
    )
    .all(campaignId) as {
    id: string;
    name: string;
    active: number;
    battles: number;
    victory: number;
    defeat: number;
    draw: number;
    routed: number;
  }[];
  const out = new Map<string, BattleStats>(
    rows.map((r) => [
      r.id,
      {
        warbandId: r.id,
        name: r.name,
        active: !!r.active,
        battles: r.battles,
        victory: r.victory,
        defeat: r.defeat,
        draw: r.draw,
        routed: r.routed,
        inflicted: 0,
        suffered: 0,
        fallen: 0,
      },
    ]),
  );
  const dead = db
    .prepare(
      `SELECT c.warband_id AS id, count(*) AS n FROM changes c JOIN tags t ON t.id = c.tag_id
    WHERE t.campaign_id = ? AND t.kind = 'after_battle' AND t.superseded_by IS NULL AND c.kind = 'died' GROUP BY c.warband_id`,
    )
    .all(campaignId) as { id: string; n: number }[];
  for (const d of dead) {
    const w = out.get(d.id);
    if (w) w.fallen = d.n;
  }
  const entries = db
    .prepare(
      `SELECT e.payload FROM protocol_entries e JOIN battles b ON b.id = e.battle_id
    WHERE b.campaign_id = ? AND b.status = 'closed' AND e.kind = 'casualty' AND e.deleted_at IS NULL`,
    )
    .all(campaignId) as { payload: string }[];
  const killers = new Map<string, Killer>();
  for (const e of entries) {
    const p = JSON.parse(e.payload) as {
      victim?: { warbandId?: string };
      attacker?: { warbandId?: string; name?: string; env?: boolean } | null;
    };
    const victim = p.victim?.warbandId && out.get(p.victim.warbandId);
    if (victim) victim.suffered++;
    const a = p.attacker;
    const attacker = a && !a.env && a.warbandId && out.get(a.warbandId);
    if (attacker) {
      attacker.inflicted++;
      const k = `${a.warbandId}:${a.name ?? ''}`;
      const cur = killers.get(k) ?? {
        warbandId: a.warbandId!,
        warband: attacker.name,
        name: String(a.name ?? ''),
        count: 0,
      };
      cur.count++;
      killers.set(k, cur);
    }
  }
  return {
    warbands: [...out.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
    killers: [...killers.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 10),
  };
}

/** What each active warband of a campaign has by now, for the catch-up of a warband that joins late (wish #77): the rating and
    the value (all it owns at list prices plus its gold in hand) of its latest mark, and the closed battles it fought. No names:
    the mechanics are open to every member, and who is who stays with the campaign. */
export function catchUpPeers(db: DB, campaignId: string): { rating: number; value: number; battles: number }[] {
  const rows = db
    .prepare("SELECT warband_id FROM enrolments WHERE campaign_id = ? AND status = 'active' ORDER BY created_at")
    .all(campaignId) as { warband_id: string }[];
  const fought = db
    .prepare(
      "SELECT count(*) FROM battle_participants p JOIN battles b ON b.id = p.battle_id WHERE p.warband_id = ? AND b.campaign_id = ? AND b.status = 'closed'",
    )
    .pluck();
  const out: { rating: number; value: number; battles: number }[] = [];
  for (const r of rows) {
    const t = latestTag(db, r.warband_id, campaignId)?.totals as
      { rating?: number; spent?: number; gold?: number } | undefined;
    if (!t || typeof t.rating !== 'number') continue;
    out.push({
      rating: t.rating,
      value: (Number(t.spent) || 0) + (Number(t.gold) || 0),
      battles: Number(fought.get(r.warband_id, campaignId)) || 0,
    });
  }
  return out;
}
