/* A heading of the rules begins with a capital letter (#274): the source writes many in small letters (its page styles
   them), and a few in capitals only. */
import { describe, expect, it } from 'vitest';
import { headed, loadRules } from './data.ts';

const first = (t: string) => /\p{L}/u.exec(t)?.[0] ?? '';

describe('the headings of the rules', () => {
  it('begin with a capital letter and are not written in capitals only, in every chapter', async () => {
    const chapters = await loadRules();
    const headings = chapters.flatMap((c) => c.blocks.filter((b) => b.t === 'h').map((b) => b.text));
    expect(headings.length).toBeGreaterThan(50);
    expect(headings.filter((t) => first(t) !== first(t).toUpperCase())).toEqual([]);
    expect(headings.filter((t) => t.length > 3 && t === t.toUpperCase() && /\p{L}{4}/u.test(t))).toEqual([]);
  });

  it('changes a heading only', () => {
    expect(
      headed([
        { t: 'h', l: 3, id: 'a', text: 'leadership tests' },
        { t: 'h', l: 3, id: 'b', text: 'WARD SAVES' },
        { t: 'h', l: 3, id: 'c', text: '0 – 2 knocked down' },
        { t: 'h', l: 3, id: 'd', text: 'Initiative (I)' },
        { t: 'p', text: 'a paragraph stays' },
      ]).map((b) => (b.t === 'table' ? '' : b.text)),
    ).toEqual(['Leadership tests', 'Ward saves', '0 – 2 Knocked down', 'Initiative (I)', 'a paragraph stays']);
  });
});
