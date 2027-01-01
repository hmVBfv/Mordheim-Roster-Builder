/* What the records say of a battle at a glance (concept 4.10): who drew first blood, an underdog's win, who fell, who holds the district
   now. Nobody is asked for any of it. The AI pack carries these lines and the page of a closed battle shows them, so both are made from the
   same input. Every line stands only where the records carry it. Pure. */
import type { GameData } from '../data/types.ts';
import type { Casualty, CasualtySide, WarbandState } from '../state/types.ts';
import { holders, type MapBattle, type MapCorrection } from '../campaign/mapRules.ts';
import { captiveSince } from '../campaign/captivity.ts';
import { ctxOf } from '../rules/context.ts';
import { unitDef } from '../rules/lookup.ts';
import { castOf, fallenOf } from './cast.ts';

/** One side of a casualty, as the protocol or a warband's own record names it. */
export interface FactsSide {
  warbandId?: string;
  uid?: number | null;
  name: string;
  grade?: string;
  /** The kind of warband, to tell two of the same name apart. */
  wb?: string;
  /** Nobody: a fall, a fire, the scenario. */
  env?: boolean;
}
export interface FactsCasualty {
  turn: number | null;
  victim: FactsSide;
  attacker: FactsSide | null;
}

/** Somebody of a warband who died of this battle. */
export interface FactsFallen {
  uid: number | null;
  name: string;
  grade: string;
  /** His unit; '' where the records do not say. */
  unit: string;
  /** The battles he fought, this one included; null where not counted yet. */
  battles: number | null;
  /** Taken captive and never returned. */
  captured: boolean;
  /** Who did it by the warband's own record; '' for nobody known. */
  by: string;
}

/** What a warband's own files add to the protocol. */
export interface WarbandRecords {
  /** Who fought his first battle. */
  debut: string[];
  fallen: FactsFallen[];
  /** Who came back from captivity, or survived against the odds. */
  returned: { name: string; how: 'captured' | 'odds' }[];
  /** The casualties of earlier battles. */
  earlier: FactsCasualty[];
}

export interface FactsWarband {
  warbandId: string;
  name: string;
  /** 'victory', 'defeat', 'draw', 'routed' or ''. */
  outcome: string;
  /** Its rating as frozen when it went into the battle. */
  rating: number | null;
  /** The turn it routed in, where the protocol says. */
  routTurn?: number | null;
  /** null: its files could not be read. */
  records: WarbandRecords | null;
}

export interface FactsInput {
  /** The highest turn the protocol names; 0 for an empty one. */
  turns: number;
  warbands: FactsWarband[];
  /** This battle's casualties, in the order they happened. */
  casualties: FactsCasualty[];
  /** How the warbands fared in each earlier battle of the campaign, by warband id. */
  meetings: { outcomes: Record<string, string> }[];
  /** Who had a foothold at the battle's district before it and after it, by name; null: no district, or the map is not known. */
  district: { name: string; before: string[]; after: string[] } | null;
}

const NOBODY = 'The surroundings';
const MILESTONES = [3, 5, 10];
const MEETINGS = ['Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];

const nth = (n: number) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
};
const list = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** A Hero is himself by his uid, whatever he is called by now; the men of a group share one and go by their names, the hired have none. */
const keyOf = (s: FactsSide) =>
  s.uid != null && s.grade === 'hero' ? `${s.warbandId}|${s.uid}` : `${s.warbandId ?? ''}|${s.uid ?? ''}|${s.name}`;
/** The same one, where a record knows the other side by his name and kind of warband alone. */
const named = (a: FactsSide, b: FactsSide) => a.name === b.name && (!a.wb || !b.wb || a.wb === b.wb);

/** "Otto (Warrior) fell in their 2nd battle; they had put 0 out of action. Slain by Ulrich." */
function obituaryText(f: FactsFallen, put: number): string {
  const who = f.unit && f.unit !== f.name ? `${f.name} (${f.unit})` : f.name;
  const when = f.battles ? ` in their ${nth(f.battles)} battle` : '';
  const end = f.captured ? `was captured${when} and never returned` : `fell${when}`;
  return `${who} ${end}; they had put ${put} out of action. ${f.captured ? 'Taken' : 'Slain'} by ${f.by || 'an unknown hand'}.`;
}

/** The lines, always in the same order. */
export function battleFacts(input: FactsInput): string[] {
  const L: string[] = [];
  const band = (id: string | undefined) => input.warbands.find((w) => w.warbandId === id);
  /* a warrior, not the surroundings and not just "someone of" a warband */
  const person = (s: FactsSide | null): s is FactsSide =>
    !!s && !s.env && !!s.name && !(s.uid == null && s.name === band(s.warbandId)?.name);
  const plain = (s: FactsSide) => {
    const w = band(s.warbandId);
    return w && s.uid == null && s.name === w.name ? `someone of ${w.name}` : s.name;
  };
  const full = (s: FactsSide) => {
    const w = band(s.warbandId);
    return w && person(s) ? `${s.name} (${w.name})` : plain(s);
  };
  /* what was done to the enemy: a blow against one's own is no deed */
  const blows = input.casualties.filter(
    (c) => person(c.attacker) && (!c.victim.warbandId || c.victim.warbandId !== c.attacker!.warbandId),
  );

  if (input.turns > 0) L.push(`The battle ran ${input.turns} turn${input.turns === 1 ? '' : 's'}.`);

  const first = input.casualties.find(
    (c) => c.attacker && !c.attacker.env && (!c.victim.warbandId || c.victim.warbandId !== c.attacker.warbandId),
  );
  if (first)
    L.push(
      `First blood: ${full(first.attacker!)} put ${plain(first.victim)} out of action${first.turn ? ` in turn ${first.turn}` : ''}.`,
    );

  /* each warrior who did something, in the order of his first blow */
  const deeds = new Map<string, { who: FactsSide; put: number }>();
  for (const c of blows) {
    const k = keyOf(c.attacker!);
    const d = deeds.get(k) ?? { who: c.attacker!, put: 0 };
    deeds.set(k, { ...d, put: d.put + 1 });
  }
  for (const d of deeds.values()) if (d.put >= 2) L.push(`${d.who.name} put ${d.put} out of action.`);

  for (const w of input.warbands) {
    if (w.outcome !== 'victory' || w.rating == null) continue;
    const others = input.warbands.flatMap((o) => (o.outcome !== 'victory' && o.rating != null ? [o.rating] : []));
    const top = others.length ? Math.max(...others) : w.rating;
    const gap = top - w.rating;
    if (gap > 0)
      L.push(`${w.name} won from ${gap} rating point${gap === 1 ? '' : 's'} below (${w.rating} against ${top}).`);
  }

  for (const w of input.warbands)
    if (w.outcome === 'routed') L.push(`${w.name} routed${w.routTurn ? ` in turn ${w.routTurn}` : ''}.`);

  if (input.warbands.length === 2) {
    const both = input.warbands;
    const before = input.meetings.filter((m) => both.every((w) => w.warbandId in m.outcomes));
    if (before.length) {
      const wins = both
        .map((w) => ({ name: w.name, n: before.filter((m) => m.outcomes[w.warbandId] === 'victory').length }))
        .sort((a, b) => b.n - a.n);
      const which = MEETINGS[before.length - 1] ?? nth(before.length + 1);
      L.push(
        `${which} meeting of the two; so far ${wins[0]!.name} ${wins[0]!.n} win${wins[0]!.n === 1 ? '' : 's'}, ${wins[1]!.name} ${wins[1]!.n}.`,
      );
    }
  }

  /* the same two again: told by the victim's records and the attacker's, whichever know of more */
  const told = new Set<string>();
  for (const c of blows) {
    const [a, v] = [c.attacker!, c.victim];
    const pair = `${keyOf(a)}>${keyOf(v)}`;
    if (told.has(pair)) continue;
    told.add(pair);
    const own = (band(v.warbandId)?.records?.earlier ?? []).filter(
      (e) => keyOf(e.victim) === keyOf(v) && !!e.attacker && named(e.attacker, a),
    ).length;
    const theirs = (band(a.warbandId)?.records?.earlier ?? []).filter(
      (e) => !!e.attacker && keyOf(e.attacker) === keyOf(a) && named(e.victim, v),
    ).length;
    const before = Math.max(own, theirs);
    if (!before) continue;
    const now = blows.filter((x) => keyOf(x.attacker!) === keyOf(a) && keyOf(x.victim) === keyOf(v)).length;
    L.push(`${a.name} has now put ${plain(v)} out of action ${before + now} times.`);
  }

  /* what a warrior of a warband had done before this battle */
  const earlierBy = (s: FactsSide) =>
    (band(s.warbandId)?.records?.earlier ?? []).filter(
      (e) => !!e.attacker && keyOf(e.attacker) === keyOf(s) && e.victim.warbandId !== s.warbandId,
    ).length;

  for (const d of deeds.values()) {
    // without his warband's files nobody knows what he did before
    if (!band(d.who.warbandId)?.records) continue;
    const before = earlierBy(d.who);
    const reached = MILESTONES.filter((m) => m > before && m <= before + d.put).at(-1);
    if (reached) L.push(`${d.who.name}’s ${nth(reached)} enemy out of action in this campaign.`);
  }

  const debut = input.warbands.flatMap((w) => w.records?.debut ?? []);
  if (debut.length) L.push(`First battle for ${list(debut)}.`);

  for (const w of input.warbands)
    for (const f of w.records?.fallen ?? []) {
      const self: FactsSide = { warbandId: w.warbandId, uid: f.uid, name: f.name, grade: f.grade };
      const put = earlierBy(self) + (deeds.get(keyOf(self))?.put ?? 0);
      const felled = input.casualties.filter((c) => keyOf(c.victim) === keyOf(self) && c.attacker).at(-1)?.attacker;
      const by = felled ? (felled.env ? 'the surroundings' : full(felled)) : f.by;
      L.push(obituaryText({ ...f, by }, put));
    }

  const d = input.district;
  if (d && list(d.before) !== list(d.after))
    L.push(`${d.name}: from ${list(d.before) || 'nobody'} to ${list(d.after) || 'nobody'}.`);

  for (const w of input.warbands)
    for (const r of w.records?.returned ?? [])
      L.push(r.how === 'captured' ? `${r.name} was captured and came back.` : `${r.name} survived against the odds.`);

  return L;
}

/* ---- what goes into it from a warband's own files ---- */

const ours = (s: CasualtySide) => s.uid != null || typeof s.hireUid === 'string';

function sideOf(s: CasualtySide, warbandId: string): FactsSide {
  const env = !!s.npc || s.name === NOBODY;
  return {
    ...(ours(s) ? { warbandId } : {}),
    uid: s.uid,
    name: s.name,
    ...(s.grade ? { grade: s.grade } : {}),
    ...(s.wb ? { wb: s.wb } : {}),
    ...(env ? { env } : {}),
  };
}

/** A result 66, rolled alone or as one of Multiple Injuries. */
const againstTheOdds = (c: Casualty) =>
  c.code === '66' || !!(c.injury as { more?: { code?: string }[] } | undefined)?.more?.some((m) => m.code === '66');

/** Who died of a casualty of ours, as the warband's own record has it. */
function fallenIn(data: GameData, s: WarbandState, c: Casualty, battles: unknown): FactsFallen {
  const f = fallenOf(s, c);
  // a slain Hired Sword leaves only the chronicle's line, which names his entry
  const hire = (s.campaign?.log ?? []).find(
    (e) => e.type === 'death' && Number(e.round) === c.round && e.data?.hire && e.data.name === c.victim.name,
  )?.data?.hire;
  return {
    uid: c.victim.uid,
    name: c.victim.name,
    grade: c.victim.grade,
    unit: (f ? unitDef(ctxOf(data, s), f.m.uid_def)?.name : data.HIREDSWORDS[String(hire)]?.name) ?? '',
    battles: f ? Number(battles) || null : null,
    captured: c.code === '61',
    by: c.attacker.name === NOBODY ? 'the surroundings' : c.attacker.name,
  };
}

/** One of the dead of a warband, in a sentence. */
export interface Obituary {
  uid: number | null;
  name: string;
  text: string;
}
/** All the dead of a warband, from its own records alone: how many battles each fought, what he did, who slew him. Who fell without a
    casualty to tell of it – before the app, or taken off by hand – is named as what he was. */
export function obituaries(data: GameData, s: WarbandState): Obituary[] {
  const ctx = ctxOf(data, s);
  const all = (s.campaign?.casualties ?? []).map((c) => ({
    c,
    victim: sideOf(c.victim, 'own'),
    attacker: sideOf(c.attacker, 'own'),
  }));
  const dead = all.filter((x) => ours(x.c.victim) && x.c.result === 'dead');
  const told = new Set(dead.map((x) => fallenOf(s, x.c)).filter(Boolean));
  const before = (s.fallen ?? [])
    .filter((f) => !told.has(f))
    .map((f): Obituary => {
      const unit = unitDef(ctx, f.m.uid_def)?.name ?? f.m.uid_def;
      const name = f.memberName || f.m.name || unit;
      return { uid: f.m.uid, name, text: `${name}${name === unit ? '' : ` (${unit})`} fell; no record says how.` };
    });
  return [
    ...before,
    ...dead.map(({ c, victim }): Obituary => {
      const put = all.filter((x) => !ours(x.c.victim) && keyOf(x.attacker) === keyOf(victim)).length;
      const f = fallenIn(data, s, c, fallenOf(s, c)?.m.battles);
      return { uid: f.uid, name: f.name, text: obituaryText(f, put) };
    }),
  ];
}

export interface RecordsArgs {
  warbandId: string;
  /** The warband as it is now: what became of a captive is told here. */
  now: WarbandState;
  /** The version marked after this battle; null while there is none. */
  marked: WarbandState | null;
  round: number;
  /** The server's id of this battle, and of those fought before it. */
  battleId: string;
  earlier: ReadonlySet<string>;
}

export function warbandRecords(data: GameData, a: RecordsArgs): WarbandRecords {
  const battles = (a.now.campaign?.battles ?? []) as { id?: unknown; serverId?: unknown; round?: unknown }[];
  const all = a.now.campaign?.casualties ?? [];
  const serverId = (c: Casualty) => battles.find((b) => b.id === c.battleId)?.serverId;
  const local = battles.find((b) => b.serverId === a.battleId);
  const these = local ? all.filter((c) => c.battleId === local.id) : [];
  const mine = these.filter((c) => ours(c.victim));

  // the counters belong to this battle only in a state of its round
  const marked = a.marked && Number(a.marked.campaign?.round) === a.round ? a.marked : null;
  const debut = marked ? castOf(data, marked, a.round).flatMap((r) => (r.first ? [r.first] : [])) : [];

  const fallen = mine
    .filter((c) => c.result === 'dead')
    .map((c) => fallenIn(data, a.now, c, marked ? fallenOf(marked, c)?.m.battles : null));

  const returned = mine.flatMap((c): WarbandRecords['returned'] => {
    // 'recovered' after a 61 is a district that kept him out of captivity altogether
    if (c.result !== 'injured') return [];
    if (againstTheOdds(c)) return [{ name: c.victim.name, how: 'odds' }];
    const uid = c.victim.uid;
    return c.code === '61' && uid != null && captiveSince(a.now, uid) !== a.battleId
      ? [{ name: c.victim.name, how: 'captured' }]
      : [];
  });

  const earlier = all
    .filter((c) => {
      const id = serverId(c);
      return typeof id === 'string' ? a.earlier.has(id) : c.round < a.round;
    })
    .map((c) => ({ turn: null, victim: sideOf(c.victim, a.warbandId), attacker: sideOf(c.attacker, a.warbandId) }));

  return { debut, fallen, returned, earlier };
}

/** Who had a foothold at the district of a closed battle before it and after it, by warband id; null where it changed no map. */
export function districtAround(
  battles: readonly MapBattle[],
  corrections: readonly MapCorrection[],
  battleId: string,
): { district: string; before: string[]; after: string[] } | null {
  const b = battles.find((x) => x.id === battleId);
  if (!b || !b.district) return null;
  const earlier = battles.filter((x) => x.id !== b.id && x.closedAt < b.closedAt);
  const made = corrections.filter((c) => c.at < b.closedAt);
  const at = (list: readonly MapBattle[]) => (holders(list, made)[b.district] ?? []).map((h) => h.warbandId);
  return { district: b.district, before: at(earlier), after: at([...earlier, b]) };
}
