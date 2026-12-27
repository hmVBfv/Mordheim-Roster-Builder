/* Diseases that a spell or rule can inflict. Each is a rule of its own in the data (AFFLICTIONS), so that whatever
   only names one can show what it does. */
import type { GameData, ItemInfo } from '../data/types.ts';

/** A piece of a rules text: plain words, or the name of a disease with its rule. */
export type TextPart = string | { word: string; info: ItemInfo };

/* the data writes the apostrophe both ways */
const pattern = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]");

/** A rules text cut at the names of the diseases it mentions; the pieces put together are the text again. */
export function splitByAffliction(data: GameData, text: string): TextPart[] {
  const all = data.AFFLICTIONS;
  if (!all.length) return [text];
  const re = new RegExp(`(${all.map((a) => pattern(a.name)).join('|')})`, 'gi');
  return text.split(re).flatMap((piece, i): TextPart[] => {
    if (i % 2 === 0) return piece ? [piece] : [];
    const info = all.find((a) => new RegExp(`^${pattern(a.name)}$`, 'i').test(piece))!;
    return [{ word: piece, info }];
  });
}
