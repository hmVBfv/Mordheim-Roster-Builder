/* The rules index (data/rulebook.json): one entry per rule, skill, special rule, weapon, Hired Sword, scenario and so on, in
   the words of the published rules, with the FAQ answers under the entry they are about. Fetched on first use, like the
   chapters. */
import { api, ApiError } from '../account/api.ts';
import type { Block } from './data.ts';
import { stem, textOf, words } from './search.ts';

export type Group = 'rules' | 'abilities' | 'skills' | 'weapons' | 'equipment' | 'mutations' | 'warband' | 'campaign' | 'magic' | 'hired' | 'scenarios';
/** The publication an entry comes from; an FAQ has no page. `of` is the warband, warrior or item it belongs to. */
export interface Source { book: string; page?: number; of?: string }
/** An answer of the Ultimate FAQ, or of the author named in `by`. */
export interface Faq { q: string; a: string; by?: string }
export interface Entry { id: string; term: string; group: Group; sources: Source[]; blocks: Block[]; faq?: Faq[] }

export const FILTERS: { id: string; title: string; groups: Group[] }[] = [
  { id: 'all', title: 'All', groups: [] },
  { id: 'rules', title: 'Rules', groups: ['rules'] },
  { id: 'skills', title: 'Skills and special rules', groups: ['abilities', 'skills', 'mutations', 'warband'] },
  { id: 'gear', title: 'Weapons and equipment', groups: ['weapons', 'equipment'] },
  { id: 'magic', title: 'Magic', groups: ['magic'] },
  { id: 'campaign', title: 'Campaign', groups: ['campaign'] },
  { id: 'hired', title: 'Hired Swords', groups: ['hired'] },
  { id: 'scenarios', title: 'Scenarios', groups: ['scenarios'] },
];

const KEPT = 'roster.rulebook';

/** From the server (signed in only); the last answer is kept on the device for the table without a connection. */
export async function loadIndex(): Promise<Entry[]> {
  try {
    const { ENTRIES } = await api<{ ENTRIES: Entry[] }>('/rulebook');
    try { localStorage.setItem(KEPT, JSON.stringify(ENTRIES)); } catch { /* full or closed: online only */ }
    return ENTRIES;
  } catch (e) {
    if (e instanceof ApiError && e.unreachable) return JSON.parse(localStorage.getItem(KEPT) ?? '[]') as Entry[];
    if (e instanceof ApiError && e.status === 401) { localStorage.removeItem(KEPT); return []; }
    throw e;
  }
}

const stems = (text: string) => words(text).map(stem);
/* every word of the query starts a word of the text, so a half-typed keyword already finds its entry */
const holds = (have: string[], q: string[]) => q.every((s) => have.some((h) => h.startsWith(s)));

/* the whole text is some megabytes: each entry is taken apart once, not on every key press */
const taken = new WeakMap<Entry, { term: string[]; all: string[] }>();
function stemsOf(e: Entry) {
  let s = taken.get(e);
  if (!s) {
    const text = [...e.sources.map((x) => x.of ?? ''), e.term, ...e.blocks.map(textOf), ...(e.faq ?? []).flatMap((f) => [f.q, f.a])].join(' ');
    taken.set(e, s = { term: stems(e.term), all: [...new Set(stems(text))] });
  }
  return s;
}

/** The entries for a query: those named after it first, then those that only mention it. Without a query all of them, A to Z. */
export function findEntries(entries: Entry[], query: string): { named: Entry[]; mentioned: Entry[] } {
  const q = words(query).filter((w) => w.length >= 2).map(stem);
  if (!q.length) return { named: entries, mentioned: [] };
  const named: Entry[] = [];
  const mentioned: Entry[] = [];
  for (const e of entries) {
    const s = stemsOf(e);
    if (holds(s.term, q)) named.push(e);
    else if (holds(s.all, q)) mentioned.push(e);
  }
  return { named, mentioned };
}

export const sourceText = (s: Source): string => `${s.of ? `${s.of} · ` : ''}${s.book}${s.page ? ` p. ${s.page}` : ''}`;
