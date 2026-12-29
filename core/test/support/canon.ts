/* The canonical form in which a legacy state and a core state are compared
 * (parity suites and the mirror of the legacy tests). Equal up to:
 *   - core-only bookkeeping (uidSeq, campaign.logSeq, the post-battle record of ADR 0032: CORE_ONLY_POSTBATTLE, campaign.perks),
 *   - the fixed ids of the Fallen and the links to them (fallen[].id,
 *     casualties[].fallenRef; V2 in docs/behaviour-changes.md): the old app
 *     has neither, and core draws them from the shared id sequence; a
 *     record left pointing past the end of the Fallen points nowhere in
 *     both (core unlinks it, the old app kept the stale position),
 *   - ids that legacy draws from a clock or a module-wide counter (Hired
 *     Sword/Dramatis record uids, chronicle ids), compared by position,
 *   - the canonical form legacy reached as a side effect of rendering, which
 *     core produces with normalizeState(). */
import * as core from '../../src/index.ts';
import type { WarbandState } from '../../src/index.ts';
import { loadParityData } from './parityData.ts';

export const data = loadParityData();

type Rec = Record<string, unknown>;
type IdRef = [holder: Rec, key: string];

/* Every place a chronicle id (log entry, battle, casualty, experience entry
   — one shared sequence) is stored or referenced. */
function idRefs(c: Rec): IdRef[] {
  const out: IdRef[] = [];
  const camp = c.campaign as Rec | undefined;
  const list = (x: unknown) => (Array.isArray(x) ? (x as Rec[]) : []);
  const add = (h: unknown, k: string) => {
    if (h && typeof h === 'object' && typeof (h as Rec)[k] === 'number') out.push([h as Rec, k]);
  };
  if (camp) {
    for (const e of list(camp.log)) {
      add(e, 'id');
      add(e.data, 'casualtyId');
      add(e.data, 'battleId');
    }
    for (const b of list(camp.battles)) add(b, 'id');
    for (const r of list(camp.casualties)) {
      add(r, 'id');
      add(r, 'xpId');
      add(r, 'battleId');
    }
    for (const x of list(camp.xp)) add(x, 'id');
  }
  for (const f of list(c.fallen)) add(f, 'casualtyId');
  return out;
}

function canon(s: unknown): unknown {
  const c = JSON.parse(JSON.stringify(s)) as Rec & {
    campaign?: Rec;
    hired?: { uid: string }[];
    dp?: { uid: string }[];
  };
  const camp = c.campaign;
  // Stage snapshots hold a whole earlier state: brought to the same canonical
  // form, and stamped with a date legacy took from the clock.
  const snaps = (camp?.snapshots ?? {}) as Record<string, Rec>;
  for (const k of Object.keys(snaps)) {
    const sn = snaps[k] as Rec;
    if (sn && typeof sn === 'object' && !Array.isArray(sn)) {
      sn.at = 'DATE';
      if (sn.state)
        sn.state = canonCommon(
          JSON.parse(JSON.stringify(core.normalizeState(core.ctxOf(data, sn.state as WarbandState)))) as Rec,
        );
    }
  }
  // Chronicle ids by rank: legacy draws them from a module-wide counter,
  // core from the state; both hand them out in the same order.
  const refs = [
    ...idRefs(c),
    ...Object.values(snaps).flatMap((sn) => (sn && typeof sn === 'object' && sn.state ? idRefs(sn.state as Rec) : [])),
  ];
  const rank = new Map(
    [...new Set(refs.map(([h, k]) => h[k] as number))].sort((x, y) => x - y).map((id, i) => [id, i + 1]),
  );
  for (const [h, k] of refs) h[k] = rank.get(h[k] as number);
  return canonCommon(c);
}

/* Intended difference (docs/behaviour-changes.md, "Nachspiel als Protokoll", ADR 0032): the keys of a post-battle round only core writes. */
const CORE_ONLY_POSTBATTLE = ['explore', 'xp', 'upkeep', 'finds', 'location', 'satOut', 'satOutGames', 'satOutLaidUp'];

/* Intended difference (docs/behaviour-changes.md, "Goldverluste in der Statistik"): chronicle events that change gold carry the cause and the amount in
   their data, for the statistics; legacy writes the same text without them. */
const CORE_ONLY_LOG_DATA = ['cause', 'gold'];

/* Everything but the chronicle ids. */
function canonCommon(c: Rec & { campaign?: Rec; hired?: { uid: string }[]; dp?: { uid: string }[] }): Rec {
  delete c.uidSeq;
  // V2: the Fallen's fixed ids are core's own
  for (const f of (c.fallen as Rec[] | undefined) ?? []) delete f.id;
  const camp = c.campaign;
  if (camp) {
    delete camp.logSeq;
    for (const e of (camp.log as Rec[] | undefined) ?? [])
      for (const k of CORE_ONLY_LOG_DATA) if (e.data && typeof e.data === 'object') delete (e.data as Rec)[k];
    const nFallen = ((c.fallen as unknown[] | undefined) ?? []).length;
    for (const r of (camp.casualties as Rec[] | undefined) ?? []) {
      delete r.fallenRef;
      if (typeof r.fallenId === 'number' && r.fallenId >= nFallen) r.fallenId = null;
    }
    // half-filled forms and open panels (legacy kept them in the save)
    for (const k of Object.keys(camp)) if (k.startsWith('_')) delete camp[k];
    // A post-battle round nobody has touched, and an empty snapshot list, are
    // what legacy's panels leave behind when they merely look.
    const pb = camp.postbattle as Record<string, Rec> | undefined;
    // The post-battle record of core (ADR 0032, plan N0 to N9): what a round recorded beyond the steps done and the sale – rolls, finds with
    // their origin, the place taken, upkeep, the band a sale was read at – and the lasting advantages of the places. Legacy has none of it.
    for (const st of Object.values(pb ?? {})) {
      for (const k of CORE_ONLY_POSTBATTLE) delete st[k];
      const w = st.wyrd as Rec | null | undefined;
      if (w && typeof w === 'object') {
        delete w.band;
        delete w.adjust;
      }
    }
    delete camp.perks;
    if (pb) {
      for (const k of Object.keys(pb)) {
        const st = pb[k] as Rec;
        if (
          st &&
          Object.keys(st).every((x) => x === 'done' || x === 'wyrd') &&
          !Object.keys((st.done as Rec) ?? {}).length &&
          st.wyrd == null
        )
          delete pb[k];
      }
      if (!Object.keys(pb).length) delete camp.postbattle;
    }
    if (camp.snapshots && typeof camp.snapshots === 'object' && !Object.keys(camp.snapshots).length)
      delete camp.snapshots;
  }
  (c.hired ?? []).forEach((h, i) => {
    h.uid = `H${i}`;
  });
  (c.dp ?? []).forEach((h, i) => {
    h.uid = `D${i}`;
  });
  // Open/closed panels are screen state that legacy kept in the save; core
  // does not model them.
  const fallenModels = ((c.fallen as { m?: Rec }[] | undefined) ?? []).map((f) => f.m).filter(Boolean) as Rec[];
  for (const x of [
    ...((c.models as Rec[] | undefined) ?? []),
    ...(c.hired ?? []),
    ...(c.dp ?? []),
    ...fallenModels,
  ] as Rec[]) {
    for (const k of Object.keys(x)) if (/^_.*Open$/.test(k)) delete x[k];
    // where games to miss come from is core's own (docs/behaviour-changes.md, "Aussetzer zählen zur richtigen Schlacht")
    delete x.missFrom;
    // and so are the numbers of a group's men (docs/behaviour-changes.md, "Feste Nummern für Henchmen")
    delete x.nums;
  }
  return c;
}
/* Both sides go through normalizeState: when legacy reached the canonical
   form depended on what it happened to render (e.g. the campaign lists only
   appear once the campaign section or a log entry touched them). */
export const canonOf = (s: unknown) =>
  canon(core.normalizeState(core.ctxOf(data, JSON.parse(JSON.stringify(s)) as WarbandState)));

/* The open campaign file: import dates come from legacy's clock. */
export function cfCanon(cf: unknown): unknown {
  if (!cf) return null;
  const c = JSON.parse(JSON.stringify(cf)) as { warbands?: Rec[] };
  for (const w of c.warbands ?? []) {
    w.updated = 'DATE';
    const r = w.roster as WarbandState | undefined;
    if (r && r.wb && data.WARBANDS[r.wb]) w.roster = canonOf(r);
  }
  return c;
}

/* Draft references to battles and casualties by position (their ids come
   from different counters). */
export function draftCanon(dr: unknown, s: WarbandState): unknown {
  if (!dr) return null;
  const d = JSON.parse(JSON.stringify(dr)) as Rec & { cas?: Rec[] };
  if (d.editId != null) d.editId = (s.campaign?.battles ?? []).findIndex((b) => b.id === d.editId);
  for (const c of d.cas ?? []) if (c.id != null) c.id = (s.campaign?.casualties ?? []).findIndex((x) => x.id === c.id);
  return d;
}

/* Intended difference (docs/behaviour-changes.md, "Startgold in drei Formen", report #36): core's house rules have six keys legacy
   does not know (the third: "No racial maximums", wish #106; the fourth: "District benefits", the campaign's map; then the two
   choices about a Hero who sat a battle out). Left out of the comparison of the house rules, these six and nothing else. */
export const NEW_HOUSE_KEYS = [
  'startGoldPlus',
  'startGoldPct',
  'noRacialMax',
  'districtBenefits',
  'satOutExplores',
  'satOutNoSearch',
] as const;
export function withoutNewHouseKeys<T>(h: T): T {
  const o = { ...(h as Record<string, unknown>) };
  for (const k of NEW_HOUSE_KEYS) delete o[k];
  return o as T;
}
