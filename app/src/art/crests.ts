/* The pixel crest of each warband (Rob, 20.12.2026): a hanging banner, 256 × 256, in `public/crests/<slug>.png`.
   Not in the precache (vite.config.ts): a crest is cached the first time it is seen. Own art, nothing from
   Games Workshop material. */

/** Warband key (`data/warbands/`) → crest. */
export const CRESTS: Readonly<Record<string, string>> = {
  // core
  merc: 'reikland', possessed: 'possessed', wh: 'witch-hunters', sos: 'sisters-of-sigmar', undead: 'undead', skaven: 'skaven',
  // 1a
  averland: 'averland', beastmen: 'beastmen', carnival: 'carnival-of-chaos', dwarftreasure: 'dwarfs', kislev: 'kislev',
  orcmob: 'orc-mob', ostlander: 'ostland',
  // 1b
  amazons: 'amazons', amazonslustria: 'amazons', arabian: 'arabian-tomb-raiders', blackorcs: 'black-orcs', bretonnian: 'bretonnians',
  darkelves: 'dark-elves', dwarfrangers: 'dwarf-rangers', forestgoblins: 'forest-goblins', gunnery: 'gunnery-school-of-nuln',
  hochland: 'hochland-bandits', hornedhunters: 'horned-hunters', lizardmen: 'lizardmen', mootlanders: 'mootlanders',
  norse: 'norse-explorers', ostermark: 'ostermarkers', outlaws: 'outlaws-of-stirwood', outriders: 'imperial-outriders',
  pirates: 'pirates', pitfighters: 'pit-fighters', shadowwarriors: 'shadow-warriors', skavenpest: 'skaven-pestilens',
  tileans: 'tileans', tombguardians: 'tomb-guardians',
  // 1c
  battlemonks: 'battle-monks-of-cathay', blackdwarfs: 'black-dwarfs', bretchapel: 'bretonnian-chapel-guard',
  caravans: 'merchant-caravans', cavalcade: 'cursed-cavalcade', cppleasures: 'court-of-profane-pleasures',
  maneaters: 'maneaters', maraudersofchaos: 'marauders-of-chaos', nightgoblins: 'night-goblins', reavers: 'lustrian-reavers',
  restless: 'restless-dead', sonsofhashut: 'sons-of-hashut',
  // 2a
  dreamwalkers: 'dreamwalkers-cult-of-morr', druchii: 'druchii', graverobbers: 'grave-robbers', halflings: 'halflings',
  mastersofhorror: 'masters-of-horror', mazzalupo: 'mazzalupo', moulder: 'skaven-clan-moulder', necrarchs: 'necrarchs',
  nippon: 'nipponese-expedition', ogrehunters: 'ogre-hunting-party', orderofthemare: 'order-of-the-mare',
  protectorate: 'protectorate-of-sigmar', slayercult: 'dwarf-slayer-cult', snotlings: 'snotlings', sorcerous: 'sorcerous-society',
  stirwood: 'outlaws-of-stirwood', strigos: 'survivors-of-strigos', vampirehunters: 'vampire-hunters-of-sylvania',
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
  'adventurers', 'araby-smugglers', 'blood-dragons', 'bretonnian-grail-companions', 'bretonnian-knights-errant', 'channel-rats',
  'clan-angrund', 'clockworkers', 'crooked-moon', 'disciples-of-maldred', 'dwarf-guildsmen', 'estalian-corsairs', 'fen-guard',
  'ghost-pirates', 'high-elves', 'khorne-raiders', 'knights-of-the-bitter-moors', 'lords-of-the-marsh', 'lothern-sea-patrol',
  'low-kings', 'pirates-of-the-cathayan-sea', 'savage-orcs', 'silent-brotherhood', 'skaven-clan-mors', 'skaven-clan-skryre',
  'slave-uprising', 'slavers', 'underworld-alliance', 'wasteland-privateers', 'watchmen',
];

/** The crest slug of a warband (and its subtype), or undefined for a key the art does not know. */
export function crestFor(wb: string | undefined | null, subtype?: string | null): string | undefined {
  if (!wb) return undefined;
  return (subtype ? SUBTYPE_CRESTS[wb]?.[subtype] : undefined) ?? CRESTS[wb];
}
