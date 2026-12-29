/* Experience and advancement: experience, stat advances, skills, promotions
   (The Lad's Got Talent), member names, spells and marks, the leader, and
   the same for Hired Swords (legacy app.js incExp … setLeader, addHsAdv …
   addHsSpellFromAdv). Every action returns a new state. */
import { takeManEffects } from '../rules/effects.ts';
import type { StatKey } from '../data/types.ts';
import type { FallenRecord, HireRecord, Model, WarbandState } from '../state/types.ts';
import { houseRules } from '../state/house.ts';
import { ctxOf, type Ctx } from '../rules/context.ts';
import { goldTreasury, modelUnitCost, totalHeroes } from '../rules/costs.ts';
import { enItem } from '../export/rulesText.ts';
import { unitDef } from '../rules/lookup.ts';
import {
  advanceStatus,
  canAdv,
  canBeLeader,
  hsCanAdv,
  isMarauderChief,
  isMarauderSeer,
  lockedSkills,
  magicOfModel,
  memberCount,
  memberName,
  memberNamed,
  memberNumbers,
  setMemberNumbers,
  spellBase,
  talentRerolled,
} from '../rules/profile.ts';
import { logEvent } from './log.ts';
import { findModel, nextModelUid, update, type WarbandDraft } from './update.ts';

const nameOf = (c: Ctx, m: Model) => m.name || unitDef(c, m.uid_def)?.name;

export function incExp(ctx: Ctx, uid: number, delta: number): WarbandState {
  return update(ctx, (d) => {
    const m = findModel(d, uid);
    if (m) m.exp = Math.max(0, (Number(m.exp) || 0) + delta);
  });
}

/** A stat advance, if allowed (henchmen once per stat, racial maxima). */
export function addAdvance(ctx: Ctx, uid: number, stat: StatKey): WarbandState {
  const m0 = findModel(ctx.s, uid);
  if (!m0 || !canAdv(ctx, m0, stat)) return ctx.s;
  return update(ctx, (d, c) => {
    const m = findModel(d, uid) as Model;
    m.adv = m.adv || {};
    m.adv[stat] = ((m.adv[stat] as number) || 0) + 1;
    logEvent(d, 'advance', `${nameOf(c, m)} advanced +1 ${stat}.`, {
      uid: m.uid,
      name: nameOf(c, m),
      uid_def: m.uid_def,
      stat,
      exp: Number(m.exp) || 0,
    });
  });
}

export function removeAdvance(ctx: Ctx, uid: number, stat: StatKey): WarbandState {
  return update(ctx, (d) => {
    const m = findModel(d, uid);
    if (m && m.adv && m.adv[stat]) {
      const v = Number(m.adv[stat]) - 1;
      m.adv[stat] = v;
      if (v <= 0) delete m.adv[stat];
    }
  });
}

/** Learns a skill typed in freely (trimmed; the same skill may be entered again). */
export function addSkill(ctx: Ctx, uid: number, value: string): WarbandState {
  const v = (value || '').trim();
  if (!v) return ctx.s;
  return update(ctx, (d, c) => {
    const m = findModel(d, uid);
    if (!m) return;
    m.skills = m.skills || [];
    m.skills.push(v);
    logEvent(d, 'advance', `${nameOf(c, m)} learned ${v}.`, {
      uid: m.uid,
      name: nameOf(c, m),
      uid_def: m.uid_def,
      skill: v,
      exp: Number(m.exp) || 0,
    });
  });
}

/** Learns a skill chosen from a list (never twice). A skill only an upgraded man may take is refused to the others, and the one an upgrade names
    makes him what it says: the Young'un with Black Orc Blood who learns Proven Warrior counts as a Black Orc – his rules, equipment and skill
    lists – while his profile and price stay the Young'un's (`statsOf`). */
export function addSkillFromList(ctx: Ctx, uid: number, value: string): WarbandState {
  if (!value || value === '—') return ctx.s;
  const m0 = findModel(ctx.s, uid);
  if (!m0 || (m0.skills || []).includes(value) || lockedSkills(ctx, m0).includes(value)) return ctx.s;
  return update(ctx, (d, c) => {
    const m = findModel(d, uid) as Model;
    m.skills = m.skills || [];
    m.skills.push(value);
    const opt = unitDef(c, m.statsOf ?? m.uid_def)?.upgradeOption;
    if (m.upgraded && opt && opt.skill === value && !m.statsOf) {
      m.statsOf = m.uid_def;
      m.uid_def = opt.becomes;
    }
    logEvent(d, 'advance', `${nameOf(c, m)} learned ${value}.`, {
      uid: m.uid,
      name: nameOf(c, m),
      uid_def: m.uid_def,
      skill: value,
      exp: Number(m.exp) || 0,
    });
  });
}

export function removeSkill(ctx: Ctx, uid: number, index: number): WarbandState {
  return update(ctx, (d, c) => {
    const m = findModel(d, uid);
    if (!m || !m.skills) return;
    const [gone] = m.skills.splice(index, 1);
    // without the skill that made him a Black Orc he is the Young'un again
    if (m.statsOf && unitDef(c, m.statsOf)?.upgradeOption?.skill === gone) {
      m.uid_def = m.statsOf;
      delete m.statsOf;
    }
  });
}

/** Buys the upgrade of a unit (Black Orc Blood of the Young'un, 10 gc) for one man, or takes it back. At most `max` men of the warband have it, and one
    who has become what it makes him keeps it. */
export function setUnitUpgrade(ctx: Ctx, uid: number, on: boolean): WarbandState {
  const m0 = findModel(ctx.s, uid);
  const def = m0 ? unitDef(ctx, m0.statsOf ?? m0.uid_def) : undefined;
  if (!m0 || !def?.upgradeOption || !!m0.upgraded === !!on || (on && upgradeBlock(ctx, uid))) return ctx.s;
  if (
    on
      ? ctx.s.models.filter((m) => m.upgraded && (m.statsOf ?? m.uid_def) === def.id).length >= def.upgradeOption.max
      : !!m0.statsOf
  )
    return ctx.s;
  return update(ctx, (d) => {
    const m = findModel(d, uid) as Model;
    if (on) m.upgraded = true;
    else delete m.upgraded;
  });
}

/** A promoted henchman picks two of the warband's Hero skill lists. */
export function togglePromoCat(ctx: Ctx, uid: number, cat: string): WarbandState {
  return update(ctx, (d) => {
    const m = findModel(d, uid);
    if (!m) return;
    m.promoCats = m.promoCats || [];
    const i = m.promoCats.indexOf(cat);
    if (i >= 0) m.promoCats.splice(i, 1);
    else if (m.promoCats.length < 2) m.promoCats.push(cat);
  });
}

/** Names one member of a henchman group; the list stays aligned with the count. */
export function setMemberName(ctx: Ctx, uid: number, i: number, v: unknown): WarbandState {
  return update(ctx, (d) => {
    const m = findModel(d, uid);
    if (!m) return;
    if (!Array.isArray(m.names)) m.names = [];
    while (m.names.length < memberCount(m)) m.names.push('');
    m.names[i] = String(v || '').trim();
    if (m.names.every((x) => !x)) delete m.names;
  });
}

/** Removes one member's name and number and closes the gap; called while he is still counted in `qty`. */
export function dropMember(m: Model, i: number): void {
  const nums = memberNumbers(m);
  nums.splice(i, 1);
  setMemberNumbers(m, nums);
  if (!Array.isArray(m.names)) return;
  m.names.splice(i, 1);
  if (!m.names.some((x) => (x || '').trim())) delete m.names;
}

/** The Lad's Got Talent: member `i` (default: the last) leaves the group as a
    Hero, taking his name with him. Refused at the Hero limit. */
export function promoteHench(ctx: Ctx, uid: number, i?: number | null, text?: string): WarbandState {
  const m0 = findModel(ctx.s, uid);
  if (!m0) return ctx.s;
  if (totalHeroes(ctx) >= (Number(houseRules(ctx.s).heroes) || 6)) return ctx.s;
  return update(ctx, (d, c) => {
    const m = findModel(d, uid) as Model;
    const def = unitDef(c, m.uid_def);
    const idx = i == null ? memberCount(m) - 1 : Number(i) || 0;
    const who = memberName(c, m, idx);
    const named = memberNamed(m, idx);
    let heroUid = m.uid;
    if (memberCount(m) > 1) {
      // what sat on him goes with him, what sits on the whole group he takes along too
      const shared = (m.effects ?? []).filter((e) => e.man == null);
      const own = [...takeManEffects(m, idx), ...shared];
      dropMember(m, idx);
      m.qty = memberCount(m) - 1;
      heroUid = nextModelUid(d);
      d.models.push({
        uid: heroUid,
        uid_def: m.uid_def,
        name: named ? who : m.name ? m.name + ' (Hero)' : (def?.name ?? '') + ' (Hero)',
        exp: Number(m.exp) || 0,
        qty: 1,
        eq: JSON.parse(JSON.stringify(m.eq || {})) as Model['eq'],
        mut: [...(m.mut || [])],
        adv: { ...(m.adv || {}) },
        skills: [...(m.skills || [])],
        inj: [...(m.inj || [])],
        ...(own.length ? { effects: own.map((e) => ({ ...e })) } : {}),
        spells: [...(m.spells || [])],
        miss: Number(m.miss) || 0,
        promoted: true,
        promoCats: def?.promoCatsFixed ? [...def.promoCatsFixed] : [],
      });
    } else {
      for (const e of m.effects ?? []) delete e.man;
      m.promoted = true;
      m.promoCats = def?.promoCatsFixed ? [...def.promoCatsFixed] : m.promoCats || [];
      if (named && !m.name) {
        m.name = who;
        delete m.names;
      }
      // a Hero is not one of a numbered group
      delete m.nums;
    }
    logEvent(d, 'promote', text ?? `${who} was promoted to Hero (The Lad's Got Talent).`, {
      uid: heroUid,
      name: who,
      uid_def: m.uid_def,
      exp: Number(m.exp) || 0,
    });
  });
}

/** The result "The Lad's Got Talent" of the Henchmen table: the promotion, and for the men left behind the mark that the advance they
    still have to take is the re-roll (`rerollAt`: the advances taken then). Refused on that re-roll. */
export function promoteByTalent(ctx: Ctx, uid: number, i?: number | null): WarbandState {
  const m0 = findModel(ctx.s, uid);
  if (!m0 || talentRerolled(ctx, m0)) return ctx.s;
  const st = advanceStatus(ctx, m0);
  const s1 = promoteHench(ctx, uid, i);
  // a promotion the table did not owe (a scenario, a house rule) leaves the next advance as it is
  if (s1 === ctx.s || !st?.due) return s1;
  return update(ctxOf(ctx.data, s1), (d) => {
    const m = findModel(d, uid);
    if (m && !m.promoted) m.rerollAt = st.applied;
  });
}

/** The fallen Heroes whose place this Prospect may take: none for anybody else, none when the warband has all its Heroes, and not those who
    already have an heir. The Prospect's card and the advance sheet offer the place on this, so they agree with `promoteProspect`. */
export function replaceableHeroes(ctx: Ctx, uid: number): FallenRecord[] {
  const m = findModel(ctx.s, uid);
  if (!m || m.promoted || !unitDef(ctx, m.uid_def)?.promotionOnly) return [];
  if (totalHeroes(ctx) >= (Number(houseRules(ctx.s).heroes) || 6)) return [];
  return (ctx.s.fallen ?? []).filter(
    (f) => f.kind === 'hero' && f.heir == null && f.id != null && unitDef(ctx, f.m.uid_def)?.t === 'hero',
  );
}

/** A Prospect takes the place of a fallen Hero ("Promotion Only"; Rob, 3.11.2026). He becomes that Hero – a Conqueror, no longer a Prospect –
    with the rules and the equipment of the Hero. His profile stays the Prospect's, with the advances he made as a henchman (`statsOf`), and his
    experience stays; the fallen Hero's advances are not taken over. What the Prospect carried himself goes to the stash. The fallen Hero's worth
    was lost with his death, so the gear he hands on is not paid for a second time, and the Prospect's own gear is not paid out. Refused for any
    other unit, for a record that is not a Hero of this warband or already has an heir, and at the Hero limit. */
export function promoteProspect(ctx: Ctx, uid: number, fallenId: number, i?: number | null): WarbandState {
  const m0 = findModel(ctx.s, uid);
  const def = m0 ? unitDef(ctx, m0.uid_def) : undefined;
  const rec0 = replaceableHeroes(ctx, uid).find((f) => f.id === fallenId);
  const heroDef = rec0 ? unitDef(ctx, rec0.m.uid_def) : undefined;
  if (!m0 || !def || !rec0 || !heroDef) return ctx.s;
  const idx = i == null ? memberCount(m0) - 1 : Number(i) || 0;
  const who = memberName(ctx, m0, idx);
  const named = memberNamed(m0, idx);
  const fell = rec0.m.name || heroDef.name;
  const s1 = promoteHench(ctx, uid, i, `${who} took the place of ${fell} as a Hero.`);
  if (s1 === ctx.s) return ctx.s;
  const heroUid = s1.models.find((m) => m.promoted && !ctx.s.models.some((o) => o.uid === m.uid))?.uid ?? uid;
  const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
  return update(ctxOf(ctx.data, s1), (d, c) => {
    const h = findModel(d, heroUid) as Model;
    const rec = (d.fallen ?? []).find((f) => f.id === fallenId);
    if (!rec) return;
    d.stash = d.stash || { wyrd: 0, gold: null, items: [] };
    const stash = d.stash;
    stash.items = stash.items ?? [];
    const put = (key: string, qty: number) => {
      if (!(qty > 0)) return;
      const name = enItem(c.data, key);
      const ex = stash.items!.find((it) => it.name === name);
      if (ex) ex.qty += qty;
      else stash.items!.push({ name, qty });
    };
    // his own gear goes to the stash; it is not paid out
    const withOwn = modelUnitCost(c, h);
    for (const [k, q] of Object.entries(h.eq ?? {})) put(k, Number(q) || 0);
    for (const [k, r] of Object.entries(h.rare ?? {})) put(k, Number(r.q) || 0);
    // he is the Hero now; profile and price stay those of the Prospect
    h.statsOf = h.uid_def;
    h.uid_def = rec.m.uid_def;
    // an unnamed man is just the Hero ("Conqueror"), not "Prospect (Hero)"
    if (!named && (!h.name || h.name === def.name || h.name === `${def.name} (Hero)`)) delete h.name;
    h.eq = {};
    h.rare = {};
    h.heirloom = null;
    const bare = modelUnitCost(c, h);
    if (withOwn > bare) stash.gold = Math.max(0, goldTreasury(c) - (withOwn - bare));
    // the fallen Hero's gear comes to him; his worth was already lost with him
    h.eq = copy(rec.m.eq ?? {});
    h.rare = copy(rec.m.rare ?? {});
    h.heirloom = rec.m.heirloom ?? null;
    if (rec.m.gearSold?.length) h.gearSold = [...rec.m.gearSold];
    else delete h.gearSold;
    const taken = modelUnitCost(c, h) - bare;
    if (taken > 0) stash.gold = goldTreasury(c) + taken;
    rec.heir = h.uid;
  });
}

export function unpromote(ctx: Ctx, uid: number): WarbandState {
  return update(ctx, (d) => {
    const m = findModel(d, uid);
    if (m) delete m.promoted;
  });
}

/* ---- spells ---- */

/** Learns a spell from the caster's list (once). */
export function addSpell(ctx: Ctx, uid: number, name: string): WarbandState {
  if (!name || name === '—') return ctx.s;
  const m0 = findModel(ctx.s, uid);
  if (!m0 || (m0.spells || []).some((s) => s.name === name)) return ctx.s;
  return update(ctx, (d) => {
    const m = findModel(d, uid) as Model;
    m.spells = m.spells || [];
    m.spells.push({ name, red: 0 });
  });
}

/** Learns a spell as an advance (units with their own magic). */
export function addSpellFromAdvance(ctx: Ctx, uid: number, name: string): WarbandState {
  if (!name || name === '—') return ctx.s;
  const m0 = findModel(ctx.s, uid);
  if (!m0 || !magicOfModel(ctx, m0) || (m0.spells || []).some((x) => x.name === name)) return ctx.s;
  return update(ctx, (d) => {
    const m = findModel(d, uid) as Model;
    m.spells = m.spells || [];
    m.spells.push({ name });
  });
}

export function removeSpell(ctx: Ctx, uid: number, index: number): WarbandState {
  return update(ctx, (d) => {
    const m = findModel(d, uid);
    if (m && m.spells) m.spells.splice(index, 1);
  });
}

/** Lowers (or raises back) a spell's difficulty; never below 2. */
export function spellReduce(ctx: Ctx, uid: number, index: number, delta: number): WarbandState {
  return update(ctx, (d) => {
    const s = findModel(d, uid)?.spells?.[index];
    if (!s) return;
    const b = spellBase(s.name);
    s.red = Math.max(0, (s.red || 0) + delta);
    if (b != null) s.red = Math.min(s.red, b - 2);
  });
}

/** Makes a hero a caster (starting on the warband's own magic). */
export function setCaster(ctx: Ctx, uid: number, on: boolean): WarbandState {
  return update(ctx, (d, c) => {
    const m = findModel(d, uid);
    if (!m) return;
    m.caster = !!on;
    if (on && !m.lore) m.lore = (c.data.WBEXTRA[c.s.wb ?? ''] as { magic?: string } | undefined)?.magic || '';
  });
}

/** A Hero who may become a Wizard for gold (the Jungle Shadow, the Twisted Scholar): makes him one or takes it back. A Wizard casts from the
    warband's own magic and starts with one spell, chosen at the table; no longer a Wizard he forgets it. */
export function setWizard(ctx: Ctx, uid: number, on: boolean): WarbandState {
  const m0 = findModel(ctx.s, uid);
  if (!m0 || !unitDef(ctx, m0.uid_def)?.wizardOption || !!m0.caster === !!on) return ctx.s;
  return update(ctx, (d, c) => {
    const m = findModel(d, uid) as Model;
    m.caster = !!on;
    if (on) m.lore = (c.data.WBEXTRA[c.s.wb ?? ''] as { magic?: string } | undefined)?.magic || m.lore || '';
    else {
      m.spells = [];
      m.lore = '';
    }
  });
}

/** Changes a caster's lore; a different lore forgets the spells. */
export function setLore(ctx: Ctx, uid: number, v: string): WarbandState {
  return update(ctx, (d) => {
    const m = findModel(d, uid);
    if (!m) return;
    if ((m.lore || '') !== (v || '')) m.spells = [];
    m.lore = v || '';
  });
}

/** Marauders of Chaos: the warband's Mark; seer and chief forget their spells. */
export function setMark(ctx: Ctx, v: string | null): WarbandState {
  return update(ctx, (d, c) => {
    d.mark = v || '';
    for (const m of d.models) {
      const def = unitDef(c, m.uid_def);
      if (isMarauderSeer(c, def) || isMarauderChief(c, def)) m.spells = [];
    }
  });
}

/** Chooses the leader among the heroes who may lead. */
export function setLeader(ctx: Ctx, uid: number): WarbandState {
  const m = findModel(ctx.s, uid);
  if (!m || !canBeLeader(ctx, m)) return ctx.s;
  return update(ctx, (d) => {
    d.leaderUid = uid;
  });
}

/* ---- Hired Swords ---- */

const hired = (d: WarbandDraft | WarbandState, uid: string): HireRecord | undefined =>
  (d.hired ?? []).find((h) => h.uid === uid);
const hiredOrDp = (d: WarbandDraft | WarbandState, uid: string): HireRecord | undefined =>
  hired(d, uid) ?? (d.dp ?? []).find((x) => x.uid === uid);

export function addHsAdvance(ctx: Ctx, uid: string, stat: StatKey): WarbandState {
  const r0 = hired(ctx.s, uid);
  if (!r0 || !hsCanAdv(ctx, r0, ctx.data.HIREDSWORDS[r0.key], stat)) return ctx.s;
  return update(ctx, (d) => {
    const r = hired(d, uid) as HireRecord;
    if (!r.adv) r.adv = {};
    r.adv[stat] = (Number(r.adv[stat]) || 0) + 1;
  });
}

export function removeHsAdvance(ctx: Ctx, uid: string, stat: StatKey): WarbandState {
  return update(ctx, (d) => {
    const r = hired(d, uid);
    if (!r || !r.adv) return;
    r.adv[stat] = (Number(r.adv[stat]) || 0) - 1;
    if ((r.adv[stat] as number) <= 0) delete r.adv[stat];
  });
}

export function removeHsSkillAt(ctx: Ctx, uid: string, index: number): WarbandState {
  return update(ctx, (d) => {
    const r = hired(d, uid);
    if (r) (r.skills || []).splice(index, 1);
  });
}

/** Adds a spell to a casting Hired Sword or Dramatis Personae (once). */
export function addHsSpell(ctx: Ctx, uid: string, name: string): WarbandState {
  const r0 = hiredOrDp(ctx.s, uid);
  if (!r0) return ctx.s;
  const e = ctx.data.HIREDSWORDS[r0.key] || ctx.data.DRAMATIS[r0.key];
  if (!e || !e.magic) return ctx.s;
  if (!name || name === '—') return ctx.s;
  if ((r0.spells || []).some((x) => x.name === name)) return ctx.s;
  return update(ctx, (d) => {
    const r = hiredOrDp(d, uid) as HireRecord;
    r.spells = r.spells || [];
    r.spells.push({ name });
  });
}

export function removeHsSpell(ctx: Ctx, uid: string, index: number): WarbandState {
  return update(ctx, (d) => {
    const r = hiredOrDp(d, uid);
    if (r) (r.spells || []).splice(index, 1);
  });
}

export function hsSpellReduce(ctx: Ctx, uid: string, index: number, delta: number): WarbandState {
  return update(ctx, (d) => {
    const sp = hiredOrDp(d, uid)?.spells?.[index];
    if (!sp) return;
    const b = spellBase(sp.name);
    sp.red = Math.max(0, (sp.red || 0) + delta);
    if (b != null) sp.red = Math.min(sp.red, b - 2);
  });
}

/** Why a man may not buy the upgrade of his unit yet, or null: the experience its skill asks for ("may only be taken by a Young'un with the Black Orc
    blood ability and 25 experience"), or that the warband has its one already. */
export function upgradeBlock(ctx: Ctx, uid: number): string | null {
  const m = findModel(ctx.s, uid);
  const opt = m ? unitDef(ctx, m.statsOf ?? m.uid_def)?.upgradeOption : undefined;
  if (!m || !opt || m.upgraded) return null;
  const need = opt.minExp ?? 0;
  if ((Number(m.exp) || 0) < need)
    return `${opt.name} may be taken by a unit of this kind with ${need} experience (he has ${Number(m.exp) || 0}).`;
  return null;
}
