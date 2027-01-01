/* core/narrative: the AI pack for one battle – the briefing's material plus the
   background with its hard rules, in a versioned layout. Pure formatting: the
   input is plain data, as a leader's device gathers it. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { BattlePackInput as PackInput, PackPart } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();

const change = (
  kind: core.ChangeKind,
  uid: number | null,
  name: string,
  payload: Record<string, unknown>,
  unexplained = false,
): core.PackChange => ({
  kind,
  uid,
  name,
  payload,
  changeKey: `1:${uid ?? 'wb'}:${kind}:${Object.values(payload).join('/')}`,
  unexplained,
});

const wsKey = change('stat', 2, 'Ulrich the Grey', { stat: 'WS', before: 4, after: 5 }).changeKey;

const INPUT: PackInput = {
  kind: 'battle',
  round: 5,
  campaign: 'The Hel Fenn Campaign',
  battle: {
    round: 5,
    title: 'The Old Mill',
    district: 'Merchants’ Quarter',
    playedAt: '2026-09-22',
    scenario: { title: 'Fog on the Stir', rules: 'Fog covers the table.\nNo shooting beyond 8".' },
  },
  warbands: [
    {
      warbandId: 'w-silver',
      name: 'The Silver Caravan',
      type: 'Mercenaries',
      player: 'Anna',
      outcome: 'Victory',
      changes: [
        change('died', 7, 'Hans', { hero: true }),
        change('injury', 5, 'Magda', { added: true, injury: 'Leg Wound' }, true),
        change('stat', 2, 'Ulrich the Grey', { stat: 'WS', before: 4, after: 5 }),
        change('recruited', null, 'The Silver Caravan', { unit: 'Warrior', qty: 1 }),
        change('gear_added', 2, 'Ulrich the Grey', { item: 'sword', qty: 1 }),
        change('gear_removed', 5, 'Magda', { item: 'sword', qty: 1 }),
        change('gold', null, 'The Silver Caravan', { before: 40, after: 12 }),
      ],
      explain: { [wsKey]: 'He learned it the hard way.' },
      interlude: 'They buried Hans by the river.',
    },
    {
      warbandId: 'w-skrittle',
      name: 'Clan Skrittle',
      type: 'Skaven',
      player: 'Ben',
      outcome: 'Defeat',
      changes: [],
      explain: {},
      interlude: '',
    },
  ],
  casualties: [
    {
      turn: 2,
      note: '',
      outcome: '4 – fought on',
      victim: { warbandId: 'w-skrittle', uid: 3, name: 'Grot' },
      attacker: { warbandId: 'w-silver', uid: 2, name: 'Ulrich the Grey' },
    },
    {
      turn: 4,
      note: 'cut down at the well',
      outcome: '12 – dead',
      victim: { warbandId: 'w-silver', uid: 7, name: 'Hans' },
      attacker: { warbandId: 'w-skrittle', uid: 4, name: 'Skritch' },
    },
  ],
  story: [
    {
      segment: 'before',
      label: 'Scene',
      quote: false,
      turn: null,
      author: 'Ben',
      text: 'Skritch goes for the captain.',
      opened: true,
    },
    {
      segment: 'course',
      label: 'Protocol',
      quote: false,
      turn: 2,
      author: 'Anna',
      text: 'Grot was put out of action by Ulrich the Grey',
      opened: false,
    },
    {
      segment: 'course',
      label: 'Quote',
      quote: true,
      turn: 3,
      author: 'Ulrich the Grey',
      text: 'Hold the door.\nHold it.',
      opened: false,
    },
  ],
  roundNotes: [{ label: 'Note', author: 'Ben', text: 'The rats drag Grot home on a door.', quote: false }],
  canon: [
    {
      name: 'Ulrich the Grey',
      warband: 'The Silver Caravan',
      de: 'Ulrich der Graue',
      en: 'Ulrich the Grey',
      voice: 'few words, all of them orders',
      origin: '',
    },
  ],
  world: {
    districts: [{ name: 'Merchants’ Quarter', heldBy: 'The Silver Caravan' }],
    factions: [{ name: 'The Ferrymen', other: 'Die Fährleute', status: 'hold the Stir crossing' }],
    people: [{ name: 'Old Marek', other: '', faction: 'The Ferrymen', status: 'alive' }],
    reputation: [{ warband: 'The Silver Caravan', faction: 'The Ferrymen', value: -2 }],
  },
  background: [
    {
      kind: 'thread',
      title: 'The eel coin',
      truth: 'The Countess pays the ferrymen.',
      playersKnow: 'A coin with an eel on it.',
      rule: 'hint',
      hintLimits: 'a coin, an eel, wet money',
      revealedFrom: '',
    },
    {
      kind: 'figure',
      title: 'The Pale Man',
      truth: 'He is the ferryman’s brother.',
      playersKnow: '',
      rule: 'hidden',
      hintLimits: '',
      revealedFrom: '',
    },
    {
      kind: 'place',
      title: 'The Old Mill',
      truth: 'It was a smugglers’ cellar.',
      playersKnow: 'The mill burned.',
      rule: 'revealed',
      hintLimits: '',
      revealedFrom: 'Battle 4',
    },
  ],
  chapters: [
    { label: 'Prolog', title: 'On Wings of Fire', icDate: '', place: '', victor: '' },
    {
      label: 'Chapter 4',
      title: 'The Ferry',
      icDate: '3rd of Nachgeheim',
      place: 'Stir',
      victor: 'The Silver Caravan',
    },
  ],
  lastChapter: { heading: 'Chapter 4 · The Ferry', text: 'The ferry came out of the fog.\n' },
  style: 'German, past tense, close third person.\nNo dice, no game terms.',
};

const ALL = core.PACK_PARTS as readonly PackPart[];
const pack = (o: Partial<{ parts: readonly PackPart[]; lang: core.PackLang }> = {}, input: PackInput = INPUT) =>
  core.buildPack(data, input, { parts: ALL, lang: 'de', ...o });

describe('buildPack', () => {
  const md = pack();

  it('says which layout it is, names the battle and tells the writer the rules of the job', () => {
    expect(md.split('\n')[0]).toBe(`<!-- mordheim-ai-pack format=${core.PACK_FORMAT} kind=battle -->`);
    expect(core.PACK_FORMAT).toBe(8);
    expect(md).toContain('# The Hel Fenn Campaign — Battle 5: The Old Mill');
    expect(md).toContain('Never state what the background marks as hidden, and hint only where it allows.');
    expect(md).toContain('Quotes are verbatim');
  });

  it('lists equipment and gold changes: a writer must know who carries what after the battle', () => {
    const section = md.slice(md.indexOf('## Equipment and gold'));
    expect(md).toContain('## Equipment and gold');
    expect(section).toMatch(/\*\*Ulrich the Grey\*\* took up/);
    expect(section).toMatch(/\*\*Magda\*\* gave up/);
    expect(section).toContain('gold 40 → 12');
    expect(md.indexOf('## Equipment and gold')).toBeGreaterThan(md.indexOf('## Advances'));
    // part of the aftermath part: gone with it
    expect(pack({ parts: ALL.filter((p) => p !== 'aftermath') })).not.toContain('## Equipment and gold');
  });

  it('names who fought, where and the scenario with its rules', () => {
    expect(md).toContain('Location: Merchants’ Quarter · Scenario: Fog on the Stir · Played: 2026-09-22');
    expect(md).toContain('- **The Silver Caravan** (Mercenaries), played by Anna — Victory');
    expect(md).toContain('- **Clan Skrittle** (Skaven), played by Ben — Defeat');
    expect(md).toContain('### The scenario: Fog on the Stir\n\nFog covers the table.\nNo shooting beyond 8".');
  });

  it('says who attacked and who defended, on a line of its own; a scenario known by its name alone has no section', () => {
    const attacker = INPUT.warbands[0]!.warbandId;
    const told = pack(
      {},
      {
        ...INPUT,
        battle: { ...INPUT.battle, scenario: { title: 'Surprise Attack', rules: '' }, attackerId: attacker },
      },
    );
    expect(told).toContain(
      'Location: Merchants’ Quarter · Played: 2026-09-22\n\nScenario: Surprise Attack – The Silver Caravan attacked, Clan Skrittle defended.\n\n- **The Silver Caravan**',
    );
    expect(told).not.toContain('### The scenario');
  });

  it('tells the battle in story order: before, course, aftermath; a quote verbatim and apart; a sealed note marked as opened', () => {
    const at = (s: string) => md.indexOf(s);
    expect(at('### Before the battle')).toBeGreaterThan(0);
    expect(at('### Before the battle')).toBeLessThan(at('### The course of the battle'));
    expect(md).not.toContain('### Aftermath\n\n- '); // nothing recorded after the battle in this input
    expect(md).toContain('- Scene (sealed, opened) (Ben): Skritch goes for the captain.');
    expect(md).toContain('- Protocol (turn 2, Anna): Grot was put out of action by Ulrich the Grey');
    expect(md).toContain('- Quote (turn 3, Ulrich the Grey):\n> Hold the door.\n> Hold it.');
  });

  it('gives the aftermath and advances per warband, with the explanation and what the warrior did in this battle', () => {
    expect(md).toContain('## Aftermath\n\n### The Silver Caravan');
    expect(md).toContain('- **Hans** was slain.');
    expect(md).toContain('- **Magda** suffered Leg Wound. *(no recorded cause)*');
    expect(md).toContain(
      '- **Ulrich the Grey** +1 WS. In this battle: put Grot out of action. Explanation: He learned it the hard way.',
    );
    expect(md).toContain('- **The Silver Caravan** joined the warband (Warrior).');
    expect(md).toContain('## Interludes\n\n### The Silver Caravan\n\nThey buried Hans by the river.');
  });

  it('counts the explanations still missing: only a change with no cause and no words', () => {
    expect(md).toContain('## Missing explanations\n\n- The Silver Caravan: 1 (Magda suffered Leg Wound)');
    const told = pack(
      {},
      {
        ...INPUT,
        warbands: [
          {
            ...INPUT.warbands[0]!,
            explain: {
              ...INPUT.warbands[0]!.explain,
              [change('injury', 5, 'Magda', { added: true, injury: 'Leg Wound' }).changeKey]: 'A rat bit her.',
            },
          },
          INPUT.warbands[1]!,
        ],
      },
    );
    expect(told).toContain('None — every change has its explanation or its cause.');
    expect(told).toContain('Explanation: A rat bit her. *(no recorded cause)*');
  });

  it('writes the canon as a table with both languages, voice and origin; a pipe cannot break the table', () => {
    expect(md).toContain(
      '| Ulrich the Grey | Ulrich der Graue | voice: few words, all of them orders | The Silver Caravan |',
    );
    const odd = pack(
      {},
      { ...INPUT, canon: [{ name: 'A|B', warband: 'X', de: '', en: '', voice: 'one\ntwo', origin: '' }] },
    );
    expect(odd).toContain('| A/B | A/B | voice: one two | X |');
  });

  it('writes the world: districts, factions, people and the standing', () => {
    expect(md).toContain('Districts held:\n- Merchants’ Quarter — The Silver Caravan');
    expect(md).toContain('- **The Ferrymen** (Die Fährleute) — hold the Stir crossing');
    expect(md).toContain('- **Old Marek**, The Ferrymen — alive');
    expect(md).toContain('- The Silver Caravan with The Ferrymen: −2');
  });

  it('gives every piece of the background its rule as a hard rule, with the truth for the writer', () => {
    expect(md).toContain('## Background — hard rules ⚑');
    expect(md).toContain(
      '### The eel coin (thread)\n\nRule: HINT ONLY — never state the truth. May be hinted, within these limits: a coin, an eel, wet money.',
    );
    expect(md).toContain('The truth: The Countess pays the ferrymen.');
    expect(md).toContain('What the players know: A coin with an eel on it.');
    expect(md).toContain(
      '### The Pale Man (figure)\n\nRule: HIDDEN — the players know nothing of this. Do not state it and do not hint at it',
    );
    expect(md).toContain(
      '### The Old Mill (place)\n\nRule: REVEALED — public since Battle 4; may be told as the players know it.',
    );
  });

  it('names the chapters so far and gives the last one in full', () => {
    expect(md).toContain('- Prolog · On Wings of Fire');
    expect(md).toContain('- Chapter 4 · The Ferry (3rd of Nachgeheim, Stir, victor: The Silver Caravan)');
    expect(md).toContain('### The last chapter in full: Chapter 4 · The Ferry\n\nThe ferry came out of the fog.');
  });

  it('ends with the style, and the notes of the round come before the background', () => {
    expect(md.trimEnd().endsWith('## Style\n\nGerman, past tense, close third person.\nNo dice, no game terms.')).toBe(
      true,
    );
    expect(md.indexOf('## Notes of the round')).toBeLessThan(md.indexOf('## Background'));
    expect(md).toContain('- Note (Ben): The rats drag Grot home on a door.');
  });
});

describe('buildPack – who stood on the field and what became of them', () => {
  const row = (x: Partial<core.CastRow>): core.CastRow => ({
    uid: 1,
    name: '',
    what: '',
    arms: '',
    carries: '',
    record: '',
    unnamed: 0,
    ...x,
  });
  const totals = (rating: number, models: number, gold: number, fallen: number) => ({ rating, models, gold, fallen });
  const [silver, skrittle] = INPUT.warbands as [core.PackWarband, core.PackWarband];
  const input: PackInput = {
    ...INPUT,
    facts: ['The battle ran 4 turns.', 'Layout-Test Warband routed.'],
    warbands: [
      {
        ...silver,
        before: totals(76, 5, 130, 2),
        after: totals(83, 4, 120, 3),
        leader: 'Ulrich',
        cast: [
          row({
            uid: 2,
            name: 'Ulrich',
            what: 'Mercenary Captain · leader · Hero',
            arms: 'Sword | shield',
            carries: 'Leg Wound (-1 M)',
            record: '5th battle',
            canon: { de: 'Ulrich der Graue', en: 'Ulrich the Grey' },
          }),
          row({ uid: 9, name: 'Blackbeard', canon: { de: 'Der Schwarze', en: '' } }),
        ],
      },
      { ...skrittle, before: null, after: totals(60, 1, 0, 4) },
    ],
  };
  const md = pack({}, input);

  it('gives each warband its strength before and after, and a table of its warriors', () => {
    expect(md).toContain(
      [
        '## The warbands',
        '',
        '### The Silver Caravan (Mercenaries) — Victory',
        '',
        'Went in with rating 76, 5 models, 130 gc. Came out with rating 83, 4 models, 120 gc, 1 fallen (3 in all). Leader: Ulrich.',
        '',
        '| Warrior | What he is | Arms and gifts | Carries | Record |',
        '| --- | --- | --- | --- | --- |',
        '| Ulrich der Graue | Mercenary Captain · leader · Hero | Sword / shield | Leg Wound (-1 M) | 5th battle |',
      ].join('\n'),
    );
    // not confirmed before the battle: no figure is made up
    expect(md).toContain(
      '### Clan Skrittle (Skaven) — Defeat\n\nCame out with rating 60, 1 model, 0 gc, 4 fallen in all.',
    );
  });

  it('names a warrior in the language of the pack; the roster’s name stays where the canon’s has nothing of it', () => {
    expect(md).toContain('| Der Schwarze (Blackbeard) | – | – | – | – |');
    const en = pack({ lang: 'en' }, input);
    expect(en).toContain('| Ulrich the Grey |');
    expect(en).toContain('| Der Schwarze (Blackbeard) |');
  });

  it('lists each casualty in the order of the protocol with what became of him; the surroundings and nobody are told apart', () => {
    const side = (name: string, warbandId?: string) => ({ warbandId, uid: null, name });
    const casualty = { turn: 5, note: '', outcome: '–' };
    const t = pack(
      {},
      {
        ...input,
        casualties: [
          ...INPUT.casualties,
          { ...casualty, victim: side('Clan Skrittle', 'w-skrittle'), attacker: { ...side('x'), env: true } },
          { ...casualty, victim: side('A ghoul'), attacker: null, how: 'fell' },
        ],
      },
    );
    expect(t).toContain(
      [
        '## Casualties and what became of them',
        '',
        '| Turn | Out of action | By | How | What became of him |',
        '| --- | --- | --- | --- | --- |',
        '| 2 | Grot (Clan Skrittle) | Ulrich the Grey (The Silver Caravan) | – | 4 – fought on |',
        '| 4 | Hans (The Silver Caravan) | Skritch (Clan Skrittle) | – | 12 – dead |',
        '| 5 | someone of Clan Skrittle | the surroundings | – | – |',
        '| 5 | A ghoul | – | fell | – |',
      ].join('\n'),
    );
    expect(pack({}, { ...input, casualties: [] })).not.toContain('## Casualties');
  });

  it('keeps the order of the headings, whatever parts are chosen', () => {
    const heads = (t: string) => t.split('\n').filter((l) => /^## /.test(l));
    expect(heads(md).slice(0, 6)).toEqual([
      '## Who fought',
      '## At a glance (derived from the records)',
      '## The warbands',
      '## The battle, in story order',
      '## Casualties and what became of them',
      '## Aftermath',
    ]);
    expect(heads(pack({ parts: [] }, input))).toEqual(heads(md).slice(0, 5));
    // nothing known of the warbands: no empty heading
    expect(pack()).not.toContain('## The warbands');
  });

  it('puts what the records say at a glance after who fought, and tells the writer to keep to it', () => {
    expect(md).toContain(
      '## At a glance (derived from the records)\n\n- The battle ran 4 turns.\n- Layout-Test Warband routed.\n\n## The warbands',
    );
    const rule = 'Lines under ‘At a glance’ are computed from the records: use them, do not contradict them.';
    expect(md.split('## Who fought')[0]).toContain(rule);
    // nothing derived: neither the heading nor the sentence that speaks of it
    expect(pack()).not.toContain('At a glance');
  });

  it('says whom a note tells of; a quote has its speaker already', () => {
    const t = pack(
      {},
      {
        ...input,
        story: [
          { ...INPUT.story[0]!, with: ['Champion', 'Otto'] },
          { ...INPUT.story[2]!, with: ['Otto'] },
        ],
        roundNotes: [{ label: 'Note', author: 'Ben', text: 'They drink.', quote: false, with: ['Grot'] }],
      },
    );
    expect(t).toContain('- Scene (sealed, opened) (Ben) (with Champion, Otto): Skritch goes for the captain.');
    expect(t).toContain('- Quote (turn 3, Ulrich the Grey):\n>');
    expect(t).toContain('- Note (Ben) (with Grot): They drink.');
  });
});

describe('buildPack – the leaders’ plan', () => {
  it('stands before the background as direction for the writer, and is left out when not chosen or empty', () => {
    const md = pack({}, { ...INPUT, plan: 'The ferrymen turn on the Caravan.\nThe Countess stays unseen.' });
    expect(md).toContain('## The leaders’ plan ⚑');
    expect(md).toContain('Direction for the writer alone');
    expect(md).toContain('The ferrymen turn on the Caravan.\nThe Countess stays unseen.');
    expect(md.indexOf('## The leaders’ plan')).toBeLessThan(md.indexOf('## Background'));
    expect(pack({ parts: ALL.filter((x) => x !== 'plan') }, { ...INPUT, plan: 'X' })).not.toContain('leaders’ plan');
    expect(pack({}, { ...INPUT, plan: '  ' })).not.toContain('leaders’ plan');
    expect(pack({}, INPUT)).not.toContain('leaders’ plan');
  });
});

describe('buildPack – the backstory', () => {
  const backstory = [
    { heading: 'Before the war', battleNo: null, text: 'The Silver Caravan left Nuln in the spring.' },
    { heading: 'Battle 3 – the quay', battleNo: 3, text: 'A building collapsed on the quay.\nNobody was found.' },
  ];

  it('stands at the head of the story so far, in the order it was given, each section in full', () => {
    const md = pack({}, { ...INPUT, backstory });
    const so = md.slice(md.indexOf('## The story so far'));
    expect(so).toContain('### Backstory — before the app');
    expect(so.indexOf('#### Before the war')).toBeLessThan(so.indexOf('#### Battle 3 – the quay'));
    expect(so).toContain('The Silver Caravan left Nuln in the spring.');
    expect(so).toContain('A building collapsed on the quay.\nNobody was found.');
    expect(so.indexOf('Backstory — before the app')).toBeLessThan(so.indexOf('Chapters written:'));
  });

  it('is part of the story: without that part it is not there; a story with only a backstory still has its heading', () => {
    expect(pack({ parts: ALL.filter((x) => x !== 'story') }, { ...INPUT, backstory })).not.toContain('Before the war');
    const only = pack({}, { ...INPUT, backstory, chapters: [], lastChapter: null });
    expect(only).toContain('## The story so far');
    expect(only).toContain('Before the war');
    expect(only).not.toContain('Chapters written:');
  });

  it('leaves no heading for an empty backstory or sections without text', () => {
    expect(pack({}, { ...INPUT, backstory: [] })).not.toContain('Backstory');
    expect(pack({}, { ...INPUT, backstory: [{ heading: 'Empty', battleNo: null, text: '  ' }] })).not.toContain(
      'Backstory',
    );
  });
});

describe('buildPack – the players’ debrief', () => {
  const said = (label: string, text: string, turn: number | null = null) => ({ label, turn, text });
  const input: PackInput = {
    ...INPUT,
    warbands: INPUT.warbands.map((w, i) => ({
      ...w,
      brought: ['Found 2 shards'],
      debrief: i
        ? [said('Mood in camp', 'wary')]
        : [
            said('Warrior of the battle', 'Ulrich the Grey'),
            said('The moment to remember', 'Magda was put out of action by Ulrich the Grey', 1),
          ],
    })),
  };

  it('stands after what the round brought, a part per warband that answered', () => {
    const md = pack({}, input);
    const [first, second] = INPUT.warbands.map((w) => w.name);
    const at = md.indexOf('## The players’ debrief');
    expect(at).toBeGreaterThan(md.indexOf('## What the round brought'));
    expect(md.indexOf('## Missing explanations')).toBeGreaterThan(at);
    expect(md).toContain(
      `## The players’ debrief\n\n### ${first}\n\n- Warrior of the battle: Ulrich the Grey\n- The moment to remember: turn 1 – Magda was put out of action by Ulrich the Grey\n\n### ${second}\n\n- Mood in camp: wary\n`,
    );
    expect(pack()).not.toContain('debrief');
  });

  it('is the players’ notes: it stays with the aftermath left out and goes with the notes', () => {
    expect(pack({ parts: ALL.filter((p) => p !== 'aftermath') }, input)).toContain('## The players’ debrief');
    expect(pack({ parts: ALL.filter((p) => p !== 'notes') }, input)).not.toContain('## The players’ debrief');
  });
});

describe('buildPack – what a leader chooses', () => {
  it('leaves out a part that is not chosen; the battle is always in', () => {
    const without = (p: PackPart) => pack({ parts: ALL.filter((x) => x !== p) });
    expect(without('background')).not.toContain('Background — hard rules');
    expect(without('background')).not.toContain('The Countess pays the ferrymen.');
    expect(without('aftermath')).not.toContain('## Aftermath');
    expect(without('canon')).not.toContain('## Canon');
    expect(without('world')).not.toContain('## World');
    expect(without('notes')).not.toContain('## Notes of the round');
    expect(without('story')).not.toContain('## The story so far');
    expect(without('style')).not.toContain('## Style');
    const bare = pack({ parts: [] });
    expect(bare).toContain('## The battle, in story order');
    expect(bare).toContain('## Who fought');
    for (const h of [
      '## Aftermath',
      '## Canon',
      '## World',
      '## Notes of the round',
      '## Background',
      '## The story so far',
      '## Style',
    ])
      expect(bare).not.toContain(h);
  });

  it('says in which language the chapter is to be written', () => {
    expect(pack({ lang: 'de' })).toContain('Write the chapter in German.');
    expect(pack({ lang: 'en' })).toContain('Write the chapter in English.');
    expect(pack({ lang: 'both' })).toContain('Write the chapter in German, then give an English version of it.');
  });

  it('leaves out a section that has nothing in it, instead of an empty heading', () => {
    const empty = pack(
      {},
      {
        ...INPUT,
        canon: [],
        world: { districts: [], factions: [], people: [], reputation: [] },
        roundNotes: [],
        background: [],
        chapters: [],
        lastChapter: null,
        style: '  ',
      },
    );
    for (const h of [
      '## Canon',
      '## World',
      '## Notes of the round',
      '## Background',
      '## The story so far',
      '## Style',
    ])
      expect(empty).not.toContain(h);
  });

  it('says so when nothing was recorded of the battle', () => {
    expect(pack({}, { ...INPUT, story: [] })).toContain('## The battle, in story order\n\nNothing was recorded.');
  });
});

describe('ruleText and packSize', () => {
  it('a hint without limits says it may be hinted only in passing', () => {
    expect(core.ruleText({ rule: 'hint', hintLimits: '  ', revealedFrom: '' })).toBe(
      'HINT ONLY — never state the truth. May be hinted in passing, so that a careful reader can guess.',
    );
    expect(core.ruleText({ rule: 'revealed', hintLimits: '', revealedFrom: '' })).toBe(
      'REVEALED — public; may be told as the players know it.',
    );
  });
  it('counts characters and about four to a token', () => {
    expect(core.packSize('x'.repeat(400))).toEqual({ chars: 400, words: 1, tokens: 100 });
  });
  it('counts words as a reader would: no table lines, list marks or headings’ signs', () => {
    expect(
      core.packSize('## The fallen\n\n| Warrior | Gold |\n| --- | --- |\n| Otto | 12 gc |\n\n- “Hold!” – he’s dead.')
        .words,
    ).toBe(10);
  });
});

/** The "## " headings, in their order. */
const headings = (md: string) => [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
const row = (o: Partial<core.CastRow> & { name: string }): core.CastRow => ({
  uid: 2,
  what: 'Captain · leader · Hero',
  arms: 'Sword',
  carries: '',
  record: '2 battles · 1 put out of action',
  unnamed: 0,
  ...o,
});
const COMMON = {
  campaign: INPUT.campaign,
  round: 2,
  canon: [
    { ...INPUT.canon[0]!, warbandId: 'w-silver' },
    { name: 'Skritch', warband: 'Clan Skrittle', warbandId: 'w-skrittle', de: 'Kritz', en: '', voice: '', origin: '' },
  ],
  world: INPUT.world,
  background: INPUT.background,
  style: INPUT.style,
};
const PROLOGUE: core.ProloguePackInput = {
  ...COMMON,
  kind: 'prologue',
  warbands: [
    {
      warbandId: 'w-silver',
      name: 'The Silver Caravan',
      type: 'Mercenaries',
      player: 'Anna',
      cast: [row({ name: 'Ulrich', canon: { de: 'Ulrich der Graue', en: 'Ulrich the Grey' } })],
      leader: 'Ulrich',
      prologue: 'They came up the river with the last barge.',
      profiles: [{ uid: 2, name: 'Ulrich', faction: 'The Ferrymen', text: 'Lost his brother\nat Hel Fenn.' }],
    },
    {
      warbandId: 'w-skrittle',
      name: 'Clan Skrittle',
      type: 'Skaven',
      player: 'Ben',
      cast: [row({ uid: 4, name: 'Skritch', what: 'Assassin Adept' })],
      prologue: '',
      profiles: [],
    },
  ],
  backstory: [{ heading: 'Before the war', battleNo: null, text: 'The Caravan left Nuln.' }],
  chapters: [{ heading: 'Prolog · On Wings of Fire', text: 'The ferry came out of the fog.' }],
};
const CAMPAIGN: core.CampaignPackInput = {
  ...COMMON,
  kind: 'campaign',
  warbands: [
    {
      warbandId: 'w-silver',
      name: 'The Silver Caravan',
      type: 'Mercenaries',
      player: 'Anna',
      now: { rating: 94, models: 5, gold: 30, fallen: 1 },
      leader: 'Ulrich',
      cast: [row({ name: 'Ulrich' })],
      lives: [
        {
          uid: 2,
          name: 'Ulrich',
          life: [
            { key: 'a', round: 1, kind: 'change', text: 'WS 4 → 5.', why: 'He learned it\nthe hard way.' },
            { key: 'b', round: 2, kind: 'note', text: 'He counts his coins.', by: 'Anna' },
            { key: 'c', round: 2, kind: 'note', text: 'Magda', by: 'Anna', moment: 'Duel · turn 2 · Anna' },
          ],
        },
        { uid: 5, name: 'Magda', life: [] },
      ],
      fallen: [{ uid: 7, name: 'Otto', text: 'Otto (Warrior) fell in their 2nd battle.' }],
    },
    {
      warbandId: 'w-skrittle',
      name: 'Clan Skrittle',
      type: 'Skaven',
      player: 'Ben',
      now: null,
      cast: [row({ uid: 4, name: 'Skritch' })],
      lives: [],
      fallen: [],
    },
  ],
  battles: [
    {
      round: 1,
      title: 'Hel Fenn ferry',
      played: 'Scenario: Surprise Attack – Clan Skrittle attacked, The Silver Caravan defended.',
      district: 'Market Square',
      playedAt: '2026-12-01',
      open: false,
      outcomes: [
        { warband: 'The Silver Caravan', outcome: 'Victory' },
        { warband: 'Clan Skrittle', outcome: 'Defeat' },
      ],
      facts: ['The battle ran 4 turns.'],
    },
    {
      round: 2,
      title: '',
      played: '',
      district: '',
      playedAt: null,
      open: true,
      outcomes: [
        { warband: 'The Silver Caravan', outcome: '' },
        { warband: 'Clan Skrittle', outcome: '' },
      ],
      facts: [],
    },
  ],
  threads: [{ label: 'What they want next', where: 'Battle 1', author: 'Ben', text: 'Revenge on Ulrich' }],
  chapters: [
    { label: 'Chapter 1', title: 'The Ferry', state: 'published' },
    { label: '', title: 'The Mill', state: 'draft' },
  ],
};

describe('buildPack – the prologue', () => {
  const md = core.buildPack(data, PROLOGUE, { parts: ALL, lang: 'de' });

  it('has its sections in a fixed order', () => {
    expect(md.split('\n')[0]).toBe(`<!-- mordheim-ai-pack format=${core.PACK_FORMAT} kind=prologue -->`);
    expect(md).toContain('# The Hel Fenn Campaign — The prologue');
    expect(md).toContain('Write the prologue in German.');
    expect(headings(md)).toEqual([
      'World',
      'The warbands',
      'Backstory — before the app',
      'The prologue so far',
      'Canon',
      'Background — hard rules ⚑',
      'Style',
    ]);
  });

  it('shows who came to Mordheim, without a record there is none of yet, and what was written of them', () => {
    expect(md).toContain('### The Silver Caravan (Mercenaries), played by Anna\n\nLeader: Ulrich.');
    expect(md).toContain(
      '| Warrior | What he is | Arms and gifts | Carries |\n| --- | --- | --- | --- |\n| Ulrich der Graue |',
    );
    expect(md).not.toContain('put out of action');
    expect(md).toContain('#### Their own story\n\nThey came up the river with the last barge.');
    expect(md).toContain('- **Ulrich** (The Ferrymen): Lost his brother at Hel Fenn.');
    expect(md).toContain('### Prolog · On Wings of Fire\n\nThe ferry came out of the fog.');
  });

  it('leaves out a part or a warband that is not chosen', () => {
    const less = core.buildPack(data, PROLOGUE, { parts: ['canon'], lang: 'en', warbands: ['w-silver'] });
    expect(headings(less)).toEqual(['The warbands', 'Canon']);
    expect(less).not.toContain('Skrit');
  });
});

describe('buildPack – the campaign so far', () => {
  const build = (o: Partial<core.PackOptions> = {}, input = CAMPAIGN) =>
    core.buildPack(data, input, { parts: ALL, lang: 'de', ...o });
  const md = build();

  it('has its sections in a fixed order', () => {
    expect(md.split('\n')[0]).toBe(`<!-- mordheim-ai-pack format=${core.PACK_FORMAT} kind=campaign -->`);
    expect(md).toContain('# The Hel Fenn Campaign — The campaign so far');
    expect(headings(md)).toEqual([
      'Where the campaign stands',
      'The battles',
      'The warbands',
      'Open threads',
      'The chapters',
      'World',
      'Canon',
      'Background — hard rules ⚑',
      'Style',
    ]);
  });

  it('tells where everybody stands and each battle in a paragraph', () => {
    expect(md).toContain('After battle 2.');
    expect(md).toContain('| The Silver Caravan | Mercenaries | Anna | 94 | 5 | 30 gc | 1 |');
    expect(md).toContain('| Clan Skrittle | Skaven | Ben | – | – | – | – |');
    expect(md).toContain(
      [
        '### Battle 1: Hel Fenn ferry',
        'Scenario: Surprise Attack – Clan Skrittle attacked, The Silver Caravan defended.',
        'Location: Market Square · Played: 2026-12-01',
        'Outcome: The Silver Caravan – Victory; Clan Skrittle – Defeat',
        'At a glance:',
        '- The battle ran 4 turns.',
      ].join('\n\n'),
    );
    expect(md).toContain('### Battle 2\n\nStill being fought: The Silver Caravan; Clan Skrittle\n');
  });

  it('tells the lives of the living and how the dead fell', () => {
    expect(md).toContain(
      [
        '#### Lives\n\n**Ulrich**\n',
        '- Battle 1: WS 4 → 5. Explanation: He learned it the hard way.',
        '- Battle 2 · note by Anna: “He counts his coins.”',
        '- Battle 2 · Duel · turn 2 · Anna: Magda',
      ].join('\n'),
    );
    // who has nothing to tell is not named
    expect(md).not.toContain('**Magda**');
    expect(md).toContain('#### The fallen\n\n- Otto (Warrior) fell in their 2nd battle.');
    expect(md).toContain('- What they want next (Battle 1, Ben): Revenge on Ulrich');
    expect(md).toContain('- Chapter 1 · The Ferry — published\n- The Mill — draft');
  });

  it('leaves out the lives, or the warriors of a warband; its numbers and battles stay', () => {
    const noLives = build({ parts: ALL.filter((p) => p !== 'lives') });
    expect(noLives).not.toContain('#### Lives');
    expect(noLives).toContain('#### The fallen');
    const one = build({ warbands: ['w-skrittle'] });
    expect(one).toContain('| The Silver Caravan | Mercenaries | Anna |');
    expect(one).not.toContain('### The Silver Caravan');
    expect(one).not.toContain('Otto');
    expect(one).not.toContain('Ulrich der Graue');
    expect(one).toContain('| Skritch | Kritz |');
  });

  it('has no empty headings for a campaign that has only begun', () => {
    const start = build(
      {},
      { ...CAMPAIGN, round: 0, battles: [], threads: [], chapters: [], canon: [], background: [] },
    );
    expect(start).toContain('Before the first battle.');
    expect(headings(start)).toEqual(['Where the campaign stands', 'The warbands', 'World', 'Style']);
  });
});

describe('buildPackJson', () => {
  const inputs: core.PackInput[] = [
    { ...INPUT, plan: 'Keep the Countess unseen.', facts: ['The battle ran 4 turns.'] },
    PROLOGUE,
    CAMPAIGN,
  ];
  /** As a tool does it: the file's text, read back. */
  const read = (input: core.PackInput, o: Partial<core.PackOptions> = {}) =>
    core.packJsonSchema.parse(
      JSON.parse(JSON.stringify(core.buildPackJson(data, input, { parts: ALL, lang: 'de', ...o }), null, 2)),
    );

  it('each kind reads back with the schema and loses nothing', () => {
    for (const input of inputs) {
      const made = core.buildPackJson(data, input, { parts: ALL, lang: 'de' });
      expect(read(input)).toEqual(made);
      expect(made).toMatchObject({
        format: core.PACK_FORMAT,
        kind: input.kind,
        campaign: { name: 'The Hel Fenn Campaign', round: input.round },
      });
    }
  });

  it('carries the battle as the text tells it', () => {
    const j = read({ ...INPUT, battle: { ...INPUT.battle, attackerId: 'w-skrittle', turns: 4 } });
    if (j.kind !== 'battle') throw new Error(j.kind);
    expect(j.battle).toMatchObject({ scenario: 'Fog on the Stir', attacker: 'Clan Skrittle', turns: 4 });
    const [silver] = j.warbands;
    expect(silver).toMatchObject({ uid: 'w-silver', outcome: 'victory' });
    expect(silver!.changes!.find((c) => c.kind === 'stat')).toMatchObject({
      uid: 2,
      name: 'Ulrich the Grey',
      explanation: 'He learned it the hard way.',
    });
    expect(silver!.round!.interlude).toBe('They buried Hans by the river.');
    expect(j.casualties[1]).toMatchObject({
      victim: { uid: 7, name: 'Hans', warband: 'The Silver Caravan' },
      attacker: { name: 'Skritch', warband: 'Clan Skrittle' },
      outcome: '12 – dead',
    });
    expect(j.world).toContainEqual({ kind: 'district', name: 'Merchants’ Quarter', heldBy: 'The Silver Caravan' });
  });

  it('has no key for a part that was left out', () => {
    for (const input of inputs) {
      const j = read(input, { parts: [] });
      for (const k of [
        'canon',
        'world',
        'background',
        'style',
        'notes',
        'plan',
        'backstory',
        'chapters',
        'lastChapter',
        'threads',
      ])
        expect(j, `${input.kind} ${k}`).not.toHaveProperty(k);
      for (const w of j.warbands)
        for (const k of ['changes', 'round', 'debrief', 'lives']) expect(w).not.toHaveProperty(k);
    }
  });

  it('a warband left out keeps its numbers in the campaign and brings no warrior', () => {
    const j = read(CAMPAIGN, { warbands: ['w-skrittle'] });
    expect(j.warbands.map((w) => w.name)).toEqual(['The Silver Caravan', 'Clan Skrittle']);
    expect(j.warbands[0]).toMatchObject({ now: { rating: 94 } });
    for (const k of ['cast', 'lives', 'fallen']) expect(j.warbands[0]).not.toHaveProperty(k);
    expect(JSON.stringify(j)).not.toContain('Otto');
    expect(j.canon!.map((c) => c.warband)).toEqual(['Clan Skrittle']);
  });
});
