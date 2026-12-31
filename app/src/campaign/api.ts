/* The campaign server's campaigns (phase 4a1; server/src/routes-campaigns.ts).
   A campaign is read from the server; the last answer is kept on the device,
   so the overview still shows offline what it showed last. */
import type { DistrictHolders, MapBattle, PeerFigures } from '@mordheim/core';
import { api } from '../account/api.ts';
import type { BattleSummary, FrozenChange, Outcome } from '../battle/api.ts';
import { db } from '../db/db.ts';
import { asker, ownerId, ownKey } from '../account/owner.ts';

export type CampaignRole = 'leader' | 'player' | 'viewer';
export interface Totals {
  rating: number;
  spent: number;
  models: number;
  heroes: number;
  gold: number;
  fallen: number;
}
export interface Tag {
  id: string;
  kind: 'start' | 'after_battle' | 'sat_out';
  rev: number;
  round: number;
  battleId: string | null;
  totals: Totals;
  createdBy: string;
  createdAt: string;
  /** What changed, frozen with the mark (phase 4a4): in the warband's own read only. */
  changes?: FrozenChange[];
}
/** archived: filed away by this user for themselves – shown in the list's own section. */
export interface CampaignSummary {
  id: string;
  name: string;
  round: number;
  role: CampaignRole;
  members: number;
  warbands: number;
  createdAt: string;
  archived?: boolean;
}
export interface Member {
  userId: string;
  displayName: string;
  role: CampaignRole;
  joinedAt: string;
}
export interface Enrolment {
  id: string;
  warbandId: string;
  playerId: string;
  player: string;
  status: 'pending' | 'active';
  fromRound: number | null;
  createdAt: string;
  confirmedAt: string | null;
  name: string;
  wbType: string;
  wbName: string;
  headRev: number;
  updatedAt: string;
  tag: Tag | null;
  /** The subtype of its newest version (a city): picks the crest. Absent in a view kept from before. */
  subtype?: string | null;
  /** The house rules (keys) in which its newest version differs from the campaign's; the districts it holds on the campaign's map. */
  houseDiffers?: string[];
  districts?: { id: string; name: string; hold: string }[];
}
/** A foothold given or taken by hand (server/src/map.ts). `by`: the leader, null for what the app carried over. */
interface MapChange {
  id: string;
  district: string;
  /** The district's name, so a screen needs no rules data for it. */
  districtName: string;
  warbandId: string;
  foothold: boolean;
  reason: string;
  /** The campaign's round when it was made or decided. */
  round: number;
  at: string;
}
export interface MapCorrected extends MapChange {
  by: string | null;
  suggestedBy: string | null;
}
export interface MapSuggestion extends MapChange {
  authorId: string | null;
  author: string | null;
  status: 'open' | 'rejected';
  decidedBy: string | null;
}
/** What happened to the map beside the battles, for the timeline. */
export type MapEvent =
  | (MapCorrected & { kind: 'correction'; warband: string })
  | {
      kind: 'switch';
      id: string;
      key: 'mapReach' | 'districtBenefits';
      on: boolean;
      round: number;
      at: string;
      by: string | null;
    };
/** The campaign's map: `battles` and `corrections` are what core's map rules (mapRules.ts) work with, `holders` and `explored` what they say. */
export interface CampaignMap {
  mapReach: boolean;
  districtBenefits: boolean;
  battles: MapBattle[];
  corrections: MapCorrected[];
  holders: DistrictHolders;
  explored: Record<string, string[]>;
  suggestions: MapSuggestion[];
  history: MapEvent[];
}
export interface CampaignView {
  campaign: {
    id: string;
    name: string;
    round: number;
    /** A key of the lore, or '' (#66); absent in a view kept from before it. */ place?: string;
    /** Plays Vanilla Mordheim: only the rulebook (#167); absent in a view kept from before it. */ vanilla?: boolean;
    /** What the leaders wrote of the opening scene; empty: the Lore's text of the place stands in (#169). */ opening?: string;
    houseRules: unknown;
    createdAt: string;
    updatedAt: string;
  };
  role: CampaignRole;
  members: Member[];
  enrolments: Enrolment[];
  /** Phase 4a2; absent in a view kept from before it. */
  battles?: BattleSummary[];
  /** Who holds which district and why; absent in a view kept from before it. */
  map?: CampaignMap;
}
export interface CampaignWarband {
  warband: { id: string; name: string; wbType: string; headRev: number; campaignId: string | null };
  player: { id: string; displayName: string };
  status: 'pending' | 'active';
  head: { rev: number; data: unknown; createdAt: string };
  draft: { data: unknown; updatedAt: string } | null;
  tags: Tag[];
}

const listKey = (userId: string) => `campaigns:${userId}:list`;
/** Where this account keeps a campaign's overview on the device (account/owner.ts). */
export const campaignKey = (id: string) => ownKey('campaign:', id);
const viewKey = campaignKey;

/** The stage a campaign is in, as the Roster Builder names it (core roundLabel): the founding, then after each round's battles. */
export const roundName = (round: number) => (round > 0 ? `After battle ${round}` : 'Setup');
export const ROLE_NAMES: Record<CampaignRole, string> = { leader: 'Leader', player: 'Player', viewer: 'Viewer' };

export async function listCampaigns(userId: string): Promise<CampaignSummary[]> {
  const r = await api<{ campaigns: CampaignSummary[] }>('/campaigns', { as: userId });
  // kept only while that account is still the one here
  if (ownerId() === userId) await db.meta.put({ key: listKey(userId), value: r.campaigns });
  return r.campaigns;
}
export async function cachedCampaigns(userId: string): Promise<CampaignSummary[] | null> {
  return ((await db.meta.get(listKey(userId)))?.value as CampaignSummary[] | undefined) ?? null;
}

/** Keeps a campaign's view for the account that asked – take it before the request (account/owner.ts, asker). */
const keep =
  (a = asker()) =>
  async (v: CampaignView): Promise<CampaignView> => {
    await a.keep('campaign:', v.campaign.id, v);
    return v;
  };
export const getCampaign = (id: string) => api<CampaignView>(`/campaigns/${id}`).then(keep());
export async function cachedCampaign(id: string): Promise<CampaignView | null> {
  return ((await db.meta.get(viewKey(id)))?.value as CampaignView | undefined) ?? null;
}
/** Forgets a campaign the user is no longer part of. */
export const forgetCampaign = (id: string) => db.meta.delete(viewKey(id));

/** `mapReach`: whether the map plays with the reach rule; left out, the server decides (it does). */
export const startCampaign = (name: string, place = '', vanilla = false, mapReach?: boolean) =>
  api<CampaignView>('/campaigns', {
    body: {
      name,
      ...(place ? { place } : {}),
      ...(vanilla ? { vanilla: true } : {}),
      ...(mapReach === undefined ? {} : { mapReach }),
    },
  }).then(keep());
/** A leader writes the opening scene of the campaign; empty puts the Lore's text of its place back (#169). */
export const setOpening = (id: string, text: string) =>
  api<CampaignView>(`/campaigns/${id}/opening`, { method: 'PUT', body: { text } }).then(keep());
/** A leader turns Vanilla Mordheim off, for good (#167); nobody can turn it on for a running campaign. */
export const endVanilla = (id: string) =>
  api<CampaignView>(`/campaigns/${id}/vanilla`, { method: 'PUT', body: { vanilla: false } }).then(keep());
export const renameCampaign = (id: string, name: string) =>
  api<CampaignView>(`/campaigns/${id}`, { method: 'PATCH', body: { name } }).then(keep());
export const setMember = (id: string, userId: string, role: CampaignRole) =>
  api<CampaignView>(`/campaigns/${id}/members/${userId}`, { method: 'PUT', body: { role } }).then(keep());
export const removeMember = (id: string, userId: string) =>
  api<CampaignView | { left: true }>(`/campaigns/${id}/members/${userId}`, { method: 'DELETE' });
export const confirmEnrolment = (id: string, eid: string) =>
  api<CampaignView>(`/campaigns/${id}/enrolments/${eid}/confirm`, { body: {} }).then(keep());
export const declineEnrolment = (id: string, eid: string) =>
  api<CampaignView>(`/campaigns/${id}/enrolments/${eid}/decline`, { body: {} }).then(keep());
export const withdrawEnrolment = (id: string, eid: string) =>
  api<CampaignView>(`/campaigns/${id}/enrolments/${eid}`, { method: 'DELETE' }).then(keep());
/** A leader deletes the campaign, with its name typed to be sure (Rob, 19.10.2026): gone for everyone, the warbands free again. */
export async function deleteCampaign(id: string, name: string): Promise<void> {
  await api<{ deleted: true }>(`/campaigns/${id}`, { method: 'DELETE', body: { name } });
  await forgetCampaign(id);
}
/** Files the campaign away in one's own list, or takes it back. */
export const archiveCampaign = (id: string, archived: boolean) =>
  api<{ archived: boolean }>(`/campaigns/${id}/archive`, { method: 'PUT', body: { archived } });
/** The campaign's house rules (a leader): for every warband in it. */
export const setHouseRules = (id: string, rules: Record<string, unknown>) =>
  api<CampaignView>(`/campaigns/${id}/house-rules`, { method: 'PUT', body: { rules } }).then(keep());
/** A foothold to give or take: `id` comes from the device, so sent twice it is one. */
export interface MapChangeDraft {
  id: string;
  district: string;
  warbandId: string;
  foothold: boolean;
  reason: string;
}
const putMapChange = (kind: 'corrections' | 'suggestions') => (id: string, c: MapChangeDraft) => {
  const { id: cid, ...body } = c;
  return api<CampaignView>(`/campaigns/${id}/map/${kind}/${cid}`, { method: 'PUT', body }).then(keep());
};
/** A leader corrects the map by hand, at once. */
export const correctMap = putMapChange('corrections');
/** A player suggests a correction to the leaders. */
export const suggestCorrection = putMapChange('suggestions');
/** A leader takes a suggestion over, or declines it. */
export const decideSuggestion = (id: string, cid: string, accept: boolean) =>
  api<CampaignView>(`/campaigns/${id}/map/suggestions/${cid}/${accept ? 'accept' : 'reject'}`, { body: {} }).then(
    keep(),
  );
/** Moves the campaign on (a leader), once the battles of the next round are closed; who fought none sat it out. */
export const advanceRound = (id: string) =>
  api<CampaignView>(`/campaigns/${id}/rounds/advance`, { body: {} }).then(keep());
/** The rating of each warband of a campaign over its marks (server/src/campaigns.ts campaignRatings). */
export interface WarbandRatings {
  warbandId: string;
  name: string;
  active: boolean;
  points: { round: number; kind: string; rating: number; at: string }[];
}
/** The numbers of every mark of each warband, for the statistics (server/src/campaigns.ts campaignStatistics): the totals frozen with it and core's stageMetrics (P14). */
export type StatMetrics = Record<string, number>;
export interface WarbandStatistics {
  warbandId: string;
  name: string;
  active: boolean;
  points: { round: number; kind: string; at: string; metrics: StatMetrics }[];
}
export const readStatistics = (id: string) => api<{ statistics: WarbandStatistics[] }>(`/campaigns/${id}/statistics`);
/** Experience per roster entry and the dead by unit at each mark (server/src/campaigns.ts campaignWarriorStats). */
export interface WarriorMark {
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
  points: WarriorMark[];
}
export const readWarriorStats = (id: string) =>
  api<{ warbands: WarbandWarriors[] }>(`/campaigns/${id}/statistics/warriors`);
/** The battles by warband (server/src/campaigns.ts campaignBattleStats): how each ended for it, casualties dealt and taken, and who dealt the most. */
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
  /** Its warriors who died, as the marks after the battles hold them; absent from an older server. */
  fallen?: number;
}
export interface Killer {
  warbandId: string;
  warband: string;
  name: string;
  count: number;
}
export const readBattleStats = (id: string) =>
  api<{ warbands: BattleStats[]; killers: Killer[] }>(`/campaigns/${id}/statistics/battles`);
export const readRatings = (id: string) => api<{ ratings: WarbandRatings[] }>(`/campaigns/${id}/ratings`);
export const readWarband = (id: string, wid: string) => api<CampaignWarband>(`/campaigns/${id}/warbands/${wid}`);
/** The save of an earlier version, for every member of the campaign: one marked in it, or taken into one of its battles. */
export const readVersion = (id: string, wid: string, rev: number): Promise<unknown> =>
  api<{ version: { data: unknown } }>(`/campaigns/${id}/warbands/${wid}?rev=${rev}`).then((r) => r.version.data);

/** A battle of the campaign's history (phase 4a5): played before the app, recorded afterwards by a leader. `outcomes`: who fought, and how it ended for them ('' not known). */
export interface PastBattle {
  round: number;
  title: string;
  district: string;
  playedOn: string | null;
  outcomes: Record<string, Outcome>;
}
/** Records a battle of the history, or corrects it (the same id) – while the campaign has no battle of its own. */
export const putPastBattle = (id: string, bid: string, b: PastBattle) =>
  api<CampaignView>(`/campaigns/${id}/history/${bid}`, { method: 'PUT', body: b }).then(keep());
/** `withContent`: the notes and pictures about it go too, for good. */
export const removePastBattle = (id: string, bid: string, withContent = false) =>
  api<CampaignView>(`/campaigns/${id}/history/${bid}${withContent ? '?content=1' : ''}`, { method: 'DELETE' }).then(
    keep(),
  );

/** "12 June 2026" from "2026-06-12" (the day a battle of the history was played). */
export function dayName(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, day ?? 1)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** The campaign's history: its battles before the app, the round it ends with, the warbands that fought in it; open while no battle of the app is there. */
export function historyOf(view: Pick<CampaignView, 'battles'>): {
  battles: BattleSummary[];
  round: number;
  warbandIds: string[];
  open: boolean;
} {
  const battles = (view.battles ?? []).filter((b) => b.takenOver);
  return {
    battles,
    round: battles.reduce((m, b) => Math.max(m, b.round), 0),
    warbandIds: [...new Set(battles.flatMap((b) => b.warbandIds ?? []))],
    open: !(view.battles ?? []).some((b) => !b.takenOver),
  };
}

/** What the warbands of a campaign have by now (server/src/campaigns.ts catchUpPeers): the yardstick of a warband that joins late. */
export async function getCatchUp(id: string): Promise<{ peers: PeerFigures[]; round: number }> {
  return api<{ peers: PeerFigures[]; round: number }>(`/campaigns/${id}/catchup`);
}
