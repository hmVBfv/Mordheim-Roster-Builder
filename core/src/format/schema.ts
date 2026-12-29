/* The save format as Zod schemas: a warband save and a campaign file.

   They describe the format as the app writes it, and are deliberately
   tolerant — unknown keys pass through, numbers the legacy app stored as
   text are accepted — because saves are the players' data and every file
   ever written must keep loading (test/compat.mjs). Loading reports what
   does not match as notes instead of refusing; the server (phase 2) checks
   what it stores against the same schemas.

   Built with zod/mini, not the classic zod: every start of the app loads
   this file, and mini lets the bundler leave out what no schema here uses. */
import { z } from 'zod/mini';
import { STORY_LIMITS } from '../narrative/story.ts';

/* Mini comes without wording ("Invalid input" for everything). This is the
   one the classic zod sets, so a note still says what was expected. */
z.config(z.locales.en());

/** A number, or one the legacy app kept as typed text ("7"). */
const num = z.union([z.number(), z.string()]);

/** How many of one thing a warband can hold: a group's size, gear, an advance.
    The rules count these one by one (worth, the names of a group, matching
    advances with their events), so a crafted 1e9 made the server loop or run
    out of memory (security review INPUT-1). Text that is no number passes as
    before – it counts as nothing. */
export const MAX_COUNT = 1000;
const count = num.check(z.refine((v) => !(Math.abs(Number(v)) > MAX_COUNT), { message: `at most ${MAX_COUNT}` }));
const stats = z.record(z.string(), count);

export const injurySchema = z.looseObject({
  code: z.optional(z.string()),
  name: z.optional(z.string()),
  text: z.optional(z.string()),
  mod: z.optional(z.nullable(z.record(z.string(), z.number()))),
});

export const spellSchema = z.looseObject({ name: z.string(), red: z.optional(z.number()) });

/** What players write themselves (phase 4b2; narrative/story.ts): kept in the save, so held to a limit – the server refuses what goes beyond it. */
const text = (max: number) => z.string().check(z.maxLength(max));
const texts = (keyMax: number, valueMax: number, entries: number) =>
  z
    .record(z.string().check(z.maxLength(keyMax)), text(valueMax))
    .check(z.refine((v) => Object.keys(v).length <= entries, { message: `at most ${entries} entries` }));

/** A warrior's profile: the names in both languages, how he speaks, where he comes from, a few lines about him, the faction he belongs to. */
export const profileSchema = z.looseObject({
  name_de: z.optional(text(STORY_LIMITS.name)),
  name_en: z.optional(text(STORY_LIMITS.name)),
  title_de: z.optional(text(STORY_LIMITS.title)),
  title_en: z.optional(text(STORY_LIMITS.title)),
  voice: z.optional(text(STORY_LIMITS.voice)),
  origin: z.optional(text(STORY_LIMITS.origin)),
  text: z.optional(text(STORY_LIMITS.text)),
  faction: z.optional(text(STORY_LIMITS.name)),
  faction_id: z.optional(text(64)),
});

/** The prologue, an interlude after each round, the explanation of a change. */
export const storySchema = z.looseObject({
  prologue: z.optional(text(STORY_LIMITS.prologue)),
  interludes: z.optional(texts(3, STORY_LIMITS.interlude, STORY_LIMITS.interludes)),
  explain: z.optional(texts(STORY_LIMITS.key, STORY_LIMITS.explanation, STORY_LIMITS.explanations)),
});

export const canonSchema = z.looseObject({
  name_de: z.optional(text(STORY_LIMITS.name)),
  name_en: z.optional(text(STORY_LIMITS.name)),
});

/** A lasting effect (data/effects.json, or the player's own words). */
export const effectSchema = z.looseObject({
  id: z.number(),
  key: z.string().check(z.maxLength(64)),
  name: z.optional(text(60)),
  text: z.optional(text(500)),
  mod: z.optional(stats),
  lasts: z.optional(count),
  traits: z.optional(z.array(text(40)).check(z.maxLength(20))),
  man: z.optional(count),
  round: z.optional(z.number()),
  history: z.optional(z.array(z.looseObject({ round: z.number(), text: text(200) })).check(z.maxLength(500))),
});

export const modelSchema = z.looseObject({
  uid: z.number(),
  uid_def: z.string(),
  name: z.optional(z.string()),
  names: z.optional(z.array(z.nullable(z.string()))),
  nums: z.optional(z.array(count)),
  qty: z.optional(count),
  exp: z.optional(num),
  eq: z.optional(z.record(z.string(), count)),
  eqPaid: z.optional(z.record(z.string(), z.array(num))),
  rare: z.optional(
    z.record(
      z.string(),
      z.looseObject({
        q: count,
        paid: z.optional(num),
        on: z.optional(z.string()),
        also: z.optional(z.array(z.looseObject({ on: z.string(), paid: z.optional(num) }))),
      }),
    ),
  ),
  mut: z.optional(z.array(z.string())),
  adv: z.optional(stats),
  skills: z.optional(z.array(z.string())),
  spells: z.optional(z.array(spellSchema)),
  inj: z.optional(z.array(injurySchema)),
  effects: z.optional(z.array(effectSchema)),
  promoted: z.optional(z.boolean()),
  promoCats: z.optional(z.array(z.string())),
  rerollAt: z.optional(num),
  caster: z.optional(z.boolean()),
  upgraded: z.optional(z.boolean()),
  lore: z.optional(z.string()),
  magic: z.optional(z.string()),
  miss: z.optional(num),
  missFrom: z.optional(num),
  sitsOut: z.optional(z.boolean()),
  missWhy: z.optional(z.string()),
  joined: z.optional(num),
  battles: z.optional(num),
  captive: z.optional(
    z.looseObject({ by: z.string(), round: z.number(), casualtyId: z.optional(z.nullable(z.number())) }),
  ),
  xpPaid: z.optional(num),
  heirloom: z.optional(z.nullable(z.string())),
  profile: z.optional(profileSchema),
});

/** A key or id that is written into markup by older readers (the Roster Builder's inline handlers): letters, digits, `_` and `-`
    only (security review CLIENT-3). The Roster Builder makes `hs…`/`dp…` ids, the data's keys are such keys. */
const plainKey = z.string().check(z.regex(/^[A-Za-z0-9_-]{1,64}$/, 'letters, digits, _ and - only'));

export const hireRecordSchema = z.looseObject({
  key: plainKey,
  uid: plainKey,
  name: z.optional(z.string()),
  exp: z.optional(num),
  battles: z.optional(num),
  skills: z.optional(z.array(z.string())),
  spells: z.optional(z.array(spellSchema)),
  adv: z.optional(stats),
  effects: z.optional(z.array(effectSchema)),
  opt: z.optional(z.string()),
  eq: z.optional(z.record(z.string(), count)),
  profile: z.optional(profileSchema),
});

export const logEntrySchema = z.looseObject({
  id: z.number(),
  round: z.number(),
  type: z.string(),
  text: z.string(),
  auto: z.optional(z.boolean()),
  data: z.optional(z.record(z.string(), z.unknown())),
});

const side = z.looseObject({
  uid: z.optional(z.nullable(z.number())),
  name: z.optional(z.string()),
  wb: z.optional(z.nullable(z.string())),
});

export const casualtySchema = z.looseObject({
  id: z.number(),
  round: z.number(),
  battleId: z.optional(z.nullable(z.number())),
  victim: side,
  attacker: side,
  result: z.string(),
  detail: z.optional(z.string()),
  fallenId: z.optional(z.nullable(z.number())),
  fallenRef: z.optional(z.nullable(z.number())),
  note: z.optional(z.string()),
  /** The roll it was resolved with and its follow-ups (V1, core injure). */
  injury: z.optional(
    z.union([z.looseObject({ hero: z.looseObject({ code: z.string() }) }), z.looseObject({ d6: z.number() })]),
  ),
});

export const campaignSchema = z.looseObject({
  on: z.optional(z.boolean()),
  round: z.optional(z.number()),
  districts: z.optional(z.record(z.string(), z.string())),
  perks: z.optional(
    z.array(
      z.looseObject({
        id: z.string(),
        text: z.string(),
        round: z.number(),
        key: z.string(),
        uid: z.optional(z.number()),
        unique: z.optional(z.boolean()),
        used: z.optional(z.boolean()),
      }),
    ),
  ),
  log: z.optional(z.array(logEntrySchema)),
  // serverId: the campaign server's battle it was taken over from; xpAwarded: its experience granted once (phase 4a4, ADR 0016)
  battles: z.optional(
    z.array(z.looseObject({ id: z.number(), serverId: z.optional(z.string()), xpAwarded: z.optional(z.boolean()) })),
  ),
  casualties: z.optional(z.array(casualtySchema)),
  xp: z.optional(z.array(z.looseObject({ id: z.number(), uid: z.number(), amount: z.number() }))),
  snapshots: z.optional(z.record(z.string(), z.unknown())),
  postbattle: z.optional(
    z.record(
      z.string(),
      z.looseObject({
        done: z.optional(z.record(z.string(), z.boolean())),
        satOut: z.optional(z.array(z.number())),
        satOutGames: z.optional(z.array(z.number())),
        satOutLaidUp: z.optional(z.array(z.number())),
        wyrd: z.optional(z.unknown()),
        explore: z.optional(
          z.looseObject({
            rolled: z.looseObject({ value: z.array(z.number()), by: z.enum(['entered', 'app']) }),
            kept: z.array(z.number()),
            total: z.number(),
            shards: z.number(),
            location: z.nullable(z.string()),
          }),
        ),
        xp: z.optional(
          z.looseObject({
            underdog: z.optional(z.number()),
            scenario: z.optional(
              z.array(
                z.looseObject({ uid: z.union([z.number(), z.string()]), amount: z.number(), reason: z.string() }),
              ),
            ),
          }),
        ),
        upkeep: z.optional(
          z.looseObject({
            paid: z.array(z.looseObject({ uid: z.string(), gc: z.number() })),
            dismissed: z.array(z.string()),
            dismissedRecords: z.optional(
              z.array(
                z.looseObject({
                  kind: z.enum(['hs', 'dp']),
                  record: z.looseObject({ key: z.string(), uid: z.string() }),
                }),
              ),
            ),
          }),
        ),
        finds: z.optional(
          z.array(
            z.looseObject({
              id: z.number(),
              kind: z.enum(['gold', 'wyrd', 'item', 'exp', 'note']),
              source: z.string(),
              amount: z.optional(z.number()),
              item: z.optional(z.string()),
              qty: z.optional(z.number()),
              worth: z.optional(z.number()),
              uid: z.optional(z.union([z.number(), z.string()])),
              text: z.string(),
            }),
          ),
        ),
      }),
    ),
  ),
  logSeq: z.optional(z.number()),
});

export const warbandSaveSchema = z.looseObject({
  /** Format number; saves without one are format 0 (the legacy app). */
  format: z.optional(z.number()),
  appVersion: z.optional(z.string()),
  wb: z.string(),
  subtype: z.optional(z.nullable(z.string())),
  name: z.optional(z.string()),
  budget: z.optional(z.number()),
  models: z.array(modelSchema),
  hired: z.optional(z.array(hireRecordSchema)),
  dp: z.optional(z.array(hireRecordSchema)),
  stash: z.optional(
    z.looseObject({
      wyrd: z.optional(num),
      gold: z.optional(z.nullable(num)),
      items: z.optional(
        z.array(
          z.looseObject({
            name: z.string(),
            qty: count,
            key: z.optional(z.string()),
            rare: z.optional(z.boolean()),
            paid: z.optional(num),
            source: z.optional(z.string()),
          }),
        ),
      ),
    }),
  ),
  // a few settings; every campaign view reads them of every warband entered (independent review of INPUT-3)
  house: z.optional(
    z
      .record(z.string(), z.unknown())
      .check(z.refine((v) => JSON.stringify(v).length <= 16_384, { message: 'at most 16 KB' })),
  ),
  campaign: z.optional(campaignSchema),
  leaderUid: z.optional(z.nullable(z.number())),
  mark: z.optional(z.nullable(z.string())),
  fallen: z.optional(z.array(z.looseObject({ id: z.optional(z.number()), kind: z.string(), m: modelSchema }))),
  uidSeq: z.optional(z.number()),
  effects: z.optional(z.array(effectSchema)),
  canon: z.optional(canonSchema),
  story: z.optional(storySchema),
  goldNow: z.optional(z.number()),
  /** A planner (wish #77): a warband kept to plan a late-game composition, without gold limits. */
  planner: z.optional(z.boolean()),
  /** A planner whose Trading Post is open (wish #89). */
  plannerTrade: z.optional(z.boolean()),
  /** Plays Vanilla Mordheim: only the rulebook's items and skills (wish #167). */
  vanilla: z.optional(z.boolean()),
  /** The gold ledger (V7), from the warband's first battle on. */
  ledger: z.optional(
    z.array(
      z.looseObject({
        id: z.number(),
        kind: z.enum(['open', 'roster', 'buy', 'sell', 'search', 'adjust']),
        amount: z.number(),
        text: z.string(),
        round: z.optional(z.number()),
        uid: z.optional(z.union([z.number(), z.string()])),
        item: z.optional(z.string()),
        qty: z.optional(z.number()),
        found: z.optional(z.boolean()),
        source: z.optional(z.string()),
      }),
    ),
  ),
});

export const campaignFileSchema = z.looseObject({
  type: z.literal('mordheim-campaign-file'),
  version: z.number(),
  name: z.string(),
  round: z.number(),
  warbands: z.array(
    z.looseObject({
      id: z.number(),
      player: z.string(),
      name: z.string(),
      wb: z.string(),
      updated: z.string(),
      roster: z.looseObject({ wb: z.string() }),
    }),
  ),
  battles: z.array(z.looseObject({ id: z.number() })),
  log: z.array(logEntrySchema),
});

/** Where a value departs from the schema, as short readable notes. */
export function schemaNotes(schema: z.ZodMiniType, value: unknown): string[] {
  const r = schema.safeParse(value);
  if (r.success) return [];
  return r.error.issues.slice(0, 20).map((i) => `${i.path.join('.') || '(top)'}: ${i.message}`);
}
