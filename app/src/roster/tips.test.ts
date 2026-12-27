/* The rule texts behind the words on a roster card (Rob, 02.10.2026: the
   Roster Builder's tooltips are "essential and must be in"). Each word
   carries what core's lookups say about it – the same texts as the Trading
   Post and the Roster Builder show. */
import * as core from '@mordheim/core';
import type { WarbandState } from '@mordheim/core';
import { describe, expect, it } from 'vitest';
import { data, fixtures } from '../test/data.ts';
import { hireFacts, itemTip, warriorFacts } from './tips.ts';
import { rosterView, type Fact } from './view.ts';

const ctx = (s: WarbandState) => core.ctxOf(data, s);
const byLabel = (facts: Fact[], label: string) => facts.find((f) => f.label === label);

describe('rule texts on the card', () => {
  it('a Captain: his rules in his own words, his sword, his skill, his injury', () => {
    let s = core.newWarband(data, 'merc');
    s = core.addUnit(ctx(s), 'capt');
    const uid = s.models[0]!.uid;
    s = core.setEqQty(ctx(s), uid, 'Schwert', 1);
    s = structuredClone(s);
    const skill = data.SKILLLISTS.combat!.skills[0]![0];
    s.models[0]!.skills = [skill];
    s.models[0]!.inj = [
      { code: '22', name: 'Leg Wound', mod: { M: -1 } },
      { name: 'Old Battle Wound' },
      { name: 'Lost his hat' },
    ];
    const w = rosterView(data, s).heroes[0]!;

    const leader = byLabel(w.rules, 'Leader')!;
    // the Mercenary Captain's own rule, not the general one: 12" in Reikland
    expect(leader.tips[0]).toMatchObject({ name: 'Leader', line: 'Special rule · Mercenary Captain' });
    expect(leader.tips[0]!.text).toContain('Reikland');

    expect(byLabel(w.equipment, 'Sword')!.tips).toEqual([
      { name: 'Sword', line: 'Close combat · Strength: as user', text: expect.stringContaining('Parry') },
    ]);
    expect(byLabel(w.equipment, 'Dagger')!.tips[0]!.name).toBe('Dagger');

    expect(byLabel(w.skills, skill)!.tips[0]).toMatchObject({ name: skill, line: 'Skill · Combat' });

    expect(byLabel(w.injuries, 'Leg Wound (-1 M)')!.tips).toEqual([
      { name: 'Leg Wound', line: 'Serious injury · 22', text: 'Movement permanently −1.' },
    ]);
    // an older save kept only the name
    expect(byLabel(w.injuries, 'Old Battle Wound')!.tips[0]).toMatchObject({
      name: 'Old Battle Wound',
      line: 'Serious injury · 32',
    });
    // an injury the chart does not know stays a word
    expect(byLabel(w.injuries, 'Lost his hat')!.tips).toEqual([]);
  });

  it('the Leader rule goes with the lead', () => {
    let s = core.newWarband(data, 'merc');
    for (const id of ['capt', 'champ']) s = core.addUnit(ctx(s), id);
    const champ = s.models[1]!.uid;
    expect(byLabel(rosterView(data, s).heroes[1]!.rules, 'Leader')).toBeUndefined();
    // the Captain has fallen: the Champion takes command
    s = core.setLeader(ctx(core.removeUnit(ctx(s), s.models[0]!.uid)), champ);
    const now = rosterView(data, s).heroes[0]!;
    expect(now.leader).toBe(true);
    expect(byLabel(now.rules, 'Leader')!.tips[0]!.text).not.toBe('');
  });

  it('a Rat Ogre: Fear, Large Target, Stupidity', () => {
    let s = core.newWarband(data, 'skaven');
    s = core.addUnit(ctx(s), 'ogre');
    const w = rosterView(data, s).henchmen[0]!;
    expect(w.rules.map((f) => f.label)).toEqual(expect.arrayContaining(['Fear', 'Large Target', 'Stupidity']));
    for (const f of w.rules) expect(f.tips[0]!.text).not.toBe('');
  });

  it('a mutation explains itself once: on its own line, not again among the rules', () => {
    let s = core.newWarband(data, 'possessed');
    const mutant = data.WARBANDS.possessed!.units.find((u) => u.mut)!;
    s = core.addUnit(ctx(s), mutant.id);
    s = structuredClone(s);
    s.models[0]!.mut = ['Dämonenseele'];
    const w = rosterView(data, s).heroes[0]!;
    expect(byLabel(w.mutations, 'Daemon Soul')!.tips[0]).toMatchObject({
      name: 'Daemon Soul',
      text: expect.stringContaining('4+'),
    });
    expect(byLabel(w.rules, 'Daemon Soul')).toBeUndefined();
  });

  it('a Hired Sword: his rules and his skills, his own wording first', () => {
    let s = core.newWarband(data, 'merc');
    s = core.hireHS(ctx(s), 'ogre');
    const h = rosterView(data, s).hires[0]!;
    expect(h.rules.map((f) => f.label)).toEqual(expect.arrayContaining(['Fear', 'Large Target']));
    for (const f of [...h.rules, ...h.skills]) expect(f.tips.length).toBeGreaterThan(0);
  });

  /* Every warband of the fixtures: the texts are plain, and nearly every
     word that names something has one. A sweep over every fixture, close
     to two seconds here: CI runners are slower than the five-second default. */
  it('for every kind of warband', { timeout: 30_000 }, () => {
    let words = 0,
      explained = 0;
    const wrong: string[] = [];
    for (const f of fixtures) {
      const c = ctx(core.normalizeState(ctx(f.state)));
      const facts: Fact[] = [];
      for (const m of c.s.models) {
        const w = warriorFacts(c, m);
        facts.push(...w.rules, ...w.equipment, ...w.skills, ...w.spells, ...w.mutations, ...w.mark, ...w.injuries);
      }
      for (const [list, kind, book] of [
        [c.s.hired, 'hs', data.HIREDSWORDS],
        [c.s.dp, 'dp', data.DRAMATIS],
      ] as const) {
        for (const rec of list ?? []) {
          const e = book[rec.key];
          if (!e) continue;
          const h = hireFacts(c, rec, e, kind, rec.key);
          facts.push(...h.rules, ...h.skills, ...h.spells);
        }
      }
      for (const x of facts) {
        words++;
        if (x.tips.length) explained++;
        if (!x.label) wrong.push(`${f.label}: a word without a label`);
        for (const t of x.tips) if (/<[a-z/]/i.test(t.text) || !t.name) wrong.push(`${f.label}: ${x.label}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(words).toBeGreaterThan(500);
    // what stays a word: the fixtures' made-up spells, a few Hired Swords'
    // skills the data has no text for, a warhound
    expect(explained / words).toBeGreaterThan(0.95);
  });
});

describe('the spell lore of a caster (#68)', () => {
  function caravan() {
    let s = core.newWarband(data, 'caravans');
    s = core.addUnit(ctx(s), 'merchant');
    s = core.addUnit(ctx(s), 'magician');
    return structuredClone(s);
  }

  it('a Wizard shows the whole list of his school: each spell with its casting value and its effect, the ones he knows marked', () => {
    const s = caravan();
    const school = core.casterLore(
      ctx(s),
      s.models.find((m) => m.uid_def === 'magician')!,
    )!;
    const list = data.SPELLS[school]!.spells.filter(([n]) => !String(n).startsWith('▸'));
    const known = list[1]![0];
    s.models.find((m) => m.uid_def === 'magician')!.spells = [{ name: known }];
    const v = rosterView(data, s);
    const wiz = v.heroes.find((h) => h.type === 'Magician' || h.name.includes('Magic'))!;
    expect(wiz.lore).toMatchObject({ name: data.SPELLS[school]!.name });
    expect(wiz.lore!.spells).toHaveLength(list.length);
    const first = wiz.lore!.spells[0]!;
    expect(first).toMatchObject({
      name: core.spellLabel(list[0]![0]),
      diff: expect.stringMatching(/^(\d+|auto)$/),
      text: list[0]![1],
      known: false,
    });
    expect(wiz.lore!.spells[1]).toMatchObject({ known: true });
  });

  it('#150: a known spell made easier to cast shows its lowered value on the card and, in the list, the step beside the printed one', () => {
    const s = caravan();
    const wizard = s.models.find((m) => m.uid_def === 'magician')!;
    const school = core.casterLore(ctx(s), wizard)!;
    const name = data.SPELLS[school]!.spells.find(
      ([n]) => /\(\d+\)\s*$/.test(String(n)) && Number(/\((\d+)\)/.exec(String(n))![1]) > 4,
    )![0];
    const base = Number(/\((\d+)\)/.exec(name)![1]);
    wizard.spells = [{ name, red: 1 }];
    const hero = rosterView(data, s).heroes.find((h) => h.uid === wizard.uid)!;
    expect(hero.spells[0]!.label).toBe(`${core.spellLabel(name)} (${base - 1})`);
    const entry = hero.lore!.spells.find((x) => x.key === name)!;
    expect(entry).toMatchObject({ known: true, diff: String(base), red: 1 });
    const t = caravan();
    t.models.find((m) => m.uid_def === 'magician')!.spells = [{ name }];
    expect(rosterView(data, t).heroes.find((h) => h.uid === wizard.uid)!.spells[0]!.label).toBe(name);
  });

  it('#81: a caster has his starting spells still to choose until he knows as many as he starts with', () => {
    const s = caravan();
    const wizard = s.models.find((m) => m.uid_def === 'magician')!;
    const open = (st: typeof s) => rosterView(data, st).heroes.find((h) => h.uid === wizard.uid)!.lore!.open;
    expect(open(s)).toBe(1);
    const t = caravan();
    const school = core.casterLore(
      ctx(t),
      t.models.find((m) => m.uid_def === 'magician')!,
    )!;
    const name = data.SPELLS[school]!.spells.find(([n]) => !String(n).startsWith('▸'))![0];
    t.models.find((m) => m.uid_def === 'magician')!.spells = [{ name }];
    expect(rosterView(data, t).heroes.find((h) => h.uid === wizard.uid)!.lore!.open).toBe(0);
  });

  it('#81: the Warrior Priest has one prayer to choose at the start', () => {
    let s = core.newWarband(data, 'wh');
    s = core.addUnit(ctx(s), 'priest');
    const priest = rosterView(data, s).heroes.find((h) => h.type === 'Warrior Priest')!;
    expect(priest.lore).toMatchObject({ open: 1 });
  });

  it('a warrior who casts nothing has no lore', () => {
    const v = rosterView(data, caravan());
    expect(v.heroes.find((h) => h.type === 'Merchant')!.lore).toBeNull();
  });
});

describe('Hatred as the explanation of a rule, not a rule of its own (#80)', () => {
  const rulesOf = (wb: string, id: string) => {
    const s = core.addUnit(ctx(core.newWarband(data, wb)), id);
    return warriorFacts(ctx(s), s.models[0]!).rules.map((r) => r.label);
  };

  it('the Witch Hunter Captain and the Witch Hunter have Burn the Witch!, and no Hatred beside it', () => {
    for (const id of ['capt', 'hunter']) {
      const rules = rulesOf('wh', id);
      expect(rules).toContain('Burn the Witch!');
      expect(rules).not.toContain('Hatred');
    }
  });

  it('a unit that simply hates someone keeps Hatred', () => {
    expect(rulesOf('pitfighters', 'trollslayer')).toContain('Hatred');
  });
});

/* Report #113: the equipment of a unit is told by kind, as the items are. */
describe('the equipment of a unit in groups (#113)', () => {
  it('close combat, missile, armour and the rest, each item in its group, in the order of the list', () => {
    let s = core.newWarband(data, 'merc');
    s = core.addUnit(ctx(s), 'capt');
    const uid = s.models[0]!.uid;
    for (const nm of ['Helm', 'Pistole', 'Schwert']) s = core.setEqQty(ctx(s), uid, nm, 1);
    s = core.addRare(ctx(s), uid, 'Gromril-Rüstung');
    const eq = rosterView(data, s).heroes[0]!.equipment;
    const grouped = (g: string) => eq.filter((f) => f.group === g).map((f) => f.label);
    expect(grouped('Close combat weapons')).toContain('Sword');
    expect(grouped('Blackpowder weapons')).toContain('Pistol');
    expect(grouped('Armour')).toEqual(expect.arrayContaining(['Helmet', 'Gromril armour']));
    expect(eq.every((f) => !!f.group)).toBe(true);
    // the groups follow one another, none split
    const order = eq.map((f) => f.group);
    expect(order.filter((g, i) => g !== order[i - 1])).toEqual([...new Set(order)]);
  });
});

/* Reports #126, #127: the groups carry mordheimer.net's names; an item the list does not file (a rare one) is put by what its rule says it is. */
describe('the equipment of a unit by mordheimer.net\u2019s kinds (#126, #127)', () => {
  const gear = (...rare: string[]) => {
    let s = core.newWarband(data, 'merc');
    s = core.addUnit(ctx(s), 'capt');
    const uid = s.models[0]!.uid;
    for (const de of rare) s = core.addRare(ctx(s), uid, de);
    return rosterView(data, s).heroes[0]!.equipment;
  };

  it('puts the Sea dragon cloak under Armour, not under Other', () => {
    const cloak = gear('Seedrachen-Umhang').find((f) => f.label === 'Sea dragon cloak');
    expect(cloak?.group).toBe('Armour');
  });

  it('names the six kinds as mordheimer.net does, and files a poison and a plain item under theirs', () => {
    const eq = gear('Dunkles Gift', 'Seil & Haken');
    expect(eq.find((f) => f.label === 'Dark venom')?.group).toBe('Poisons and Drugs');
    expect(eq.find((f) => f.group === 'Miscellaneous equipment')).toBeTruthy();
    expect(eq.some((f) => f.group === 'Other')).toBe(false);
  });

  it('says in the tooltip of a poison or drug that it is for one use', () => {
    const venom = gear('Dunkles Gift').find((f) => f.label === 'Dark venom')!;
    expect(venom.tips[0]!.line).toMatch(/one use/i);
    const rope = gear('Seil & Haken').find((f) => f.group === 'Miscellaneous equipment')!;
    expect(rope.tips[0]?.line ?? '').not.toMatch(/one use/i);
  });
});

describe('a kit sold as one line', () => {
  it('gives every part its own rule text, in the order the kit names them', () => {
    const tips = itemTip(data, 'Orc-Stil (Helm/Dolch/Axt/Schild)');
    expect(tips.map((t) => t.name)).toEqual(['Helmet', 'Dagger', 'Axe', 'Shield']);
    expect(tips.every((t) => t.text.length > 0)).toBe(true);
  });

  it('does so for every kit of every list, and each part has its own text', () => {
    const kits = Object.values(data.LISTS)
      .flatMap((l) => Object.values(l as Record<string, unknown>))
      .flatMap((g) => (Array.isArray(g) ? g : []))
      .map((r) => String(r[0]))
      .filter((n) => /-Stil \(/.test(n));
    expect(kits.length).toBe(6);
    for (const k of kits) {
      const tips = itemTip(data, k);
      expect(tips.length, k).toBeGreaterThanOrEqual(4);
      expect(new Set(tips.map((t) => t.name)).size, k).toBe(tips.length);
    }
  });

  it('leaves a single item and a plain name with its one text', () => {
    expect(itemTip(data, 'Schwert').map((t) => t.name)).toEqual(['Sword']);
    expect(itemTip(data, 'Seil & Haken').length).toBeLessThanOrEqual(1);
  });
});

describe('a unit\'s "May buy" is no rule of his card (Saurus Slayer)', () => {
  it('lists his Duellist rule and nothing called May buy', () => {
    let s = core.addUnit(core.ctxOf(data, core.newWarband(data, 'reavers')), 'slayer');
    s = structuredClone(s);
    const labels = warriorFacts(core.ctxOf(data, s), s.models[0]!).rules.map((f) => f.label);
    expect(labels).toContain('Duellist');
    expect(labels).not.toContain('May buy');
  });
});

/* Report of 6.11.2026: the Chaos Dwarfs' rule "never suffer movement penalties for wearing armour" belongs to the Chaos Dwarfs, not to the armour.
   It stood in the warband's rules only; the units it holds for did not name it, so it had no word and no tooltip on their cards. */
describe("the Chaos Dwarfs' armour rule", () => {
  const rulesOf = (wb: string, unit: string) => {
    const s = core.addUnit(ctx(core.newWarband(data, wb)), unit);
    return warriorFacts(ctx(s), s.models[0]!).rules;
  };

  it('is a word with its text on each unit it holds for', () => {
    const holds: [string, string][] = [
      ['sonsofhashut', 'sorcerer'],
      ['sonsofhashut', 'bull'],
      ['sonsofhashut', 'champion'],
      ['sonsofhashut', 'cdwarf'],
      ['sonsofhashut', 'blunder'],
      ['blackdwarfs', 'sorcerer'],
      ['blackdwarfs', 'bull'],
      ['blackdwarfs', 'gaoler'],
      ['blackdwarfs', 'cdwarf'],
    ];
    for (const [wb, id] of holds) {
      const armour = rulesOf(wb, id).find((r) => r.label === 'Armour');
      expect(armour, `${wb}/${id}`).toBeTruthy();
      expect(armour!.tips[0]!.text, `${wb}/${id}`).toMatch(/never suffers? movement penalties for wearing armour/i);
    }
  });

  /* "All warriors except Informers" is an erratum the project accepts (Rob, 6.11.2026): the Sorcerer has Hard Head and Hard to Kill too. */
  it('goes with Hard Head and Hard to Kill on every Black Dwarf but the Informer', () => {
    for (const id of ['sorcerer', 'bull', 'gaoler', 'cdwarf']) {
      expect(
        rulesOf('blackdwarfs', id).map((r) => r.label),
        id,
      ).toEqual(expect.arrayContaining(['Hard Head', 'Hard to Kill', 'Armour']));
    }
    expect(rulesOf('blackdwarfs', 'informer').map((r) => r.label)).not.toEqual(expect.arrayContaining(['Hard Head']));
  });

  it('is not on the Hobgoblins or the Informers, who are no Chaos Dwarfs', () => {
    expect(rulesOf('sonsofhashut', 'hobgob').some((r) => r.label === 'Armour')).toBe(false);
    expect(rulesOf('blackdwarfs', 'informer').some((r) => r.label === 'Armour')).toBe(false);
  });

  it('is said once on the Bull Centaur, who had it in other words', () => {
    expect(rulesOf('sonsofhashut', 'bull').filter((r) => /armour|penalt/i.test(r.label))).toHaveLength(1);
  });
});

/* Report of 6.11.2026: the Hobgoblin listed "Nobody cares" twice – once as the ability the rules text mentions ("Nobody cares about them"),
   once as the rule his text defines by name ("Nobody cares:"). The Priest of Taal's "Prayers" and "Prayers of Taal" were the same. */
describe('a rule is listed once', () => {
  const words = (name: string) =>
    core
      .ruleKey(name)
      .split(' ')
      .map((w) => (w.length > 3 ? w.replace(/s$/, '') : w));
  const sameStart = (a: string, b: string) => {
    const x = words(a),
      y = words(b);
    const n = Math.min(x.length, y.length);
    return x.slice(0, n).join(' ') === y.slice(0, n).join(' ');
  };

  it('for no unit of any warband do two of its rules begin with the same words', () => {
    const twice: string[] = [];
    for (const wb of Object.keys(data.WARBANDS)) {
      for (const u of (data.WARBANDS[wb] as { units: { id: string }[] }).units) {
        const s = core.addUnit(ctx(core.newWarband(data, wb)), u.id);
        const m = s.models.at(-1);
        if (!m) continue;
        const rules = warriorFacts(ctx(s), m).rules;
        rules.forEach((a, i) =>
          rules.slice(i + 1).forEach((b) => {
            if (sameStart(a.label, b.label)) twice.push(`${wb}/${u.id}: ${a.label} / ${b.label}`);
          }),
        );
      }
    }
    expect(twice).toEqual([]);
  });

  it('shows the Hobgoblin\'s "Nobody cares" once, with the text of the rule', () => {
    const s = core.addUnit(ctx(core.newWarband(data, 'sonsofhashut')), 'hobgob');
    const rules = warriorFacts(ctx(s), s.models[0]!).rules;
    expect(rules.filter((r) => /^nobody cares/i.test(r.label))).toHaveLength(1);
    expect(rules.find((r) => /^nobody cares/i.test(r.label))!.tips[0]!.text).toMatch(/half a model/i);
  });
});

describe('a shield in the gear', () => {
  it('says that the Sv on the card leaves it out', () => {
    let s = core.newWarband(data, 'merc');
    s = core.addUnit(ctx(s), 'capt');
    s = core.setEqQty(ctx(s), s.models[0]!.uid, 'Schild', 1);
    const w = rosterView(data, s).heroes[0]!;
    expect(w.save).toBe('—*');
    const shield = w.equipment.find((f) => f.label === 'Shield')!;
    expect(shield.tips[0]!.line).toBe('Armour · not counted in Sv*');
    expect(shield.tips[0]!.text).toContain('+1 to the armour save');
  });
});
