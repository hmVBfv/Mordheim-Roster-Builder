/* What the "Battles" tab reads out of the campaign's list of battles (server/src/battles.ts BattleSummary): who fought each and how, the day,
   the filters, and who has met whom. A summary kept from before those fields, or from an older server, simply says less. */
import type { BattleSummary, Outcome, SummaryTotals } from '../../battle/api.ts';
import { dayName, type CampaignView } from '../api.ts';

export interface Side {
  id: string;
  name: string;
  outcome: Outcome;
  casualties: { suffered: number; inflicted: number } | null;
  before: SummaryTotals | null;
  after: SummaryTotals | null;
}

/** Those who fought a battle, the winner first and the others as the server names them. */
export function sidesOf(b: BattleSummary): Side[] {
  const sides = b.warbands.map((name, i) => {
    const id = b.warbandIds?.[i] ?? name;
    return {
      id,
      name,
      outcome: b.outcomes?.[id] ?? '',
      casualties: b.casualties?.[id] ?? null,
      before: b.totals?.[id]?.before ?? null,
      after: b.totals?.[id]?.after ?? null,
    };
  });
  return sides.sort((x, y) => Number(y.outcome === 'victory') - Number(x.outcome === 'victory'));
}

/** The day a battle was played – the leader's `YYYY-MM-DD`, else the moment it was closed; '' while it is open or nobody said. */
export function dayOf(playedAt: string | null | undefined): string {
  if (!playedAt) return '';
  if (playedAt.length === 10) return dayName(playedAt);
  const d = new Date(playedAt);
  return dayName([d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'));
}

/** The number the next battle gets: the one after the campaign's round, past the history taken over from before the app. */
export function nextNumber(view: CampaignView): number {
  const first = Math.max(1, ...(view.battles ?? []).filter((b) => b.takenOver).map((b) => b.round + 1));
  return Math.max(view.campaign.round + 1, first);
}

export interface Filter {
  warband: string;
  round: string;
  district: string;
}
export const NO_FILTER: Filter = { warband: '', round: '', district: '' };

export const filterBattles = (battles: BattleSummary[], f: Filter): BattleSummary[] =>
  battles.filter(
    (b) =>
      (!f.warband || !!b.warbandIds?.includes(f.warband)) &&
      (!f.round || String(b.round) === f.round) &&
      (!f.district || b.district?.id === f.district),
  );

/** How one warband met another: one on one, how many of those it won, and battles of three warbands or more they were both in. */
export interface Meeting {
  duels: number;
  won: number;
  larger: number;
}

/** Who has met whom in the closed battles: the warbands that met anyone, by name, and each pair seen from the first of the two. */
export function meetings(battles: BattleSummary[]): {
  warbands: { id: string; name: string }[];
  between: (row: string, column: string) => Meeting;
} {
  const names = new Map<string, string>();
  const pairs = new Map<string, Meeting>();
  const at = (a: string, b: string) => pairs.get(`${a}|${b}`) ?? { duels: 0, won: 0, larger: 0 };
  for (const b of battles) {
    const sides = sidesOf(b);
    if (b.status !== 'closed' || sides.length < 2) continue;
    for (const s of sides) names.set(s.id, s.name);
    for (const a of sides)
      for (const other of sides) {
        if (a.id === other.id) continue;
        const m = at(a.id, other.id);
        pairs.set(
          `${a.id}|${other.id}`,
          sides.length === 2
            ? { ...m, duels: m.duels + 1, won: m.won + (a.outcome === 'victory' ? 1 : 0) }
            : { ...m, larger: m.larger + 1 },
        );
      }
  }
  return {
    warbands: [...names].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    between: at,
  };
}
