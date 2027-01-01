/* What every kind of AI pack is made of the same way (gather.ts for a battle, gatherCampaign.ts for the prologue and the campaign so far):
   which notes a writer may read, the world, the background with its rules, the names. Kept apart from React so it can be tested. */
import { ruleAtRound } from '@mordheim/core';
import type { GameData, PackBackground, PackCanon, PackInput, PackLang, PackPart, PackWorld } from '@mordheim/core';
import type { Entry } from '../background/api.ts';
import type { CampaignView } from '../campaign/api.ts';
import { campaignMap } from '../campaign/map.ts';
import { besideName, isSealed, noteName, onlyNames, type FullNote, type Note } from '../notes/api.ts';
import type { Segment } from '../timeline/build.ts';
import { nameOf, otherName, standings, type World } from '../world/api.ts';

export interface PackArgs {
  cid: string;
  campaign: string;
  view: CampaignView;
  segs: Segment[];
  data: GameData;
}

/** What was gathered for one pack: everything but the choice of parts and the language. */
export interface Gathered {
  /** The input for core, in the language chosen: chapters are named and told in it, where they have it. */
  input: (lang: PackLang) => PackInput;
  /** What is missing or not the way a writer would want it, to tell the leader. */
  warnings: string[];
  /** How many leaders' notes are left out. */
  leaderNotes: number;
  /** How much there is of a part, where a number says something. */
  counts: Partial<Record<PackPart, number>>;
  /** The warbands that can be left out with their warriors; none for a battle. */
  warbands: { id: string; name: string }[];
}

/** The save of a warband, as far as the pack reads it. */
export interface SaveBits {
  name?: string;
  canon?: { name_de?: string; name_en?: string };
  story?: { prologue?: string; explain?: Record<string, string>; interludes?: Record<string, string> };
  models?: Bearer[];
  hired?: Bearer[];
  dp?: Bearer[];
  fallen?: { m: Bearer }[];
}
export interface Bearer {
  uid: number | string;
  name?: string;
  profile?: Profile;
}
interface Profile {
  name_de?: string;
  name_en?: string;
  title_de?: string;
  title_en?: string;
  voice?: string;
  origin?: string;
  text?: string;
  faction?: string;
}

export const dayOf = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);

/** A chapter's language: the one chosen, else the other. */
export const pickLang = <T>(c: { de: T | null; en: T | null }, lang: PackLang): T | null =>
  lang === 'en' ? (c.en ?? c.de) : (c.de ?? c.en);

/** A note a writer may be given: said in public, or sealed and opened; never a leaders' note or a placeholder. */
export function noteForWriter(n: Note): n is FullNote {
  return !isSealed(n) && n.visibility !== 'leader';
}
/** A note everybody reads by now. One's own sealed note is readable to its author before its battle is closed: it is not that yet. */
export function publicNote(n: Note): n is FullNote {
  return noteForWriter(n) && (n.visibility === 'public' || n.opened);
}

/** A note as a writer reads it: a quote is its speaker's, the first it names; a moment without words is nothing but names. */
export function toldNote(n: FullNote): {
  label: string;
  author: string;
  text: string;
  quote: boolean;
  /** Whom it names beside what it says already. */
  with?: string[];
} {
  const quote = n.kind === 'quote';
  const names = n.mentions.map((m) => m.name);
  return {
    label: noteName(n),
    author: (quote && names[0]) || n.author,
    text: besideName(n) ?? n.text,
    quote,
    ...(!quote && names.length && !onlyNames(n) ? { with: names } : {}),
  };
}

/** The names a warband goes by. */
export function bandCanon(w: { warbandId: string; name: string; save: SaveBits }): PackCanon[] {
  const c = w.save.canon;
  return c && (c.name_de || c.name_en)
    ? [
        {
          name: w.name,
          warband: w.name,
          warbandId: w.warbandId,
          de: c.name_de ?? '',
          en: c.name_en ?? '',
          voice: '',
          origin: '',
        },
      ]
    : [];
}
/** What a warrior's profile fixes: his names with their titles, how he speaks, where he is from. */
export function warriorCanon(
  w: { warbandId: string; name: string },
  m: Bearer | undefined,
  rosterName: string,
): PackCanon[] {
  const p = m?.profile;
  if (!p) return [];
  const de = [p.name_de, p.title_de].filter(Boolean).join(', ');
  const en = [p.name_en, p.title_en].filter(Boolean).join(', ');
  return de || en || p.voice || p.origin
    ? [
        {
          name: m.name || rosterName,
          warband: w.name,
          warbandId: w.warbandId,
          de,
          en,
          voice: p.voice ?? '',
          origin: p.origin ?? '',
        },
      ]
    : [];
}

export function packWorld(view: CampaignView, world: World): PackWorld {
  const factionName = (fid: string | null) => {
    const f = world.factions.find((x) => x.id === fid);
    return f ? nameOf(f) : '';
  };
  return {
    districts: campaignMap(view).map((d) => ({ name: d.name, heldBy: d.holders.join(', ') })),
    factions: world.factions.map((f) => ({ name: nameOf(f), other: otherName(f), status: f.publicStatus })),
    people: world.npcs.map((n) => ({
      name: nameOf(n),
      other: otherName(n),
      faction: factionName(n.factionId),
      status: n.publicStatus,
    })),
    reputation: world.factions.flatMap((f) =>
      standings(world, f.id).map((s) => ({ warband: s.warband, faction: nameOf(f), value: s.value })),
    ),
  };
}

/** The background a writer gets: what has started, each piece with its rule at this round (`Infinity`: today). Leaders' own notes and
    scenario plans stay out. `battles`: those that can have revealed something; of another a piece stays hidden. */
export function packBackground(
  entries: readonly Entry[],
  round: number,
  battles: readonly { id: string; round: number }[],
): PackBackground[] {
  const roundOf = (bid: string | null) => battles.find((x) => x.id === bid)?.round;
  return entries
    .filter((e) => e.status !== 'planned' && e.kind !== 'gm_note' && e.kind !== 'scenario')
    .map((e): PackBackground => {
      const from = roundOf(e.revealFromBattle);
      return {
        kind: e.kind === 'figure' ? 'person' : e.kind,
        title: e.title,
        truth: e.truth,
        playersKnow: e.playersKnow,
        rule: ruleAtRound(e, round, (id) => roundOf(id)),
        hintLimits: e.hintLimits,
        revealedFrom: from === undefined ? '' : `Battle ${from}`,
      };
    });
}

/** "2 warriors still carry their unit's name." */
export const unnamedWarning = (unnamed: number): string[] =>
  !unnamed
    ? []
    : [
        unnamed === 1
          ? '1 warrior still carries his unit’s name.'
          : `${unnamed} warriors still carry their unit’s name.`,
      ];
