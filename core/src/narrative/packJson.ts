/* The AI pack as data (docs/data-model.md, "AI pack als JSON"): the same input and the same choice as the Markdown, for tools that should not
   take Markdown apart. Only what the text says stands here too: a part left out is no key, and a warband left out has no warriors. Nobody's
   account id is in it; a warband and a warrior carry their name and their `uid`. `format` is the text's PACK_FORMAT. Pure.

   The schemas are zod/mini, as the save's are (format/schema.ts): a tool – or a test – reads a file back with `packJsonSchema`. */
import { z } from 'zod/mini';
import type { GameData } from '../data/types.ts';
import type { CastRow } from './cast.ts';
import { changeSubject, describeChange } from './briefing.ts';
import { lifeLabel } from './life.ts';
import {
  reasons,
  type BattlePackInput,
  type PackBackstory,
  type PackInput,
  type PackOptions,
  type PackPart,
  type PackSide,
  type PackTotals,
  type PackWorld,
} from './pack.ts';
import { chosen } from './packKinds.ts';
import { PACK_FORMAT } from './packSections.ts';

const text = z.string();
const turn = z.nullable(z.number());
const uid = z.union([z.number(), z.string()]);
const names = z.object({ de: text, en: text });

const totals = z.object({ rating: z.number(), models: z.number(), gold: z.number(), fallen: z.number() });
const warrior = z.object({
  uid,
  name: text,
  what: text,
  arms: text,
  carries: text,
  record: z.optional(text),
  canon: z.optional(names),
});
/** `warband`: '' for nobody of a warband, as the surroundings. */
const side = z.object({ uid: z.nullable(uid), name: text, warband: text });
const note = z.object({ label: text, author: text, text, quote: z.boolean(), with: z.array(text) });
const change = z.object({
  kind: text,
  uid: z.nullable(uid),
  name: text,
  text,
  between: z.boolean(),
  cause: text,
  explanation: text,
  unexplained: z.boolean(),
});
const common = {
  format: z.number(),
  lang: z.enum(['de', 'en', 'both']),
  campaign: z.object({ name: text, round: z.number() }),
  canon: z.optional(z.array(z.object({ name: text, warband: text, de: text, en: text, voice: text, origin: text }))),
  world: z.optional(
    z.array(
      z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('district'), name: text, heldBy: text }),
        z.object({ kind: z.literal('faction'), name: text, otherName: text, status: text }),
        z.object({ kind: z.literal('person'), name: text, otherName: text, faction: text, status: text }),
        z.object({ kind: z.literal('reputation'), warband: text, faction: text, value: z.number() }),
      ]),
    ),
  ),
  background: z.optional(
    z.array(
      z.object({
        kind: text,
        title: text,
        rule: z.enum(['hidden', 'hint', 'revealed']),
        hintLimits: text,
        revealedFrom: text,
        truth: text,
        playersKnow: text,
      }),
    ),
  ),
  style: z.optional(text),
};
const backstory = z.array(z.object({ heading: text, battle: z.nullable(z.number()), text }));
const warband = { uid: text, name: text, type: text, player: text };

export const packJsonSchema = z.discriminatedUnion('kind', [
  z.object({
    ...common,
    kind: z.literal('battle'),
    battle: z.object({
      round: z.number(),
      title: text,
      scenario: text,
      scenarioRules: text,
      attacker: text,
      district: text,
      playedAt: z.nullable(text),
      turns: z.number(),
    }),
    warbands: z.array(
      z.object({
        ...warband,
        outcome: text,
        leader: text,
        before: z.nullable(totals),
        after: z.nullable(totals),
        cast: z.array(warrior),
        changes: z.optional(z.array(change)),
        round: z.optional(z.object({ brought: z.array(text), interlude: text })),
        debrief: z.optional(z.array(z.object({ label: text, turn, text }))),
      }),
    ),
    protocol: z.array(
      z.extend(note, { segment: z.enum(['before', 'course', 'aftermath']), turn, opened: z.boolean() }),
    ),
    casualties: z.array(z.object({ turn, victim: side, attacker: z.nullable(side), how: text, outcome: text })),
    facts: z.array(text),
    notes: z.optional(z.array(note)),
    plan: z.optional(text),
    backstory: z.optional(backstory),
    chapters: z.optional(z.array(z.object({ label: text, title: text, icDate: text, place: text, victor: text }))),
    lastChapter: z.optional(z.nullable(z.object({ heading: text, text }))),
  }),
  z.object({
    ...common,
    kind: z.literal('prologue'),
    warbands: z.array(
      z.object({
        ...warband,
        leader: text,
        cast: z.array(warrior),
        prologue: text,
        profiles: z.array(z.object({ uid, name: text, faction: text, text })),
      }),
    ),
    backstory: z.optional(backstory),
    chapters: z.optional(z.array(z.object({ heading: text, text }))),
  }),
  z.object({
    ...common,
    kind: z.literal('campaign'),
    /** Every warband with its numbers; its warriors only where it was chosen. */
    warbands: z.array(
      z.object({
        ...warband,
        now: z.nullable(totals),
        leader: z.optional(text),
        cast: z.optional(z.array(warrior)),
        lives: z.optional(
          z.array(
            z.object({
              uid,
              name: text,
              life: z.array(
                z.object({
                  battle: z.nullable(z.number()),
                  when: text,
                  kind: z.enum(['protocol', 'change', 'event', 'note']),
                  text,
                  explanation: text,
                  label: text,
                  author: text,
                }),
              ),
            }),
          ),
        ),
        fallen: z.optional(z.array(z.object({ uid: z.nullable(uid), name: text, text }))),
      }),
    ),
    battles: z.array(
      z.object({
        round: z.number(),
        title: text,
        played: text,
        district: text,
        playedAt: z.nullable(text),
        open: z.boolean(),
        outcomes: z.array(z.object({ warband: text, outcome: text })),
        facts: z.array(text),
      }),
    ),
    threads: z.optional(z.array(z.object({ label: text, where: text, author: text, text }))),
    chapters: z.optional(z.array(z.object({ label: text, title: text, state: text }))),
  }),
]);
export type PackJson = z.infer<typeof packJsonSchema>;

const totalsOf = (t: PackTotals | null | undefined) =>
  t ? { rating: t.rating, models: t.models, gold: t.gold, fallen: t.fallen } : null;
const warriorOf = (r: CastRow, record = true) => ({
  uid: r.uid,
  name: r.name,
  what: r.what,
  arms: r.arms,
  carries: r.carries,
  ...(record ? { record: r.record } : {}),
  ...(r.canon ? { canon: r.canon } : {}),
});
const worldOf = (w: PackWorld) => [
  ...w.districts.map((d) => ({ kind: 'district' as const, name: d.name, heldBy: d.heldBy })),
  ...w.factions.map((f) => ({ kind: 'faction' as const, name: f.name, otherName: f.other, status: f.status })),
  ...w.people.map((p) => ({
    kind: 'person' as const,
    name: p.name,
    otherName: p.other,
    faction: p.faction,
    status: p.status,
  })),
  ...w.reputation.map((r) => ({ kind: 'reputation' as const, ...r })),
];
const backstoryOf = (list: readonly PackBackstory[] | undefined) =>
  (list ?? [])
    .filter((s) => s.text.trim())
    .map((s) => ({ heading: s.heading, battle: s.battleNo, text: s.text.trim() }));

function battleJson(data: GameData, input: BattlePackInput, on: (p: PackPart) => boolean) {
  const b = input.battle;
  const nameOf = (id: string | undefined) => input.warbands.find((w) => w.warbandId === id)?.name ?? '';
  const sideOf = (s: PackSide) => ({ uid: s.uid ?? null, name: s.name, warband: nameOf(s.warbandId) });
  return {
    kind: 'battle' as const,
    battle: {
      round: b.round,
      title: b.title,
      scenario: b.scenario?.title ?? '',
      scenarioRules: b.scenario?.rules.trim() ?? '',
      attacker: nameOf(b.attackerId || undefined),
      district: b.district,
      playedAt: b.playedAt,
      turns: b.turns ?? 0,
    },
    warbands: input.warbands.map((w) => ({
      uid: w.warbandId,
      name: w.name,
      type: w.type,
      player: w.player,
      outcome: w.outcome.toLowerCase(),
      leader: w.leader ?? '',
      before: totalsOf(w.before),
      after: totalsOf(w.after),
      cast: (w.cast ?? []).map((r) => warriorOf(r)),
      ...(on('aftermath')
        ? {
            changes: w.changes.map((c) => {
              const { cause, why } = reasons(w, c);
              return {
                kind: c.kind,
                uid: c.uid,
                name: changeSubject(c, w.name),
                text: describeChange(data, c),
                between: !!c.payload.between,
                cause,
                explanation: why,
                unexplained: c.unexplained,
              };
            }),
            round: { brought: w.brought ?? [], interlude: w.interlude.trim() },
          }
        : {}),
      ...(on('notes')
        ? { debrief: (w.debrief ?? []).map((d) => ({ label: d.label, turn: d.turn, text: d.text })) }
        : {}),
    })),
    protocol: input.story.map((i) => ({
      segment: i.segment,
      label: i.label,
      quote: i.quote,
      turn: i.turn,
      author: i.author,
      text: i.text,
      opened: i.opened,
      with: i.with ?? [],
    })),
    casualties: input.casualties.map((c) => ({
      turn: c.turn,
      victim: sideOf(c.victim),
      attacker: c.attacker && sideOf(c.attacker),
      how: c.how ?? '',
      outcome: c.outcome,
    })),
    facts: input.facts ?? [],
    ...(on('notes')
      ? {
          notes: input.roundNotes.map((n) => ({
            label: n.label,
            author: n.author,
            text: n.text,
            quote: n.quote,
            with: n.with ?? [],
          })),
        }
      : {}),
    ...(on('plan') ? { plan: (input.plan ?? '').trim() } : {}),
    ...(on('story')
      ? { backstory: backstoryOf(input.backstory), chapters: input.chapters, lastChapter: input.lastChapter }
      : {}),
  };
}

/** The pack as data, by the same choice as `buildPack`. */
export function buildPackJson(data: GameData, input: PackInput, options: PackOptions): PackJson {
  const on = (p: PackPart) => options.parts.includes(p);
  const canon = input.canon.filter((c) => input.kind === 'battle' || chosen(options, c.warbandId));
  const head = {
    format: PACK_FORMAT,
    lang: options.lang,
    campaign: { name: input.campaign, round: input.round },
  };
  const tail = {
    ...(on('canon')
      ? {
          canon: canon.map((c) => ({
            name: c.name,
            warband: c.warband,
            de: c.de,
            en: c.en,
            voice: c.voice,
            origin: c.origin,
          })),
        }
      : {}),
    ...(on('world') ? { world: worldOf(input.world) } : {}),
    ...(on('background') ? { background: input.background } : {}),
    ...(on('style') ? { style: input.style.trim() } : {}),
  };
  if (input.kind === 'battle') return { ...head, ...battleJson(data, input, on), ...tail };
  if (input.kind === 'prologue')
    return {
      ...head,
      kind: 'prologue',
      warbands: input.warbands
        .filter((w) => chosen(options, w.warbandId))
        .map((w) => ({
          uid: w.warbandId,
          name: w.name,
          type: w.type,
          player: w.player,
          leader: w.leader ?? '',
          cast: w.cast.map((r) => warriorOf(r, false)),
          prologue: w.prologue.trim(),
          profiles: w.profiles,
        })),
      ...(on('story') ? { backstory: backstoryOf(input.backstory), chapters: input.chapters } : {}),
      ...tail,
    };
  return {
    ...head,
    kind: 'campaign',
    warbands: input.warbands.map((w) => ({
      uid: w.warbandId,
      name: w.name,
      type: w.type,
      player: w.player,
      now: totalsOf(w.now),
      ...(chosen(options, w.warbandId)
        ? {
            leader: w.leader ?? '',
            cast: w.cast.map((r) => warriorOf(r)),
            ...(on('lives')
              ? {
                  lives: w.lives.map((l) => ({
                    uid: l.uid,
                    name: l.name,
                    life: l.life.map((e) => ({
                      battle: e.round,
                      when: lifeLabel(e.round),
                      kind: e.kind,
                      text: e.text,
                      explanation: e.why ?? '',
                      label: e.moment ?? '',
                      author: e.by ?? '',
                    })),
                  })),
                }
              : {}),
            fallen: w.fallen,
          }
        : {}),
    })),
    battles: input.battles,
    ...(on('notes') ? { threads: input.threads } : {}),
    ...(on('story') ? { chapters: input.chapters } : {}),
    ...tail,
  };
}
