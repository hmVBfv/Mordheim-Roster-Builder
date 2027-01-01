/* A campaign's notes (phase 4a3; server/src/routes-notes.ts). What a note
   shows is decided on the server for the one who asks: a sealed note of
   someone else's comes as a placeholder without its words until its
   battle is closed; a leaders' note never reaches a player. The last list
   is kept on the device, so the notes are there offline. */
import { api } from '../account/api.ts';
import { asker, ownKey } from '../account/owner.ts';
import { db, type OutboxItem } from '../db/db.ts';

export type Kind = 'general' | 'scene' | 'quote' | 'dice' | 'hook';
export type Visibility = 'public' | 'sealed' | 'leader';
export const KIND_NAMES: Record<Kind, string> = {
  general: 'Note',
  scene: 'Scene',
  quote: 'Quote',
  dice: 'Dice moment',
  hook: 'Open thread',
};
/** The moments of a battle, picked instead of typed (server/src/notes.ts NOTE_TAGS). `says`: the sentence the app writes when nobody types,
    so that whatever knows no tags – an older app, an export – still reads the note. */
const MOMENTS = {
  deed: { name: 'Heroic deed', kind: 'scene' },
  stand: { name: 'Held the line', kind: 'scene' },
  duel: { name: 'Duel', kind: 'scene' },
  fled: { name: 'Fled', kind: 'scene' },
  spell: { name: 'Spell', kind: 'scene', says: 'A spell' },
  loot: { name: 'Loot', kind: 'scene' },
  crit: { name: 'Critical hit', kind: 'dice' },
  shot: { name: 'Great shot', kind: 'dice' },
  escape: { name: 'Lucky escape', kind: 'dice' },
  blunder: { name: 'Blunder', kind: 'dice' },
  laugh: { name: 'Table laugh', kind: 'general', says: 'The table laughed' },
} as const satisfies Record<string, { name: string; kind: Kind; says?: string }>;
export type Tag = keyof typeof MOMENTS;
export const TAGS = Object.keys(MOMENTS) as Tag[];
export const TAG_NAMES = Object.fromEntries(TAGS.map((t) => [t, MOMENTS[t].name])) as Record<Tag, string>;
export const kindOfTag = (t: Tag): Kind => MOMENTS[t].kind;
export const momentText = (t: Tag, names: string[]): string => {
  const m = MOMENTS[t];
  return `${'says' in m ? m.says : m.name}: ${names.join(', ')}.`;
};

/** The four questions of the debrief after a battle (C4): each answer is a note with its tag, "Mood in camp: vengeful." */
const DEBRIEF = {
  mvp: { name: 'Warrior of the battle', kind: 'scene' },
  memory: { name: 'The moment to remember', kind: 'scene' },
  mood: { name: 'Mood in camp', kind: 'general' },
  wish: { name: 'What they want next', kind: 'hook' },
} as const satisfies Record<string, { name: string; kind: Kind }>;
export type DebriefTag = keyof typeof DEBRIEF;
export const DEBRIEF_TAGS = Object.keys(DEBRIEF) as DebriefTag[];
export const DEBRIEF_NAMES = Object.fromEntries(DEBRIEF_TAGS.map((t) => [t, DEBRIEF[t].name])) as Record<
  DebriefTag,
  string
>;
export const kindOfDebrief = (t: DebriefTag): Kind => DEBRIEF[t].kind;
/** The sentence of an answer, so that whatever knows no tags still reads it. */
export const debriefText = (t: DebriefTag, said: string): string =>
  `${DEBRIEF[t].name}: ${said}${/[.!?…]$/.test(said) ? '' : '.'}`;

type Told = Pick<NoteBody, 'kind' | 'text' | 'mentions' | 'tag'>;
export const debriefOf = (n: Pick<Told, 'tag'>): DebriefTag | null =>
  n.tag && Object.hasOwn(DEBRIEF, n.tag) ? (n.tag as DebriefTag) : null;
/** What an answer says, without the question in front of it; the whole text of one rewritten since. */
export const answerIn = (n: Pick<Told, 'text' | 'tag'>): string => {
  const t = debriefOf(n);
  const start = t ? `${DEBRIEF[t].name}: ` : '';
  return t && n.text.startsWith(start) ? n.text.slice(start.length).replace(/(?<!\.)\.$/, '') : n.text;
};
/** The tag of a note, where this app knows it: a newer one may have more. */
export const momentOf = (n: Pick<Told, 'tag'>): Tag | null =>
  n.tag && Object.hasOwn(MOMENTS, n.tag) ? (n.tag as Tag) : null;
/** What a note is called on screen: the moment or the answer it is, else its kind. */
export const noteName = (n: Pick<Told, 'kind' | 'tag'>): string => {
  const t = momentOf(n);
  if (t) return TAG_NAMES[t];
  const d = debriefOf(n);
  return d ? DEBRIEF_NAMES[d] : KIND_NAMES[n.kind];
};
/** A moment nobody typed anything about: whom it names is all there is to read beside its name. Null for every other note. */
export const onlyNames = (n: Told): string | null => {
  const t = momentOf(n);
  const names = n.mentions.map((m) => m.name);
  return t && n.text === momentText(t, names) ? names.join(', ') : null;
};
export const capitalised = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** What there is to read beside a note's name, where its text would only say the name again; null for every other note. */
export const besideName = (n: Told): string | null => onlyNames(n) ?? (debriefOf(n) ? capitalised(answerIn(n)) : null);
export interface Mention {
  warbandId: string;
  uid: number;
  name: string;
}
export interface NoteBody {
  battleId: string | null;
  turn: number | null;
  kind: Kind;
  text: string;
  visibility: Visibility;
  mentions: Mention[];
  /** A moment: what was picked. Absent in a note kept from before, and in one that is not about to change it. */
  tag?: string;
  /** The protocol entry it is about. */
  protocolEntryId?: string | null;
  /** The warband it speaks for. */
  warbandId?: string;
}
export interface FullNote extends NoteBody {
  id: string;
  authorId: string;
  author: string;
  lang: string;
  sealedUntil: string | null;
  opened: boolean;
  protocolEntryId: string | null;
  createdAt: string;
  updatedAt: string;
  edited: boolean;
}
export interface SealedNote {
  id: string;
  battleId: string | null;
  authorId: string;
  author: string;
  visibility: 'sealed';
  sealedUntil: string;
  sealed: true;
  createdAt: string;
}
export type Note = FullNote | SealedNote;
export const isSealed = (n: Note): n is SealedNote => 'sealed' in n;

const key = (cid: string) => ownKey('notes:', cid);
interface Kept {
  notes: Note[];
  seq: number;
}

export async function cachedNotes(cid: string): Promise<Kept | null> {
  return ((await db.meta.get(key(cid)))?.value as Kept | undefined) ?? null;
}

/** The notes; with what was seen last, the server says only whether anything is newer. */
export async function getNotes(cid: string): Promise<Kept> {
  const who = asker();
  const cur = await cachedNotes(cid);
  const r = await api<Kept | { unchanged: true; seq: number }>(
    `/campaigns/${cid}/notes${cur ? `?since=${cur.seq}` : ''}`,
  );
  if ('unchanged' in r) return cur!;
  await who.keep('notes:', cid, r);
  return r;
}

/** The notes as shown here: the server's, with what this device has not sent yet laid over them. */
export function mergeNotes(
  notes: Note[],
  outbox: OutboxItem[],
  me: { id: string; displayName: string },
): (Note & { pending?: boolean; refused?: string })[] {
  const out = new Map<string, Note & { pending?: boolean; refused?: string }>(notes.map((n) => [n.id, n]));
  for (const i of outbox) {
    if (i.op === 'note.delete' && !i.refused) out.delete(i.targetId);
    if (i.op !== 'note.put') continue;
    const cur = out.get(i.targetId);
    const body = i.body as NoteBody;
    out.set(i.targetId, {
      ...(cur && !isSealed(cur)
        ? cur
        : {
            id: i.targetId,
            authorId: me.id,
            author: me.displayName,
            lang: '',
            opened: false,
            protocolEntryId: null,
            createdAt: i.at,
            edited: false,
          }),
      ...body,
      sealedUntil: body.visibility === 'sealed' ? body.battleId : null,
      updatedAt: i.at,
      pending: !i.refused,
      ...(i.refused ? { refused: i.refused } : {}),
    } as FullNote & { pending?: boolean; refused?: string });
  }
  return [...out.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
