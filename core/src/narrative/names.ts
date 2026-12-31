/* Names for warriors who still carry their unit's name (C7): a first name of
   his people, now and then with a byname. The lists are no rules data, so they
   live here and not in data/; Rob adds to them or replaces them.

   Pure and deterministic: the caller brings the random number. */
import type { Ctx } from '../rules/context.ts';
import { unitDef } from '../rules/lookup.ts';

export type NameFamily = 'human' | 'dwarf' | 'skaven' | 'elf' | 'greenskin';

export const NAME_LISTS: Record<NameFamily, { first: readonly string[]; bynames: readonly string[] }> = {
  human: {
    first: [
      'Albrecht',
      'Bertolt',
      'Dietmar',
      'Eckhart',
      'Falk',
      'Gerwin',
      'Hartmut',
      'Jost',
      'Konrad',
      'Lutz',
      'Odo',
      'Ruprecht',
      'Tilo',
      'Wendel',
      'Adelheid',
      'Gerlinde',
      'Hedda',
      'Irmgard',
      'Jutta',
      'Mathilde',
      'Ottilie',
      'Roswitha',
    ],
    bynames: ['the Grey', 'the Younger', 'One-Eye', 'Redbeard', 'the Quiet', 'Halfpenny', 'the Lucky', 'Crow'],
  },
  dwarf: {
    first: ['Brokk', 'Dorri', 'Grundi', 'Harek', 'Kettil', 'Norgrim', 'Olvar', 'Rurik', 'Ulfar', 'Varn', 'Yngvar'],
    bynames: ['Ironbrow', 'Stonehand', 'Coalbeard', 'Oathkeeper'],
  },
  skaven: {
    first: ['Skritch', 'Kreel', 'Vrisk', 'Thratch', 'Quirrik', 'Nibb', 'Gnarl', 'Rikkit', 'Skeel', 'Tchak'],
    bynames: ['Blacktail', 'Halfear', 'Rotfang', 'the Quick'],
  },
  elf: {
    first: ['Aelar', 'Caelith', 'Faelan', 'Ilthas', 'Lirien', 'Maerond', 'Nythra', 'Saelis', 'Thaevar', 'Ylleth'],
    bynames: ['Swiftarrow', 'Dawnwatcher', 'the Silent'],
  },
  greenskin: {
    first: ['Urk', 'Mugg', 'Dregg', 'Bogrot', 'Krump', 'Gnash', 'Ruk', 'Nark', 'Brak', 'Tugg', 'Skarg'],
    bynames: ['Legbiter', 'Onetoof', 'da Sneaky'],
  },
};

/** The races (keys of the racial maximums) that do not use the human list. */
const FAMILY: Record<string, NameFamily> = {
  dwarf: 'dwarf',
  skaven: 'skaven',
  elf: 'elf',
  druchii: 'elf',
  orc: 'greenskin',
  blackorc: 'greenskin',
  goblin: 'greenskin',
  forestgoblin: 'greenskin',
  snotling: 'greenskin',
  gnoblar: 'greenskin',
};

export const nameFamily = (race: string): NameFamily =>
  Object.prototype.hasOwnProperty.call(FAMILY, race) ? FAMILY[race]! : 'human';

/* A small seeded generator (mulberry32), so that neighbouring seeds give unrelated names. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A first name of the race's people, in one of three cases with a byname. */
export function suggestName(race: string, seed: number): string {
  const { first, bynames } = NAME_LISTS[nameFamily(race)];
  const next = seeded(seed);
  const pick = (list: readonly string[]) => list[Math.floor(next() * list.length)]!;
  const name = pick(first);
  return next() < 1 / 3 ? `${name} ${pick(bynames)}` : name;
}

/** The race a warrior or group is named by: the unit's own, else the warband's. */
export function modelNameRace(ctx: Ctx, uid: number | string): string {
  const m = ctx.s.models.find((x) => x.uid === uid);
  const def = m && unitDef(ctx, m.uid_def);
  return (def && ctx.data.UNITRACE[`${ctx.s.wb}/${def.id}`]) || ctx.data.WBRACE[ctx.s.wb ?? ''] || '';
}

/** A Hired Sword is named by his own people, not the warband's. */
export function hireNameRace(ctx: Ctx, uid: number | string): string {
  const h = ctx.s.hired?.find((x) => x.uid === uid);
  return (h && ctx.data.HIREDSWORDS[h.key]?.race) || '';
}
