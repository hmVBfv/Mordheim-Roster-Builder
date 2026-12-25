/* Talking to the campaign server (server/src/routes-accounts.ts; phase 3g).
   Only the campaign flavour does: the Quick Build has no server. Every
   request goes to the app's own origin with its cookie; a write is JSON, as
   the server demands (docs/security.md, CSRF). The server's answer is
   always JSON – anything else means it is not there (offline, a proxy page,
   the dev server without the API). */

import Dexie from 'dexie';
import { NotSavedHere, storeErrorText } from '../db/unsaved.ts';
import { callPattern, note } from '../bugs/trail.ts';
import { UNREADABLE } from '../ui/files.ts';
import { isActive } from './activity.ts';

/** The signed-in user, as GET /auth/me tells it. */
export interface Me {
  id: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  /** The authenticator is set up. */
  totp: boolean;
  /** An admin without the authenticator: only the own account until it is set up. */
  mustSetUpTotp: boolean;
}

export class ApiError extends Error {
  override name = 'ApiError';
  constructor(
    /** 0: the server could not be reached. */
    readonly status: number,
    /** The server's error code (`invalid_login`, `too_many_attempts` …), or `offline` / `unavailable`. */
    readonly code: string,
    /** Why a value was refused, in the server's words. */
    readonly problem?: string,
    /** Seconds to wait (the brake). */
    readonly retryAfter?: number,
    /** The whole answer, for refusals that carry more (a conflict's other state). */
    readonly body?: Record<string, unknown>,
  ) {
    super(problem ?? code);
  }

  /** The server did not answer at all. */
  get unreachable(): boolean {
    return this.status === 0 || this.code === 'unavailable';
  }
}

const BASE = `${import.meta.env.BASE_URL}api/v1`;

/* Whose a request is: the account this tab acts for goes along as
   X-Roster-User, and the server refuses a request made for another account
   than its cookie's (409 other_user) – a second tab where somebody else
   signed in meanwhile, or an answer still on its way when the account
   changed (independent review of CLIENT-1). session.ts says who. */
let accountOf: () => string | null = () => null;
let onOtherAccount: () => void = () => undefined;
export function bindAccount(who: () => string | null, other: () => void): void {
  accountOf = who;
  onOtherAccount = other;
}
const whose = (as: string | null | undefined): Record<string, string> => {
  const id = as === undefined ? accountOf() : as;
  return id ? { 'X-Roster-User': id } : {};
};
/** Somebody is at the app, not just a tab syncing: the server moves "Last seen" only then (activity.ts). */
const there = (): Record<string, string> => (isActive() ? { 'X-Roster-Active': '1' } : {});

/** The address of an endpoint, for what the browser fetches itself (a picture in an <img>). */
/** A path of the API as it may go to the server (security review CLIENT-8): ids and words from an address or a field go into it, so every segment must be
    a plain word or id – never "..", an empty segment, a slash, a backslash, a percent sign or anything else that could lead somewhere the caller did not
    mean. The query (after "?") is the caller's own fixed words. Throws before anything is sent. */
export function safePath(path: string): string {
  const [route, ...query] = path.split('?');
  const bad =
    !route!.startsWith('/') ||
    route!
      .slice(1)
      .split('/')
      .some((seg) => !/^[\w~:@-][\w.~:@-]*$/.test(seg) || seg === '..') ||
    query.join('?').includes('#');
  if (bad) throw new ApiError(0, 'bad_path');
  return path;
}

export const apiUrl = (path: string) => `${BASE}${safePath(path)}`;

/** The server's answer as JSON, or the error it means. */
async function answer<T>(res: Response): Promise<T> {
  const parsed: unknown = (res.headers.get('content-type') ?? '').includes('application/json')
    ? await res.json().catch(() => null)
    : null;
  if (!parsed || typeof parsed !== 'object') throw new ApiError(res.status, 'unavailable');
  const json = parsed as Record<string, unknown>;
  if (!res.ok) {
    if (res.status === 409 && json.error === 'other_user') onOtherAccount();
    const retry = Number(json.retryAfter);
    throw new ApiError(
      res.status,
      String(json.error ?? 'error'),
      typeof json.problem === 'string' ? json.problem : undefined,
      Number.isFinite(retry) ? retry : undefined,
      json,
    );
  }
  return json as T;
}

/** Sends bytes as they are (a picture, phase 4a3): the one write that is not JSON. `as`: the account it is sent for (the outbox: its author). */
export async function apiBytes<T>(path: string, bytes: ArrayBuffer, type: string, as?: string | null): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      method: 'PUT',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'Content-Type': type, ...whose(as), ...there() },
      body: bytes,
    });
  } catch {
    note('api', `PUT ${callPattern(path)} → offline`);
    throw new ApiError(0, 'offline');
  }
  return answer<T>(res).catch(failed('PUT', path));
}

/** `as`: the account the request is made for – by default the one this tab acts for, null for nobody (asking who is signed in). */
export async function api<T>(
  path: string,
  init: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; as?: string | null } = {},
): Promise<T> {
  const method = init.method ?? (init.body === undefined ? 'GET' : 'POST');
  const write = method !== 'GET';
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        ...(write
          ? { Accept: 'application/json', 'Content-Type': 'application/json' }
          : { Accept: 'application/json' }),
        ...whose(init.as),
        ...there(),
      },
      // a write always carries a JSON body: the server reads nothing else
      ...(write ? { body: JSON.stringify(init.body ?? {}) } : {}),
    });
  } catch {
    note('api', `${method} ${callPattern(path)} → offline`);
    throw new ApiError(0, 'offline');
  }
  return answer<T>(res).catch(failed(method, path));
}

/** A failed call goes into the trail of a problem report as a pattern with its status – never the address, never the body. */
const failed =
  (method: string, path: string) =>
  (e: unknown): never => {
    if (e instanceof ApiError) note('api', `${method} ${callPattern(path)} → ${e.status || 'none'} ${e.code}`);
    throw e;
  };

/** What to tell the player when something failed: a request, a file, or the device's own store. */
export function errorText(e: unknown): string {
  if (e instanceof NotSavedHere) return e.message;
  if (e instanceof DOMException && /^Not(Readable|Found)Error$/.test(e.name)) return UNREADABLE;
  if (e instanceof Dexie.DexieError || e instanceof DOMException) return storeErrorText(e);
  // a part of the app that is loaded when it is first needed
  if (e instanceof TypeError && /module|fetch/i.test(e.message))
    return 'Check the connection, then open the app again.';
  if (!(e instanceof ApiError)) return 'Something went wrong.';
  if (e.unreachable)
    return navigator.onLine
      ? 'The campaign server does not answer. Try again in a moment.'
      : 'You are offline – this needs the connection.';
  switch (e.code) {
    case 'invalid_login':
      return 'Username or password is not right.';
    case 'invalid_code':
      return 'That code is not right. Codes change every 30 seconds – check the time on your phone.';
    case 'too_many_attempts':
      return `Too many attempts. Try again in ${waitText(e.retryAfter ?? 30)}.`;
    case 'unknown_share_code':
      return 'No warband goes with that code. It may have been taken back or have run out (codes last 7 days).';
    case 'gone':
      return 'That is no longer open: it was taken back, answered or has run out.';
    case 'not_found':
      return 'That is not there (any more), or not for you.';
    case 'invalid_link':
      return 'This link is no longer valid: it was used, revoked or has expired. Ask for a new one.';
    case 'sign_in':
      return 'Please sign in again.';
    case 'forbidden':
      return 'Your account may not do that.';
    case 'cross_origin':
      return 'The request did not come from the app. Reload the page and try again.';
    case 'totp_unavailable':
      return 'The server cannot set up authenticators yet (TOTP_KEY is missing).';
    case 'invalid':
      return e.problem ? sentence(e.problem) : 'That was not accepted.';
    case 'quota':
      return 'The campaign has no room for more pictures.';
    case 'account_full':
      return 'Your warbands hold 16 MB already – archive some you no longer play first.';
    case 'other_user':
      return 'Somebody else signed in on this device meanwhile – the app now goes on as them.';
    case 'too_many':
      return 'You have sent a lot of reports today. Tell Rob in person, or try again tomorrow.';
    case 'busy':
      return 'The campaign server is busy with sign-ins right now. Try again in a few seconds.';
    case 'history_closed':
      return 'The campaign has played a battle in the app: its history is closed.';
    case 'in_use':
      return 'Notes or pictures belong to this battle: it stays.';
    default:
      return 'Something went wrong.';
  }
}

export function waitText(seconds: number): string {
  if (seconds < 90) return `${seconds} seconds`;
  return `${Math.ceil(seconds / 60)} minutes`;
}

/** The server's lower-case reasons as a sentence. */
const sentence = (s: string) => `${s[0]!.toUpperCase()}${s.slice(1)}${/[.!?]$/.test(s) ? '' : '.'}`;
