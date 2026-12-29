/* Why each change happened (concept 4.3): every change is matched with the
   event or battle record behind it. A change without one — a characteristic
   that rose without an advance, a skill nobody rolled for — is marked
   `unexplained`. That is a visible marker for everyone, never a block.

   Evidence comes from the warband's chronicle (the app's own action log)
   and its casualty records (the battle protocol), from what the rounds of
   the post-battle sequence booked, and from the history of the lasting
   effects. A piece of evidence that stands for one gain (an advance, a
   result of an injury roll) explains one change; one that did several things
   (Robbed, a place that was found) explains each of them. Some changes need
   none: choices a player makes freely in the post-battle sequence (buying
   and selling gear, hiring, dismissing), names, and the totals that follow
   from everything else. */
import type { GameData } from '../data/types.ts';
import type {
  Casualty,
  EffectEvent,
  FallenRecord,
  LastingEffect,
  LedgerEntry,
  LogEntry,
  Model,
  WarbandState,
  XpEntry,
} from '../state/types.ts';
import type { EffectRoll, Find, PostBattleState } from '../campaign/postbattle.ts';
import type { HeroRoll } from '../warband/injury.ts';
import { casualtyText } from '../rules/casualties.ts';
import { ctxOf } from '../rules/context.ts';
import { casualtiesSince, diffWarbands, injuryResults, type Change, type ChangeKind } from './diff.ts';

/** `payload.cause`: the cause in words, where no entry of the save says it (`eventRef` then names a roll or an effect). */
export interface ReconciledChange extends Change {
  /** `evt:<log id>`, `cas:<casualty id>`, `duty:<round>:<id>` or `effect:<id>`; null without evidence. */
  eventRef: string | null;
  unexplained: boolean;
}

/** Changes that are free choices or follow from others: never unexplained. */
export const FREE_KINDS: ReadonlySet<ChangeKind> = new Set([
  'renamed',
  'gear_added',
  'gear_removed',
  'rare_removed',
  'hired',
  'released',
  'leader',
  'stash_added',
  'stash_removed',
  'perk',
  'wyrd',
  'gold',
  'rating',
  'worth',
]);

export interface Evidence {
  log: LogEntry[];
  casualties?: Casualty[];
  /** What the rounds booked: things found, and rolls that cost a game. */
  finds?: (Find & { round: number })[];
  duties?: { id: string; round: number; uid?: number; outcome: string; text: string }[];
  /** Why a lasting effect came, changed or went, by its number. */
  effects?: ReadonlyMap<number, string>;
  /** What the gold ledger booked: things bought and rare items found by a search. */
  buys?: LedgerEntry[];
  /** Pieces of an item that left who held them, and may so have turned up on another. */
  moves?: ReadonlyMap<string, Move>;
  /** Experience written onto the roster since, with what each point was for. */
  xp?: XpEntry[];
  /** Hired men sent away at the upkeep of a round, and whether that upkeep had been paid. */
  dismissed?: { uid: string; round: number; paid: boolean }[];
}

/** Pieces of one item that were given on: out of the stash, or by warriors (their names). */
export interface Move {
  stash: number;
  from: string[];
  pieces: number;
}

/** The entries of a list the save's schema does not check: anything but records is left out. */
const list = <T>(x: T[] | undefined): T[] => (Array.isArray(x) ? x.filter((e) => e && typeof e === 'object') : []);
const rounds = (s: WarbandState): [number, PostBattleState][] =>
  Object.entries((s.campaign as { postbattle?: Record<string, PostBattleState> } | undefined)?.postbattle ?? {}).map(
    ([r, p]) => [Number(r) || 0, p],
  );
/** The entries of the rounds `before` does not have yet. */
function roundNews<T extends { id: unknown; text: string }>(
  before: WarbandState,
  after: WarbandState,
  of: (p: PostBattleState) => T[] | undefined,
): (T & { round: number })[] {
  const key = (r: number, x: T) => `${r}:${String(x.id)}:${x.text}`;
  const old = new Set(rounds(before).flatMap(([r, p]) => list(of(p)).map((x) => key(r, x))));
  return rounds(after).flatMap(([r, p]) =>
    list(of(p))
      .filter((x) => !old.has(key(r, x)))
      .map((x) => ({ ...x, round: r })),
  );
}

/** A roll in the words of the change list, which names the warrior and the effect itself: "Toughness test failed (rolled 6)". */
const rollWords = (r: EffectRoll): string =>
  /Toughness test (?:passed|failed) \(rolled \d\)/.exec(String(r.text))?.[0] ?? String(r.text).replace(/\.$/, '');

function effectCauses(before: WarbandState, after: WarbandState): Map<number, string> {
  const held = (s: WarbandState): LastingEffect[] =>
    [...s.models, ...(s.hired ?? []), ...(s.dp ?? []), s].flatMap((h) => h.effects ?? []);
  const rolls = roundNews(before, after, (p) => p.effects);
  const rolled = new Map<number, string[]>();
  for (const r of rolls)
    if (r.effectId != null) rolled.set(r.effectId, [...(rolled.get(r.effectId) ?? []), rollWords(r)]);
  const out = new Map([...rolled].map(([id, texts]) => [id, texts.join('; ')]));
  const known = new Map(held(before).map((e) => [e.id, list(e.history).length]));
  for (const e of held(after)) {
    if (out.has(e.id)) continue;
    const news = list(e.history as EffectEvent[] | undefined).slice(known.get(e.id) ?? 0);
    const text = news
      .map((h) => (h.text === 'Added.' ? 'Added on the roster' : String(h.text ?? '').replace(/\.$/, '')))
      .filter(Boolean)
      .join('; ');
    if (text) out.set(e.id, text);
  }
  return out;
}

/** What became free to hand on between the two states: pieces that left the stash or a warrior who lives, less what was sold. */
function movesBetween(before: WarbandState, after: WarbandState): Map<string, Move> {
  const out = new Map<string, Move>();
  const of = (item: string) => out.get(item) ?? out.set(item, { stash: 0, from: [], pieces: 0 }).get(item)!;
  const inStash = (s: WarbandState, item: string) =>
    list(s.stash?.items)
      .filter((x) => x.key === item)
      .reduce((n, x) => n + (Number(x.qty) || 0), 0);
  const pieces = (m: Model | undefined, item: string) => (Number(m?.rare?.[item]?.q) || 0) * (Number(m?.qty) || 1);
  for (const item of new Set(list(before.stash?.items).map((x) => x.key))) {
    if (!item) continue;
    const n = inStash(before, item) - inStash(after, item);
    if (n > 0) {
      of(item).stash += n;
      of(item).pieces += n;
    }
  }
  // what the dead carried is lost with them
  const dead = new Set(
    (after.fallen ?? []).slice((before.fallen ?? []).length).map((f: FallenRecord) => Number(f.m.uid)),
  );
  for (const m of before.models) {
    const now = after.models.find((x) => x.uid === m.uid);
    if (!now && dead.has(m.uid)) continue;
    for (const item of Object.keys(m.rare ?? {})) {
      const n = pieces(m, item) - pieces(now, item);
      if (n <= 0) continue;
      of(item).from.push(m.name || 'another warrior');
      of(item).pieces += n;
    }
  }
  for (const e of newBookings(before, after))
    if (e.kind === 'sell' && e.item && out.has(e.item)) out.get(e.item)!.pieces -= Number(e.qty) || 1;
  return out;
}

const newBookings = (before: WarbandState, after: WarbandState): LedgerEntry[] => {
  const old = new Set(list(before.ledger).map((e) => e.id));
  return list(after.ledger).filter((e) => !old.has(e.id));
};

/** Everything `after` recorded that `before` had not: what can have caused the changes between the two. */
export function evidenceSince(before: WarbandState, after: WarbandState): Evidence {
  const old = new Set((before.campaign?.log ?? []).map((e) => e.id));
  return {
    log: (after.campaign?.log ?? []).filter((e) => !old.has(e.id)),
    casualties: casualtiesSince(before, after),
    finds: roundNews(before, after, (p) => p.finds),
    duties: roundNews(before, after, (p) => p.duties?.rolled),
    effects: effectCauses(before, after),
    buys: newBookings(before, after).filter((e) => e.kind === 'buy' || (e.kind === 'search' && e.found === true)),
    moves: movesBetween(before, after),
    dismissed: rounds(after).flatMap(([round, r]) =>
      (Array.isArray(r.upkeep?.dismissed) ? r.upkeep.dismissed : [])
        .filter((uid) => !rounds(before).some(([x, b]) => x === round && b.upkeep?.dismissed?.includes(uid)))
        .map((uid) => ({ uid, round, paid: !!r.upkeep?.paid?.some((x) => x.uid === uid) })),
    ),
    xp: list(after.campaign?.xp as XpEntry[] | undefined).filter(
      (x) => x.applied && !list(before.campaign?.xp as XpEntry[] | undefined).some((y) => y.id === x.id && y.applied),
    ),
  };
}

/** The changes of a warband from one mark to the next, explained. `fought`: the version confirmed for the battle, if it is a later one than
    the mark – the changes up to it then stand apart (`payload.between`), so that the rest counts from the version the battle's balance counts
    from. The app's preview and the server's mark both ask here. */
export function changesSinceMark(
  data: GameData,
  states: { before: WarbandState; fought?: WarbandState | null; after: WarbandState },
  round: number,
): ReconciledChange[] {
  const part = (a: WarbandState, b: WarbandState) => reconcile(diffWarbands(data, a, b, round), evidenceSince(a, b));
  const { before, fought, after } = states;
  if (!fought) return part(before, after);
  return [
    ...part(before, fought).map((c) => ({
      ...c,
      changeKey: `${c.changeKey}@between`,
      payload: { ...c.payload, between: true },
    })),
    ...part(fought, after),
  ];
}

/** Matches changes with the events and casualty records of the same
    interval (the caller selects them: those of the battle the changes
    follow). */
export function reconcile(changes: Change[], evidence: Evidence): ReconciledChange[] {
  const used = new Set<string>();
  const log = evidence.log ?? [];
  const cas = evidence.casualties ?? [];
  const take = (ref: string) => {
    used.add(ref);
    return ref;
  };
  const findEvent = (pred: (e: LogEntry) => boolean) => {
    const e = log.find((x) => !used.has(`evt:${x.id}`) && pred(x));
    return e ? take(`evt:${e.id}`) : null;
  };
  const findCas = (pred: (c: Casualty) => boolean) => {
    const c = cas.find((x) => !used.has(`cas:${x.id}`) && pred(x));
    return c ? take(`cas:${c.id}`) : null;
  };
  const d = (e: LogEntry) => (e.data ?? {}) as Record<string, unknown>;
  const hurt = cas.filter((c) => c.result === 'injured').map((c) => [c, injuryResults(c)] as const);
  /** One result of an injury roll; a record of the old app names one without its rolls. */
  const findResult = (
    uid: number | null,
    is: (r: HeroRoll) => boolean,
    old: (code: string) => boolean = () => true,
  ) => {
    for (const [c, rs] of hurt) {
      if (c.victim.uid !== uid) continue;
      const i = rs.findIndex((r, n) => is(r) && !used.has(`cas:${c.id}/${n}`));
      if (i >= 0) {
        used.add(`cas:${c.id}/${i}`);
        return `cas:${c.id}`;
      }
      if (!rs.length && old(String(c.code ?? '')) && !used.has(`cas:${c.id}`)) return take(`cas:${c.id}`);
    }
    return null;
  };
  /** The place found in a round: the last one entered, as an earlier one was taken back. */
  const placeOf = (round: unknown) => {
    const e = log.findLast((x) => x.type === 'explore' && d(x).round === round && x.text.startsWith('Found a place'));
    return e ? `evt:${e.id}` : null;
  };
  const taken = new Map<unknown, number>();
  /** The place an item was found at: as many pieces as were found, for the stash and for who took it from there. */
  const foundItem = (names: unknown[], qty: number, to: string) => {
    const f = (evidence.finds ?? []).find(
      (x) =>
        x.kind === 'item' &&
        x.source.startsWith('location:') &&
        names.some((n) => typeof n === 'string' && n.toLowerCase() === x.item?.toLowerCase()) &&
        (taken.get(`${to}:${x.round}:${x.id}`) ?? 0) < (Number(x.qty) || 1),
    );
    if (!f) return null;
    const k = `${to}:${f.round}:${f.id}`;
    taken.set(k, (taken.get(k) ?? 0) + qty);
    return placeOf(f.round);
  };

  /* A purchase or a search explains as many pieces as it brought, once for the stash and once for who was handed them out of it. */
  const bought = new Map<string, number>();
  const purchase = (item: unknown, uid: number | null, qty: number, to: string) => {
    const open = (evidence.buys ?? []).filter(
      (e) => e.item === item && (bought.get(`${to}:${e.id}`) ?? 0) < (Number(e.qty) || 1),
    );
    const e = open.find((x) => x.uid === uid) ?? open[0];
    if (!e) return null;
    bought.set(`${to}:${e.id}`, (bought.get(`${to}:${e.id}`) ?? 0) + qty);
    const paid = `${Math.abs(e.amount)} gc`;
    return {
      ref: `ledger:${e.id}:${uid ?? 'stash'}`,
      cause: `${e.text} (${e.kind === 'search' ? `search, ${paid}` : paid})`,
    };
  };
  /* What left the stash or another warrior was handed on, as far as the pieces go. */
  const handed = new Map<string, number>();
  const move = (item: unknown, uid: number | null, qty: number) => {
    const m = evidence.moves?.get(String(item));
    if (!m || (handed.get(String(item)) ?? 0) + qty > m.pieces) return null;
    handed.set(String(item), (handed.get(String(item)) ?? 0) + qty);
    return {
      ref: `move:${String(item)}:${uid}`,
      cause: m.stash > 0 ? 'Given from the stash' : `Passed on by ${m.from.join(', ')}`,
    };
  };

  /** Where experience came from, one line each, when it was more than the battle or more than one booking: what the battle gave (with what
      for), each place that gave some, each injury that taught him. Null: the chronicle's one entry says it all. */
  const experienceCauses = (uid: number | string | null, events: LogEntry[], gained: number): string[] | null => {
    const points = (evidence.xp ?? []).filter((x) =>
      typeof uid === 'string' ? x.hireUid === uid : x.hireUid === undefined && x.uid === uid,
    );
    const places = (evidence.finds ?? []).filter((f) => f.kind === 'exp' && f.uid === uid);
    const fromPlace = (x: XpEntry) => places.find((f) => f.xpId === x.id);
    if (events.length < 2 && !points.some(fromPlace)) return null;
    const battle = points.filter((x) => !fromPlace(x));
    const injuries = events.filter((e) => e.type === 'injury');
    const sum = points.reduce((n, x) => n + x.amount, 0) + injuries.reduce((n, e) => n + earned(e), 0);
    if (sum !== gained) return events.map((e) => e.text);
    return [
      ...(battle.length
        ? [
            `Battle: +${battle.reduce((n, x) => n + x.amount, 0)} (${[...new Set(battle.map((x) => x.reason))].join(', ')})`,
          ]
        : []),
      ...points.filter(fromPlace).map((x) => {
        const f = fromPlace(x)!;
        const found = log.findLast(
          (e) => e.type === 'explore' && d(e).round === f.round && /^Found a place: /.test(e.text),
        );
        const place = found ? found.text.replace(/^Found a place: |\.$/g, '') : 'Exploration';
        return `+${x.amount} ${place}: ${x.reason}`;
      }),
      ...injuries.map((e) => e.text),
    ];
  };

  const out: ReconciledChange[] = changes.map((c) => ({ ...c, eventRef: null, unexplained: false }));
  for (const c of out) {
    const p = c.payload;
    let ref: string | null = null;
    /** A Hired Sword is known by his record's number, any other by his own. */
    const who = c.hireUid ?? c.uid;
    /** His own, or that of the group he was promoted out of: what it earned before counts for both. */
    const his = (e: LogEntry) => d(e).uid === who;
    const ofGroup = (e: LogEntry) => p.fromUid != null && d(e).uid === p.fromUid;
    switch (c.kind) {
      case 'recruited':
        ref = findEvent((e) => e.type === 'recruit' && d(e).uid === c.uid);
        break;
      case 'promoted':
        ref = findEvent((e) => e.type === 'promote' && d(e).uid === c.uid);
        break;
      case 'died':
        ref = c.hireUid
          ? findCas((x) => x.victim.hireUid === c.hireUid && x.result === 'dead')
          : (findCas((x) => x.victim.uid === c.uid && x.result === 'dead') ??
            findEvent((e) => e.type === 'death' && d(e).uid === c.uid));
        break;
      case 'recovered':
        ref = cas.some((x) => x.id === p.casualty) ? `cas:${p.casualty}` : null;
        break;
      case 'released': {
        const gone = c.hireUid ? (evidence.dismissed ?? []).find((x) => x.uid === c.hireUid) : undefined;
        if (!gone) break;
        ref = `upkeep:${gone.round}:${gone.uid}`;
        const owed = !gone.paid && Number(p.upkeep) > 0 ? `, upkeep of ${p.upkeep} gc not paid` : '';
        c.payload = { ...p, cause: `Dismissed after battle ${gone.round}${owed}` };
        break;
      }
      case 'injury':
        if (p.added === false) break;
        ref =
          findResult(c.uid, (r) => LASTING[r.code]?.(r) === p.code || (r.code as string) === p.code) ??
          // the legacy app logged injuries by unit type only
          findEvent((e) => e.type === 'injury' && (d(e).uid === c.uid || (d(e).uid == null && d(e).uid_def != null)));
        break;
      case 'stat': {
        // a Hired Sword's advances are not written into the chronicle: his experience says whether one was due
        if (p.earned) {
          ref = `advance:${c.changeKey}`;
          break;
        }
        // one advance per point gained; a fall has no advance behind it.
        // Once no advance is left, none will be: the search stops there, so a
        // crafted gain of 1e15 costs no more than the log is long (INPUT-1).
        const gained = Number(p.after) - Number(p.before);
        if (gained <= 0) break;
        const refs = log
          .filter((e) => e.type === 'advance' && ofGroup(e) && d(e).stat === p.stat)
          .map((e) => `evt:${e.id}`)
          .slice(0, Math.min(gained, log.length));
        while (refs.length < gained) {
          const r = findEvent((e) => e.type === 'advance' && his(e) && d(e).stat === p.stat);
          if (!r) break;
          refs.push(r);
        }
        ref = refs.length === gained ? (refs[0] as string) : null;
        break;
      }
      case 'skill':
        if (p.added !== false)
          ref = p.earned
            ? `advance:${c.changeKey}`
            : findEvent((e) => e.type === 'advance' && d(e).uid === who && d(e).skill === p.skill);
        break;
      case 'spell':
        if (p.added !== false)
          ref = p.earned
            ? `advance:${c.changeKey}`
            : findEvent((e) => e.type === 'advance' && d(e).uid === who && d(e).spell === p.spell);
        break;
      case 'rare_added': {
        const n = Number(p.after) - Number(p.before);
        ref =
          findEvent((e) => e.type === 'item' && d(e).uid === c.uid && d(e).item === p.item) ??
          foundItem([p.itemEn, p.item], n, 'warrior');
        const how = ref ? null : (purchase(p.item, c.uid, n, 'warrior') ?? move(p.item, c.uid, n));
        if (how) {
          ref = how.ref;
          c.payload = { ...p, cause: how.cause };
        }
        break;
      }
      case 'stash_added': {
        const n = Number(p.after) - Number(p.before);
        ref = foundItem([p.itemEn, p.item], n, 'stash');
        const how = ref ? null : purchase(p.item, null, n, 'stash');
        if (how) {
          ref = how.ref;
          c.payload = { ...p, cause: how.cause };
        }
        break;
      }
      case 'perk':
        if (p.state === 'won') ref = placeOf(p.round);
        break;
      case 'wyrd': {
        // the shards found and those sold, each as its round wrote it down
        const news = (evidence.finds ?? []).filter((f) => f.kind === 'wyrd' || f.source === 'wyrdstone');
        if (!news.length) break;
        ref = `find:${news[0]!.round}:${news[0]!.id}`;
        c.payload = {
          ...p,
          cause: news
            .map((f) => f.text)
            .join('\n')
            .slice(0, 500),
        };
        break;
      }
      case 'gear_removed':
      case 'rare_removed': {
        const e = log.find(
          (x) =>
            x.type === 'injury' &&
            his(x) &&
            (d(x).cause === 'robbed' || (d(x).cause === 'pit-lost' && p.arms === true)),
        );
        ref = e ? `evt:${e.id}` : null;
        break;
      }
      case 'misses':
        if (Number(p.after) < Number(p.before)) {
          ref = findEvent((e) => e.type === 'missed' && his(e));
          break;
        }
        ref = findResult(
          c.uid,
          (r) => r.code === '35' || ((r.code === '23' || r.code === '25') && r.d6 !== 1),
          (code) => ['23', '25', '35'].includes(code),
        );
        if (!ref) {
          const f = (evidence.finds ?? []).find((x) => x.act === 'miss' && x.uid === c.uid);
          if (f) ref = placeOf(f.round);
        }
        if (!ref) {
          const r = (evidence.duties ?? []).find((x) => x.uid === c.uid && x.outcome === 'misses');
          if (r) {
            ref = `duty:${r.round}:${r.id}`;
            c.payload = { ...p, cause: String(r.text) };
          }
        }
        break;
      case 'captive': {
        // the way home is told by its own entry; a capture by the injury roll it came from
        const e =
          p.heldBy == null ? null : findEvent((x) => x.type === 'injury' && his(x) && /returns with/.test(x.text));
        ref = e ?? (p.casualty != null && cas.some((x) => x.id === p.casualty) ? `cas:${p.casualty}` : null);
        break;
      }
      case 'effect': {
        // one that ended by itself with the battle has its entry in the chronicle
        if (p.added === false) ref = findEvent((e) => e.type === 'effect-end' && Number(d(e).effect) === Number(p.id));
        if (ref) break;
        const why = evidence.effects?.get(Number(p.id));
        if (why) {
          ref = `effect:${p.id}`;
          c.payload = { ...p, cause: why.slice(0, 500) };
        }
        break;
      }
      case 'experience': {
        const gained = Number(p.gained);
        if (gained <= 0) break;
        // what the battle awarded, as applied from the held experience
        const xs = log.filter((e) => earned(e) > 0 && (ofGroup(e) || (his(e) && !used.has(`evt:${e.id}`))));
        const sum = xs.reduce((a, e) => a + earned(e), 0);
        if (xs.length && sum >= gained) {
          for (const e of xs) if (his(e)) used.add(`evt:${e.id}`);
          ref = `evt:${(xs.find(his) ?? (xs[0] as LogEntry)).id}`;
          const lines = p.fromUid == null ? experienceCauses(who, xs, gained) : null;
          if (lines) c.payload = { ...p, cause: lines.join('\n').slice(0, 500) };
        }
        break;
      }
      case 'group_size': {
        // a smaller group is explained by its deaths and its promotions
        const lost = Number(p.before) - Number(p.after);
        if (lost > 0) {
          const accounted = out.filter(
            (x) =>
              (x.kind === 'died' && x.uid === c.uid) ||
              (x.kind === 'promoted' && x.payload.fromUid === c.uid && x.uid !== c.uid),
          ).length;
          if (accounted >= lost) {
            c.eventRef = null;
            continue;
          }
        }
        ref = lost < 0 ? findEvent((e) => e.type === 'recruit' && d(e).uid === c.uid) : null;
        break;
      }
      case 'district':
        ref = findEvent((e) => e.type === 'district' && d(e).district === p.district);
        break;
      default:
        break;
    }
    c.eventRef = ref;
    c.unexplained = ref == null && !FREE_KINDS.has(c.kind);
  }
  // a new leader, because the old one is gone
  for (const c of out)
    if (c.kind === 'leader')
      c.eventRef = out.find((x) => x.uid === c.payload.beforeUid && x.kind === 'died')?.eventRef ?? null;
  return out;
}

/** The injury a result leaves on the roster, where its key is not the chart's. */
const LASTING: Partial<Record<string, (r: HeroRoll) => string | null>> = {
  '23': (r) => (r.d6 === 1 ? '23a' : null),
  '24': (r) => (Number(r.d6) <= 3 ? '24a' : '24b'),
  '25': (r) => (r.d6 === 1 ? '25a' : null),
};

/** The experience an entry of the chronicle stands for: what a battle awarded, or an injury that taught him something. */
function earned(e: LogEntry): number {
  if (e.type === 'xp') return Number(e.data?.gained) || 0;
  if (e.type !== 'injury') return 0;
  if (e.data?.cause === 'pit-won') return 2;
  return e.text.includes('Survives Against the Odds') ? 1 : 0;
}

/** Changes that ask for the player's own words ("Sir Honnung +1 WS — what
    happened?"): the ones a story is made of, not routine experience,
    shopping or totals. */
export const STORY_KINDS: ReadonlySet<ChangeKind> = new Set([
  'recruited',
  'died',
  'released',
  'promoted',
  'stat',
  'skill',
  'spell',
  'injury',
  'captive',
  'effect',
  'rare_added',
  'hired',
  'district',
]);

/** What the player wrote about a change, and the key it lies under (the change's own where nothing is written: that is where to write).
    A capture and its end were keyed apart once (`held`, `settled`), so the words of a capture that was over before the next mark are read
    from either. */
export function explanationOf(
  explain: Record<string, string> | undefined,
  c: { kind: string; changeKey: string; payload: Record<string, unknown> },
): { key: string; text: string } {
  const keys = [c.changeKey];
  if (c.kind === 'captive' && c.payload.heldBy == null)
    keys.push(
      c.changeKey.replace(/:captive:(held|settled)/, (_, k) => `:captive:${k === 'held' ? 'settled' : 'held'}`),
    );
  for (const key of keys) {
    const text = String(explain?.[key] ?? '').trim();
    if (text) return { key, text };
  }
  return { key: c.changeKey, text: '' };
}

/** The cause a change was matched with, in words: its own, or from the save it was found in; null without one. */
export function causeOf(
  data: GameData | null,
  s: WarbandState | null,
  c: { eventRef: string | null; payload: Record<string, unknown> },
): string | null {
  if (c.payload.cause) return String(c.payload.cause);
  const ref = c.eventRef;
  if (!ref || !s) return null;
  const [type, id] = ref.split(':');
  if (type === 'evt') return (s.campaign?.log ?? []).find((e) => String(e.id) === id)?.text ?? null;
  if (type === 'cas') {
    const cas = (s.campaign?.casualties ?? []).find((x) => String(x.id) === id);
    return cas && data ? casualtyText(ctxOf(data, s), cas) : null;
  }
  return null;
}

/** Story changes still without an explanation (`story.explain[changeKey]`). */
export function missingExplanations(changes: Change[], explain: Record<string, string> | undefined): Change[] {
  return changes.filter((c) => STORY_KINDS.has(c.kind) && !explanationOf(explain, c).text);
}
