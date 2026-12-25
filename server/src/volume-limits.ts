/* How much text the server keeps in the lists it answers in one piece. A
   count of entries does not bound such an answer: a few hundred large ones
   are more than the container's memory. Each list therefore has a ceiling in
   characters and in objects and arrays (json-limits.ts), far above what a
   group really writes. A rewrite that does not grow is always taken, so an
   entry already over the ceiling can still be cut down. */
import type { DB } from './db.ts';
import { countContainers } from './json-limits.ts';

export const MB = 1024 * 1024;

/** What a stored text weighs: characters, and objects and arrays. */
export interface Weight {
  chars: number;
  containers: number;
}
export const weightOf = (json: string): Weight => ({ chars: json.length, containers: countContainers(json) });

// `{` and `[` in a stored text, counted by SQLite
const containers = (col: string) => `length(${col}) - length(replace(replace(${col}, '{', ''), '[', ''))`;
/** The two sums of a `Weight` over a column (or an SQL expression of columns). */
export const weightSql = (col: string) =>
  `coalesce(sum(length(${col})), 0) AS chars, coalesce(sum(${containers(col)}), 0) AS containers`;

const ceiling = (mb: number): Weight => ({ chars: mb * MB, containers: 200_000 });

/** The entries of one account's Library. */
export const LIBRARY_VOLUME = ceiling(16);
/** Per campaign: its opponent groups, its scenarios, the NPCs of its world, its chapters – each on its own. */
export const CAMPAIGN_VOLUME = ceiling(8);
/** The notes one member keeps in one campaign, so one member cannot use up the room of the others. */
export const NOTES_VOLUME = ceiling(4);
/** The shares of one account that still hold a warband. */
export const SHARES_VOLUME = ceiling(16);
export const MAX_OPEN_SHARES = 50;

/** One list: a table, the text that counts, and which of its rows belong together. */
export interface List {
  table: string;
  text: string;
  where: string;
  args: unknown[];
}

/** Whether writing `text` under `id` would take the list over its ceiling. */
export function overVolume(db: DB, list: List, id: string, text: string, max: Weight): boolean {
  const sum = (match: '=' | '!=') =>
    db
      .prepare(`SELECT ${weightSql(list.text)} FROM ${list.table} WHERE ${list.where} AND id ${match} ?`)
      .get(...list.args, id) as Weight;
  const others = sum('!=');
  const add = weightOf(text);
  if (others.chars + add.chars <= max.chars && others.containers + add.containers <= max.containers) return false;
  const before = sum('=');
  return add.chars > before.chars || add.containers > before.containers;
}

/** The reason told to whoever is refused. */
export const overProblem = (what: string, max: Weight) =>
  `${what} at most ${max.chars / MB} MB – remove or shorten some first`;
