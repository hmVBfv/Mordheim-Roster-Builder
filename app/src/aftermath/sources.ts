/* Where a find or an item of the stash came from, in words: the save holds a key ('explore', 'district:marketsquare', 'location:3 3'). */
import type { GameData } from '@mordheim/core';

const WORDS: Record<string, string> = {
  explore: 'Exploration',
  wyrdstone: 'Wyrdstone sale',
  upkeep: 'Upkeep',
  gatefee: 'Gate fee',
  scenario: 'Scenario',
  captive: 'Captive',
  duty: 'Warband duty',
  'effect-roll': 'Lasting effect',
  'effect-end': 'Lasting effect',
};

const REPEAT = ['', '', 'double', 'triple', 'four', 'five', 'six'];

/** A place of the Exploration chart as a player reads it: "Well (double 1)", "Tavern (triple 1)", "Prison (four 2s)". */
export function placeName(data: GameData, key: string): string {
  const name = data.PB_LOCATIONS.find((l) => l[0] === key)?.[1];
  const dice = key.split(' ');
  if (!name) return key;
  const word = REPEAT[dice.length];
  return `${name} (${word} ${dice[0]}${dice.length > 3 ? 's' : ''})`;
}

export function sourceLabel(data: GameData, source: string): string {
  const colon = source.indexOf(':');
  const kind = colon < 0 ? source : source.slice(0, colon);
  const key = colon < 0 ? '' : source.slice(colon + 1);
  if (kind === 'location') return `Place: ${placeName(data, key)}`;
  if (kind === 'district') return data.DISTRICTS.find((d) => d.id === key)?.name ?? 'District';
  return WORDS[kind] ?? 'Other';
}
