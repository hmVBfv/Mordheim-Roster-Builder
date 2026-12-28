/* Accounts in the database (docs/data-model.md, "Nutzer und Anmeldung"):
   users, sessions, one-time links, sign-in attempts and the audit log. Only
   hashes of tokens are stored; a token itself exists once, in the answer
   that hands it out. Plain functions over the database; the rules (who may,
   when) live in policy.ts and the routes. */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { DB } from './db.ts';
import { notifyAudit } from './live.ts';

/** A device nobody has used for this long is signed out (Rob, 22.10.2026). */
export const SESSION_DAYS = 30;
/** "Last seen" is written at most this often. */
const ACTIVE_EVERY_MIN = 5;
/** More open devices than this, and those idle for IDLE_DAYS go at the next sign-in. */
export const DEVICES_KEPT = 5;
export const IDLE_DAYS = 7;
/** How long the authenticator's code may take after the password. */
export const TOTP_STAGE_MINUTES = 5;
export const INVITE_DAYS = 7;
export const RESET_HOURS = 24;
/** Sign-in attempts are kept this long – for the brake and the admin's view. */
export const ATTEMPT_DAYS = 180;

const DAY = 24 * 60 * 60 * 1000;

export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (t: string) => createHash('sha256').update(t).digest('base64url');
const iso = (d: Date) => d.toISOString();
const after = (now: Date, ms: number) => new Date(now.getTime() + ms).toISOString();

/* ---- users ---- */

export interface UserRow {
  id: string;
  username: string;
  display_name: string;
  pw_hash: string;
  is_admin: number;
  totp_secret_enc: string | null;
  totp_pending_enc: string | null;
  totp_enabled_at: string | null;
  totp_last_step: number;
  totp_recovery: string | null;
  created_at: string;
  disabled_at: string | null;
}

export function createUser(
  db: DB,
  u: { username: string; displayName: string; pwHash: string; isAdmin: boolean },
  now: Date,
): string {
  const id = randomUUID();
  db.prepare(
    'INSERT INTO users (id, username, display_name, pw_hash, is_admin, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(id, u.username, u.displayName, u.pwHash, u.isAdmin ? 1 : 0, iso(now));
  return id;
}

export const userById = (db: DB, id: string) =>
  db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
export const userByName = (db: DB, name: string) =>
  db.prepare('SELECT * FROM users WHERE username = ?').get(name) as UserRow | undefined;

export function setPassword(db: DB, id: string, pwHash: string): void {
  db.prepare('UPDATE users SET pw_hash = ? WHERE id = ?').run(pwHash, id);
}

export function setDisplayName(db: DB, id: string, name: string): void {
  db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(name, id);
}

/** A username: 3–32 letters, digits, dot, dash or underscore. */
export function usernameProblem(name: unknown): string {
  if (typeof name !== 'string' || !name.trim()) return 'a username is needed';
  if (!/^[A-Za-z0-9._-]{3,32}$/.test(name)) return '3 to 32 letters, digits, dots, dashes or underscores';
  return '';
}

const sameName = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

/** The name an account shows, `name` or else the username (Rob, 28.12.2026): nobody else may show it, since it is all that tells two people
    apart. `ownId`: the account it is for, when there is one already. */
export function shownNameProblem(db: DB, name: string, username: string, ownId = ''): string {
  const others = db.prepare('SELECT display_name FROM users WHERE id != ?').pluck().all(ownId) as string[];
  if (!others.some((o) => sameName(o) === sameName(name || username))) return '';
  return name ? 'that shown name is taken' : 'somebody else shows that name already: choose a name shown to the others';
}

export interface UserSummary {
  id: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  totp: boolean;
  createdAt: string;
  disabledAt: string | null;
  lastSeenAt: string | null;
  sessions: number;
}

export function listUsers(db: DB, now: Date): UserSummary[] {
  const rows = db
    .prepare(
      `
    SELECT u.*, (SELECT max(coalesce(active_at, last_seen_at)) FROM sessions s WHERE s.user_id = u.id) AS last_seen,
           (SELECT count(*) FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > ? AND s.stage = 'full') AS open_sessions
    FROM users u ORDER BY u.username`,
    )
    .all(iso(now)) as (UserRow & { last_seen: string | null; open_sessions: number })[];
  return rows.map((u) => ({
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    isAdmin: !!u.is_admin,
    totp: !!u.totp_enabled_at,
    createdAt: u.created_at,
    disabledAt: u.disabled_at,
    lastSeenAt: u.last_seen,
    sessions: u.open_sessions,
  }));
}

/* ---- sessions ---- */

export interface SessionRow {
  id: string;
  user_id: string;
  token_hash: string;
  stage: 'totp' | 'full';
  device_label: string;
  ip: string;
  created_at: string;
  last_seen_at: string;
  /** when somebody was really at the app; null before migration 44 */ active_at: string | null;
  expires_at: string;
  revoked_at: string | null;
}

export function createSession(
  db: DB,
  s: { userId: string; stage: 'totp' | 'full'; device: string; ip: string },
  now: Date,
): { id: string; token: string } {
  const id = randomUUID();
  const token = newToken();
  const ttl = s.stage === 'full' ? SESSION_DAYS * DAY : TOTP_STAGE_MINUTES * 60 * 1000;
  db.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, stage, device_label, ip, created_at, last_seen_at, active_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    id,
    s.userId,
    hashToken(token),
    s.stage,
    s.device.slice(0, 80),
    s.ip,
    iso(now),
    iso(now),
    iso(now),
    after(now, ttl),
  );
  return { id, token };
}

/** The session behind a token, with its user – if it is open and the user may sign in. */
export function sessionByToken(db: DB, token: string, now: Date): { session: SessionRow; user: UserRow } | null {
  const session = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(hashToken(token)) as
    SessionRow | undefined;
  if (!session || session.revoked_at || session.expires_at <= iso(now)) return null;
  // sessions made while the limit was 90 days still end 30 days after their last use
  if (session.stage === 'full' && now.getTime() - Date.parse(session.last_seen_at) > SESSION_DAYS * DAY) return null;
  const user = userById(db, session.user_id);
  if (!user || user.disabled_at) return null;
  return { session, user };
}

/** A session in use lives on: at most once an hour its expiry moves to 90 days from now. Whether it moved (the cookie moves with it). */
export function touchSession(db: DB, s: SessionRow, ip: string, now: Date): boolean {
  if (s.stage !== 'full' || now.getTime() - Date.parse(s.last_seen_at) < 60 * 60 * 1000) return false;
  db.prepare('UPDATE sessions SET last_seen_at = ?, expires_at = ?, ip = ? WHERE id = ?').run(
    iso(now),
    after(now, SESSION_DAYS * DAY),
    ip,
    s.id,
  );
  return true;
}

/** Somebody is at the app (the request says so): "last seen" moves, at most every five minutes. A tab that only syncs never does. */
export function markActive(db: DB, s: SessionRow, now: Date): void {
  if (s.stage !== 'full' || now.getTime() - Date.parse(s.active_at ?? s.last_seen_at) < ACTIVE_EVERY_MIN * 60 * 1000)
    return;
  db.prepare('UPDATE sessions SET active_at = ? WHERE id = ?').run(iso(now), s.id);
}

/** The code was right: the session is a full one now, with a new token. */
export function promoteSession(db: DB, id: string, now: Date): string {
  const token = newToken();
  db.prepare(
    "UPDATE sessions SET stage = 'full', token_hash = ?, last_seen_at = ?, active_at = ?, expires_at = ? WHERE id = ?",
  ).run(hashToken(token), iso(now), iso(now), after(now, SESSION_DAYS * DAY), id);
  return token;
}

export function revokeSession(db: DB, id: string, now: Date): void {
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(iso(now), id);
}

/** Ends every session of a user, except `keep`. Returns how many. */
export function revokeUserSessions(db: DB, userId: string, now: Date, keep?: string): number {
  return db
    .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id IS NOT ?')
    .run(iso(now), userId, keep ?? null).changes;
}

/** Over DEVICES_KEPT open devices, ends those idle for IDLE_DAYS, the longest idle first, until DEVICES_KEPT are left; `keep` (the device just signed in) never goes. How many ended. */
export function pruneDevices(db: DB, userId: string, keep: string, now: Date): number {
  const rows = db
    .prepare(
      "SELECT id, last_seen_at FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? AND stage = 'full' ORDER BY last_seen_at ASC, created_at ASC",
    )
    .all(userId, iso(now)) as { id: string; last_seen_at: string }[];
  let over = rows.length - DEVICES_KEPT;
  const idleBefore = now.getTime() - IDLE_DAYS * DAY;
  let n = 0;
  for (const r of rows) {
    if (over <= 0) break;
    if (r.id === keep || Date.parse(r.last_seen_at) > idleBefore) continue;
    revokeSession(db, r.id, now);
    over--;
    n++;
  }
  return n;
}

export interface SessionSummary {
  id: string;
  device: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

export function listSessions(db: DB, userId: string, current: string, now: Date): SessionSummary[] {
  const rows = db
    .prepare(
      "SELECT * FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? AND stage = 'full' ORDER BY last_seen_at DESC",
    )
    .all(userId, iso(now)) as SessionRow[];
  return rows.map((s) => ({
    id: s.id,
    device: s.device_label,
    createdAt: s.created_at,
    lastSeenAt: s.active_at ?? s.last_seen_at,
    current: s.id === current,
  }));
}

/* ---- one-time links ---- */

export interface InviteRow {
  id: string;
  token_hash: string;
  kind: 'register' | 'reset';
  created_by: string | null;
  for_user_id: string | null;
  campaign_id: string | null;
  is_admin: number;
  note: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
}

export function createInvite(
  db: DB,
  i: { kind: 'register' | 'reset'; createdBy: string | null; forUserId?: string; isAdmin?: boolean; note?: string },
  now: Date,
): { id: string; token: string } {
  const id = randomUUID();
  const token = newToken();
  const ttl = i.kind === 'register' ? INVITE_DAYS * DAY : RESET_HOURS * 60 * 60 * 1000;
  // a new reset link replaces an older one that was not used
  if (i.kind === 'reset' && i.forUserId)
    db.prepare(
      "UPDATE invites SET revoked_at = ? WHERE kind = 'reset' AND for_user_id = ? AND used_at IS NULL AND revoked_at IS NULL",
    ).run(iso(now), i.forUserId);
  db.prepare(
    'INSERT INTO invites (id, token_hash, kind, created_by, for_user_id, is_admin, note, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    id,
    hashToken(token),
    i.kind,
    i.createdBy,
    i.forUserId ?? null,
    i.isAdmin ? 1 : 0,
    (i.note ?? '').slice(0, 120),
    iso(now),
    after(now, ttl),
  );
  return { id, token };
}

/** The link behind a token, if it may still be used. */
export function inviteByToken(db: DB, token: string, now: Date): InviteRow | null {
  const row = db.prepare('SELECT * FROM invites WHERE token_hash = ?').get(hashToken(token)) as InviteRow | undefined;
  if (!row || row.used_at || row.revoked_at || row.expires_at <= iso(now)) return null;
  return row;
}

/** Uses a link up – only if it is still good at this moment (two taps at once, a revocation while the password was hashed:
    security review AUTH-2). Whether it was. */
export function useInvite(db: DB, id: string, now: Date): boolean {
  return (
    db
      .prepare(
        'UPDATE invites SET used_at = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?',
      )
      .run(iso(now), id, iso(now)).changes === 1
  );
}

/** Ends a user's open reset links: when the account is disabled or signed out everywhere (security review AUTH-12). */
export function revokeResetLinks(db: DB, userId: string, now: Date): number {
  return db
    .prepare(
      "UPDATE invites SET revoked_at = ? WHERE kind = 'reset' AND for_user_id = ? AND used_at IS NULL AND revoked_at IS NULL",
    )
    .run(iso(now), userId).changes;
}

export function revokeInvite(db: DB, id: string, now: Date): boolean {
  return (
    db
      .prepare('UPDATE invites SET revoked_at = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL')
      .run(iso(now), id).changes > 0
  );
}

export interface InviteSummary {
  id: string;
  kind: 'register' | 'reset';
  note: string;
  forUser: string | null;
  createdAt: string;
  expiresAt: string;
}

export function listOpenInvites(db: DB, now: Date): InviteSummary[] {
  const rows = db
    .prepare(
      `SELECT i.*, u.username AS for_name FROM invites i LEFT JOIN users u ON u.id = i.for_user_id
    WHERE i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ? ORDER BY i.created_at DESC`,
    )
    .all(iso(now)) as (InviteRow & { for_name: string | null })[];
  return rows.map((i) => ({
    id: i.id,
    kind: i.kind,
    note: i.note,
    forUser: i.for_name,
    createdAt: i.created_at,
    expiresAt: i.expires_at,
  }));
}

/* ---- sign-in attempts ---- */

export function recordAttempt(
  db: DB,
  a: { username: string; ip: string; device?: string; ok: boolean; reason?: string },
  now: Date,
): void {
  db.prepare('INSERT INTO login_attempts (username, ip, at, ok, reason, device) VALUES (?, ?, ?, ?, ?, ?)').run(
    a.username.slice(0, 64).toLowerCase(),
    a.ip,
    iso(now),
    a.ok ? 1 : 0,
    a.reason ?? '',
    (a.device ?? '').slice(0, 80),
  );
  // keep them half a year; cheap, and the table never grows beyond that
  db.prepare('DELETE FROM login_attempts WHERE at < ?').run(after(now, -ATTEMPT_DAYS * DAY));
}

/** Failed attempts in the last 15 minutes – for this account from this
    address, from this address for any account, for this account from
    anywhere – and the latest of each. A try refused by the brake does not
    count, so waiting out the brake always works. */
export function recentFailures(
  db: DB,
  username: string,
  ip: string,
  now: Date,
): Record<'pair' | 'ip' | 'user', { n: number; last: string | null }> {
  const since = after(now, -15 * 60 * 1000);
  const count = (where: string, ...args: string[]) =>
    db
      .prepare(
        `SELECT count(*) AS n, max(at) AS last FROM login_attempts WHERE ${where} AND ok = 0 AND reason != 'braked' AND at > ?`,
      )
      .get(...args, since) as { n: number; last: string | null };
  const name = username.toLowerCase();
  return {
    pair: count('username = ? AND ip = ?', name, ip),
    ip: count('ip = ?', ip),
    user: count('username = ?', name),
  };
}

export interface AttemptSummary {
  id: number;
  username: string;
  ip: string;
  device: string;
  at: string;
  ok: boolean;
  reason: string;
}
/** What the admin narrows the log to: a part of the name, the kind of try, and days (`YYYY-MM-DD`, both ends included). */
export interface AttemptFilter {
  user?: string;
  type?: 'signin' | 'joined' | 'failed';
  from?: string;
  to?: string;
}

export function listAttempts(db: DB, limit: number, beforeId?: number, f: AttemptFilter = {}): AttemptSummary[] {
  const where = ['id < ?'];
  const args: (string | number)[] = [beforeId ?? Number.MAX_SAFE_INTEGER];
  if (f.user) {
    where.push('instr(username, ?) > 0');
    args.push(f.user.toLowerCase());
  }
  if (f.type === 'failed') where.push('ok = 0');
  if (f.type === 'signin') where.push("ok = 1 AND reason <> 'registered'");
  if (f.type === 'joined') where.push("ok = 1 AND reason = 'registered'");
  if (f.from) {
    where.push('at >= ?');
    args.push(f.from);
  }
  if (f.to) {
    where.push('at < ?');
    args.push(new Date(Date.parse(f.to) + DAY).toISOString().slice(0, 10));
  }
  const rows = db
    .prepare(`SELECT * FROM login_attempts WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`)
    .all(...args, limit) as {
    id: number;
    username: string;
    ip: string;
    device: string;
    at: string;
    ok: number;
    reason: string;
  }[];
  return rows.map((r) => ({
    id: r.id,
    username: r.username,
    ip: r.ip,
    device: r.device,
    at: r.at,
    ok: !!r.ok,
    reason: r.reason,
  }));
}

/* ---- audit log ---- */

export interface AuditEntry {
  actorId: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  campaignId?: string;
  visibility?: 'public' | 'sealed' | 'leader' | 'admin';
  payload?: unknown;
}

export function audit(db: DB, e: AuditEntry, now: Date): number {
  const r = db
    .prepare(
      'INSERT INTO audit_log (at, actor_id, action, target_type, target_id, campaign_id, visibility, payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .run(
      iso(now),
      e.actorId,
      e.action,
      e.targetType ?? null,
      e.targetId ?? null,
      e.campaignId ?? null,
      e.visibility ?? 'admin',
      e.payload === undefined ? null : JSON.stringify(e.payload),
    );
  // the apps that are open hear that something changed (ADR 0020); what, and who may see it, they ask the endpoints
  notifyAudit(db, e);
  return Number(r.lastInsertRowid);
}

export interface AuditSummary {
  seq: number;
  at: string;
  actor: string | null;
  action: string;
  targetType: string | null;
  target: string | null;
  payload: unknown;
}

/** The admin's view of the log. Of a campaign, only its public entries –
    a sealed or leaders' note or picture is not even listed. Of a campaign
    the admin is not part of, those as what happened and who did it, never
    what it said (names, titles, wordings): the admin has no special access
    to campaign content (docs/security.md, section 4; security review
    AUTHZ-1). Of a campaign the admin is part of, what every member reads. */
export interface AuditFilter {
  q?: string;
  from?: string;
  to?: string;
  /** `old`: oldest first, the page continues `after` the last seq it ended with. */ order?: 'new' | 'old';
  afterSeq?: number;
}

export function listAudit(
  db: DB,
  adminId: string,
  limit: number,
  beforeSeq?: number,
  f: AuditFilter = {},
): AuditSummary[] {
  const where = ["a.action != 'warband.autosave'", "(a.campaign_id IS NULL OR a.visibility = 'public')"];
  const args: (string | number)[] = [adminId];
  const oldest = f.order === 'old';
  if (oldest) {
    where.push('a.seq > ?');
    args.push(f.afterSeq ?? 0);
  } else {
    where.push('a.seq < ?');
    args.push(beforeSeq ?? Number.MAX_SAFE_INTEGER);
  }
  // a word: found in who did it, whom it was done to, or what was done (the same three the line shows)
  if (f.q) {
    where.push(
      "(instr(lower(COALESCE(u.username, '')), ?) > 0 OR instr(lower(COALESCE(t.username, a.target_id, '')), ?) > 0 OR instr(lower(a.action), ?) > 0)",
    );
    args.push(f.q.toLowerCase(), f.q.toLowerCase(), f.q.toLowerCase());
  }
  if (f.from) {
    where.push('a.at >= ?');
    args.push(f.from);
  }
  if (f.to) {
    where.push('a.at < ?');
    args.push(new Date(Date.parse(f.to) + DAY).toISOString().slice(0, 10));
  }
  const rows = db
    .prepare(
      `SELECT a.*, u.username AS actor_name, t.username AS target_name,
      (a.campaign_id IS NULL OR EXISTS (SELECT 1 FROM members m WHERE m.campaign_id = a.campaign_id AND m.user_id = ? AND m.left_at IS NULL)) AS readable
    FROM audit_log a
    LEFT JOIN users u ON u.id = a.actor_id
    LEFT JOIN users t ON a.target_type = 'user' AND t.id = a.target_id
    WHERE ${where.join(' AND ')}
    ORDER BY a.seq ${oldest ? 'ASC' : 'DESC'} LIMIT ?`,
    )
    .all(...args, limit) as {
    seq: number;
    at: string;
    actor_name: string | null;
    action: string;
    target_type: string | null;
    target_id: string | null;
    target_name: string | null;
    payload: string | null;
    readable: number;
  }[];
  return rows.map((r) => ({
    seq: r.seq,
    at: r.at,
    actor: r.actor_name,
    action: r.action,
    targetType: r.target_type,
    target: r.target_name ?? r.target_id,
    payload: r.payload && r.readable ? (JSON.parse(r.payload) as unknown) : null,
  }));
}
