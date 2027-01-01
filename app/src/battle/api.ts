/* A campaign's battles on the server (phase 4a2; server/src/routes-battles.ts).
   The last state of a battle is kept on the device, so the game night
   shows it offline; with its seq the device asks only for what is newer. */
import type { CaptiveWay, StashItem } from '@mordheim/core';
import { api, ApiError } from '../account/api.ts';
import { asker, ownKey } from '../account/owner.ts';
import { campaignKey, type CampaignView } from '../campaign/api.ts';
import { db } from '../db/db.ts';

export type Outcome = '' | 'victory' | 'defeat' | 'draw' | 'routed';
export const OUTCOME_NAMES: Record<Exclude<Outcome, ''>, string> = {
  victory: 'Victory',
  defeat: 'Defeat',
  draw: 'Draw',
  routed: 'Routed',
};

/** One side of a casualty (as server/src/battles.ts checks it). */
export interface Side {
  warbandId?: string;
  uid?: number | null;
  idx?: number;
  fallenIdx?: number;
  name: string;
  grade?: 'hero' | 'hench';
  wb?: string;
  env?: true;
}
/** How somebody went out of action (server/src/battles.ts CASUALTY_HOW), in the order it is offered and told. */
export const HOW_NAMES = {
  melee: 'In close combat',
  shot: 'Shot',
  spell: 'By a spell',
  fall: 'Fell',
  charge: 'On the charge',
  crit: 'Critical hit',
} as const;
export type How = keyof typeof HOW_NAMES;
export const HOWS = Object.keys(HOW_NAMES) as How[];
export const MAX_HOW = 3;
export interface CasualtyPayload {
  victim: Side;
  attacker: Side | null;
  note: string;
  /** Absent where nobody said. */
  how?: How[];
}
export interface EventPayload {
  text: string;
  /** The warband whose rout it tells of; absent in every other event, and in entries from before. */
  routOf?: string;
}
export type EntryBody =
  { turn: number; kind: 'casualty'; payload: CasualtyPayload } | { turn: number; kind: 'event'; payload: EventPayload };
export type Entry = EntryBody & { id: string; author: string; createdAt: string; updatedAt: string };
export interface Proposal {
  id: string;
  targetType: 'battle' | 'protocol_entry';
  targetId: string;
  authorId: string;
  author: string;
  payload: { text: string };
  status: 'open' | 'accepted' | 'rejected';
  decidedBy: string | null;
  createdAt: string;
}
/** `revBefore`: the version that goes in; confirmed once `confirmedAt` is set (before that only the head when the battle was set up). `beforeTotals` are frozen with the confirmation, `headRev` is the newest version now. Absent in a view kept from before the confirmation. */
export interface Participant {
  warbandId: string;
  name: string;
  wbType: string;
  subtype?: string | null;
  wbName: string;
  playerId: string;
  player: string;
  outcome: Outcome;
  revBefore: number | null;
  confirmedAt?: string | null;
  confirmedBy?: string | null;
  beforeTotals?: unknown;
  headRev?: number;
}
/** A warband marked "after battle N" (phase 4a4): its version, and how many changes were frozen with it. */
export interface Mark {
  tagId: string;
  rev: number;
  totals: unknown;
  /** The balance of the round, frozen with the mark (N13); null for an older mark. */ summary?: unknown;
  changes: number;
  unexplained: number;
  createdAt: string;
}
/** What a captive's captors ask or did, and how it was answered (server/src/captives.ts). `swap`: the man given for him. `gear`: what they
    keep of him once he was sold or killed. */
export interface CaptiveDeal {
  id: string;
  kind: CaptiveWay;
  gold: number;
  swap: { battleId: string; warbandId: string; uid: number; name: string } | null;
  gear: StashItem[];
  status: 'open' | 'accepted' | 'rejected';
  createdAt: string;
}
/** The entry that tells in which turn a warband routed, if one does (a leader may have corrected its turn since). */
export const routEntry = <T extends EntryBody>(entries: readonly T[], warbandId: string): T | undefined =>
  entries.find((e) => e.kind === 'event' && (e.payload as EventPayload).routOf === warbandId);
/** Somebody taken captive in a battle: whose man, held by whom. `held`: his warband, as the server last had it, still counts him a captive. */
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
export interface BattleView {
  battle: {
    id: string;
    campaignId: string;
    round: number;
    title: string;
    /** The id of one of the campaign's scenarios, or '' (older battles may hold a free text). */
    scenario: string;
    /** What was played, by its name alone, and who attacked ('' where nobody said); absent in a view kept from before. */
    scenarioName?: string;
    attackerId?: string;
    district: string;
    status: 'open' | 'closed';
    turn: number;
    createdAt: string;
    updatedAt: string;
    closedAt: string | null;
    /** Phase 4a5 (absent in a view kept from before): a battle of the history, played before the app, and the day it was played. */
    takenOver?: boolean;
    playedAt?: string | null;
  };
  seq: number;
  participants: Participant[];
  entries: Entry[];
  proposals: Proposal[];
  /** Phase 4a4; absent in a view kept from before it. */
  marks?: Record<string, Mark>;
  /** Absent in a view kept from before captives were dealt with here. */
  captives?: CaptiveView[];
}
export interface Totals {
  rating: number;
  spent: number;
  models: number;
  heroes: number;
  gold: number;
  fallen: number;
}

/** What the server froze, when it is what it should be. */
export function readTotals(x: unknown): Totals | null {
  if (!x || typeof x !== 'object') return null;
  const t = x as Record<string, unknown>;
  const keys = ['rating', 'spent', 'models', 'heroes', 'gold', 'fallen'] as const;
  if (!keys.every((k) => typeof t[k] === 'number')) return null;
  return Object.fromEntries(keys.map((k) => [k, t[k]])) as unknown as Totals;
}
/** A change frozen with a mark, as core found and explained it (server/src/aftermath.ts). */
export interface FrozenChange {
  kind: string;
  uid: number | string | null;
  name: string;
  changeKey: string;
  payload: Record<string, unknown>;
  eventRef: string | null;
  unexplained: boolean;
}
/** The numbers of a warband a summary names, frozen before the battle (confirmation) or after it (mark). */
export interface SummaryTotals {
  rating: number;
  gold: number;
  models: number;
}
/** `warbandIds`, `marked`: phase 4a4 (who fought, whose warband is marked after it); `takenOver`, `playedAt`: phase 4a5 (a battle of the
    history, played before the app; the day it was played: the leader's `YYYY-MM-DD`, else the moment it was closed, null while open).
    `district`, `scenario` (the released one), `scenarioName` and `attackerId` say where and what was played and who attacked; `outcomes`, `casualties` (own models taken out, others' taken out,
    from the protocol) and `totals` are by warband id, the last two empty while the battle is open and for one of the history.
    Absent in a summary kept from before. */
export interface BattleSummary {
  id: string;
  round: number;
  title: string;
  status: 'open' | 'closed';
  turn: number;
  warbands: string[];
  warbandIds?: string[];
  marked?: string[];
  confirmed?: string[];
  createdAt: string;
  closedAt: string | null;
  takenOver?: boolean;
  playedAt?: string | null;
  district?: { id: string; name: string } | null;
  scenario?: { id: string; title: string } | null;
  scenarioName?: string;
  attackerId?: string;
  outcomes?: Record<string, Outcome>;
  casualties?: Record<string, { suffered: number; inflicted: number }>;
  totals?: Record<string, { before: SummaryTotals | null; after: SummaryTotals | null }>;
  captives?: CaptiveView[];
}

const key = (bid: string) => ownKey('battle:', bid);
export const battleTitle = (b: { round: number; title: string }) =>
  `Battle ${b.round}${b.title ? ` · ${b.title}` : ''}`;

export async function cachedBattle(bid: string): Promise<BattleView | null> {
  return ((await db.meta.get(key(bid)))?.value as BattleView | undefined) ?? null;
}
/** Keeps a battle's view for the account that asked – take it before the request (account/owner.ts, asker). */
const keep =
  (a = asker()) =>
  async (v: BattleView): Promise<BattleView> => {
    await a.keep('battle:', v.battle.id, v);
    return v;
  };

/** The battle; with `since`, null when nothing is newer than that. */
export async function getBattle(cid: string, bid: string, since?: number): Promise<BattleView | null> {
  const who = keep();
  const r = await api<BattleView | { unchanged: true; seq: number }>(
    `/campaigns/${cid}/battles/${bid}${since !== undefined ? `?since=${since}` : ''}`,
  );
  return 'unchanged' in r ? null : who(r);
}
/** What was played and who attacked: one of the campaign's scenarios by its id, or any by its name – the other of the two is ''. */
export interface PlayedAs {
  scenario: string;
  scenarioName: string;
  attackerId: string;
}
export const createBattle = (
  cid: string,
  b: { id: string; round?: number; title: string; district: string; warbandIds: string[] } & Partial<PlayedAs>,
) => api<BattleView>(`/campaigns/${cid}/battles`, { body: b }).then(keep());
export const patchBattle = (
  cid: string,
  bid: string,
  p: {
    title?: string;
    district?: string;
    turn?: number;
    playedAt?: string | null;
    outcomes?: Record<string, Outcome>;
  } & Partial<PlayedAs>,
) => api<BattleView>(`/campaigns/${cid}/battles/${bid}`, { method: 'PATCH', body: p }).then(keep());
/** Closes the battle (a leader): the protocol is fixed, its sealed notes open. */
export const closeBattle = (cid: string, bid: string) =>
  api<BattleView>(`/campaigns/${cid}/battles/${bid}/close`, { body: {} }).then(keep());
/** Takes an open battle out (a leader; one made by mistake): its protocol goes with it. `withContent`: its notes, pictures and the rest go too, for good (reports #34, #35). What was kept of it on this device goes too; a battle already gone is as good. */
export async function deleteBattle(cid: string, bid: string, withContent = false): Promise<void> {
  try {
    await api<{ removed: true }>(`/campaigns/${cid}/battles/${bid}${withContent ? '?content=1' : ''}`, {
      method: 'DELETE',
    });
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 404)) throw e;
  }
  await db.meta.delete(key(bid));
  await db.outbox.where('battleId').equals(bid).delete();
  // the campaign as last seen no longer lists it
  const seen = (await db.meta.get(campaignKey(cid)))?.value as CampaignView | undefined;
  if (seen?.battles)
    await db.meta.put({ key: campaignKey(cid), value: { ...seen, battles: seen.battles.filter((b) => b.id !== bid) } });
}
/** Confirms the version of a warband that goes into the battle (its player, or a leader for them) – before it is fought. */
export const confirmBattle = (cid: string, bid: string, warbandId: string, rev: number) =>
  api<BattleView>(`/campaigns/${cid}/battles/${bid}/confirm`, { body: { warbandId, rev } }).then(keep());
/** Marks a version of one's warband "after" this battle; marked again, the newer mark corrects the earlier. */
export const markBattle = (cid: string, bid: string, warbandId: string, rev: number) =>
  api<{ tag: { id: string; rev: number; round: number }; changes: FrozenChange[] }>(
    `/campaigns/${cid}/battles/${bid}/marks`,
    { body: { warbandId, rev } },
  );
export const decideProposal = (cid: string, bid: string, pid: string, accept: boolean) =>
  api<BattleView>(`/campaigns/${cid}/battles/${bid}/proposals/${pid}/${accept ? 'accept' : 'reject'}`, {
    body: {},
  }).then(keep());

/** What one's warband (`by`), which holds him, asks for a captive or does with him. `id` is made here: sent twice, it is one. */
export const dealCaptive = (
  cid: string,
  c: Pick<CaptiveView, 'battleId' | 'warbandId' | 'uid'>,
  deal: {
    id: string;
    by: string;
    kind: CaptiveWay;
    gold?: number;
    d6?: number;
    swap?: { battleId: string; uid: number };
  },
) => {
  const { id, ...rest } = deal;
  return api<BattleView>(`/campaigns/${cid}/battles/${c.battleId}/captives/${id}`, {
    method: 'PUT',
    body: { ...rest, warbandId: c.warbandId, uid: c.uid },
  }).then(keep());
};
/** The answer to what is asked for one's own man. */
export const answerCaptive = (cid: string, bid: string, did: string, accept: boolean) =>
  api<BattleView>(`/campaigns/${cid}/battles/${bid}/captives/${did}/${accept ? 'accept' : 'reject'}`, {
    body: {},
  }).then(keep());

/** How it happened, in words: "in close combat, critical hit"; '' where nobody said. */
export const howText = (c: CasualtyPayload): string =>
  HOWS.filter((h) => c.how?.includes(h))
    .map((h) => HOW_NAMES[h].toLowerCase())
    .join(', ');

/** A casualty in words: "Magda (The Silver Caravan) is out of action – by Skritch (Clan Skrittle)." */
export function casualtyText(c: CasualtyPayload, names: Record<string, string>): { victim: string; by: string | null } {
  const who = (s: Side) => {
    const wb = s.warbandId ? names[s.warbandId] : undefined;
    if (!wb) return s.name;
    // nobody picked of that warband
    return s.uid == null && s.name === wb ? `someone of ${wb}` : `${s.name} (${wb})`;
  };
  return { victim: who(c.victim), by: c.attacker ? (c.attacker.env ? 'the surroundings' : who(c.attacker)) : null };
}
