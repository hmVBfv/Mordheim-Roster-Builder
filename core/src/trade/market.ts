/* Trading after the first battle (V4–V6, docs/behaviour-changes.md "V4 bis
   V7"). New logic, not a port of the Roster Builder.

   Sources: Mordheim rulebook p. 46, 79 and 104–105; the Ultimate FAQ 10.1
   errata to the post-battle sequence (steps 6, 8 and 9); mordheimer.net
   *Campaigns* and *Trading*. Rob's decisions of 29.09.2026 are cited where
   they apply.

   Items are named as the rosters name them: a common item by its German
   list name (`m.eq`), a rare one by its catalogue key (`m.rare`). A
   henchman group is always equipped alike, so an item of a group is one
   piece per man. The first dagger of a warrior is his free one and stays
   with him. */
import type { CatalogItem, EquipmentEntry, UnitDef } from '../data/types.ts';
import type { Model, RareHolding, StashItem, WarbandState } from '../state/types.ts';
import { ctxOf, type Ctx } from '../rules/context.ts';
import { rareRollBonuses } from '../rules/districts.ts';
import { catalogAllowed, rareEligibleItems, rareEntryCost } from '../rules/equipment.ts';
import { isVanillaOnly, itemIsVanilla } from '../rules/settings.ts';
import { eqListFor, isUpgrade, stripParen, unitDef, unitGear, warbandDef } from '../rules/lookup.ts';
import { adjPrice, catalogDefaultPaid } from '../rules/pricing.ts';
import { memberCount } from '../rules/profile.ts';
import { enItem } from '../export/rulesText.ts';
import { dismissMember, removeUnit, trimUpgrades } from '../warband/roster.ts';
import { unhireDP, unhireHS } from '../warband/hiring.ts';
import { findModel, rememberUids, update, type WarbandDraft } from '../warband/update.ts';
import { bookOn, ensureLedger, keepGold, syncTreasury, tradeLocked } from './ledger.ts';
import { pbRound, satOutSearchBlock } from '../campaign/postbattle.ts';

/** Where an item is: a warrior (model uid) or the warband's stash. */
export type Holder = number | 'stash';

/** An item: its key, and whether it is a rare catalogue item. */
export interface Goods {
  key: string;
  rare: boolean;
}

export interface Verdict {
  ok: boolean;
  reason: string;
}

const FREE_DAGGER = '(1. gratis)';

/** "Dolch (1. gratis)" and "Dolch" are one item: a list names the first dagger free, the stash and the chart do not. */
const bare = (key: string): string => key.replace(/\s*\(1\. gratis\)/, '');

const catalogItem = (ctx: Ctx, de: string): CatalogItem | undefined => ctx.data.CATALOG.find((it) => it.de === de);

/** How an item of an equipment list is traded after the first battle (V5):
    common items are bought at any time, rare ones only found by a Hero's
    search. The lists and the price chart name some items differently
    ("Jagdgewehr" is the chart's Hochland long rifle), so a list item is
    matched by its German key, its English name, the part of the chart's
    name in brackets, a brace by its single weapon, and "A/B" by both.
    Whatever matches nothing is `unknown`: the price chart does not list it
    (mounts, kits, warband specials), and the table decides. */
export type TradeKind = { kind: 'common' } | { kind: 'rare'; rarity: number; de: string } | { kind: 'unknown' };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9äöüß]/g, '');

function chartEntry(ctx: Ctx, nm: string): CatalogItem | undefined {
  const byDe =
    ctx.data.CATALOG.find((x) => x.de === nm || x.alias?.includes(nm)) ??
    ctx.data.CATALOG.find((x) => x.de === stripParen(nm));
  if (byDe) return byDe;
  const en = norm(enItem(ctx.data, nm));
  if (!en) return undefined;
  return ctx.data.CATALOG.find((x) => {
    const paren = /\(([^)]+)\)\s*$/.exec(x.en)?.[1] ?? '';
    return norm(x.en) === en || norm(stripParen(x.en)) === en || (paren && norm(paren) === en);
  });
}

export function tradeKind(ctx: Ctx, nm: string): TradeKind {
  const of = (it: CatalogItem | undefined): TradeKind | null => {
    if (!it) return null;
    const r = /Rare\s+(\d+)/.exec(it.rare ?? '');
    return r
      ? { kind: 'rare', rarity: Number(r[1]), de: it.de }
      : /Common/i.test(it.rare ?? '')
        ? { kind: 'common' }
        : null;
  };
  const direct = of(chartEntry(ctx, nm));
  if (direct) return direct;
  const en = enItem(ctx.data, nm);
  const brace = /^brace of (.+?)s$/i.exec(en);
  if (brace) {
    const single = ctx.data.CATALOG.find((x) => norm(x.en) === norm(brace[1]!));
    const k = of(single);
    if (k) return k;
  }
  if (nm.includes('/')) {
    const parts = nm.split('/').map((p) => of(chartEntry(ctx, p.trim())));
    if (parts.every((k) => k?.kind === 'common')) return { kind: 'common' };
    const rare = parts.find((k) => k?.kind === 'rare');
    if (rare) return rare;
  }
  return { kind: 'unknown' };
}

/** The English name of an item, as the screens show it. */
export function goodsName(ctx: Ctx, g: Goods): string {
  return g.rare ? (catalogItem(ctx, g.key)?.en ?? enItem(ctx.data, g.key)) : enItem(ctx.data, g.key);
}

function listEntry(ctx: Ctx, def: UnitDef | undefined, key: string): EquipmentEntry | undefined {
  const list = def ? eqListFor(ctx, def) : undefined;
  if (!list) return undefined;
  for (const cat of Object.keys(list)) {
    const e = (list[cat] ?? []).find(([nm]) => nm === key);
    if (e) return e;
  }
  for (const cat of Object.keys(list)) {
    const e = (list[cat] ?? []).find(([nm]) => bare(nm) === bare(key));
    if (e) return e;
  }
  return undefined;
}

/** The name a warrior holds an item under: the one in his own list, else the key as given. */
function heldKey(ctx: Ctx, m: Pick<Model, 'uid_def' | 'eq'>, key: string): string {
  if (m.eq && key in m.eq) return key;
  const own = Object.keys(m.eq ?? {}).find((k) => bare(k) === bare(key));
  if (own) return own;
  const def = unitDef(ctx, m.uid_def);
  const list = def ? eqListFor(ctx, def) : undefined;
  for (const cat of Object.keys(list ?? {})) {
    const e = (list![cat] ?? []).find(([nm]) => bare(nm) === bare(key));
    if (e) return e[0];
  }
  return key;
}

/** Men of a warrior: a henchman group counts each, a Hero is one. */
function menOf(ctx: Ctx, m: Model): number {
  return unitDef(ctx, m.uid_def)?.t === 'hen' ? memberCount(m) : 1;
}

/** What a common item costs now: its price in the warband's lists after
    house rules and districts, else the catalogue price. */
export function commonPrice(ctx: Ctx, key: string): number | null {
  for (const u of warbandDef(ctx)?.units ?? []) {
    const e = listEntry(ctx, u, key);
    if (e) return adjPrice(ctx, key, e[1]);
  }
  const it = catalogItem(ctx, key);
  return it && typeof it.cost === 'number' ? it.cost : null;
}

/** The base price of a rare item: dice prices at their base (Rob,
    29.09.2026: selling one brings half of it). */
export function rareBasePrice(ctx: Ctx, de: string): number {
  return catalogDefaultPaid(ctx, catalogItem(ctx, de));
}

/** What a stash item is. One that was bought here knows its key; one typed
    in by hand has only a name, and is looked up each time – the price chart
    (rare or common), then the warband's lists – so that it can be sold or
    given like any other. Whatever is found nowhere stays a free-text item
    with its name as key: it can be sold for a price the player names. */
export function stashGoods(ctx: Ctx, it: StashItem): Goods {
  if (it.key) return { key: it.key, rare: !!it.rare };
  const name = (it.name ?? '').trim();
  const entry = chartEntry(ctx, name);
  if (entry) return { key: entry.de, rare: /Rare\s+\d/.test(entry.rare ?? '') };
  const en = norm(name);
  for (const u of warbandDef(ctx)?.units ?? []) {
    const list = eqListFor(ctx, u) ?? {};
    for (const cat of Object.keys(list))
      for (const [nm] of list[cat] ?? [])
        if (nm === name || (en && norm(enItem(ctx.data, nm)) === en)) return { key: nm, rare: false };
  }
  return { key: name, rare: false };
}

const sameGoods = (c: Ctx, it: StashItem, g: Goods): boolean => {
  const x = stashGoods(c, it);
  return bare(x.key) === bare(g.key) && x.rare === g.rare;
};

/** Pieces of an item a holder can part with. */
export function piecesHeld(ctx: Ctx, from: Holder, g: Goods): number {
  if (from === 'stash') {
    return (ctx.s.stash?.items ?? [])
      .filter((it) => sameGoods(ctx, it, g))
      .reduce((n, it) => n + (Number(it.qty) || 0), 0);
  }
  const m = findModel(ctx.s, from);
  if (!m) return 0;
  const hk = g.rare ? g.key : heldKey(ctx, m, g.key);
  const perMan = g.rare
    ? Number(m.rare?.[g.key]?.q) || 0
    : Math.max(0, (Number(m.eq?.[hk]) || 0) - (hk.includes(FREE_DAGGER) ? 1 : 0));
  return perMan * menOf(ctx, m);
}

/** Pieces a warrior needs to take one of an item: one per man. */
export function piecesNeeded(ctx: Ctx, to: Holder): number {
  if (to === 'stash') return 1;
  const m = findModel(ctx.s, to);
  return m ? menOf(ctx, m) : 0;
}

/** A `notWb` entry of the catalogue may name units of a warband ('key/unit,unit'): the Merchant Caravans' Warhorse is for the Knights Vanguard alone.
    New logic of the trading rules – the legacy `catalogAllowed` knows whole warbands only, so the parity of `rareEligibleItems` is untouched. */
export function keptFromUnit(ctx: Ctx, it: CatalogItem, m: Model): boolean {
  return (it.only?.notWb ?? []).some((e) => {
    const [k = '', units] = e.split('/');
    return !!units && k === (ctx.s.wb ?? '') && units.split(',').includes(m.uid_def);
  });
}

/** May this warrior carry the item? Weapons and armour from his own list;
    rare items by the catalogue rule; equipment only Heroes may have. Hired
    Swords are not models and never get here (they take no equipment). The
    weapon limits stay a warning of the roster, as in the Roster Builder. */
export function canReceive(ctx: Ctx, to: Holder, g: Goods): Verdict {
  if (to === 'stash') return { ok: true, reason: '' };
  const m = findModel(ctx.s, to);
  if (!m) return { ok: false, reason: 'not in the roster' };
  const def = unitDef(ctx, m.uid_def);
  if (!def || !def.eq) return { ok: false, reason: 'carries no equipment' };
  const hero = def.t === 'hero' || !!m.promoted;
  if (!g.rare) {
    const e = listEntry(ctx, def, g.key);
    if (!e) return { ok: false, reason: `not in the equipment list of a ${def.name}` };
    // (entries of another variant are not in the list at all: eqListFor)
    if (e[2]?.heroes && !hero) return { ok: false, reason: 'for Heroes only' };
    if (e[2]?.freeOnly) return { ok: false, reason: 'only the free dagger' };
    return { ok: true, reason: '' };
  }
  const it = catalogItem(ctx, g.key);
  if (!it) return { ok: false, reason: 'not in the catalogue' };
  if (isUpgrade(ctx.data, g.key)) return { ok: false, reason: 'a weapon upgrade stays with its weapon' };
  if (isVanillaOnly(ctx.s) && !itemIsVanilla(it))
    return { ok: false, reason: 'not in the rulebook, and this warband plays Vanilla Mordheim' };
  if (!catalogAllowed(ctx, it, m) || keptFromUnit(ctx, it, m))
    return { ok: false, reason: 'kept for other warbands or warriors' };
  if (!rareEligibleItems(ctx, m).some((x) => x.de === g.key))
    return { ok: false, reason: `nothing of this kind in the equipment of a ${def.name}` };
  return { ok: true, reason: '' };
}

/* ---- moving pieces in a draft ---- */

function stashItems(d: WarbandDraft): StashItem[] {
  d.stash = d.stash ?? { wyrd: 0, gold: 0, items: [] };
  d.stash.items = d.stash.items ?? [];
  return d.stash.items as StashItem[];
}

function intoStash(d: WarbandDraft, c: Ctx, g: Goods, qty: number, paid: number | undefined): void {
  if (qty <= 0) return;
  const items = stashItems(d);
  const ex = items.find((it) => sameGoods(c, it, g) && (it.paid ?? null) === (paid ?? null));
  if (ex) {
    ex.qty += qty;
    return;
  }
  const it: StashItem = { name: goodsName(c, g), qty, key: g.key };
  if (g.rare) it.rare = true;
  if (paid != null) it.paid = paid;
  items.push(it);
}

/** Takes pieces out of the stash, oldest first; returns what each cost. */
function outOfStash(d: WarbandDraft, c: Ctx, g: Goods, qty: number): number[] {
  const items = stashItems(d);
  const paid: number[] = [];
  for (let i = 0; i < items.length && paid.length < qty;) {
    const it = items[i]!;
    if (!sameGoods(c, it, g)) {
      i++;
      continue;
    }
    const take = Math.min(it.qty, qty - paid.length);
    for (let k = 0; k < take; k++) paid.push(Number(it.paid) || 0);
    it.qty -= take;
    if (it.qty <= 0) items.splice(i, 1);
    else i++;
  }
  return paid;
}

/** Takes every tradeable piece from a warrior; returns pieces and what one
    cost (rare items keep their paid price). */
function outOfWarrior(d: WarbandDraft, c: Ctx, uid: number, g: Goods): { pieces: number; paid: number | undefined } {
  const m = findModel(d, uid);
  if (!m) return { pieces: 0, paid: undefined };
  const men = menOf(c, m as Model);
  if (g.rare) {
    const r = m.rare?.[g.key];
    const q = Number(r?.q) || 0;
    if (!q) return { pieces: 0, paid: undefined };
    const paid = Number(r?.paid) || 0;
    delete m.rare![g.key];
    return { pieces: q * men, paid };
  }
  const hk = heldKey(c, m as Model, g.key);
  const have = Number(m.eq?.[hk]) || 0;
  const keep = hk.includes(FREE_DAGGER) ? Math.min(1, have) : 0;
  const q = have - keep;
  if (q <= 0) return { pieces: 0, paid: undefined };
  if (keep) m.eq![hk] = keep;
  else delete m.eq![hk];
  return { pieces: q * men, paid: commonPrice(c, hk) ?? undefined };
}

/** Gives a warrior one more of an item per man. */
function toWarrior(d: WarbandDraft, c: Ctx, uid: number, g: Goods, paid: number | undefined): void {
  const m = findModel(d, uid);
  if (!m) return;
  if (g.rare) {
    m.rare = m.rare ?? {};
    const r: RareHolding = m.rare[g.key] ?? { q: 0 };
    r.q = (Number(r.q) || 0) + 1;
    if (paid != null) r.paid = paid;
    m.rare[g.key] = r;
    return;
  }
  m.eq = m.eq ?? {};
  const key = heldKey(c, m as Model, g.key);
  m.eq[key] = (Number(m.eq[key]) || 0) + 1;
}

/* ---- the Trading Post ---- */

/** Why a trade cannot happen now: before the first battle the warband buys
    from its lists (as in the Roster Builder), afterwards only here. */
function closed(ctx: Ctx): string | null {
  return tradeLocked(ctx) ? null : 'before its first battle the warband buys from its lists';
}

export interface Trade {
  state: WarbandState;
  ok: boolean;
  reason: string;
}
const refuse = (ctx: Ctx, reason: string): Trade => ({ state: ctx.s, ok: false, reason });

/** Buys a common item for a warrior (one per man) or `qty` pieces for the
    stash, at its price now or the price given. Booked in the ledger. */
export function buyItem(ctx: Ctx, to: Holder, key: string, opts: { qty?: number; price?: number } = {}): Trade {
  const why = closed(ctx);
  if (why) return refuse(ctx, why);
  const g: Goods = { key, rare: false };
  if (tradeKind(ctx, key).kind === 'rare') return refuse(ctx, "a rare item: only a Hero's search finds it");
  const v = canReceive(ctx, to, g);
  if (!v.ok) return refuse(ctx, v.reason);
  const each = opts.price ?? commonPrice(ctx, key);
  if (each == null) return refuse(ctx, 'no price is known for it');
  const pieces = to === 'stash' ? Math.max(1, Math.round(Number(opts.qty) || 1)) : piecesNeeded(ctx, to);
  const s0 = ensureLedger(ctx);
  const state = update(ctxOf(ctx.data, s0), (d, c) => {
    if (to === 'stash') intoStash(d, c, g, pieces, each);
    else toWarrior(d, c, to, g, each);
    bookOn(d, c, 'buy', -each * pieces, {
      text: `Bought ${goodsName(c, g)}${pieces > 1 ? ` ×${pieces}` : ''}`,
      uid: to === 'stash' ? undefined : to,
      item: key,
      qty: pieces,
    });
  });
  return { state, ok: true, reason: '' };
}

/** What selling brings by default (Rob, 29.09.2026): half the price that
    applies now – for a rare item with a dice price, half its base price –
    for all pieces together, rounded down, but at least 1 gc. */
export function sellPrice(ctx: Ctx, g: Goods, pieces: number, paid?: number): number {
  if (pieces <= 0) return 0;
  const each = g.rare
    ? rareBasePrice(ctx, g.key) || Number(paid) || 0
    : (commonPrice(ctx, g.key) ?? (Number(paid) || 0));
  return Math.max(1, Math.floor((each * pieces) / 2));
}

/** Sells an item: everything a warrior has of it (a group sells its pieces
    together), or `qty` pieces from the stash. The price is proposed by
    sellPrice and may be changed (Haggle, Trade). */
export function sellItem(ctx: Ctx, from: Holder, g: Goods, opts: { qty?: number; price?: number } = {}): Trade {
  const why = closed(ctx);
  if (why) return refuse(ctx, why);
  const have = piecesHeld(ctx, from, g);
  if (!have) return refuse(ctx, 'there is nothing of it to sell');
  // free text the chart does not know has no price of its own: the player names it
  if (
    from === 'stash' &&
    opts.price == null &&
    !g.rare &&
    commonPrice(ctx, g.key) == null &&
    !(ctx.s.stash?.items ?? []).some((it) => sameGoods(ctx, it, g) && Number(it.paid) > 0)
  )
    return refuse(ctx, 'no price is known for it');
  const s0 = ensureLedger(ctx);
  let sold = 0,
    price = 0;
  const state = update(ctxOf(ctx.data, s0), (d, c) => {
    let paid: number | undefined;
    if (from === 'stash') {
      const ps = outOfStash(d, c, g, Math.min(have, Math.max(1, Math.round(Number(opts.qty) || have))));
      sold = ps.length;
      paid = ps[0];
    } else {
      const out = outOfWarrior(d, c, from, g);
      sold = out.pieces;
      paid = out.paid;
    }
    price = opts.price != null ? Math.max(0, Math.round(opts.price)) : sellPrice(c, g, sold, paid);
    bookOn(d, c, 'sell', price, {
      text: `Sold ${goodsName(c, g)}${sold > 1 ? ` ×${sold}` : ''}`,
      uid: from === 'stash' ? undefined : from,
      item: g.key,
      qty: sold,
    });
  });
  return { state, ok: true, reason: '' };
}

/** What a piece of a unit's starting gear brings: half the price of the item in the catalogue (Rob, 2.11.2026: "only for half the price" –
    the piece was in the price of the man), for all the pieces of a group together, rounded down, at least 1 gc; null when the catalogue
    knows no price (a rifle, firepots, a leaf coat), and the player names it. */
function startGearEach(ctx: Ctx, piece: string): number | null {
  const norm = (x: string) => x.trim().toLowerCase();
  const it = ctx.data.CATALOG.find((x) => norm(x.en) === norm(piece) || norm(x.de) === norm(piece));
  return it ? (commonPrice(ctx, it.de) ?? (rareBasePrice(ctx, it.de) || null)) : null;
}

/** What the piece would bring now, for all the men of the unit: null when the catalogue knows no price. */
export function startGearPrice(ctx: Ctx, uid: number, piece: string): number | null {
  const each = startGearEach(ctx, piece);
  return each == null ? null : Math.max(1, Math.floor((each * piecesNeeded(ctx, uid)) / 2));
}

/** Sells a piece of what a unit starts with (the Lustrian Reavers' Heroes: "Starts with …"): from the first battle on, as any trade, for
    half its price or the price given. The man no longer carries it; the kinds of gear his unit starts with stay what he may look for.
    A group sells it for all its men. */
export function sellStartGear(ctx: Ctx, uid: number, piece: string, opts: { price?: number } = {}): Trade {
  const why = closed(ctx);
  if (why) return refuse(ctx, why);
  const m = findModel(ctx.s, uid);
  if (!m || !unitGear(ctx, m).includes(piece)) return refuse(ctx, 'he does not carry it');
  const men = piecesNeeded(ctx, uid);
  const each = startGearEach(ctx, piece);
  if (each == null && opts.price == null) return refuse(ctx, 'no price is known for it');
  const s0 = ensureLedger(ctx);
  const state = update(ctxOf(ctx.data, s0), (d, c) => {
    const dm = findModel(d, uid);
    if (!dm) return;
    dm.gearSold = [...(dm.gearSold ?? []), piece];
    const price = opts.price != null ? Math.max(0, Math.round(opts.price)) : (startGearPrice(c, uid, piece) ?? 0);
    bookOn(d, c, 'sell', price, { text: `Sold ${piece}${men > 1 ? ` ×${men}` : ''}`, uid, item: piece, qty: men });
  });
  // an upgrade that sat on the weapon goes with it
  return { state: trimUpgrades(ctxOf(ctx.data, state), uid), ok: true, reason: '' };
}

/** Reallocates an item (V4, post-battle step 9): from a warrior or the
    stash to another warrior or the stash, without gold; a rare item keeps
    what was paid for it. A group gives up its item for all its men – what
    the receiver does not need goes to the stash – and takes one only when
    there is one for each man. */
export function giveItem(ctx: Ctx, from: Holder, to: Holder, g: Goods): Trade {
  const why = closed(ctx);
  if (why) return refuse(ctx, why);
  if (from === to) return refuse(ctx, 'it is there already');
  const have = piecesHeld(ctx, from, g);
  if (!have) return refuse(ctx, 'there is nothing of it to give');
  const v = canReceive(ctx, to, g);
  if (!v.ok) return refuse(ctx, v.reason);
  const need = piecesNeeded(ctx, to);
  if (to !== 'stash' && from === 'stash' && have < need)
    return refuse(ctx, `the group needs ${need}, one for each man; the stash has ${have}`);
  if (to !== 'stash' && from !== 'stash' && have < need)
    return refuse(ctx, `the group needs ${need}, one for each man`);
  const s0 = ensureLedger(ctx);
  const state = update(ctxOf(ctx.data, s0), (d, c) => {
    let pieces: number, paid: number | undefined;
    if (from === 'stash') {
      const ps = outOfStash(d, c, g, to === 'stash' ? have : need);
      pieces = ps.length;
      paid = ps[0];
    } else {
      ({ pieces, paid } = outOfWarrior(d, c, from, g));
    }
    let left = pieces;
    if (to !== 'stash') {
      toWarrior(d, c, to, g, paid);
      left -= need;
    }
    intoStash(d, c, g, left, paid);
    // no gold moves: what the warband owns changed, gold in hand did not
    syncTreasury(d, c);
  });
  return { state, ok: true, reason: '' };
}

/* ---- searching for rare items ---- */

/** One modifier of the roll to find a rare item. */
export interface SearchModifier {
  label: string;
  value: number;
  source: string;
}

/** The rarity of a catalogue item ("Rare 9" → 9), or null for common items
    and those without a rarity. A pair's own rarity ("Paar Rare 10") is not
    used here. */
export function rarityOf(ctx: Ctx, de: string): number | null {
  const it = catalogItem(ctx, de);
  // a warband that plays Vanilla Mordheim finds only what the rulebook has: the rest is not on offer at all (wish #167)
  if (it && isVanillaOnly(ctx.s) && !itemIsVanilla(it)) return null;
  const m = /Rare\s+(\d+)/.exec(it?.rare ?? '');
  return m ? Number(m[1]) : null;
}

/* Modifiers the rules data states for a warband variant. Each is quoted
   from data/warbands.json; anything else (a Hired Sword, the Merchant's
   reputation, a scenario) is entered by hand as `extra`. */
const VARIANT_MODIFIERS: {
  wb: string;
  sub: string;
  value: number;
  label: string;
  source: string;
  except?: string[];
}[] = [
  { wb: 'merc', sub: 'mari', value: 1, label: 'Marienburg', source: 'Marienburg: "+1 when finding rare items"' },
  {
    wb: 'maraudersofchaos',
    sub: 'norse',
    value: 1,
    label: 'Norse – Reavers',
    source: 'Norse, Reavers: "+1 when searching for rare items"',
  },
  {
    wb: 'maraudersofchaos',
    sub: 'kurgan',
    value: -1,
    label: 'Kurgan – Difficult Customers',
    source: 'Kurgan, Difficult Customers: "−1 when searching for rare items — except Great Axe and Barbed Whip"',
    except: ['Great axe', 'Barbed whip'],
  },
];

/** The modifiers to a Hero's roll for an item; without a Hero (a list before he is chosen) those of the whole warband. */
export function searchModifiers(ctx: Ctx, uid: number | null, de: string): SearchModifier[] {
  const out: SearchModifier[] = [];
  const m = uid == null ? undefined : findModel(ctx.s, uid);
  if (m && (m.skills ?? []).includes('Streetwise'))
    out.push({
      label: 'Streetwise',
      value: 2,
      source: 'Academic skill Streetwise: "+2 to the roll to find rare items"',
    });
  const en = (catalogItem(ctx, de)?.en ?? '').toLowerCase();
  for (const v of VARIANT_MODIFIERS) {
    if (ctx.s.wb !== v.wb || ctx.s.subtype !== v.sub) continue;
    if (v.except?.some((x) => x.toLowerCase() === en)) continue;
    out.push({ label: v.label, value: v.value, source: v.source });
  }
  for (const b of rareRollBonuses(ctx))
    out.push({ label: b.district, value: b.by, source: `${b.district}, controlled: "Add +2 on the rare items roll"` });
  return out;
}

/** P(2D6 ≥ target). */
export function chance2d6(target: number): number {
  let hits = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= target) hits++;
  return hits / 36;
}

export interface SearchOdds {
  rarity: number;
  modifiers: SearchModifier[];
  target: number;
  chance: number;
}

/** What a Hero needs on 2D6 to find an item: its rarity less his modifiers
    (and any `extra` entered by hand). With no Hero, what anyone of the warband
    needs. Null for an item that needs no search. */
export function searchOdds(ctx: Ctx, uid: number | null, de: string, extra = 0): SearchOdds | null {
  const rarity = rarityOf(ctx, de);
  if (rarity == null) return null;
  const modifiers = searchModifiers(ctx, uid, de);
  const target = rarity - modifiers.reduce((s, x) => s + x.value, 0) - (Number(extra) || 0);
  return { rarity, modifiers, target, chance: chance2d6(target) };
}

/** Why a warrior may not search now, or null. One roll per Hero and stage. */
export function searchBlock(ctx: Ctx, uid: number): string | null {
  const why = closed(ctx);
  if (why) return why;
  const m = findModel(ctx.s, uid);
  if (!m) return 'not in the roster';
  // he sits with the other warband (61, "Captured") and cannot look for anything until he is home
  if (m.captive) return 'held captive';
  const def = unitDef(ctx, m.uid_def);
  if (!(def?.t === 'hero' || m.promoted)) return 'only Heroes search for rare items';
  const kept = satOutSearchBlock(ctx, m, pbRound(ctx));
  if (kept) return kept;
  const round = Number(ctx.s.campaign?.round) || 0;
  if ((ctx.s.ledger ?? []).some((e) => e.kind === 'search' && e.uid === uid && (Number(e.round) || 0) === round))
    return 'he has searched after this battle already';
  return null;
}

/** Why a Hero may not search for this item: the reasons of `searchBlock`, or the item is for some warriors only – a Familiar is
    looked for by a Spellcaster, nobody else (#60). Any other rare item is looked for by any Hero (Rob, 24.10.2026). */
export function searchBlockFor(ctx: Ctx, uid: number, de: string): string | null {
  const why = searchBlock(ctx, uid);
  if (why) return why;
  const it = catalogItem(ctx, de);
  const m = findModel(ctx.s, uid);
  if (it?.only && m && !(catalogAllowed(ctx, it, m) && !keptFromUnit(ctx, it, m)))
    return it.only.casters ? 'only a Spellcaster may look for it' : 'kept for other warriors';
  return null;
}

/** Records a Hero's search: found or not. A found item is bought at the
    price paid (dice included) and goes to the stash (post-battle step 6) or
    straight to a warrior who may carry it. */
export function recordSearch(
  ctx: Ctx,
  uid: number,
  de: string,
  result: { found: false } | { found: true; paid: number; to?: Holder },
): Trade {
  const block = searchBlockFor(ctx, uid, de);
  if (block) return refuse(ctx, block);
  const g: Goods = { key: de, rare: true };
  if (!catalogItem(ctx, de)) return refuse(ctx, 'not in the catalogue');
  const to = result.found ? (result.to ?? 'stash') : 'stash';
  if (result.found && to !== 'stash') {
    const v = canReceive(ctx, to, g);
    if (!v.ok) return refuse(ctx, v.reason);
    if (piecesNeeded(ctx, to) !== 1)
      return refuse(ctx, 'a found item goes to one warrior; a group takes it from the stash');
  }
  const s0 = ensureLedger(ctx);
  const state = update(ctxOf(ctx.data, s0), (d, c) => {
    const who = findModel(d, uid);
    const name = goodsName(c, g);
    const hero = who?.name || unitDef(c, String(who?.uid_def))?.name || 'A Hero';
    if (!result.found) {
      bookOn(d, c, 'search', 0, { text: `${hero} looked for ${name} – not found`, uid, item: de, found: false });
      return;
    }
    const paid = Math.max(0, Math.round(result.paid));
    if (to === 'stash') intoStash(d, c, g, 1, paid);
    else toWarrior(d, c, to, g, paid);
    bookOn(d, c, 'search', -paid, { text: `${hero} found ${name}`, uid, item: de, qty: 1, found: true });
  });
  return { state, ok: true, reason: '' };
}

/* ---- leaving the warband after the first battle ---- */

/** Puts everything a warrior carries into the stash, `men` of his men's
    worth (all of a Hero; one man of a group). The free dagger goes with him. */
function gearToStash(d: WarbandDraft, c: Ctx, m: Model, men: number): void {
  for (const key of Object.keys(m.eq ?? {})) {
    const per = Math.max(0, (Number(m.eq![key]) || 0) - (key.includes(FREE_DAGGER) ? 1 : 0));
    intoStash(d, c, { key, rare: false }, per * men, commonPrice(c, key) ?? undefined);
  }
  for (const de of Object.keys(m.rare ?? {})) {
    const r = m.rare![de];
    intoStash(
      d,
      c,
      { key: de, rare: true },
      (Number(r?.q) || 0) * men,
      r?.also?.length ? Math.round(rareEntryCost(r) / (Number(r.q) || 1)) : Number(r?.paid) || 0,
    );
  }
}

/** Lets a warrior go. Before the first battle that is the Roster Builder's
    removal, every gold piece back. Afterwards nothing is refunded: his
    equipment goes to the stash first (Tuomas, "Dismiss Hero Equipment"),
    and gold in hand stays as it is. */
export function dismissWarrior(ctx: Ctx, uid: number): WarbandState {
  if (!tradeLocked(ctx)) return removeUnit(ctx, uid);
  const m0 = findModel(ctx.s, uid);
  if (!m0) return ctx.s;
  const s0 = ensureLedger(ctx);
  return update(ctxOf(ctx.data, s0), (d, c) => {
    const m = findModel(d, uid)!;
    gearToStash(d, c, m as Model, menOf(c, m as Model));
    rememberUids(d);
    d.models = d.models.filter((x) => x.uid !== uid);
    syncTreasury(d, c);
  });
}

/** Lets one man of a group go: after the first battle his share of the
    group's equipment goes to the stash and nothing is refunded. */
export function dismissMan(ctx: Ctx, uid: number, i: number): WarbandState {
  if (!tradeLocked(ctx)) return dismissMember(ctx, uid, i);
  const m0 = findModel(ctx.s, uid);
  if (!m0 || memberCount(m0) <= 1) return ctx.s;
  const s0 = ensureLedger(ctx);
  const withGear = update(ctxOf(ctx.data, s0), (d, c) => {
    gearToStash(d, c, findModel(d, uid) as Model, 1);
  });
  const c1 = ctxOf(ctx.data, withGear);
  return keepGold(c1, dismissMember(c1, uid, i));
}

/** Dismisses a Hired Sword or Dramatis Personae: his upkeep ends; after the
    first battle his hire fee is not refunded. */
export function dismissHire(ctx: Ctx, uid: string, kind: 'hs' | 'dp'): WarbandState {
  const next = kind === 'hs' ? unhireHS(ctx, uid) : unhireDP(ctx, uid);
  if (!tradeLocked(ctx) || next === ctx.s) return next;
  const c0 = ctxOf(ctx.data, ensureLedger(ctx));
  return keepGold(c0, kind === 'hs' ? unhireHS(c0, uid) : unhireDP(c0, uid));
}
