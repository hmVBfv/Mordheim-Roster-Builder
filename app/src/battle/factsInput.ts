/* What core's `battleFacts` reads, put together from what every member of the campaign gets (concept.md 4.10): the battle's protocol and
   numbers, the campaign's battles and map, and the files of the warbands that fought. The AI pack and the battle's page both make their
   lines here, so they say the same. */
import { districtAround, warbandRecords } from '@mordheim/core';
import type { FactsInput, GameData, WarbandState } from '@mordheim/core';
import type { CampaignView } from '../campaign/api.ts';
import { readTotals, routEntry, type BattleView, type CasualtyPayload } from './api.ts';

/** A warband's files: as it is now, and as marked after the battle. */
export interface FactsFiles {
  now: WarbandState | null;
  marked: WarbandState | null;
}

export function factsInput(
  data: GameData,
  campaign: CampaignView,
  view: BattleView,
  files: Record<string, FactsFiles>,
): FactsInput {
  const b = view.battle;
  const closedAt = b.closedAt ?? '';
  // fought before this one: an earlier round, or closed earlier in the same
  const earlier = (campaign.battles ?? []).filter(
    (x) =>
      x.id !== b.id &&
      x.status === 'closed' &&
      (x.round < b.round || (x.round === b.round && (!closedAt || (x.closedAt ?? '') < closedAt))),
  );
  const ids = new Set(earlier.map((x) => x.id));
  const entries = [...view.entries].sort((x, y) => x.turn - y.turn || x.createdAt.localeCompare(y.createdAt));
  const nameOf = (warbandId: string) =>
    view.participants.find((p) => p.warbandId === warbandId)?.name ||
    campaign.enrolments.find((e) => e.warbandId === warbandId)?.name ||
    'another warband';
  const map = campaign.map;
  const around = map ? districtAround(map.battles, map.corrections, b.id) : null;
  return {
    turns: entries.at(-1)?.turn ?? 0,
    casualties: entries.flatMap((e) => {
      if (e.kind !== 'casualty') return [];
      const c = e.payload as CasualtyPayload;
      return [{ turn: e.turn, victim: c.victim, attacker: c.attacker }];
    }),
    warbands: view.participants.map((p) => {
      const f = files[p.warbandId];
      return {
        warbandId: p.warbandId,
        name: p.name,
        outcome: p.outcome,
        routTurn: routEntry(entries, p.warbandId)?.turn ?? null,
        rating: readTotals(p.beforeTotals)?.rating ?? null,
        records: f?.now
          ? warbandRecords(data, {
              warbandId: p.warbandId,
              now: f.now,
              marked: f.marked,
              round: b.round,
              battleId: b.id,
              earlier: ids,
            })
          : null,
      };
    }),
    meetings: earlier.map((x) => ({
      outcomes: Object.fromEntries((x.warbandIds ?? []).map((w) => [w, x.outcomes?.[w] ?? ''])),
    })),
    district: around
      ? {
          name: data.DISTRICTS.find((d) => d.id === around.district)?.name ?? around.district,
          before: around.before.map(nameOf),
          after: around.after.map(nameOf),
        }
      : null,
  };
}
