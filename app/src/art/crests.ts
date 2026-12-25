/* The pixel crest of each warband (Rob, 20.12.2026): a hanging banner, 256 × 256, in `public/crests/<slug>.png`.
   Not in the precache (vite.config.ts): a crest is cached the first time it is seen. Own art, nothing from
   Games Workshop material. */

/** Warband key (`data/warbands/`) → crest. */
export const CRESTS: Readonly<Record<string, string>> = {
  // core
  // merc has none of its own: its city (SUBTYPE_CRESTS) is the crest, and a list that does not know the city shows none
  possessed: 'possessed',
  wh: 'witch-hunters',
  sos: 'sisters-of-sigmar',
  undead: 'undead',
  skaven: 'skaven',
  // 1a
  averland: 'averland',
  beastmen: 'beastmen',
  carnival: 'carnival-of-chaos',
  dwarftreasure: 'dwarfs',
  kislev: 'kislev',
  orcmob: 'orc-mob',
  ostlander: 'ostland',
  // 1b
  amazons: 'amazons',
  amazonslustria: 'amazons',
  arabian: 'arabian-tomb-raiders',
  blackorcs: 'black-orcs',
  bretonnian: 'bretonnians',
  darkelves: 'dark-elves',
  dwarfrangers: 'dwarf-rangers',
  forestgoblins: 'forest-goblins',
  gunnery: 'gunnery-school-of-nuln',
  hochland: 'hochland-bandits',
  hornedhunters: 'horned-hunters',
  lizardmen: 'lizardmen',
  mootlanders: 'mootlanders',
  norse: 'norse-explorers',
  ostermark: 'ostermarkers',
  outlaws: 'outlaws-of-stirwood',
  outriders: 'imperial-outriders',
  pirates: 'pirates',
  pitfighters: 'pit-fighters',
  shadowwarriors: 'shadow-warriors',
  skavenpest: 'skaven-pestilens',
  tileans: 'tileans',
  tombguardians: 'tomb-guardians',
  // 1c
  battlemonks: 'battle-monks-of-cathay',
  blackdwarfs: 'black-dwarfs',
  bretchapel: 'bretonnian-chapel-guard',
  caravans: 'merchant-caravans',
  cavalcade: 'cursed-cavalcade',
  cppleasures: 'court-of-profane-pleasures',
  maneaters: 'maneaters',
  maraudersofchaos: 'marauders-of-chaos',
  nightgoblins: 'night-goblins',
  reavers: 'lustrian-reavers',
  restless: 'restless-dead',
  sonsofhashut: 'sons-of-hashut',
  // 2a
  dreamwalkers: 'dreamwalkers-cult-of-morr',
  druchii: 'druchii',
  graverobbers: 'grave-robbers',
  halflings: 'halflings',
  mastersofhorror: 'masters-of-horror',
  mazzalupo: 'mazzalupo',
  moulder: 'skaven-clan-moulder',
  necrarchs: 'necrarchs',
  nippon: 'nipponese-expedition',
  ogrehunters: 'ogre-hunting-party',
  orderofthemare: 'order-of-the-mare',
  protectorate: 'protectorate-of-sigmar',
  slayercult: 'dwarf-slayer-cult',
  snotlings: 'snotlings',
  sorcerous: 'sorcerous-society',
  stirwood: 'outlaws-of-stirwood',
  strigos: 'survivors-of-strigos',
  vampirehunters: 'vampire-hunters-of-sylvania',
  woodelf: 'wood-elves-of-athel-loren',
};

/** A subtype with a crest of its own: warband key → subtype key → crest. */
export const SUBTYPE_CRESTS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  merc: { reik: 'reikland', midd: 'middenheim', mari: 'marienburg' },
  ostermark: { skReik: 'reikland', skMidd: 'middenheim', skMari: 'marienburg' },
  tileans: { miragliano: 'miragliano', remas: 'remas', trantio: 'trantio' },
};

/** Crests of warbands the data does not have yet (grade 2B): drawn, waiting for their warband. */
export const SPARE_CRESTS: readonly string[] = [
  'adventurers',
  'araby-smugglers',
  'blood-dragons',
  'bretonnian-grail-companions',
  'bretonnian-knights-errant',
  'channel-rats',
  'clan-angrund',
  'clockworkers',
  'crooked-moon',
  'disciples-of-maldred',
  'dwarf-guildsmen',
  'estalian-corsairs',
  'fen-guard',
  'ghost-pirates',
  'high-elves',
  'khorne-raiders',
  'knights-of-the-bitter-moors',
  'lords-of-the-marsh',
  'lothern-sea-patrol',
  'low-kings',
  'pirates-of-the-cathayan-sea',
  'savage-orcs',
  'silent-brotherhood',
  'skaven-clan-mors',
  'skaven-clan-skryre',
  'slave-uprising',
  'slavers',
  'underworld-alliance',
  'wasteland-privateers',
  'watchmen',
];

/** The crest slug of a warband (and its subtype), or undefined for a key the art does not know. */
export function crestFor(wb: string | undefined | null, subtype?: string | null): string | undefined {
  if (!wb) return undefined;
  return (subtype ? SUBTYPE_CRESTS[wb]?.[subtype] : undefined) ?? CRESTS[wb];
}

/* ---- the lore catalogue (data/lore.json): a place or a people wears the crest of the warband that is the same ---- */

/** Lore entry id → crest, where the entry is the very place or people of a crest (Rob, 20.12.2026: a warband of a city
    or region wears its arms, so the arms stand beside the city or region in the lore). Not the entry of a wider
    place the crest does not speak for. */
export const LORE_CRESTS: Readonly<Record<string, string>> = {
  // regions that have their arms
  reikland: 'reikland',
  middenheim: 'middenheim',
  marienburg: 'marienburg',
  averland: 'averland',
  ostland: 'ostland',
  kislev: 'kislev',
  miragliano: 'miragliano',
  remas: 'remas',
  trantio: 'trantio',
  ostermark: 'ostermarkers',
  // their courts and cults
  'reikland-court': 'reikland',
  'middenheim-court': 'middenheim',
  'lady-magritta': 'marienburg',
  // peoples and groups that are a warband of the game
  'witch-hunters': 'witch-hunters',
  'sisters-of-sigmar': 'sisters-of-sigmar',
  'master-of-the-possessed': 'possessed',
  'carnival-of-chaos-players': 'carnival-of-chaos',
  'dispossessed-dwarfs': 'dwarfs',
  'dwarf-rangers-of-the-old-ways': 'dwarf-rangers',
  'slayer-cult-of-grimnir': 'dwarf-slayer-cult',
  'chaos-dwarfs-of-zharr-naggrund': 'black-dwarfs',
  'hashutseps-expedition': 'sons-of-hashut',
  'kislevite-bands': 'kislev',
  'ostlander-trappers': 'ostland',
  'orc-warbosses': 'orc-mob',
  'black-orcs-of-grimgor': 'black-orcs',
  'night-goblin-tribes': 'night-goblins',
  'forest-goblin-tribes': 'forest-goblins',
  'amazons-of-lustria': 'amazons',
  'lizardmen-temple-guard': 'lizardmen',
  'lustrian-reavers': 'lustrian-reavers',
  'dark-elf-corsairs': 'dark-elves',
  'shadow-warriors-of-nagarythe': 'shadow-warriors',
  'wood-elves-of-athel-loren': 'wood-elves-of-athel-loren',
  'miragliano-crossbowmen': 'miragliano',
  'remasen-warbands': 'remas',
  'trantios-expedition': 'trantio',
  'mazzalupo-companies': 'mazzalupo',
  'mordheim-pirate-crews': 'pirates',
  'pit-fighter-circuit': 'pit-fighters',
  'nomads-of-araby': 'arabian-tomb-raiders',
  'tomb-guardians-of-nehekhara': 'tomb-guardians',
  'battle-monks-of-cathay': 'battle-monks-of-cathay',
  'merchant-caravans-of-the-silk-road': 'merchant-caravans',
  'maneater-ogres': 'maneaters',
  'nipponese-expedition-clan': 'nipponese-expedition',
  'questing-knights-of-bretonnia': 'bretonnians',
  'chapel-guard-of-the-lady': 'bretonnian-chapel-guard',
  'order-of-the-mare': 'order-of-the-mare',
  'imperial-gunnery-school-of-nuln': 'gunnery-school-of-nuln',
  'hochland-refugee-bandits': 'hochland-bandits',
  'outlaws-of-stirwood': 'outlaws-of-stirwood',
  'horned-hunters-of-taal': 'horned-hunters',
  'halfling-adventurers-of-the-moot': 'halflings',
  'clan-pestilens': 'skaven-pestilens',
  'clan-moulder': 'skaven-clan-moulder',
  'dreamwalkers-of-morr': 'dreamwalkers-cult-of-morr',
  'protectorate-of-sigmar': 'protectorate-of-sigmar',
  'sorcerous-societies': 'sorcerous-society',
  'masters-of-horror': 'masters-of-horror',
  'court-of-the-profane-pleasures': 'court-of-profane-pleasures',
  'blood-dragon-vampires': 'blood-dragons',
  'necrarch-vampires': 'necrarchs',
  'grave-robbers-of-sylvania': 'grave-robbers',
  'vampire-hunters-of-sylvania': 'vampire-hunters-of-sylvania',
  'norse-tribes': 'norse-explorers',
  'beastmen-of-the-old-world-forests': 'beastmen',
  'ostermark-warbands': 'ostermarkers',
};

/** The crest of a lore entry, if it has one. */
export const loreCrest = (id: string): string | undefined => LORE_CRESTS[id];
