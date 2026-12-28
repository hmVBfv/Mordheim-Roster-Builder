/* What the drawing of the city needs beside the rules data: the measures of the sheet, the short names and on which side of its district
   each stands, and the ornament – the river, the wall and the camps before the gates. Drawn here; no picture of a printed map is used. */
import type { District } from '@mordheim/core';

/** The sheet: 1000 wide, and as `coords` are thousandths of a map of 3:2, a district's y is two thirds of its thousandths. */
export const at = (d: District): { x: number; y: number } => ({ x: d.coords[0], y: Math.round((d.coords[1] * 2) / 3) });
export const SHEET = { x: 15, y: 55, width: 930, height: 520 };
/** Only the city within its wall: the small map has no names, so it needs no room for them. */
export const CITY = { x: 112, y: 66, width: 740, height: 492 };
export const viewBox = (b: typeof SHEET) => `${b.x} ${b.y} ${b.width} ${b.height}`;

const SHORT: Record<string, string> = {
  steinhardt: 'Steinhardt’s Palace',
  execsquare: 'Executioner’s Sq.',
  statuegotthard: 'Statue of Gotthard',
  merchantsquarter: 'Merchants’ Qtr.',
};
export const shortName = (d: District) => SHORT[d.id] ?? d.name.replace(/^The /, '');

export type Side = 'left' | 'right' | 'above' | 'below';
const SIDES: Record<string, Side> = {
  westgate: 'left',
  ravenbarracks: 'above',
  statuegotthard: 'above',
  dwarvendistrict: 'left',
  gaol: 'left',
  cemetery: 'left',
  middlebridge: 'above',
  therock: 'left',
  rivergate: 'above',
  quayside: 'left',
  greatlibrary: 'above',
  littlemoot: 'right',
  cityhall: 'above',
  templesigmar: 'right',
  eastgate: 'right',
};
export const sideOf = (id: string): Side => SIDES[id] ?? 'below';

export const RIVER = 'M508,40 C500,120 448,205 410,298 C398,350 408,395 422,431 C436,480 440,540 436,600';
export const WALL = { cx: 482, cy: 312, rx: 352, ry: 232 };
export const CAMPS: [name: string, x: number, y: number][] = [
  ['Cutthroat’s Den', 84, 150],
  ['Sigmarhaven', 668, 84],
  ['Brigandsburg', 884, 418],
  ['Black Pit', 566, 562],
];

/** How far from its middle a district answers to a finger: as far as it can without reaching into its neighbour's. */
export function tapRadius(d: District, all: readonly District[]): number {
  const p = at(d);
  const next = Math.min(...all.filter((o) => o.id !== d.id).map((o) => Math.hypot(at(o).x - p.x, at(o).y - p.y)));
  return Math.min(28, next / 2);
}
