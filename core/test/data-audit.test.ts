/* Values corrected in the audit against mordheimer.net (docs/rules-audit.md,
   part B). Each holds what the warband page says, so a later edit of the
   data cannot quietly bring the old value back. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const unit = (wb: string, id: string) => data.WARBANDS[wb]!.units.find((u) => u.id === id)!;
const list = (key: string) =>
  Object.values(data.LISTS[key]!)
    .flat()
    .map(([n, p]) => `${data.EQEN[n.replace(' (1. gratis)', '')] ?? n} ${p}`);
const skill = (set: string, name: string) => data.SKILLSETS[set]!.skills.find((x) => x[0] === name)?.[1];
const row = (key: string, nm: string) =>
  Object.values(data.LISTS[key]!)
    .flat()
    .find((x) => x[0] === nm);
const cat = (de: string) => data.CATALOG.find((x) => x.de === de);

function profileIn(wb: string, subtype: string, id: string) {
  const s = { ...core.newWarband(data, wb), subtype } as WarbandState;
  const s2 = core.addUnit(core.ctxOf(data, s), id);
  const m = s2.models[s2.models.length - 1]!;
  return core.effProfile(core.ctxOf(data, s2), m)!;
}

describe('Mercenaries (grade-1a-warbands/mercenaries)', () => {
  it('Middenheim: Captain and Champions start with Strength 4', () => {
    expect(profileIn('merc', 'midd', 'capt').S).toBe(4);
    expect(profileIn('merc', 'midd', 'champ').S).toBe(4);
    expect(profileIn('merc', 'reik', 'capt').S).toBe(3);
  });
  it('Reikland: Marksmen +1 BS, Leadership within 12"', () => {
    expect(profileIn('merc', 'reik', 'mark').BS).toBe(4);
    expect(profileIn('merc', 'midd', 'mark').BS).toBe(3);
    expect(unit('merc', 'capt').sp).toMatch(/12" in a Reikland warband/);
  });
  it('Expert Swordsmen only when charging', () => expect(unit('merc', 'sword').sp).toMatch(/when charging/));
});

describe('other warbands', () => {
  it('Witch Hunters: the Warrior Priest has no Burn the Witch!', () =>
    expect(unit('wh', 'priest').sp).not.toMatch(/Burn the Witch/));
  it('Ostlanders: Ruffians have Ld 10, the Ogre Ld 7', () => {
    expect(unit('ostlander', 'ruffian').profile!.Ld).toBe(10);
    expect(unit('ostlander', 'ogre').profile!.Ld).toBe(7);
  });
  it("Orcs: 'Ere We Go! ignores Fear, not Terror", () => {
    expect(skill('orcSkills', "'Ere We Go!")).not.toMatch(/Terror/);
    expect(skill('blackOrcSkills', "'Ere We Go!")).not.toMatch(/Terror/);
  });
  it('Beastmen: Fearless covers fear and All Alone, not terror', () =>
    expect(skill('beastmenSkills', 'Fearless')).not.toMatch(/terror/i));
  it('Dwarf Rangers: the Apprentice Runesmith takes weapons only', () =>
    expect(unit('dwarfrangers', 'apprentice').noArmour).toBe(true));
  it('Lizardmen: the Kroxigor does not count as two; Saurus wear Bone Helmets', () => {
    expect(unit('lizardmen', 'kroxigor').sp).not.toMatch(/counts as 2/);
    expect(list('lizSaurus').some((x) => x.startsWith('Helmet'))).toBe(false);
  });
  it('Outlaws: Double-handed weapon 15 gc; henchmen lists without hero items; no special skills; Cleric Academic only', () => {
    expect(list('outlawEq')).toContain('Double-handed weapon 15');
    expect(unit('outlaws', 'outlaw').eq).toBe('outlawHen');
    expect(unit('outlaws', 'omarksman').eq).toBe('outlawMark');
    expect(list('outlawHen').join()).not.toMatch(/Hunting arrows|Forest Cloak|Long ?bow|Light armour/i);
    expect(list('outlawMark').join()).not.toMatch(/Forest Cloak/i);
    for (const id of ['banditleader', 'ochampion', 'ocleric', 'pettythief'])
      expect(unit('outlaws', id).sk).not.toContain('banditSkills');
    expect(unit('outlaws', 'ocleric').sk).toEqual(['academic']);
  });
  it('Pit Fighters: the Dwarf axe is for the Slayer, armour for the Ogre', () => {
    expect(unit('pitfighters', 'trollslayer').eq).toBe('pfSlayer');
    expect(list('pfOgre').join()).not.toMatch(/Dwarf axe/i);
    expect(list('pfSlayer').join()).toMatch(/Dwarf axe/i);
  });
  it('Amazons (Mordheim) have no special skill list', () => {
    for (const id of ['priestess', 'champion', 'totem']) expect(unit('amazons', id).sk).not.toContain('amazonSkills');
  });
  it('Amazons (Lustria): the Conch Shell Horn is equipment, not a rule', () =>
    expect(unit('amazonslustria', 'piranhawarrior').sp).toBe(''));
  it('Cursed Cavalcade: its own special skills', () => {
    expect(data.SKILLSETS.cavalcadeSkills!.skills.map((x) => x[0])).toEqual(['Noblesse Oblige', 'Torturer', 'Duelist']);
  });
  it('Court of the Profane Pleasures: Wretches pay for every dagger', () =>
    expect(
      Object.values(data.LISTS.cppWretch!)
        .flat()
        .map((x) => x[0]),
    ).not.toContain('Dolch (1. gratis)'));
  it('Cursed Cavalcade: the Nightmare costs 30 gc at the founding, 95 gc at the Trading Post (Rob, C2)', () => {
    expect(row('ccArist', 'Nightmare')).toEqual(['Nightmare', 30, { start: true }]);
    expect(cat('Nightmare')).toMatchObject({ cost: 95, rare: 'Rare 11' });
  });
  it('Sons of Hashut: their obsidian weapon is renamed, 30 gc at the founding, 60 gc later (Rob, C3)', () => {
    expect(row('cdHero', 'Obsidianwaffe')).toBeUndefined();
    expect(row('cdHero', 'Zharr-Obsidianwaffe')).toEqual(['Zharr-Obsidianwaffe', 30, { start: true }]);
    expect(cat('Zharr-Obsidianwaffe')).toMatchObject({ cat: 'cc', cost: 60, rare: 'Rare 10' });
    expect(data.EQEN['Zharr-Obsidianwaffe']).toBe('Zharr obsidian weapon');
  });
  it('Tomb Guardians: the fixes the page implies (Rob, C4)', () => {
    expect(skill('tgSkills', 'Drive Chariot (Academic)')).toMatch(/Tomb Lord may learn it/);
    expect(data.WARBANDS.tombguardians!.rules).toMatch(
      /Home Ground:<\/b> \+1 die in the Exploration phase, in every campaign setting/,
    );
    expect((data.LISTS.tgLord!.Fernkampf ?? []).map((x) => x[0])).not.toContain('Asp-Pfeile');
    expect((data.LISTS.tgLord!.Besonderes ?? []).map((x) => x[0])).toContain('Asp-Pfeile');
  });
  it('Ostermarkers: one Mercenary skill table for the whole warband, chosen at the founding (Rob, C6)', () => {
    const W = data.WARBANDS.ostermark!;
    expect(W.subtypes!.map((x) => x.name)).toEqual(['Reikland', 'Middenheim', 'Marienburg']);
    const merc = data.WARBANDS.merc!;
    const skSub = (w: typeof W, id: string) => w.units.find((u) => u.id === id)!.skSub as Record<string, string[]>;
    const keys = W.subtypes!.map((x) => x.key);
    ['reik', 'midd', 'mari'].forEach((city, i) => {
      expect(skSub(W, 'ochamp')[keys[i]!]).toEqual(skSub(merc, 'champ')[city]);
      expect(skSub(W, 'oyoung')[keys[i]!]).toEqual(skSub(merc, 'young')[city]);
    });
  });
  it('Shadow Warriors and Wood Elves: Ithilmar and the Nagarythe items at founding prices only (Rob, C7)', () => {
    for (const nm of [
      'Ithilmar-Schwert',
      'Ithilmar-Speer',
      'Ithilmar-Zweihandwaffe',
      'Ithilmar-Rüstung',
      'Standarte von Nagarythe',
      'Kriegshorn von Nagarythe',
      'Elfenwein',
      'Elfenrunensteine',
    ])
      expect(row('swHero', nm)?.[2], nm).toMatchObject({ start: true });
    expect(row('swHero', 'Ithilmar-Waffe')).toBeUndefined();
    expect(row('swHero', 'Ithilmar-Zweihandwaffe')?.[1]).toBe(30);
    for (const nm of ['Ithilmar-Schwert', 'Ithilmar-Speer', 'Ithilmar-Zweihandwaffe', 'Ithilmar-Rüstung'])
      expect(row('weHero', nm)?.[2], nm).toMatchObject({ start: true });
    expect(row('weHero', 'Elfenwein')?.[2]).toBeUndefined();
    expect(cat('Standarte von Nagarythe')).toMatchObject({ cost: '75+3D6', rare: 'Rare 9' });
    expect(cat('Kriegshorn von Nagarythe')).toMatchObject({ cost: '25+1D6', rare: 'Rare 6' });
  });
  it('Black Dwarfs: the Sorcerer may wear armour but performs no rituals in it, except in the Mechanical Suit (Rob, C8)', () => {
    expect(unit('blackdwarfs', 'sorcerer').sp).toMatch(
      /cannot perform rituals while wearing armour, except the Mechanical Suit/,
    );
  });
  it('Black Dwarfs: the Mechanical Suit and the Engine of Chaos at founding prices', () => {
    expect(row('bdSorc', 'Mechanischer Anzug')).toEqual(['Mechanischer Anzug', 175, { start: true }]);
    for (const l of ['bdSorc', 'bdHero', 'bdGaoler', 'bdBull'])
      expect(row(l, 'Engine of Chaos')).toEqual(['Engine of Chaos', 125, { start: true }]);
  });
  it('Dwarfs: gromril armour at 75 gc and gromril weapons at three times the price only when founding', () => {
    for (const l of ['dwarfWarrior', 'dwarfRanger'])
      expect(row(l, 'Gromril-Rüstung')).toEqual(['Gromril-Rüstung', 75, { start: true }]);
    expect(data.UPGRADES['Gromril-Waffe']).toMatchObject({
      mult: 4,
      start: { mult: 3, wb: ['dwarftreasure', 'dwarfrangers', 'slayercult'] },
    });
    expect(data.UPGRADES['Dark-Elf-Klinge']).toMatchObject({ base: 20, start: { base: 15, wb: ['darkelves'] } });
  });
  it('Mercenaries: the Wolfcloak in the list of Middenheim Heroes only; Hung: warhorses at 40 gc', () => {
    const names = (wb: string, sub: string, id: string) => {
      const s = { ...core.newWarband(data, wb), subtype: sub } as WarbandState;
      return Object.values(core.eqListFor(core.ctxOf(data, s), unit(wb, id)) ?? {}).flat();
    };
    expect(names('merc', 'midd', 'capt').find((x) => x[0] === 'Wolfsumhang')).toEqual([
      'Wolfsumhang',
      10,
      { heroes: true, sub: ['midd'] },
    ]);
    expect(names('merc', 'reik', 'capt').map((x) => x[0])).not.toContain('Wolfsumhang');
    expect(names('ostermark', 'skMidd', 'ocaptain').map((x) => x[0])).not.toContain('Wolfsumhang');
    expect(names('maraudersofchaos', 'hung', 'chieftain').find((x) => x[0] === 'Warhorse')?.[1]).toBe(40);
    expect(names('maraudersofchaos', 'norse', 'chieftain').map((x) => x[0])).not.toContain('Warhorse');
  });
  it('Dwarf Rangers never learn Arcane Lore (the page says so)', () => {
    const s = core.newWarband(data, 'dwarfrangers');
    const skills = core
      .skillListsFor(core.ctxOf(data, s), unit('dwarfrangers', 'runesmith'))
      .flatMap(([, sk]) => sk.map((x) => x[0]));
    expect(skills).toContain('Battle Tongue');
    expect(skills).not.toContain('Arcane Lore');
  });
  it('Cursed Cavalcade: "61 Captured!" for an enemy Hero is re-rolled once they hold two Henchmen or five Thralls', () => {
    expect(data.WARBANDS.cavalcade!.rules).toMatch(
      /re-rolled once you have captured two Henchmen or hold five Captured Thralls/,
    );
  });
  it('Lizardmen: sacred markings for Heroes, poisons for Skinks', () => {
    for (const [l, nm, pr] of [
      ['lizSaurus', 'Übergroße Kiefer', 40],
      ['lizSaurus', 'Mal der Alten', 50],
      ['lizSkink', 'Giftdrüsen', 40],
      ['lizSkinkPr', 'Giftdrüsen', 40],
      ['lizSkink', 'Dunkles Gift für Geschosse', 20],
      ['lizSkinkPr', 'Schwarzer Lotus für Geschosse', 10],
    ] as const)
      expect(row(l, nm), nm).toEqual([nm, pr, { heroes: true }]);
    expect(row('lizSkinkHen', 'Reptiliengift')).toEqual(['Reptiliengift', 5]);
    expect(row('lizSaurus', 'Giftdrüsen')).toBeUndefined();
  });
  it('Carnival of Chaos: daemonic instability, the Nurglings’ flies, the Plague Cart profiles', () => {
    expect(unit('carnival', 'plaguebearer').sp).toMatch(/Daemonic Instability/);
    expect(unit('carnival', 'nurgling').sp).toMatch(/Cloud of Flies/);
    expect((unit('carnival', 'cart').attached as { label: string }[]).map((x) => x.label)).toEqual([
      'Cart',
      'Wheel',
      'Horse',
      'Guardian',
    ]);
  });
});

/* docs/rules-audit.md, E: the catalogue's restrictions ("Dwarfs only") were
   text only, and the Trading Post offered such items to anyone. */
describe('catalogue restrictions', () => {
  // texts that are notes about price or rarity, or restrictions the warband
  // cannot express (the mount, the Khemri setting), not a list of who may buy
  const NOTES = [
    '1st free',
    '(Arabian/Khemri)',
    'Common for Amazons (Lustria)',
    'Common if warband includes Goblins',
    'Rare 6 for Warrior-Priests/Sisters',
    'Warhorses only',
    'cavalry only',
  ];
  it('every restriction text has its data, or is a note', () => {
    const open = data.CATALOG.filter((x) => x.wb && !x.only && !NOTES.includes(x.wb)).map((x) => `${x.en}: ${x.wb}`);
    expect(open).toEqual([]);
    expect(data.CATALOG.filter((x) => x.only && NOTES.includes(x.wb)).map((x) => x.en)).toEqual([]);
  });
  it('names only warbands, variants and units that exist', () => {
    const bad: string[] = [];
    for (const x of data.CATALOG) {
      for (const e of [...(x.only?.wb ?? []), ...(x.only?.notWb ?? [])]) {
        const [w = '', units] = e.split('/');
        const [k = '', sub] = w.split(':');
        const wb = data.WARBANDS[k];
        if (!wb) {
          bad.push(`${x.en}: ${k}`);
          continue;
        }
        if (sub && !(wb.subtypes ?? []).some((s) => s.key === sub)) bad.push(`${x.en}: ${k}:${sub}`);
        for (const u of units ? units.split(',') : [])
          if (!wb.units.some((y) => y.id === u)) bad.push(`${x.en}: ${k}/${u}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it('Hired Swords of a race named in "hires" exist; Dwarfs only includes Dwarf Hired Swords', () => {
    const races = new Set([...Object.values(data.HIREDSWORDS), ...Object.values(data.DRAMATIS)].map((e) => e.race));
    const bad = data.CATALOG.flatMap((x) =>
      (x.only?.hires ?? []).filter((r) => !races.has(r)).map((r) => `${x.en}: ${r}`),
    );
    expect(bad).toEqual([]);
    // Rob, 29.09.2026: "Dwarfs only" holds for Dwarfs as Hired Swords too
    expect(data.CATALOG.filter((x) => x.wb === 'Dwarfs only').map((x) => x.only?.hires)).toEqual([['dwarf']]);
  });
  it('the Trading Post keeps to them', () => {
    const offered = (wb: string, sub: string | null, id: string, eq: string[] = []) => {
      let s = { ...core.newWarband(data, wb), subtype: sub } as WarbandState;
      s = core.addUnit(core.ctxOf(data, s), id);
      const uid = s.models[s.models.length - 1]!.uid;
      for (const e of eq) s = core.setEqQty(core.ctxOf(data, s), uid, e, 1);
      const m = s.models.find((x) => x.uid === uid)!;
      return core.rareEligibleItems(core.ctxOf(data, s), m).map((x) => x.en);
    };
    const merc = offered('merc', 'reik', 'capt', ['Schwert']);
    for (const x of ['Dwarf axe', 'Censer', 'Starblade', 'Trident', 'Pike']) expect(merc, x).not.toContain(x);
    expect(merc).toContain('Rapier');
    expect(offered('merc', 'midd', 'capt', ['Schwert'])).not.toContain('Rapier');
    expect(offered('hochland', null, 'prince')).toContain('Main gauche');
    expect(offered('skaven', null, 'runner')).toContain('Weeping blades');
    // who has the item in his own list keeps it, whatever the text says
    expect(cat('Zwergenaxt')?.only?.wb).toContain('pitfighters/trollslayer');
    expect(offered('kislev', null, 'capt')).toContain('Vodka');
    expect(offered('kislev', null, 'warrior')).not.toContain('Vodka');
    expect(offered('undead', null, 'vamp', ['Schwert'])).not.toContain('Garlic');
  });
});

/* Rob, 30.09.2026: "Bei den Rare Searches moechte ich auch sehen, was die
   Gegenstaende machen." 58 items of the catalogue had no rules text, so
   neither app could say what they do (mostly miscellaneous equipment:
   lantern, banner, tarot cards, the Mordheim map ...). */
/* #27: the catalogue holds the items of every campaign setting and every grade, each saying where it comes from, so a list
   can be narrowed by them. What a warband the app does not have may carry is kept – and carried by nobody. */
describe('the items of every campaign and grade', () => {
  const found = data.CATALOG.filter((x) => x.settings);
  const GRADES = ['core', '1a', '1b', '1c', '2a'];

  it('names where each of them comes from: its settings, its grade where one is stated, an address on mordheim.net', () => {
    expect(found.length).toBeGreaterThan(50);
    for (const x of found) {
      expect(x.settings!.length, x.en).toBeGreaterThan(0);
      expect(x.grade == null || GRADES.includes(x.grade), x.en).toBe(true);
      expect(x.source?.length, x.en).toBeGreaterThan(0);
      for (const u of x.source!) expect(u, x.en).toMatch(/^https:\/\/mordheimer\.net\//);
    }
    const settings = new Set(found.flatMap((x) => x.settings!));
    for (const s of ['core', 'empire-in-flames', 'border-town-burning']) expect(settings.has(s), s).toBe(true);
    expect([...settings].some((s) => s.startsWith('warband:'))).toBe(true);
    expect(new Set(found.map((x) => x.grade).filter(Boolean))).toEqual(new Set(['core', '1b', '1c', '2a']));
  });

  it('has every item once, with its own tooltip', () => {
    const names = data.CATALOG.map((x) => x.en.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    // every item has a rule text of its own, found by its English or its German name (checked for all of them on 30.10.2026, #162); the
    // tooltip may name it a little differently ("Flying Carpet" for the Magic carpet), so only that it is there is held
    for (const x of data.CATALOG) expect(core.itemInfo(data, x.en) ?? core.itemInfo(data, x.de), x.en).not.toBeNull();
  });

  /* Rob, 22.10.2026: "alle auf Mordheimer gefuehrten Items verfuegbar, ggf. mit Auswahl ueber die Kampagne". Every item of the
     price charts of the four campaign settings is in the catalogue, and says which settings list it. */
  it("says for every item of a setting's price chart that it is listed there, and keeps the core chart's items marked as core", () => {
    const by = (n: string) => data.CATALOG.find((x) => x.en === n)!;
    expect(by('Mule').settings).toEqual(['border-town-burning', 'empire-in-flames']);
    expect(by('Horse (Empire in Flames)')).toMatchObject({
      cost: 80,
      rare: 'Rare 11',
      only: { human: true },
      settings: ['empire-in-flames'],
    });
    // the Warhorse is in the core chart and in the charts of the settings that list it
    expect(by('Warhorse').settings).toEqual(expect.arrayContaining(['core', 'empire-in-flames']));
    // Khemri's and Lustria's charts list items of the core chart: they are found under those settings too
    const listed = (s: string) => data.CATALOG.filter((x) => x.settings?.includes(s));
    expect(listed('khemri').length).toBeGreaterThan(20);
    expect(listed('lustria').length).toBeGreaterThan(20);
    expect(listed('border-town-burning').length).toBeGreaterThan(40);
    for (const x of data.CATALOG.filter((y) => y.settings?.some((s) => ['khemri', 'lustria'].includes(s))))
      expect(
        x.source?.some((u) => /(khemri|lustria)\//.test(u)),
        x.en,
      ).toBe(true);
  });

  it("carries what the settings add: mounts, animals, the Merchant's dealings, a wardog", () => {
    const by = (n: string) => data.CATALOG.find((x) => x.en === n)!;
    expect(by('Mule')).toMatchObject({
      rare: 'Rare 7',
      cost: 30,
      settings: ['border-town-burning', 'empire-in-flames'],
    });
    expect(by('Rhinox')).toMatchObject({
      rare: 'Rare 15',
      cost: '200+D6×10',
      only: { wb: ['maneaters', 'maraudersofchaos', 'norse', 'caravans'] },
    });
    expect(by('Temple Dog')).toMatchObject({ rare: 'Rare 13', only: { wb: ['battlemonks', 'sos'] } });
    expect(by('Wardog')).toMatchObject({ rare: 'Rare 10', grade: 'core', only: { notWb: ['skaven'] } });
    expect(by('Magical Artefact')).toMatchObject({ rare: 'Rare 18', only: { wb: ['caravans'], heroes: true } });
    // the same animal at another price in another setting is told apart by it
    expect(by('Giant Spider (Empire in Flames)')).toMatchObject({ cost: 90, rare: 'Rare 10' });
    expect(by('Giant Spider (Border Town Burning)')).toMatchObject({ cost: 100, rare: 'Rare 11' });
  });

  /* Wish 258 (Rob, 12.11.2026): the app has every grade 2a warband now, so the items of their pages belong to them – none is kept out of
     everybody's reach any more. */
  it('gives the items of a grade 2a warband to that warband, which the app has', () => {
    const mine = Object.keys(data.WARBANDS);
    for (const x of found.filter((y) => y.settings!.every((s) => s.startsWith('warband:')) && y.grade === '2a')) {
      expect(x.only?.wb?.length, x.en).toBeGreaterThan(0);
      for (const k of x.only!.wb!) expect(mine, `${x.en} / ${k}`).toContain(k.split('/')[0]);
    }
  });
});

describe('rules texts of the catalogue', () => {
  it('every item of the catalogue says what it does', () => {
    const bare = data.CATALOG.filter((x) => !core.itemInfo(data, x.de) && !core.itemInfo(data, x.en)).map((x) => x.en);
    expect(bare).toEqual([]);
  });
  it("an item gets its own text, not a neighbour's", () => {
    const name = (n: string) => core.itemInfo(data, n)?.name;
    expect(name('Banner')).toBe('Banner');
    expect(name('Clan Pestilens banner')).toBe('Clan Pestilens Banner');
    expect(name('Familiar')).toBe('Familiar');
    expect(name('Scroll of the Rat Familiar')).toBe('Scroll of the Rat Familiar');
    expect(name('Obsidianwaffe')).toBe('Obsidian weapon');
    expect(name('Zharr obsidian weapon')).toBe('Zharr obsidian weapon');
    expect(name('War Horn of Nagarythe')).toBe('War horn of Nagarythe');
    expect(name('Kleine Leiter')).toBe('Small ladder');
    expect(name('Große Leiter')).toBe('Large ladder');
  });
  // #20: the cloak has the silk clothes' effect (mordheimer.net, FAQ "Single use items": "Cathayan Silk Cloak (first rout test)")
  it('the Cathayan silk cloak says what the silk clothes do: re-roll the first failed Rout test', () => {
    const cloak = core.itemInfo(data, 'Kathay-Seidenumhang');
    expect(cloak?.name).toBe('Cathayan silk cloak');
    expect(cloak?.text).toMatch(/re-roll/i);
    expect(cloak?.text).toMatch(/Rout test/);
    expect(cloak?.text).not.toMatch(/to hit/);
    expect(cloak?.line).not.toMatch(/Emissary/);
  });
  // these showed the text of a plainer weapon whose pattern matched first
  // (the sword breaker the sword's, the Hammer of witches – a book – the mace's)
  it('a special weapon is not mistaken for the plain one', () => {
    const name = (n: string) => core.itemInfo(data, n)?.name;
    expect(name('Schwertbrecher')).toBe('Sword breaker');
    expect(name('Zwergenaxt')).toBe('Dwarf axe');
    expect(name('Disease Dagger')).toBe('Disease dagger');
    expect(name('Hexenhammer')).toBe('Hammer of witches');
    expect(name('Reiterhammer')).toBe("Horseman's hammer");
    expect(name('Sigmaritischer Kriegshammer')).toBe('Sigmarite warhammer');
    expect(name('Harpunenarmbrust')).toBe('Harpoon Crossbow');
    expect(name('Ostländer DL-Jagdbüchse')).toBe('Ostlander double-barrelled hunting rifle');
    expect(name('Ostländer DL-Pistole')).toBe('Ostlander double-barrelled pistol');
    // and the plain ones keep theirs
    expect(name('Schwert')).toBe('Sword');
    expect(name('Axt')).toBe('Axe');
    expect(name('Dolch')).toBe('Dagger');
    expect(name('Streitkolben')).toBe('Mace / Hammer / Club');
    expect(name('Armbrust')).toBe('Crossbow');
    expect(name('Pistole')).toBe('Pistol');
  });
  it('the brazier iron counts as two-handed, from its text', () => {
    const s = core.newWarband(data, 'wh');
    expect(core.isTwoHanded(core.ctxOf(data, s), 'Brazier Iron')).toBe(true);
  });
});

/* The second check of every warband against its page (docs/rules-audit.md, part K; Rob, 24.12.2026). */
describe('check of 24.12.2026', () => {
  const ctxOf = (wb: string, over: Partial<WarbandState> = {}) =>
    core.ctxOf(data, { ...core.newWarband(data, wb), ...over } as WarbandState);
  const hires = (wb: string) => core.hireEligibility(ctxOf(wb), wb).allowed.map((h) => h.key);
  const start = (wb: string, ...ids: string[]) => {
    let s = { ...core.newWarband(data, wb), models: [] } as WarbandState;
    for (const id of ids) s = core.addUnit(core.ctxOf(data, s), id);
    return s;
  };
  const skillsOf = (wb: string, id: string) =>
    core
      .skillListsFor(ctxOf(wb), unit(wb, id))
      .filter(([l]) => !/^\[(Combat|Shooting|Academic|Strength|Speed)/.test(l))
      .flatMap(([, k]) => k.map((x) => x[0]));

  it('human warbands of grade 2a hire what any human warband may', () => {
    for (const wb of [
      'dreamwalkers',
      'graverobbers',
      'mazzalupo',
      'nippon',
      'orderofthemare',
      'stirwood',
      'protectorate',
      'sorcerous',
      'vampirehunters',
      'halflings',
    ]) {
      expect(hires(wb), wb).toEqual(
        expect.arrayContaining(['biggamehunter', 'dwarfpathfinder', 'witchhunterHS', 'imperialtactician']),
      );
    }
    expect(hires('graverobbers')).not.toContain('warriorpriest');
  });
  it('the exclusions their pages name hold', () => {
    for (const k of ['bountyhunter', 'wolfpriest', 'norseshaman', 'darkelfassassin'])
      expect(hires('outlaws'), k).not.toContain(k);
    expect(hires('shadowwarriors')).not.toContain('imperialassassin');
    expect(hires('pitfighters')).toEqual(
      expect.arrayContaining(['freelancer', 'trollslayer', 'dwarftreasurehunter', 'bard']),
    );
    expect(hires('pitfighters')).not.toContain('elfranger');
    expect(hires('reavers').sort()).toEqual(['biggamehunter', 'ogre', 'tileanmarksman', 'trollslayer']);
    expect(hires('maneaters')).toContain('halflingknight');
  });
  it('Chaos Dwarfs also hire what all warbands, Orcs or Chaos may', () => {
    for (const wb of ['sonsofhashut', 'blackdwarfs']) {
      expect(hires(wb), wb).toEqual(
        expect.arrayContaining([
          'beggar',
          'nomadscout',
          'pathfinder',
          'blackorcoverseer',
          'chaosfury',
          'chaoscentaur',
          'hobgoblinscout',
        ]),
      );
      expect(hires(wb), wb).not.toContain('elfranger');
    }
  });
  it('Beastmen and the Carnival hire only those whose entry names them', () => {
    expect(hires('beastmen').sort()).toEqual([
      'chaoscentaur',
      'chaosfury',
      'cursedhillman',
      'emissary',
      'ogreslavemaster',
      'ungortrapper',
    ]);
    expect(hires('carnival').sort()).toEqual(['chaosfury', 'emissary', 'ogreslavemaster']);
  });
  it('Horned Hunters follow Taal and are no Chaos warband (Rob)', () => {
    expect(data.WBHIRE.hornedhunters).toMatchObject({ align: 'good', human: true });
    expect(data.WBHIRE.hornedhunters!.chaos).toBeUndefined();
    expect(hires('hornedhunters').sort()).toEqual(hires('vampirehunters').sort());
    for (const k of [
      'chaosfury',
      'chaoscentaur',
      'cursedhillman',
      'emissary',
      'ogreslavemaster',
      'slaver',
      'ungortrapper',
    ])
      expect(hires('hornedhunters'), k).not.toContain(k);
    const personae = core.dpEligibility(ctxOf('hornedhunters'), 'hornedhunters').allowed.map((d) => d.key);
    expect(personae).toContain('truthsayer');
    for (const k of ['maximilian', 'akshoakhash', 'darkemissary']) expect(personae, k).not.toContain(k); // Mad Max's entry names them
  });
  it('the Court of the Profane Pleasures hires like the Cult of the Possessed (Rob)', () => {
    expect(hires('cppleasures')).toEqual(hires('possessed'));
    const personae = (wb: string) => core.dpEligibility(ctxOf(wb), wb).allowed.map((d) => d.key);
    expect(personae('cppleasures')).toEqual(personae('possessed'));
  });
  it('Halflings without a dagger on their list have the free one and may not take another (Rob)', () => {
    const DAGGER = 'Dolch (1. gratis)';
    for (const id of [
      'halflingel',
      'halflingyo',
      'halflingsc',
      'halflingwa',
      'halflingco',
      'halflingth',
      'villageogr',
    ]) {
      const more = ['halflingco', 'halflingth', 'villageogr'].includes(id); // these three have daggers on their list
      const c = core.ctxOf(data, start('halflings', id));
      const m = c.s.models[0]!;
      expect(m.eq?.[DAGGER], id).toBe(1);
      expect(core.eqCost(c, m), id).toBe(0);
      expect(core.listProblem(c, m.uid, DAGGER, 2), id).toBe(more ? '' : 'only the free dagger');
      expect(core.setListQty(c, m.uid, DAGGER, 2).models[0]!.eq?.[DAGGER], id).toBe(more ? 2 : 1);
      expect(core.canReceive(c, m.uid, { key: 'Dolch', rare: false }).ok, id).toBe(more);
    }
  });
  it('Ithilmar in the list of the Wood Elf scouts, for Heroes only', () => {
    for (const [nm, price] of [
      ['Ithilmar-Knüppel', 6],
      ['Ithilmar-Axt', 10],
      ['Ithilmar-Schwert', 20],
    ] as const)
      expect(row('weScout', nm), nm).toEqual([nm, price, { heroes: true, start: true, later: 'Ithilmar-Waffe' }]);
    expect(row('weScout', 'Ithilmar-Rüstung')).toEqual(['Ithilmar-Rüstung', 60, { heroes: true, start: true }]);
  });
  it('the Silver-tip Stake costs the 10 gc of the equipment lists everywhere', () => {
    expect(data.CATALOG.find((x) => x.de === 'Silver-tip Stake')?.cost).toBe(10);
    for (const k of ['vhHero', 'vhPilgrim']) expect(row(k, 'Silver-tip Stake')?.[1], k).toBe(10);
  });
  it('Undead and Skaven of grade 2a hire the Hired Swords of Undead and Skaven', () => {
    for (const wb of ['mastersofhorror', 'necrarchs', 'strigos'])
      expect(hires(wb), wb).toEqual(expect.arrayContaining(['graverobber', 'cursedhillman']));
    expect(hires('moulder')).toContain('clanskryreratogre');
  });

  it('prices and lists', () => {
    expect(list('arabWarrior')).toContain('Light armour 20');
    for (const k of ['ccHero', 'ccPiper']) expect(row(k, 'Kathay-Seidenpanzer')?.[1], k).toBe(15);
    for (const nm of ['Langbogen', 'Forest Cloak', 'Jagdpfeile'])
      expect(row('swOutlaws', nm)?.[2]?.heroes, nm).toBe(true);
    expect(data.LISTS[unit('snotlings', 'runt').eq as string]!.Rüstung!.every((r) => r[2]?.heroes)).toBe(true);
    expect(unit('snotlings', 'snotlingwh').eq).toBeNull();
  });
  it('a Halfling Thief pays 40 gc for a brace of pistols, 25 for one', () => {
    const s = start('halflings', 'halflingth');
    const c = core.ctxOf(data, s),
      m = s.models[0]!;
    const cost = (n: number) => core.eqCost(c, { ...m, eq: { Pistole: n } });
    expect([cost(1), cost(2), cost(3)]).toEqual([25, 40, 65]);
  });
  it('Large monsters count 20 for the rating', () => {
    expect(unit('necrarchs', 'abominatio').large).toBe(true);
    expect(unit('halflings', 'villageogr')).toMatchObject({ large: true, promoCatsFixed: ['combat', 'strength'] });
  });
  it('a Moulder Rat Ogre must take a mutation', () => {
    const s = start('moulder', 'ratogre');
    expect(core.warbandWarnings(core.ctxOf(data, s)).join()).toMatch(/needs at least 1 mutation/);
  });
  it('a Cleric takes the place of a Champion or a Petty Thief', () => {
    for (const [wb, champ, thief, cleric] of [
      ['stirwood', 'champion', 'pettythiev', 'cleric'],
      ['outlaws', 'ochampion', 'pettythief', 'ocleric'],
    ] as const) {
      const full = core.ctxOf(data, start(wb, champ, champ, thief, thief));
      expect(core.unitMax(full, unit(wb, cleric)), wb).toBe(0);
      expect(core.ratioReason(full, unit(wb, cleric)), wb).toMatch(/at most 4 together with/);
      const with3 = core.ctxOf(data, start(wb, champ, champ, thief, cleric));
      expect(core.unitMax(with3, unit(wb, thief)), wb).toBe(1);
      expect(core.ratioReason(core.ctxOf(data, start(wb, champ)), unit(wb, champ)), wb).toBeNull();
    }
  });
  it('a Huntsman takes the place of a Templar', () => {
    expect(
      core.unitMax(core.ctxOf(data, start('protectorate', 'templar', 'templar')), unit('protectorate', 'huntsman')),
    ).toBe(0);
    expect(core.unitMax(core.ctxOf(data, start('protectorate', 'huntsman')), unit('protectorate', 'templar'))).toBe(1);
  });
  it('Marauders take 0-3 Gors with a Seer of Chaos Undivided, and none otherwise', () => {
    const gor = unit('maraudersofchaos', 'gor');
    const s = start('maraudersofchaos', 'seer');
    expect(core.unitMax(core.ctxOf(data, { ...s, mark: 'undivided' } as WarbandState), gor)).toBe(3);
    expect(core.unitMax(core.ctxOf(data, { ...s, mark: 'eagle' } as WarbandState), gor)).toBe(0);
    const none = core.ctxOf(data, { ...s, models: [], mark: 'undivided' } as WarbandState);
    expect(core.unitMax(none, gor)).toBe(0);
    expect(core.ratioReason(none, gor)).toMatch(/only with a Seer and the Mark of Chaos Undivided/);
    expect(gor.profile).toEqual(unit('beastmen', 'gor').profile);
  });
  it('the Vim-To Mage casts Elemental Magic and carries staff and dagger only', () => {
    const s = start('nippon', 'vimtomage');
    expect(core.casterLore(core.ctxOf(data, s), s.models[0]!)).toBe('elementalMagic');
    expect(list('npVimTo')).toHaveLength(2);
  });
  it('Order of the Mare: the values of the revised page', () => {
    expect(unit('orderofthemare', 'paragon')).toMatchObject({ cost: 65, sk: ['combat', 'strength', 'speed'] });
    expect(unit('orderofthemare', 'gallant').profile).toMatchObject({ WS: 3, S: 4 });
    expect(unit('orderofthemare', 'pilgrim').cost).toBe(20);
    expect(unit('orderofthemare', 'esquiresse').sk).toEqual(['combat', 'academic', 'speed']);
    for (const [nm, price] of [
      ['Lanze', 20],
      ['Rossharnisch (Barding)', 20],
      ['Riding/Draft Horse', 20],
      ['Warhorse', 40],
    ] as const)
      expect(row('omKnight', nm), nm).toEqual([nm, price, { start: true }]);
  });

  it('every special skill can be chosen one by one, by those who may learn it', () => {
    for (const [k, set] of Object.entries(data.SKILLSETS)) expect(set.skills.length, k).toBeGreaterThan(0);
    expect(skillsOf('vampirehunters', 'slayer')).toEqual([
      'Iron Will',
      'Righteous Aura',
      'Thirst for Vengeance',
      'Blessing of Morr',
      'Touch of Darkness',
    ]);
    expect(skillsOf('vampirehunters', 'priestofmo')).toEqual(['Thirst for Vengeance', 'Blessing of Morr']);
    expect(skillsOf('strigos', 'strigoivam')).toEqual([
      'Iron Sinews',
      'Great Thirster',
      'Curse of the Revenant',
      'Dark Arts',
    ]);
    expect(skillsOf('strigos', 'domnu')).toEqual(['Light Fingers', 'Practiced Arm']);
    expect(skillsOf('ogrehunters', 'ogrehunter')).toEqual([
      'Crude Belch',
      'Scent Hound',
      'Sabre Trainer',
      'Maneater',
      'Bull Charge',
      'Bellowing Roar',
    ]);
    expect(skillsOf('ogrehunters', 'trapper')).toEqual([
      'Crude Belch',
      'Scent Hound',
      'Sabre Trainer',
      'Set Traps',
      'Infiltration',
      'Netter',
    ]);
    for (const id of ['thrall', 'wolfman', 'hunchback'])
      expect(skillsOf('mastersofhorror', id), id).toEqual(['Lunatic']);
    expect(skillsOf('mastersofhorror', 'madscienti')).toEqual(['Surgeon', 'Alchemist', 'Apt Revitalist', 'Lunatic']);
    expect(unit('mastersofhorror', 'wolfman').sk).toEqual(expect.arrayContaining(['combat', 'strength', 'speed']));
  });
  it('the Vampire Hunters have the Funerary Rites of their own page', () => {
    expect(data.SPELLS.funeraryRitesSylvania!.spells.map((x) => x[0])).toEqual([
      "Morr's Protection (6)",
      'Death Holds No Fear (auto)',
      'Sanctity of the Fallen (5)',
      'Hand of Morr (9)',
      'Do you know who I am? (9)',
      'I am death! (7)',
    ]);
    const s = start('vampirehunters', 'priestofmo');
    expect(core.casterLore(core.ctxOf(data, s), s.models[0]!)).toBe('funeraryRitesSylvania');
  });

  it('no unit carries the description of another', () => {
    const lore = JSON.parse(readFileSync(new URL('../../data/unitlore.json', import.meta.url), 'utf8')).LORE as Record<
      string,
      Record<string, string>
    >;
    const twice: string[] = [];
    for (const [wb, units] of Object.entries(lore)) {
      const seen = new Map<string, string>();
      for (const [id, t] of Object.entries(units)) {
        const o = seen.get(t);
        if (o) twice.push(`${wb}: ${o} = ${id}`);
        seen.set(t, id);
        expect(t.includes('\u0000') || t.includes('\u270f'), `${wb}/${id}`).toBe(false);
      }
    }
    expect(twice).toEqual([]);
  });
});
