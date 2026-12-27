/* Things a spell or rule names that have rules of their own: the diseases it can inflict (AFFLICTIONS) and the creatures it
   calls up (bestiary entries with `namedAs`). So whatever only names one can show what it is. */
import type { BeastDef, GameData, ItemInfo } from '../data/types.ts';

/** A piece of a rules text: plain words, or the name of something with its rule. */
export type TextPart = string | { word: string; info: ItemInfo };

/* the data writes the apostrophe both ways */
const pattern = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]");

/** A creature as one text: its profile, what it carries and its rules. */
const creature = (b: BeastDef) =>
  [
    `${Object.entries(b.profile)
      .map(([k, v]) => `${k} ${v}`)
      .join(', ')}.`,
    `Weapons/Armour: ${b.equipment ?? 'None'}.`,
    ...b.rules.map(([name, text]) => `${name}: ${text}`),
  ].join(' ');

/** Every word that has a rule of its own, with that rule. */
function namedRules(data: GameData): { match: string; info: ItemInfo }[] {
  return [
    ...data.AFFLICTIONS.map((a) => ({ match: a.name, info: a })),
    ...data.BESTIARY.flatMap((b) =>
      b.namedAs ? [{ match: b.namedAs, info: { name: b.name, line: `Creature · ${b.src}`, text: creature(b) } }] : [],
    ),
  ];
}

/** A rules text cut at the names it mentions that have rules of their own; the pieces put together are the text again. */
export function splitByNamedRule(data: GameData, text: string): TextPart[] {
  const all = namedRules(data);
  if (!all.length) return [text];
  const re = new RegExp(`(${all.map((r) => pattern(r.match)).join('|')})`, 'gi');
  return text.split(re).flatMap((piece, i): TextPart[] => {
    if (i % 2 === 0) return piece ? [piece] : [];
    const { info } = all.find((r) => new RegExp(`^${pattern(r.match)}$`, 'i').test(piece))!;
    return [{ word: piece, info }];
  });
}
