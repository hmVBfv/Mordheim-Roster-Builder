/* The game data the parity tests run on. Legacy knows no limit on War Beasts (a Beastmaster's beasts: `beasts`, `beastMax`; report #198) and treat a Hero who may be made a Wizard for gold as one from the start (`wizardOption`; report
   #199, docs/behaviour-changes.md), a unit's upgrade for gold (`upgradeOption`, Black Orc Blood; report #217), the places units share (`maxWith`: a Cleric instead of a Champion or a Petty Thief), a unit that needs a Mark (`needsMark`: the Gors of a Seer of Chaos
   Undivided), a save that holds only under a condition (`svAlways`, core/test/conditional-saves.test.ts) and the Halfling Thief's price for a brace (`brace` on a row of his list; docs/behaviour-changes.md, "Abgleich vom 24.12.2026") and what a mutation or a Mark adds to the profile (`MUTMODS`, `MARK_MODS`, core/test/mutation-profile.test.ts) and the Leadership a district gives the leader (`gives: 'leaderLd'`, core/test/district-bonuses.test.ts), so both sides
   are compared on the data without those keys – these eleven, nothing else. Their own tests are in core/test/war-beasts.test.ts, core/test/wizard-option.test.ts and core/test/black-orc-blood.test.ts and core/test/data-audit.test.ts. */
import { readFileSync } from 'node:fs';
import { createGameData } from '../../src/data/gameData.ts';
import { DATA_FILES, type GameData, type RawGameData } from '../../src/data/types.ts';
import { DEFAULT_DATA_DIR } from '../../src/node.ts';

/** A list as the parity data has it: legacy reads the files as they are, with the price for a brace it does not know. */
export const withoutBrace = <T>(list: T): T =>
  list &&
  (JSON.parse(JSON.stringify(list), (_k, v) =>
    Array.isArray(v) && (v[2] as { brace?: number } | undefined)?.brace ? v.slice(0, 2) : v,
  ) as T);

/** District effects as the parity data has them: legacy reads the file as it is, with the mark on the leader's +1 Ld. */
export const withoutLeaderLd = <T extends { gives?: string }>(effects: T[]): T[] =>
  effects.map((e) => {
    const { gives, ...rest } = e;
    return gives === 'leaderLd' ? (rest as T) : e;
  });

export function loadParityData(): GameData {
  const raw: RawGameData = {};
  for (const f of DATA_FILES)
    raw[f] = JSON.parse(readFileSync(`${DEFAULT_DATA_DIR}${f}.json`, 'utf8')) as Record<string, unknown>;
  const wbs = (raw.warbands as { WARBANDS: Record<string, { units?: Record<string, unknown>[] }> }).WARBANDS;
  for (const w of Object.values(wbs))
    for (const u of w.units ?? []) {
      delete u.beasts;
      delete u.beastMax;
      delete u.wizardOption;
      delete u.upgradeOption;
      delete u.maxWith;
      delete u.needsMark;
      delete u.svAlways;
      delete u.rout;
    }
  // the hirelings' conditional saves (Rob, 25.12.2026): legacy takes the best number their text states
  const hires = [
    (raw.hiredswords as { HIREDSWORDS: Record<string, { svAlways?: number | null; rout?: string }> }).HIREDSWORDS,
    (raw.dramatis as { DRAMATIS: Record<string, { svAlways?: number | null; rout?: string }> }).DRAMATIS,
  ];
  for (const t of hires)
    for (const e of Object.values(t)) {
      delete e.svAlways;
      delete e.rout;
    }
  const lists = (raw.warbands as { LISTS: Record<string, Record<string, unknown[][]>> }).LISTS;
  for (const l of Object.values(lists))
    for (const rows of Object.values(l))
      for (const r of rows) if ((r[2] as { brace?: number } | undefined)?.brace) r.length = 2;
  // Legacy counts the Horned Hunters as Chaos in its code (js/app.js); core does not (Rob, 24.12.2026; docs/behaviour-changes.md).
  (raw.warbands as { WBHIRE: Record<string, { chaos?: boolean }> }).WBHIRE.hornedhunters!.chaos = true;
  // mutations and the Mark's gift are counted into the profile only in core (reports #279/#280)
  delete (raw.mutations as { MUTMODS?: unknown }).MUTMODS;
  delete (raw.marks as { MARK_MODS?: unknown }).MARK_MODS;
  // the leader's +1 Ld for control of the Statue of Count Gotthard is counted only in core (K7); legacy lists the effect as text, as before
  const map = raw.campaign as { DISTRICTS: { effects: { gives?: string }[] }[] };
  for (const d of map.DISTRICTS) d.effects = withoutLeaderLd(d.effects);
  return createGameData(raw);
}
