/* Who can go out of action, and who put them there (phase 4a2): the
   warriors of the warbands that fought, henchmen man by man and the Fallen
   too, as the Roster Builder's battle form lists them (core sideModels), and
   their Hired Swords and Dramatis Personae, named (core hiredFightersOf), and
   the animals that fight though they are equipment (core attackAnimalsOf). */
import * as core from '@mordheim/core';
import type { GameData, RoutRule, WarbandState } from '@mordheim/core';
import type { Side } from './api.ts';

export interface Pick {
  key: string;
  label: string;
  side: Side;
  /** why he cannot be in the battle: held captive, games to miss, kept away, or without the master he needs */
  away?: string;
  /** on the Fallen list: nobody for a new casualty, still somebody to remember in a note */
  dead?: true;
  /** how he counts for the Rout test, where not as one (core routRuleOf) */
  rout?: RoutRule;
}

/** In a word or two, why a warrior on the roster cannot be in the next battle (core participation); undefined if he can. */
function awayText(ctx: core.Ctx, m: core.Model): string | undefined {
  if (core.participation(ctx, m).takesPart) return undefined;
  if (m.captive) return 'captive';
  if (Number(m.miss) > 0) return 'misses the battle';
  return m.sitsOut ? 'sits out' : 'stays behind';
}

export function warriorsOf(data: GameData, state: WarbandState, warbandId: string): Pick[] {
  const ctx = core.ctxOf(data, state);
  const away = new Map(state.models.map((m) => [m.uid, awayText(ctx, m)]));
  const ruleOf = new Map(state.models.map((m) => [m.uid, core.routRuleOf(ctx, m)]));
  // no model uid: the name is what the protocol knows him by
  const named = (name: string): Pick => ({
    key: `h:${name}`,
    label: name,
    side: { warbandId, name, grade: 'hench', wb: String(state.wb) },
  });
  const hires = core.hiredFightersOf(ctx).map((h) => ({ ...named(h.name), ...(h.rout && { rout: h.rout }) }));
  // an animal goes with its owner, and stays behind with him
  const animals = core
    .attackAnimalsOf(ctx)
    .map((a) => ({ ...named(a.name), ...(away.get(a.owner) && { away: away.get(a.owner) }) }));
  const warriors: Pick[] = core.sideModels(ctx, null, 'me').map((m) => ({
    ...(m.dead ? { dead: true as const } : away.get(m.uid) ? { away: away.get(m.uid) } : {}),
    ...(ruleOf.get(m.uid) && !m.dead ? { rout: ruleOf.get(m.uid) } : {}),
    key: m.dead ? `f${m.fallenIdx}` : `${m.uid}:${m.idx}`,
    label: m.dead ? `${m.label} (fallen)` : m.label,
    side: {
      warbandId,
      uid: m.uid,
      name: m.label,
      grade: m.hero ? 'hero' : 'hench',
      wb: String(state.wb),
      ...(m.dead ? { fallenIdx: m.fallenIdx } : { idx: m.idx }),
    },
  }));
  return [...warriors, ...animals, ...hires];
}

/** The key of a side within its warband's list, to show a recorded casualty in the form again. */
export const keyOf = (s: Side) =>
  s.fallenIdx != null
    ? `f${s.fallenIdx}`
    : s.uid != null
      ? `${s.uid}:${s.idx ?? 0}`
      : // a Hired Sword, a Dramatis Persona or an attack animal: named, of a warband, with a rank but no uid
        s.warbandId && s.grade
        ? `h:${s.name}`
        : '';
