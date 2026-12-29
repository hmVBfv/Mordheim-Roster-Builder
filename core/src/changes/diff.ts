/* What changed between two states of a warband (concept 4.3, data model
   section 4). Warriors are matched by their fixed uid. The result is a list
   of change records, complete whichever way a change came about; why it
   changed is the job of reconcile.ts.

   Every change has a stable key, `<round>:<uid|wb>:<kind>:<detail>`, so a
   player's explanation (`story.explain[changeKey]`) stays attached to the
   right change even when the marked state is corrected later. The key is
   built from content, never from positions. */
import type { GameData } from '../data/types.ts';
import type { Casualty, FallenRecord, HireRecord, LastingEffect, Model, Perk, WarbandState } from '../state/types.ts';
import { houseDefaults, houseRules } from '../state/house.ts';
import { ctxOf, type Ctx } from '../rules/context.ts';
import { goldCurrent, isHeroModel, totalRating } from '../rules/costs.ts';
import { eqListFor, unitDef } from '../rules/lookup.ts';
import { effectChange, effectName } from '../rules/effects.ts';
import { hsUpkeepFor } from '../rules/hire.ts';
import { hsAdvanceStatus, leaderUid, spellStartCount } from '../rules/profile.ts';
import { wbName } from '../rules/casualties.ts';
import { warbandWorth } from '../rules/worth.ts';
import { enItem } from '../export/rulesText.ts';
import type { HeroRoll } from '../warband/injury.ts';

export type ChangeKind =
  | 'recruited'
  | 'died'
  | 'released'
  | 'promoted'
  | 'renamed'
  | 'group_size'
  | 'experience'
  | 'stat'
  | 'skill'
  | 'spell'
  | 'injury'
  | 'misses'
  | 'captive'
  | 'recovered'
  | 'effect'
  | 'gear_added'
  | 'gear_removed'
  | 'rare_added'
  | 'rare_removed'
  | 'hired'
  | 'leader'
  | 'stash_added'
  | 'stash_removed'
  | 'perk'
  | 'wyrd'
  | 'district'
  | 'house_rules'
  | 'gold'
  | 'rating'
  | 'worth';

export interface Change {
  kind: ChangeKind;
  /** The warrior's uid; null for the warband as a whole. */
  uid: number | null;
  /** A Hired Sword's or Dramatis Persona's record uid. */
  hireUid?: string;
  /** Who, as the player reads it. */
  name: string;
  payload: Record<string, unknown>;
  changeKey: string;
}

const hireList = (s: WarbandState): HireRecord[] => [...(s.hired ?? []), ...(s.dp ?? [])];
const STATS = ['M', 'WS', 'BS', 'S', 'T', 'W', 'I', 'A', 'Ld'] as const;

/** Occurrences of each value, for lists that may repeat (skills, injuries). */
function counts(xs: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return m;
}

function nameOf(c: Ctx, m: Model): string {
  return m.name || unitDef(c, m.uid_def)?.name || m.uid_def;
}

/** An item as the screens call it: the catalogue's English name, else that of a row of a list ("Dolch (1. gratis)": "Dagger"). */
export function itemNameEn(data: GameData, key: string): string {
  return data.CATALOG.find((x) => x.de === key)?.en ?? enItem(data, key);
}

/** The results an injury roll came to, Multiple Injuries and the roll after a lost pit fight taken apart; one that was saved is none. */
export function injuryResults(c: Casualty): HeroRoll[] {
  const out: HeroRoll[] = [];
  const walk = (r: HeroRoll | undefined, depth: number) => {
    if (!r || typeof r !== 'object' || r.saved || depth > 3) return;
    if (r.code !== '16-21') out.push(r);
    else if (Array.isArray(r.more)) for (const x of r.more.slice(0, 6)) walk(x, depth + 1);
    if (r.code === '65' && r.pit && !r.pit.won) walk(r.pit.then, depth + 1);
  };
  walk((c.injury as { hero?: HeroRoll } | undefined)?.hero, 0);
  return out;
}

/** The casualty records written or settled since `before`. */
export function casualtiesSince(before: WarbandState, after: WarbandState): Casualty[] {
  const old = new Map((before.campaign?.casualties ?? []).map((c) => [c.id, c]));
  return (after.campaign?.casualties ?? []).filter((c) => {
    const b = old.get(c.id);
    return !b || b.result !== c.result || b.detail !== c.detail;
  });
}

/** Is it a weapon or a piece of armour of his (what a lost pit fight takes)? */
function isArms(c: Ctx, m: Model, key: string): boolean {
  const def = unitDef(c, m.uid_def);
  const list = def?.eq ? eqListFor(c, def) : undefined;
  return Object.entries(list ?? {}).some(
    ([cat, rows]) => /^(Nahkampf|Fernkampf|Rüstung)/.test(cat) && rows.some(([nm]) => nm === key),
  );
}
const ARMS = new Set(['cc', 'missile', 'bp', 'armour']);

/** Compares two states of the same warband. `round` is the stage the
    change belongs to (the battle it followed). */
export function diffWarbands(data: GameData, before: WarbandState, after: WarbandState, round: number): Change[] {
  const cb = ctxOf(data, before),
    ca = ctxOf(data, after);
  const out: Change[] = [];
  const key = (who: number | string | null, kind: ChangeKind, detail: string) =>
    `${round}:${who ?? 'wb'}:${kind}:${detail}`;
  const push = (
    kind: ChangeKind,
    uid: number | null,
    name: string,
    detail: string,
    payload: Record<string, unknown>,
    hireUid?: string,
  ) => {
    const ch: Change = { kind, uid, name, payload, changeKey: key(hireUid ?? uid, kind, detail) };
    if (hireUid) ch.hireUid = hireUid;
    out.push(ch);
  };
  /* Lasting effects of a warrior, a Hired Sword or the warband. An effect keeps its number: one that grew is one change with before and
     after, and one that went along with a man promoted out of his group is neither gone nor new. */
  const wasHeld = new Map(
    [...before.models, ...hireList(before), before].flatMap((h) => (h.effects ?? []).map((e) => [e.id, e] as const)),
  );
  const isHeld = new Set(
    [...after.models, ...hireList(after), after].flatMap((h) => (h.effects ?? []).map((e) => e.id)),
  );
  const label = (e: LastingEffect) => {
    const does = effectChange(data, e);
    return `${effectName(data, e)}${does ? ` (${does})` : ''}`;
  };
  const diffEffects = (
    uid: number | null,
    name: string,
    b: LastingEffect[] = [],
    a: LastingEffect[] = [],
    hireUid?: string,
    shrank = false,
  ) => {
    const seen = new Map<string, number>();
    const add = (detail: string, payload: Record<string, unknown>) => {
      const n = (seen.get(detail) ?? 0) + 1;
      seen.set(detail, n);
      push('effect', uid, name, n > 1 ? `${detail}#${n}` : detail, payload, hireUid);
    };
    const fresh: LastingEffect[] = [];
    for (const e of a) {
      const was = b.find((x) => x.id === e.id && x.key === e.key) ?? wasHeld.get(e.id);
      if (!was || was.key !== e.key) fresh.push(e);
      else if (label(was) !== label(e))
        add(`~${effectName(data, e)}`, {
          effect: effectName(data, e),
          before: effectChange(data, was) || '—',
          after: effectChange(data, e) || '—',
          id: e.id,
        });
    }
    // what sat on a man who left his group went with him
    const gone = b.filter((e) => !isHeld.has(e.id) && !(shrank && e.man != null));
    for (const e of fresh) {
      const i = gone.findIndex((x) => label(x) === label(e));
      if (i >= 0) gone.splice(i, 1);
      else add(label(e), { effect: label(e), added: true, id: e.id });
    }
    for (const e of gone) add(`-${label(e)}`, { effect: label(e), added: false, id: e.id });
  };
  const settledCaptures = casualtiesSince(before, after).flatMap((c) =>
    injuryResults(c)
      .filter((r) => r.code === '61' && ['exchanged', 'ransomed', 'lost'].includes(String(r.captured?.fate)))
      .map((r) => ({ id: c.id, uid: c.victim?.uid, captured: r.captured! })),
  );
  /* How a captivity ended. Taken and settled within the interval it is the capture's own change and keeps its key (`held`), so that what was
     written on it stays; `settled` is the end of a captivity an earlier mark already holds. */
  const pushSettled = (uid: number, name: string, was: Model | undefined, heldAgain: boolean) => {
    const base = was?.captive || heldAgain ? 'settled' : 'held';
    settledCaptures
      .filter((x) => x.uid === uid)
      .forEach((x, i) =>
        push('captive', uid, name, i ? `${base}#${i + 1}` : base, {
          ...x.captured,
          ...(was?.captive ? { heldBy: was.captive.by || '' } : {}),
          casualty: x.id,
        }),
      );
  };
  const beforeById = new Map(before.models.map((m) => [m.uid, m]));
  const afterById = new Map(after.models.map((m) => [m.uid, m]));

  /* ---- warriors present afterwards ---- */
  for (const m of after.models) {
    let p = beforeById.get(m.uid);
    const name = nameOf(ca, m);
    const def = unitDef(ca, m.uid_def);
    /** The group a new Hero came out of: what it had is what he started with. */
    let fromUid: number | undefined;
    if (!p) {
      // a Hero made from a group (The Lad's Got Talent) is a promotion, not a recruit
      const from = m.promoted
        ? before.models.find(
            (g) =>
              g.uid_def === m.uid_def &&
              !g.promoted &&
              !isHeroModel(cb, g) &&
              (Number(afterById.get(g.uid)?.qty ?? 0) < Number(g.qty ?? 1) || !afterById.has(g.uid)),
          )
        : undefined;
      if (!from) {
        push('recruited', m.uid, name, m.uid_def, {
          uid_def: m.uid_def,
          unit: def?.name ?? m.uid_def,
          qty: Number(m.qty) || 1,
          grade: isHeroModel(ca, m) ? 'hero' : 'hench',
          exp: Number(m.exp) || 0,
        });
        continue;
      }
      push('promoted', m.uid, name, 'hero', { uid_def: m.uid_def, fromUid: from.uid });
      fromUid = from.uid;
      p = { ...from, effects: undefined };
    } else {
      if (!p.promoted && m.promoted) push('promoted', m.uid, name, 'hero', { uid_def: m.uid_def, fromUid: m.uid });
      if ((p.name || '') !== (m.name || ''))
        push('renamed', m.uid, name, 'name', { before: p.name || '', after: m.name || '' });
      if ((Number(p.qty) || 1) !== (Number(m.qty) || 1))
        push('group_size', m.uid, name, 'qty', { before: Number(p.qty) || 1, after: Number(m.qty) || 1 });
    }
    const group = fromUid == null ? {} : { fromUid };
    const xb = Number(p.exp) || 0,
      xa = Number(m.exp) || 0;
    if (xb !== xa) push('experience', m.uid, name, 'exp', { before: xb, after: xa, gained: xa - xb, ...group });
    for (const st of STATS) {
      const b = Number((p.adv ?? {})[st]) || 0,
        a = Number((m.adv ?? {})[st]) || 0;
      if (b !== a) push('stat', m.uid, name, st, { stat: st, before: b, after: a, ...group });
    }
    diffList(push, 'skill', m.uid, name, p.skills ?? [], m.skills ?? [], (x) => ({ skill: x }));
    diffList(
      push,
      'spell',
      m.uid,
      name,
      (p.spells ?? []).map((x) => x.name),
      (m.spells ?? []).map((x) => x.name),
      (x) => ({ spell: x }),
    );
    diffList(
      push,
      'injury',
      m.uid,
      name,
      (p.inj ?? []).map((j) => (j.code || j.name) as string),
      (m.inj ?? []).map((j) => (j.code || j.name) as string),
      (x) => {
        const j = (m.inj ?? []).concat(p.inj ?? []).find((y) => (y.code || y.name) === x);
        // what the roster says beyond the chart's name stays: whom he hates
        const chart = data.INJEN[x];
        const own = [...(m.inj ?? [])].reverse().find((y) => (y.code || y.name) === x)?.name;
        const injury = chart && own?.startsWith(chart) ? own : chart || j?.name || x;
        return { code: j?.code ?? null, injury };
      },
    );
    const mb = Math.max(0, Number(p.miss) || 0),
      ma = Math.max(0, Number(m.miss) || 0);
    if (mb !== ma)
      push('misses', m.uid, name, 'games', { before: mb, after: ma, why: (ma > mb ? m.missWhy : p.missWhy) || null });
    if (!p.captive && m.captive)
      push('captive', m.uid, name, 'held', {
        fate: 'held',
        by: m.captive.by || '',
        casualty: m.captive.casualtyId ?? null,
      });
    pushSettled(m.uid, name, p, !!m.captive);
    if (p.captive && !m.captive && !settledCaptures.some((x) => x.uid === m.uid))
      push('captive', m.uid, name, 'settled', { fate: 'free', heldBy: p.captive.by || '', casualty: null });
    diffEffects(m.uid, name, p.effects, m.effects, undefined, (Number(m.qty) || 1) < (Number(p.qty) || 1));
    diffQty(push, 'gear', m.uid, name, p.eq ?? {}, m.eq ?? {}, (de) => ({
      item: de,
      ...(isArms(ca, m, de) ? { arms: true } : {}),
    }));
    const rq = (r: Model['rare']) => Object.fromEntries(Object.entries(r ?? {}).map(([k, v]) => [k, Number(v.q) || 1]));
    diffQty(push, 'rare', m.uid, name, rq(p.rare), rq(m.rare), (de) => {
      const cat = data.CATALOG.find((x) => x.de === de);
      return { item: de, itemEn: cat?.en ?? de, ...(cat && ARMS.has(cat.cat) ? { arms: true } : {}) };
    });
  }

  /* ---- deaths: every Fallen record added since ---- */
  const nb = (before.fallen ?? []).length;
  const deaths = new Map<number, number>();
  (after.fallen ?? []).slice(nb).forEach((f: FallenRecord) => {
    const uid = f.m.uid;
    const n = (deaths.get(uid) ?? 0) + 1;
    deaths.set(uid, n);
    push('died', uid, (f.memberName as string) || nameOf(ca, f.m), String(n), {
      uid_def: f.m.uid_def,
      unit: unitDef(ca, f.m.uid_def)?.name ?? f.m.uid_def,
      hero: f.kind === 'hero',
      memberIdx: f.memberIdx ?? null,
      memberName: f.memberName ?? null,
      exp: Number(f.m.exp) || 0,
      lostValue: Number(f.lostValue) || 0,
    });
  });
  // a captive who never came back is told as the end of his capture too
  for (const uid of deaths.keys()) {
    if (afterById.has(uid)) continue;
    const f = (after.fallen ?? []).slice(nb).find((x) => x.m.uid === uid)!;
    pushSettled(uid, (f.memberName as string) || nameOf(ca, f.m), beforeById.get(uid), false);
  }

  /* ---- warriors gone without dying ---- */
  for (const p of before.models) {
    if (afterById.has(p.uid) || deaths.has(p.uid)) continue;
    // a group whose last man was promoted in place keeps its uid; one whose
    // men all left for a new Hero is accounted for by the promotion
    push('released', p.uid, nameOf(cb, p), p.uid_def, {
      uid_def: p.uid_def,
      unit: unitDef(cb, p.uid_def)?.name ?? p.uid_def,
      qty: Number(p.qty) || 1,
    });
  }

  /* ---- Hired Swords and Dramatis Personae ---- */
  const hires = (s: WarbandState) => [
    ...(s.hired ?? []).map((h) => ({ h, dp: false })),
    ...(s.dp ?? []).map((h) => ({ h, dp: true })),
  ];
  const hb = hires(before),
    ha = hires(after);
  const hireName = (c: Ctx, h: HireRecord, dp: boolean) =>
    h.name || (dp ? c.data.DRAMATIS[h.key]?.name : c.data.HIREDSWORDS[h.key]?.name) || h.key;
  // a number is given again after a man was sent away: who he is, is number and kind
  const same = (x: HireRecord, y: HireRecord) => x.uid === y.uid && x.key === y.key;
  const fights = casualtiesSince(before, after).filter((c) => typeof c.victim?.hireUid === 'string');
  const slain = new Set(fights.filter((c) => c.result === 'dead').map((c) => c.victim.hireUid as string));
  /* A hired man's own record from one mark to the next: what changed about him, as for any warrior. */
  const diffHire = (p: HireRecord, h: HireRecord, dp: boolean, name: string) => {
    const mine = (kind: ChangeKind, _: number | null, who: string, detail: string, payload: Record<string, unknown>) =>
      push(kind, null, who, detail, payload, h.uid);
    if ((p.name || '') !== (h.name || ''))
      mine('renamed', null, name, 'name', { before: p.name || '', after: h.name || '' });
    const xb = Number(p.exp) || 0,
      xa = Number(h.exp) || 0;
    if (xb !== xa) mine('experience', null, name, 'exp', { before: xb, after: xa, gained: xa - xb });
    // an advance is his own to take once he has the experience for it
    const e = data.HIREDSWORDS[h.key];
    const status = !dp && e ? hsAdvanceStatus(ca, h, e) : null;
    const earned = status && status.applied <= status.earned ? { earned: true } : {};
    for (const st of STATS) {
      const b = Number((p.adv ?? {})[st]) || 0,
        a = Number((h.adv ?? {})[st]) || 0;
      if (b !== a) mine('stat', null, name, st, { stat: st, before: b, after: a, ...(a > b ? earned : {}) });
    }
    diffList(mine, 'skill', null, name, p.skills ?? [], h.skills ?? [], (x) => ({ skill: x, ...earned }));
    diffList(
      mine,
      'spell',
      null,
      name,
      (p.spells ?? []).map((x) => x.name),
      (h.spells ?? []).map((x) => x.name),
      (x) => ({ spell: x, ...earned }),
    );
  };
  /** He went down and fought on: nothing of the record shows it, the protocol does. */
  const diffOut = (uid: string, name: string) => {
    for (const c of fights.filter((x) => x.victim.hireUid === uid && x.result === 'recovered'))
      push('recovered', null, name, String(c.id), { casualty: c.id }, uid);
  };
  const died = (uid: string, name: string, key: string | null, exp: number) => {
    const unit = (key && data.HIREDSWORDS[key]?.name) || name;
    push('died', null, name, '1', { hire: true, uid_def: key, unit, exp }, uid);
  };
  for (const { h, dp } of ha) {
    const p = hb.find((x) => same(x.h, h))?.h;
    const name = hireName(ca, h, dp);
    if (!p) push('hired', null, name, h.key, { key: h.key, dramatis: dp }, h.uid);
    // one hired since the mark started with no experience and the spells his entry gives him
    const e = data.HIREDSWORDS[h.key] ?? data.DRAMATIS[h.key];
    const known = (h.spells ?? []).slice(0, e ? spellStartCount(ca, e) : 0);
    diffHire(p ?? { key: h.key, uid: h.uid, name: h.name, spells: known, skills: [] }, h, dp, name);
    diffOut(h.uid, name);
    if (p) diffEffects(null, name, p.effects, h.effects, h.uid);
  }
  for (const { h, dp } of hb) {
    if (ha.some((x) => same(x.h, h))) continue;
    const name = hireName(cb, h, dp);
    if (slain.has(h.uid)) died(h.uid, name, h.key, Number(h.exp) || 0);
    else {
      const gc = dp ? Number(data.DRAMATIS[h.key]?.upkeep) || 0 : hsUpkeepFor(cb, h.key);
      push('released', null, name, h.key, { key: h.key, dramatis: dp, hire: true, upkeep: gc }, h.uid);
    }
  }
  // hired and slain between the two states: he is in neither list
  for (const uid of slain)
    if (![...ha, ...hb].some((x) => x.h.uid === uid))
      died(uid, fights.find((c) => c.victim.hireUid === uid)!.victim.name || 'A Hired Sword', null, 0);

  /* ---- the warband ---- */
  const band = after.name || wbName(ca, after.wb);
  diffEffects(null, band, before.effects, after.effects);
  const lb = leaderUid(cb),
    la = leaderUid(ca);
  if (lb != null && lb !== la) {
    const nameIn = (c: Ctx, uid: number | null) => {
      const m = c.s.models.find((x) => x.uid === uid);
      return m ? nameOf(c, m) : '';
    };
    push('leader', null, band, 'leader', {
      before: nameIn(cb, lb),
      after: nameIn(ca, la),
      beforeUid: lb,
      afterUid: la,
    });
  }
  const pieces = (s: WarbandState) => {
    const o = new Map<string, { qty: number; name: string }>();
    for (const it of s.stash?.items ?? []) {
      const k = it.key || it.name;
      const e = o.get(k) ?? { qty: 0, name: it.key ? itemNameEn(data, it.key) : it.name };
      e.qty += Number(it.qty) || 0;
      o.set(k, e);
    }
    return o;
  };
  const sb = pieces(before),
    sa = pieces(after);
  for (const k of new Set([...sb.keys(), ...sa.keys()])) {
    const b = sb.get(k)?.qty ?? 0,
      a = sa.get(k)?.qty ?? 0;
    if (a !== b)
      push(a > b ? 'stash_added' : 'stash_removed', null, band, k, {
        item: k,
        itemEn: (sa.get(k) ?? sb.get(k))!.name,
        before: b,
        after: a,
      });
  }
  // an advantage is known by the place it was won at and the round
  const perkKey = (p: Perk) => `${p.round}:${p.key}:${p.id}`;
  const pb = new Map((before.campaign?.perks ?? []).map((p) => [perkKey(p), p])),
    pa = new Map((after.campaign?.perks ?? []).map((p) => [perkKey(p), p]));
  for (const k of new Set([...pb.keys(), ...pa.keys()])) {
    const b = pb.get(k),
      a = pa.get(k),
      p = (a ?? b)!;
    const state = !b ? 'won' : !a ? 'gone' : !b.used && a.used ? 'used' : null;
    if (state)
      push('perk', null, band, state === 'won' ? k : `${state}:${k}`, {
        perk: data.PB_LOCATIONS.find((l) => l[0] === p.key)?.[1] ?? p.id,
        text: p.text,
        round: p.round,
        state,
      });
  }
  const db = before.campaign?.districts ?? {},
    da = after.campaign?.districts ?? {};
  for (const id of [...new Set([...Object.keys(db), ...Object.keys(da)])]) {
    const b = db[id] || 'none',
      a = da[id] || 'none';
    if (b !== a)
      push('district', null, data.DISTRICTS.find((d) => d.id === id)?.name ?? id, id, {
        district: id,
        before: b,
        after: a,
      });
  }
  const hrb = houseRules(before) as unknown as Record<string, unknown>,
    hra = houseRules(after) as unknown as Record<string, unknown>;
  for (const k of Object.keys(houseDefaults())) {
    if (JSON.stringify(hrb[k]) !== JSON.stringify(hra[k]))
      push('house_rules', null, data.HR_LABELS[k] || k, k, {
        rule: k,
        label: data.HR_LABELS[k] || k,
        before: hrb[k],
        after: hra[k],
      });
  }
  if ((before.name || '') !== (after.name || ''))
    push('renamed', null, after.name || '', 'name', { before: before.name || '', after: after.name || '' });
  const shards = (s: WarbandState) => Number(s.stash?.wyrd) || 0;
  if (shards(before) !== shards(after))
    push('wyrd', null, band, 'wyrd', { before: shards(before), after: shards(after) });
  const totals: [ChangeKind, (c: Ctx) => number][] = [
    ['gold', goldCurrent],
    ['rating', totalRating],
    ['worth', warbandWorth],
  ];
  for (const [kind, f] of totals) {
    const b = f(cb),
      a = f(ca);
    if (b !== a) push(kind, null, after.name || '', kind, { before: b, after: a });
  }
  return out;
}

/* Added and removed entries of a list, with repeats numbered (#2, #3). */
function diffList(
  push: (kind: ChangeKind, uid: number | null, name: string, detail: string, payload: Record<string, unknown>) => void,
  kind: 'skill' | 'spell' | 'injury',
  uid: number | null,
  name: string,
  before: string[],
  after: string[],
  payload: (x: string) => Record<string, unknown>,
): void {
  const cb = counts(before),
    ca = counts(after);
  for (const [x, n] of ca)
    for (let i = (cb.get(x) ?? 0) + 1; i <= n; i++)
      push(kind, uid, name, i > 1 ? `${x}#${i}` : x, { ...payload(x), added: true });
  for (const [x, n] of cb)
    for (let i = (ca.get(x) ?? 0) + 1; i <= n; i++)
      push(kind, uid, name, `-${i > 1 ? `${x}#${i}` : x}`, { ...payload(x), added: false });
}

/* Items whose count went up or down. */
function diffQty(
  push: (kind: ChangeKind, uid: number | null, name: string, detail: string, payload: Record<string, unknown>) => void,
  family: 'gear' | 'rare',
  uid: number,
  name: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  payload: (de: string) => Record<string, unknown>,
): void {
  for (const de of [...new Set([...Object.keys(before), ...Object.keys(after)])]) {
    const b = Number(before[de]) || 0,
      a = Number(after[de]) || 0;
    if (a > b) push(`${family}_added`, uid, name, de, { ...payload(de), before: b, after: a });
    if (a < b) push(`${family}_removed`, uid, name, de, { ...payload(de), before: b, after: a });
  }
}
