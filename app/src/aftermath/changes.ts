/* What changed, in words (phase 4a4; docs/mockups/changes.html): the
   changes core finds between two states of a warband (diffWarbands) and
   explains (reconcile), grouped by warrior – the warband itself last – each
   as "what · from → to" with its cause, or the mark that it has none. The
   same for the preview before marking and for the changes frozen with a
   mark. */
import type { Casualty, GameData, LogEntry, WarbandState } from '@mordheim/core';
import * as core from '@mordheim/core';
import { WORTH_TIP } from '../roster/worth.ts';

/** A change as core reports it (and as the server freezes it). */
export interface AnyChange {
  kind: string;
  uid: number | string | null;
  hireUid?: string;
  name: string;
  changeKey: string;
  payload: Record<string, unknown>;
  eventRef: string | null;
  unexplained: boolean;
}

export interface ChangeLine {
  key: string;
  /** Whom it concerns, in a group that is not one warrior's. */
  who?: string;
  what: string;
  /** What the word `what` means, for those where it needs saying. */
  tip?: string;
  from: string | null;
  to: string;
  why: string | null;
  unexplained: boolean;
  free: boolean;
  /** A change that belongs to the story: its player is asked what happened behind it (4b2). */
  story: boolean;
  /** What its player wrote about it (`story.explain`), if anything. */
  said: string | null;
}
export interface ChangeGroup {
  key: string;
  name: string;
  lines: ChangeLine[];
}

const str = (v: unknown) => (v == null ? '' : String(v));
const num = (v: unknown) => Number(v) || 0;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const DISTRICT_WORDS: Record<string, string> = { none: 'nothing', foothold: 'foothold', control: 'control' };

const itemName = (data: GameData | null, de: string) => (data ? core.itemNameEn(data, de) : de);
/** The English name a change brought along, unless it is only the key again. */
const brought = (data: GameData | null, p: Record<string, unknown>) =>
  p.itemEn && p.itemEn !== p.item ? str(p.itemEn) : itemName(data, str(p.item));

/** One change in words: what, from, to. */
export function lineOf(c: AnyChange, data: GameData | null = null): Pick<ChangeLine, 'what' | 'from' | 'to' | 'tip'> {
  const p = c.payload;
  switch (c.kind) {
    case 'recruited':
      return { what: 'Recruited', from: null, to: `${str(p.unit)}${num(p.qty) > 1 ? ` ×${num(p.qty)}` : ''}` };
    case 'promoted':
      return { what: 'Promoted', from: null, to: 'Hero' };
    case 'renamed':
      return { what: 'Name', from: str(p.before) || '—', to: str(p.after) || '—' };
    case 'group_size':
      return { what: 'Men', from: str(p.before), to: str(p.after) };
    case 'experience':
      return { what: 'Experience', from: str(p.before), to: str(p.after) };
    case 'stat':
      return { what: str(p.stat), from: null, to: signed(num(p.after) - num(p.before)) };
    case 'skill':
      return { what: p.added ? 'New skill' : 'Skill gone', from: null, to: str(p.skill) };
    case 'spell':
      return { what: p.added ? 'New spell' : 'Spell gone', from: null, to: str(p.spell) };
    case 'injury':
      return { what: p.added ? 'Injury' : 'Injury taken back', from: null, to: str(p.injury) };
    case 'misses':
      return num(p.before)
        ? { what: 'Games to miss', from: str(p.before), to: str(p.after) }
        : { what: 'Misses', from: null, to: num(p.after) > 1 ? `the next ${num(p.after)} games` : 'the next game' };
    case 'captive': {
      const held = (by: unknown) => (by ? `held by ${str(by)}` : 'held');
      return p.fate === 'held'
        ? { what: 'Captured', from: null, to: held(p.by) }
        : p.heldBy == null
          ? { what: 'Captured', from: null, to: core.captiveFate(p) }
          : { what: 'Captive', from: held(p.heldBy), to: core.captiveFate(p) };
    }
    case 'leader':
      return { what: 'Leader', from: str(p.before) || null, to: str(p.after) || 'nobody' };
    case 'stash_added':
    case 'stash_removed': {
      const n = num(p.after) - num(p.before);
      return {
        what: 'Stash',
        from: null,
        to: `${n > 0 ? '+' : '−'} ${str(p.itemEn)}${Math.abs(n) > 1 ? ` ×${Math.abs(n)}` : ''}`,
      };
    }
    case 'perk':
      return {
        what: p.state === 'won' ? 'Advantage' : p.state === 'used' ? 'Advantage used' : 'Advantage gone',
        from: null,
        to: str(p.perk),
      };
    case 'effect':
      if (p.before != null) return { what: str(p.effect), from: str(p.before), to: str(p.after) };
      return { what: p.added ? 'Lasting effect' : 'Effect gone', from: null, to: str(p.effect) };
    case 'gear_added':
      return {
        what: 'Equipment',
        from: null,
        to: `+ ${itemName(data, str(p.item))}${num(p.after) - num(p.before) > 1 ? ` ×${num(p.after) - num(p.before)}` : ''}`,
      };
    case 'gear_removed':
      return {
        what: 'Equipment',
        from: null,
        to: `− ${itemName(data, str(p.item))}${num(p.before) - num(p.after) > 1 ? ` ×${num(p.before) - num(p.after)}` : ''}`,
      };
    case 'rare_added':
      return { what: 'Rare item', from: null, to: `+ ${brought(data, p)}` };
    case 'rare_removed':
      return { what: 'Rare item', from: null, to: `− ${brought(data, p)}` };
    case 'recovered':
      return { what: 'Out of action', from: null, to: 'fought on' };
    case 'died':
      if (p.hire) return { what: 'Died', from: null, to: 'slain' };
      return p.memberName
        ? { what: str(p.memberName), from: null, to: 'died, now among the Fallen' }
        : { what: 'Died', from: null, to: 'now among the Fallen' };
    case 'released':
      return {
        what: p.hire ? 'Left' : 'Left the warband',
        from: null,
        to: p.hire
          ? p.dramatis
            ? 'Dramatis Persona'
            : 'Hired Sword'
          : `${str(p.unit)}${num(p.qty) > 1 ? ` ×${num(p.qty)}` : ''}`,
      };
    case 'hired':
      return { what: 'Hired', from: null, to: p.dramatis ? 'Dramatis Persona' : 'Hired Sword' };
    case 'district':
      return {
        what: c.name,
        from: DISTRICT_WORDS[str(p.before)] ?? str(p.before),
        to: DISTRICT_WORDS[str(p.after)] ?? str(p.after),
      };
    case 'house_rules':
      return { what: str(p.label) || c.name, from: JSON.stringify(p.before), to: JSON.stringify(p.after) };
    case 'wyrd':
      return { what: 'Wyrdstone', from: str(p.before), to: str(p.after) };
    case 'gold':
      return { what: 'Gold', from: `${num(p.before)} gc`, to: `${num(p.after)} gc` };
    case 'rating':
      return { what: 'Rating', from: str(p.before), to: str(p.after) };
    case 'worth':
      return { what: 'Worth', tip: WORTH_TIP, from: str(p.before), to: str(p.after) };
    default:
      return { what: c.kind, from: null, to: '' };
  }
}

/** The cause a change was matched with: in its own words, or from the save it was found in. */
function causeOf(s: WarbandState | null, data: GameData | null, c: AnyChange): string | null {
  if (c.payload.cause) return str(c.payload.cause);
  const ref = c.eventRef;
  if (!ref || !s) return null;
  const [type, id] = ref.split(':');
  if (type === 'evt') return (s.campaign?.log ?? []).find((e: LogEntry) => String(e.id) === id)?.text ?? null;
  if (type === 'cas') {
    const cas = (s.campaign?.casualties ?? []).find((x: Casualty) => String(x.id) === id);
    return cas && data ? core.casualtyText(core.ctxOf(data, s), cas) : null;
  }
  return null;
}

/** The changes by warrior (in the order core found them), the warband itself last; those made between the mark and the battle first, as one
    group of their own. */
export function groupChanges(
  changes: AnyChange[],
  s: WarbandState | null = null,
  data: GameData | null = null,
): ChangeGroup[] {
  const groups = new Map<string, ChangeGroup>();
  const band: ChangeGroup = { key: 'wb', name: 'The warband', lines: [] };
  const between: ChangeGroup = { key: 'between', name: 'Between the battles', lines: [] };
  const explain = s ? core.storyOf(s).explain : {};
  for (const c of changes) {
    const who = c.hireUid ?? (c.uid == null ? null : String(c.uid));
    const g = c.payload.between
      ? between
      : who == null
        ? band
        : (groups.get(who) ?? groups.set(who, { key: who, name: c.name, lines: [] }).get(who)!);
    const { key, text: said } = core.explanationOf(explain, c);
    g.lines.push({
      key,
      ...(g === between && who != null ? { who: c.name } : {}),
      ...lineOf(c, data),
      why: causeOf(s, data, c),
      unexplained: c.unexplained && !said,
      free: core.FREE_KINDS.has(c.kind as never),
      story: core.STORY_KINDS.has(c.kind as never),
      said: said || null,
    });
  }
  return [...(between.lines.length ? [between] : []), ...groups.values(), ...(band.lines.length ? [band] : [])];
}

/** What changed since the mark, explained as the server will freeze it when the battle is marked. `fought`: the version that went into the
    battle, if it is a later one than the mark. */
export function previewChanges(
  data: GameData,
  before: WarbandState,
  after: WarbandState,
  round: number,
  fought: WarbandState | null = null,
): AnyChange[] {
  return core.changesSinceMark(data, { before, fought, after }, round);
}
