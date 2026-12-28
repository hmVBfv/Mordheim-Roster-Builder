/* Intended difference (docs/behaviour-changes.md, "Erfahrung für den letzten Überlebenden einer Gruppe"): legacy counts a death that is
   already off the roster a second time, so a Henchman group down to its last man after it gets no experience. For the award, exactly
   the records of those deaths are hidden from legacy; everything else it does stays as it is. */
import type { Casualty } from '../../src/index.ts';
import type { Legacy } from '../legacy/loadLegacy.ts';

export function awardSurvivingGroups(L: Legacy, opts: Record<string, unknown>): void {
  const camp = L.state.S.campaign as { casualties?: Casualty[] } | undefined;
  const all = camp?.casualties;
  if (!camp || !all) {
    L.app.awardBattleXp(null, opts);
    return;
  }
  camp.casualties = all.filter((r) => r.result !== 'dead' || (!r.applied && r.fallenId == null));
  try {
    L.app.awardBattleXp(null, opts);
  } finally {
    camp.casualties = all;
  }
}
