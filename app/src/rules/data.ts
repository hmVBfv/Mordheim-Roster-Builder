/* The rulebook chapters (data/rulesref.json): the text word for word, read from mordheimer.net. Fetched on first use, so it
   is not part of the app shell. */
export type Block =
  | { t: 'h'; l: 2 | 3 | 4; id: string; text: string }
  | { t: 'p'; text: string }
  | { t: 'table'; head: string[]; rows: string[][] };
export interface Chapter {
  id: string;
  title: string;
  url: string;
  blocks: Block[];
}

/** A heading with a capital first letter (#274): the sources write many in small letters, which their own pages style, and a
    few in capitals only. */
function heading(text: string): string {
  const t = /\p{L}{4}/u.test(text) && text === text.toUpperCase() ? text.toLowerCase() : text;
  return t.replace(/\p{L}/u, (c) => c.toUpperCase());
}

/** The blocks with their headings written as headings; nothing else changes. */
export const headed = (blocks: Block[]): Block[] =>
  blocks.map((b) => (b.t === 'h' ? { ...b, text: heading(b.text) } : b));

const file = import.meta.glob<{ CHAPTERS: Chapter[] }>('../../../data/rulesref.json', { import: 'default' });

let loading: Promise<Chapter[]> | null = null;
export function loadRules(): Promise<Chapter[]> {
  loading ??= file['../../../data/rulesref.json']!().then((d) =>
    d.CHAPTERS.map((c) => ({ ...c, blocks: headed(c.blocks) })),
  );
  return loading;
}
