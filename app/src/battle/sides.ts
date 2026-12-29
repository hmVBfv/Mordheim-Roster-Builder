/* Who can go out of action, and who put them there (phase 4a2): the
   warriors of the warbands that fought, henchmen man by man and the Fallen
   too, as the Roster Builder's battle form lists them (core sideModels), and
   their Hired Swords and Dramatis Personae, named (core hiresOf). */
import * as core from '@mordheim/core';
import type { GameData, WarbandState } from '@mordheim/core';
import type { Side } from './api.ts';

export interface Pick {
  key: string;
  label: string;
  side: Side;
  /** why he cannot be in the battle: held captive, games to miss, kept away, or without the master he needs */
  away?: string;
  /** on the Fallen list: nobody for a new casualty, still somebody to remember in a note */
  dead?: true;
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
  const hires: Pick[] = core.hiresOf(ctx).map((h) => ({
    key: `h:${h.name}`,
    label: h.name,
    // no model uid: the name is what the protocol knows him by
    side: { warbandId, name: h.name, grade: 'hench', wb: String(state.wb) },
  }));
  const warriors: Pick[] = core.sideModels(ctx, null, 'me').map((m) => ({
    ...(m.dead ? { dead: true as const } : away.get(m.uid) ? { away: away.get(m.uid) } : {}),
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
  return [...warriors, ...hires];
}

/** The key of a side within its warband's list, to show a recorded casualty in the form again. */
export const keyOf = (s: Side) =>
  s.fallenIdx != null
    ? `f${s.fallenIdx}`
    : s.uid != null
      ? `${s.uid}:${s.idx ?? 0}`
      : // a Hired Sword or Dramatis Persona: a named warrior of a warband with a rank but no uid
        s.warbandId && s.grade
        ? `h:${s.name}`
        : '';
