/* The rule texts behind the words on a roster card (docs/ui.md §5; Rob,
   02.10.2026: "essential and must be in"). Every item, skill, spell,
   mutation, Mark rule, injury and special rule a card names comes with what
   it does, looked up the way the Roster Builder's tooltips look it up
   (core tooltipInfo, keyedInfo, itemInfo …) – the same texts as in the
   Trading Post. A word core has no text for stays a plain word. */
import * as core from '@mordheim/core';
import type { GameData, HireEntry, HireRecord, ItemInfo, Model, UnitDef } from '@mordheim/core';

/** What one bubble shows: the rule's name, what kind of rule it is, its text. */
export interface Tip {
  name: string;
  line: string;
  text: string;
}

/** A word on a card and the rules behind it (more than one for a weapon
    with an upgrade); none when there is no text. */
export interface Fact {
  label: string;
  tips: Tip[];
  /** The kind of equipment (close combat, missile, blackpowder, armour, poisons and drugs, miscellaneous), for the lines of a unit's gear. */ group?: string;
}

/* The data's texts are plain; a stray tag would show as text, so it goes. */
const plain = (s: unknown) =>
  String(s ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** A text starts with a capital: the data words many rules as "Name: what happens", some in lower case after the colon (#216). */
const upFirst = (t: string) => t.replace(/^[a-z]/, (c) => c.toUpperCase());
/** A rule that holds several parts, each under a heading in capitals ("THE RITE OF DRAGONSLAYING — …"): every heading after the first starts a line (#268). */
const breakHeadings = (t: string) => t.replace(/(?<=[.!?)"”])\s+(?=(?:THE )?[A-Z][A-Z' ]{5,} — )/g, '\n');

/** A rule as the data or core describe it: a name, perhaps a line, a text. */
type RuleText = { name?: unknown; line?: unknown; text?: unknown };

function tipOf(i: RuleText | null | undefined, name: string, line: string): Tip[] {
  const text = upFirst(plain(i?.text));
  return text ? [{ name: plain(i?.name) || name, line: plain(i?.line) || line, text }] : [];
}

const fact = (label: string, tips: Tip[]): Fact => ({ label, tips });

/** The bubble of a rule that names a disease or a creature it calls up also shows that one's rules. Not the Blessing named
    like its disease: its own text already says it. */
export function withNamedRules(data: GameData, tips: Tip[]): Tip[] {
  const more = new Map<string, Tip>();
  for (const t of tips)
    for (const p of core.splitByNamedRule(data, t.text)) {
      if (typeof p === 'string' || (t.name === p.info.name && t.line.startsWith('Blessing of Nurgle'))) continue;
      more.set(p.info.name, { name: p.info.name, line: p.info.line ?? '', text: p.info.text });
    }
  return more.size ? [...tips, ...more.values()] : tips;
}

const explain = (data: GameData, facts: Fact[]): Fact[] =>
  facts.map((f) => ({ ...f, tips: withNamedRules(data, f.tips) }));

/** A spell as the card names it: with the value it is cast on now, one step lower for each time he made it easier (#150). */
const eased = (s: { name: string; red?: number }): string => {
  const d = core.spellEffDiff(s);
  return d == null ? s.name : s.name.replace(/\(\d+\)\s*$/, `(${d})`);
};

/** An item by its data key (German, or English). */
export function itemTip(data: GameData, key: string): Tip[] {
  const en = core.enItem(data, key);
  const parts = kitParts(data, en);
  if (parts) return parts;
  return tipOf(core.itemInfo(data, key) ?? core.itemInfo(data, en), en, 'Equipment');
}

/* A set sold as one line ("Orc kit (helmet/dagger/axe/shield)", the Pit Fighters' styles) names several items; a rule text found for the
   whole line is the one of whichever word the lookup meets first (#186). So each part gets its own text, in the order the kit names them. */
const KIT = /^.+? kit \((.+)\)$/i;
const KIT_WORD: Record<string, string> = { wpn: 'weapon', armor: 'armour' };
function kitParts(data: GameData, en: string): Tip[] | null {
  const inside = KIT.exec(en)?.[1];
  if (!inside) return null;
  const seen = new Set<string>();
  const tips: Tip[] = [];
  for (const raw of inside.split(/\/|\s+or\s+|\s*&\s*/i)) {
    const part = raw
      .trim()
      .replace(/^\d+\s+/, '')
      .replace(/\b(wpn|armor)\b/gi, (w) => KIT_WORD[w.toLowerCase()]!);
    if (!part) continue;
    const info = core.itemInfo(data, part);
    for (const t of tipOf(info, part, 'Equipment'))
      if (!seen.has(t.name)) {
        seen.add(t.name);
        tips.push(t);
      }
  }
  return tips.length ? tips : null;
}

/* The groups of a unit's equipment, in the order of the equipment sheet (#113) and under the names of mordheimer.net's
   equipment pages (#126). */
const GROUPS = [
  'Close combat weapons',
  'Missile weapons',
  'Blackpowder weapons',
  'Armour',
  'Poisons and Drugs',
  'Miscellaneous equipment',
] as const;
type Group = (typeof GROUPS)[number];
const LIST_GROUP: Record<string, Group> = {
  Nahkampf: 'Close combat weapons',
  Fernkampf: 'Missile weapons',
  Rüstung: 'Armour',
};
const CAT_GROUP: Record<string, Group> = {
  cc: 'Close combat weapons',
  missile: 'Missile weapons',
  bp: 'Blackpowder weapons',
  armour: 'Armour',
};
/* What an item's own rule line begins with, for a rare item the catalogue files under "misc" (the Sea dragon cloak is armour). */
const LINE_GROUP: [RegExp, Group][] = [
  [/^armour\b/i, 'Armour'],
  [/^close combat\b/i, 'Close combat weapons'],
  [/^black ?powder\b/i, 'Blackpowder weapons'],
  [/^(weapon )?poison\b|^drug\b/i, 'Poisons and Drugs'],
];

/** Which group an item belongs to: the price chart's own group, else the catalogue's category (a unit's list decides between weapon kinds),
    else what its rule line says it is, else "Miscellaneous equipment". */
function groupOf(ctx: core.Ctx, m: Model, key: string | undefined): Group {
  if (!key) return 'Miscellaneous equipment';
  const entry = ctx.data.CATALOG.find((x) => x.de === key);
  if (entry?.group === 'Poisons and Drugs') return 'Poisons and Drugs';
  const cat = CAT_GROUP[entry?.cat ?? ''];
  if (cat === 'Blackpowder weapons') return cat;
  const list = core.eqListFor(ctx, core.unitDef(ctx, m.uid_def)) ?? {};
  for (const c of Object.keys(list))
    if (list[c]?.some(([nm]) => nm.replace(' (1. gratis)', '') === key))
      return LIST_GROUP[c] ?? 'Miscellaneous equipment';
  if (cat) return cat;
  const line = core.itemInfo(ctx.data, key)?.line ?? core.itemInfo(ctx.data, core.enItem(ctx.data, key))?.line ?? '';
  return LINE_GROUP.find(([re]) => re.test(String(line)))?.[1] ?? 'Miscellaneous equipment';
}

const SHIELD = /shield(?! bash)/i;

function equipment(ctx: core.Ctx, m: Model): Fact[] {
  const facts = [...core.eqDisplayItems(ctx, m), ...core.rareDisplayItems(ctx, m)].map((x) => ({
    ...fact(
      x.label,
      x.items.flatMap((k) =>
        itemTip(ctx.data, k).map((t) => {
          if (core.isConsumable(ctx, k)) return { ...t, line: `${t.line} · one use` };
          // the Sv on the card is the one without it, marked with a star
          return SHIELD.test(t.name) ? { ...t, line: `${t.line} · not counted in Sv*` } : t;
        }),
      ),
    ),
    group: groupOf(ctx, m, x.items[0]),
  }));
  // one group after the other, each in the order the items came
  return GROUPS.flatMap((g) => facts.filter((f) => f.group === g));
}

/* An injury by its D66 code; older saves (and the fixtures) kept only its
   name. */
function injury(data: GameData, j: core.Injury): Fact {
  const row =
    (j.code ? data.INJURIES.find((x) => x.code === j.code) : undefined) ??
    data.INJURIES.find((x) => x.name === j.name || data.INJEN[x.code] === j.name);
  const name = (row && data.INJEN[row.code]) || row?.name || j.name || '';
  return fact((j.name ?? '') + core.injModText(j), row ? tipOf(row, name, `Serious injury · ${row.code}`) : []);
}

/** A rule name as its words, a plural ignored: "Nobody cares" is "nobody care". */
const wordsOf = (name: string) =>
  core
    .ruleKey(name)
    .split(' ')
    .map((w) => (w.length > 3 ? w.replace(/s$/, '') : w));

/** Is `rule` the beginning of `chip`'s name in whole words? ("Nobody cares" of "Nobody cares about them", "Prayers" of "Prayers of Taal":
    the text defines by a short name what the ability names at length – one rule, not two.) */
const startsChip = (rule: string, chip: string) => {
  const r = wordsOf(rule),
    c = wordsOf(chip);
  return r.length <= c.length && r.every((w, i) => w === c[i]);
};

/** The special rules of a warrior or a hired one: the abilities core finds
    in his rules (each in the owner's own wording where he defines it), then
    any other rule his text defines by name. `skip` holds names shown on
    another line of the card (a mutation is found in the rules scan too). */
function rules(chips: (ItemInfo & { key: string })[], defs: core.RuleDef[], skip: readonly string[]): Fact[] {
  const seen = new Set(skip.map(core.ruleKey));
  const out: Fact[] = [];
  for (const c of chips) {
    const k = core.ruleKey(c.name);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(fact(c.name, tipOf(c, c.name, 'Special rule')));
  }
  for (const d of defs) {
    const k = core.ruleKey(d.name);
    if (seen.has(k) || chips.some((c) => startsChip(d.name, c.name))) continue;
    seen.add(k);
    out.push(fact(d.name, tipOf(d, d.name, d.line)));
  }
  return out;
}

/** The warband's page: its unit choice (the "Choice:" line – who it may hire and how many – is no rule a warrior has, #207) and the rules
    it names for the whole warband or most of it ("Hard Head:", "Slavers:" …), each with its text, as text to read (#210). */
export function warbandRuleTexts(ctx: core.Ctx): {
  unitChoice: { text: string; rows: core.ChoiceRow[] | null } | null;
  rules: { name: string; text: string }[];
} {
  const wb = core.warbandDef(ctx);
  const defs = wb?.rules ? core.ruleDefs(wb.rules, `Warband rule \u00b7 ${wb.name}`) : [];
  const choice = defs.find((d) => d.name === 'Choice');
  return {
    unitChoice: choice
      ? {
          text: choice.text,
          rows: ((rows) => rows && core.choiceWithKinds(rows, wb?.units ?? []))(core.unitChoice(choice.text)),
        }
      : null,
    rules: defs.filter((d) => d !== choice).map((d) => ({ name: d.name, text: breakHeadings(upFirst(d.text)) })),
  };
}

/** The spell list of a caster's school (#68): every spell with its casting value and what it does, the ones he knows marked. */
export interface SpellLore {
  name: string;
  note: string;
  /** Starting spells he has still to choose (#81). */ open: number;
  spells: {
    key: string;
    name: string;
    diff: string;
    text: string;
    /** `text` cut at the names with rules of their own. */ parts: core.TextPart[];
    known: boolean;
    /** Steps he made it easier to cast (#150); `diff` stays the printed value. */ red: number;
  }[];
}

/** A caster's school by its key in the data, with what he knows of it; null for no school or an unknown one. */
export function loreView(
  ctx: core.Ctx,
  lore: string | null,
  known: { name: string; red?: number }[],
  start = 0,
): SpellLore | null {
  const l = lore ? ctx.data.SPELLS[lore] : undefined;
  if (!l) return null;
  // a line that starts with ▸ is a heading of the data (the Marks of the Marauders), not a spell
  const spells = l.spells
    .filter(([n]) => !String(n).startsWith('▸'))
    .map(([n, t]) => ({
      key: n,
      name: core.spellLabel(n),
      diff: /\((\d+|auto)\)\s*$/i.exec(String(n))?.[1]?.toLowerCase() ?? '',
      text: upFirst(plain(t)),
      parts: core.splitByNamedRule(ctx.data, upFirst(plain(t))),
      known: known.some((s) => s.name === n),
      red: Number(known.find((s) => s.name === n)?.red) || 0,
    }));
  return spells.length ? { name: l.name, note: plain(l.note), open: Math.max(0, start - known.length), spells } : null;
}

/** Everything a warrior's card names, with its rules. */
export interface WarriorFacts {
  rules: Fact[];
  equipment: Fact[];
  skills: Fact[];
  spells: Fact[];
  mutations: Fact[];
  /** What the warband calls them: "Mutations" or "Blessings of Nurgle". */
  mutationsName: string;
  mark: Fact[];
  injuries: Fact[];
  lore: SpellLore | null;
}

/* A warrior's special rules depend only on his unit, whether he is a Hero
   and leads, his mutations and the Mark he bears. Core finds them by
   testing every known ability against his rules (modelAbilities), about
   half a millisecond a warrior – on every change to the roster. So they are
   kept for each data set and those inputs. */
const RULES = new WeakMap<GameData, Map<string, Fact[]>>();

/* "Hatred" is the explanation of a rule that says whom he hates, not a rule of the unit (#80): the Witch Hunter Captain's
   "Burn the Witch!" is the rule, and its text ("hates all spellcasters") is where Hatred belongs. So Hatred stays a rule of its own
   only where the text outside such named rules still names it ("Hates Orcs & Goblins."). */
const HATES = /^hates?\b/i;

function explained(
  sp: string,
  defs: core.RuleDef[],
  chips: (ItemInfo & { key: string })[],
): (ItemInfo & { key: string })[] {
  const named = defs.filter((d) => HATES.test(d.text));
  if (!named.length) return chips;
  const bare = named.reduce((t, d) => t.replace(d.text, ' '), sp);
  return /\bhatred\b|\bhates?\b/i.test(bare) ? chips : chips.filter((c) => c.name !== 'Hatred');
}

function warriorRules(ctx: core.Ctx, def: UnitDef, m: Model, skip: readonly string[]): Fact[] {
  let memo = RULES.get(ctx.data);
  if (!memo) RULES.set(ctx.data, (memo = new Map()));
  const key = JSON.stringify([
    ctx.s.wb,
    def.id,
    core.isHeroModel(ctx, m),
    core.isLeaderModel(ctx, m),
    [...new Set(m.mut ?? [])].sort(),
    skip,
  ]);
  let out = memo.get(key);
  if (!out) {
    const a = core.modelAbilities(ctx, def, m);
    const defs = core.ruleDefs(a.sp, `Special rule · ${def.name}`);
    out = rules(explained(a.sp, defs, a.abilities), defs, skip);
    memo.set(key, out);
  }
  return out;
}

export function warriorFacts(ctx: core.Ctx, m: Model): WarriorFacts {
  const data = ctx.data;
  const def = core.unitDef(ctx, m.uid_def);
  const mutations = [...new Set(m.mut ?? [])].map((x) => {
    const n = (m.mut ?? []).filter((y) => y === x).length;
    const en = core.mutEN(data, x);
    return fact(en + (n > 1 ? ` ×${n}` : ''), tipOf(core.abilityInfo(data, en), en, 'Mutation'));
  });
  const mark = core.markRulesFor(ctx, m).map(([n, t]) => fact(n, tipOf({ name: n, text: t }, n, 'Mark of Chaos')));
  return {
    rules: explain(
      data,
      def
        ? warriorRules(
            ctx,
            def,
            m,
            [...mutations, ...mark].map((f) => f.label.replace(/ ×\d+$/, '')),
          )
        : [],
    ),
    equipment: equipment(ctx, m),
    // a skill as his own lists word it (the key modelAbilities gives it)
    skills: explain(
      data,
      (m.skills ?? []).map((nm) => {
        const key = core.skillKey(data, ctx.s.wb, def ?? undefined, nm);
        return fact(nm, tipOf(core.keyedInfo(data, key) ?? core.tooltipInfo(data, nm), nm, 'Skill'));
      }),
    ),
    spells: explain(
      data,
      (m.spells ?? []).map((s) =>
        fact(eased(s), tipOf(core.spellInfo(data, s.name), core.spellLabel(s.name), 'Spell')),
      ),
    ),
    lore: loreView(ctx, core.casterLore(ctx, m), m.spells ?? [], def ? core.spellStartCount(ctx, def, m) : 0),
    mutations: explain(data, mutations),
    mutationsName: data.MUTLABEL[core.mutKindFor(ctx, m) ?? 'chaos'] ?? 'Mutations',
    mark: explain(data, mark),
    injuries: (m.inj ?? []).map((j) => injury(data, j)),
  };
}

/** Everything a Hired Sword's or Dramatis Persona's card names. His skills
    are those he comes with (and his persona's) and those he learned, as the
    Roster Builder lists them; his own wording of a skill comes first. */
export interface HireFacts {
  rules: Fact[];
  skills: Fact[];
  spells: Fact[];
  lore: SpellLore | null;
}

export function hireFacts(ctx: core.Ctx, rec: HireRecord, e: HireEntry, kind: 'hs' | 'dp', key: string): HireFacts {
  const data = ctx.data;
  const pers = core.hsPersona(ctx, rec, e);
  const persSp = (pers as { sp?: string } | null)?.sp ?? '';
  const sp = [persSp, e.sp ?? ''].filter(Boolean).join(' ');
  const chips = core.abilityChips(data, { kind, key, persona: pers?.name ?? '' }, sp);
  const line = `Special rule · ${e.name}`;
  const defs = [...core.ruleDefs(persSp, line), ...core.ruleDefs(e.sp, line)];
  const skills = [...core.fixedSkills(ctx, e, rec), ...(rec.skills ?? [])];
  return {
    rules: explain(data, rules(chips, defs, skills)),
    // his own wording of the skill, a skill list's, or the rule his text defines by that name
    skills: explain(
      data,
      skills.map((nm) => {
        const own = plain(core.hsSpecialText(e, nm));
        if (own) return fact(nm, [{ name: nm, line: `Skill · ${e.name}`, text: own }]);
        const listed = tipOf(core.tooltipInfo(data, nm), nm, 'Skill');
        return fact(
          nm,
          listed.length
            ? listed
            : tipOf(
                defs.find((d) => core.ruleKey(d.name) === core.ruleKey(nm)),
                nm,
                line,
              ),
        );
      }),
    ),
    spells: explain(
      data,
      (rec.spells ?? []).map((s) => {
        const lbl = core.spellLabel(s.name);
        return fact(lbl, tipOf(core.spellInfo(data, s.name), lbl, 'Spell'));
      }),
    ),
    lore: loreView(ctx, e.magic ?? null, rec.spells ?? [], core.spellStartCount(ctx, e)),
  };
}
