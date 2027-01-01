/* "Story material" (C6): what a player hands to whoever writes of their own warband, as Markdown. Pure formatting of plain data. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';

const INPUT: core.MaterialInput = {
  name: 'The Silver Caravan',
  type: 'Mercenaries',
  campaign: 'The Hel Fenn Campaign',
  round: 2,
  now: { rating: 94, models: 5, gold: 30, fallen: 1 },
  leader: 'Ulrich',
  cast: [
    {
      uid: 2,
      name: 'Ulrich',
      what: 'Captain · leader · Hero',
      arms: 'Sword',
      carries: 'Leg Wound',
      record: '2 battles',
      unnamed: 0,
    },
  ],
  lives: [{ uid: 2, name: 'Ulrich', life: [{ key: 'a', round: 1, kind: 'change', text: 'WS 4 → 5.' }] }],
  fallen: [{ uid: 7, name: 'Otto', text: 'Otto (Warrior) fell in their 2nd battle.' }],
  debriefs: [
    {
      battle: 'Battle 2 · The Mill',
      answers: [
        { label: 'The moment to remember', turn: 3, text: 'Ulrich held\nthe door' },
        { label: 'Mood in camp', turn: null, text: 'grieving' },
      ],
    },
  ],
  notes: [
    { label: 'Quote', where: 'Battle 2', author: 'Ulrich', text: 'Hold!\nHold it.', quote: true, with: [] },
    { label: 'Scene', where: '', author: 'Ben', text: 'He counts.', quote: false, with: ['Ulrich', 'Otto'] },
  ],
  profiles: [{ name: 'Ulrich', fields: [{ label: 'How he speaks', text: 'few words' }] }],
};

describe('storyMaterial', () => {
  it('tells of the warband, its warriors’ lives, the dead, the debriefs, the notes and the profiles, in that order', () => {
    const md = core.storyMaterial(INPUT);
    expect(md.split('\n')[0]).toBe(`<!-- mordheim-story-material format=${core.PACK_FORMAT} -->`);
    expect([...md.matchAll(/^## (.+)$/gm)].map((m) => m[1])).toEqual([
      'The warband',
      'Their lives',
      'The fallen',
      'After the battles',
      'Notes that name them',
      'Profiles',
    ]);
    expect(md).toContain(
      'Mercenaries in the campaign “The Hel Fenn Campaign”, after battle 2. Rating 94, 5 warriors, 30 gc, 1 fallen. Leader: Ulrich.',
    );
    expect(md).toContain('| Ulrich | Captain · leader · Hero | Sword | Leg Wound | 2 battles |');
    expect(md).toContain('**Ulrich**\n\n- Battle 1: WS 4 → 5.');
    expect(md).toContain(
      '### Battle 2 · The Mill\n\n- The moment to remember: turn 3 – Ulrich held the door\n- Mood in camp: grieving',
    );
    expect(md).toContain(
      '- Quote (Battle 2, Ulrich):\n> Hold!\n> Hold it.\n- Scene (Ben) (with Ulrich, Otto): He counts.',
    );
    expect(md).toContain('**Ulrich**\n\n- How he speaks: few words');
  });

  it('a warband of no campaign, new, has its warriors and no empty headings', () => {
    const md = core.storyMaterial({
      ...INPUT,
      campaign: '',
      round: 0,
      leader: '',
      lives: [{ ...INPUT.lives[0]!, life: [] }],
      fallen: [],
      debriefs: [],
      notes: [],
      profiles: [],
    });
    expect(md).toContain('Mercenaries. Rating 94');
    expect(md.match(/^## .+$/gm)).toEqual(['## The warband']);
  });
});
