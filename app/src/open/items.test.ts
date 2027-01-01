/* What waits for a player (phase 4b3a), as a pure function of what the screens have. */
import { describe, expect, it } from 'vitest';
import type { CampaignView } from '../campaign/api.ts';
import type { FullNote } from '../notes/api.ts';
import type { Question } from '../questions/api.ts';
import { openDebriefs, openItems } from './items.ts';

const ME = 'user-kai';
function view(
  o: { role?: CampaignView['role']; round?: number; battles?: CampaignView['battles'] } = {},
): CampaignView {
  return {
    campaign: { id: 'c1', name: 'Hel Fenn', round: o.round ?? 1, houseRules: {}, createdAt: '', updatedAt: '' },
    role: o.role ?? 'player',
    members: [],
    enrolments: [
      {
        id: 'e1',
        warbandId: 'w1',
        playerId: ME,
        player: 'Kai',
        status: 'active',
        fromRound: null,
        createdAt: '',
        confirmedAt: '',
        name: 'The Silver Caravan',
        wbType: 'reikland',
        wbName: 'Reiklanders',
        headRev: 1,
        updatedAt: '',
        tag: null,
      },
    ],
    battles: o.battles ?? [],
  };
}
const local = (round: number, interludes: Record<string, string> = {}) => [
  {
    id: 'w1',
    name: 'The Silver Caravan',
    state: { campaign: { round }, story: { prologue: '', interludes, explain: {} } } as never,
  },
];
const q = (o: Partial<Question>): Question => ({
  id: 'q1',
  battleId: null,
  askedBy: 'user-anna',
  askedByName: 'Anna',
  to: ME,
  toName: 'Kai',
  text: 'Where were you?',
  status: 'open',
  answerNoteId: null,
  createdAt: '',
  updatedAt: '',
  answeredAt: null,
  seq: 1,
  ...o,
});

describe('openItems', () => {
  it('lists a question asked of the player, once open – not an answered, withdrawn or someone else’s', () => {
    const items = openItems(
      view({ round: 0 }),
      ME,
      [
        q({}),
        q({ id: 'q2', status: 'answered' }),
        q({ id: 'q3', status: 'withdrawn' }),
        q({ id: 'q4', to: 'user-ben' }),
      ],
      [],
    );
    expect(items.map((i) => [i.key, i.title, i.chip])).toEqual([['question:q1', 'Question from Anna', 'to answer']]);
  });

  it('shortens a long question to a line', () => {
    const [item] = openItems(view({ round: 0 }), ME, [q({ text: `${'word '.repeat(60)}\n\nend` })], []);
    expect(item!.detail.length).toBeLessThanOrEqual(90);
    expect(item!.detail.endsWith('…')).toBe(true);
    expect(item!.detail).not.toContain('\n');
  });

  it('asks for the interlude of the latest round once the warband has played it and nothing is written', () => {
    const items = openItems(view({ round: 2 }), ME, [], local(2, { '1': 'Trade in the Docks.' }));
    expect(items.map((i) => [i.title, i.to, i.chip])).toEqual([['Interlude 2', '/warbands/w1/story', 'to write']]);
  });

  it('asks for no interlude that is written, that is not played yet, or before the first battle', () => {
    expect(openItems(view({ round: 2 }), ME, [], local(2, { '2': 'Trade in the Docks.' }))).toEqual([]);
    expect(openItems(view({ round: 2 }), ME, [], local(1))).toEqual([]);
    expect(openItems(view({ round: 0 }), ME, [], local(0))).toEqual([]);
    expect(openItems(view({ round: 2 }), ME, [], local(2, { '2': '   ' }))).toHaveLength(1); // blanks are no words
    expect(openItems(view({ round: 2 }), ME, [], [])).toEqual([]); // not on this device
  });

  it('shows a viewer nothing', () => {
    expect(openItems(view({ role: 'viewer' }), ME, [q({})], local(2))).toEqual([]);
  });

  it('puts questions before aftermaths before interludes', () => {
    const battles = [
      {
        id: 'b1',
        round: 1,
        title: 'Ferry',
        status: 'closed',
        warbands: [],
        warbandIds: ['w1'],
        marked: [],
        takenOver: false,
      },
    ] as unknown as CampaignView['battles'];
    const items = openItems(view({ round: 1, battles }), ME, [q({})], local(1));
    expect(items.map((i) => i.chip)).toEqual(['to answer', 'to mark', 'to write']);
  });
});

describe('a member without a warband, a finished round, an advance', () => {
  const marked = (o: Partial<NonNullable<CampaignView['battles']>[number]> = {}) => [
    {
      id: 'b1',
      round: 2,
      title: '',
      status: 'closed' as const,
      turn: 1,
      warbands: ['A', 'B'],
      warbandIds: ['w1', 'w2'],
      marked: ['w1', 'w2'],
      createdAt: '',
      closedAt: '',
      ...o,
    },
  ];
  const keys = (v: CampaignView, ready?: Set<string>) => openItems(v, ME, [], [], ready).map((o) => o.key);

  it('asks a member who has entered none to enter a warband', () => {
    const v = { ...view(), enrolments: [] };
    expect(openItems(v, ME, [], [])).toMatchObject([
      { title: 'Enter a warband · Hel Fenn', to: '/campaign/c1#enter-warband', chip: 'to enter' },
    ]);
    expect(openItems({ ...v, role: 'viewer' }, ME, [], [])).toEqual([]);
    expect(keys(view())).toEqual([]);
  });

  it('tells the leader that the campaign can move on, once every warband of the round is marked', () => {
    const at = (o: Parameters<typeof marked>[0], role: CampaignView['role'] = 'leader', round = 1) =>
      openItems(view({ role, round, battles: marked(o) }), ME, [], [])
        .filter((i) => i.key.startsWith('move:'))
        .map((i) => i.title);
    expect(at({})).toEqual(['All marked · Move on to After battle 2']);
    expect(at({ marked: ['w1'] })).toEqual([]);
    expect(at({ status: 'open', marked: [] })).toEqual([]);
    expect(at({}, 'player')).toEqual([]);
    expect(at({}, 'leader', 2)).toEqual([]); // moved on already
  });

  // the list stands on the overview and on Home: an entry that links to the page it stands on does nothing when tapped
  it('never links an entry to the bare page it stands on', () => {
    const all = [
      ...openItems(view({ role: 'leader', battles: marked({}) }), ME, [], []),
      ...openItems({ ...view({ role: 'leader' }), enrolments: [] }, ME, [], []),
    ];
    expect(all.map((i) => i.to)).toEqual(['/campaign/c1/manage#next-round', '/campaign/c1#enter-warband']);
    for (const i of all) expect(['/campaign/c1', '/home']).not.toContain(i.to);
  });

  it('names a warband of one’s own that has an advance to roll', () => {
    expect(openItems(view(), ME, [], [], new Set(['w1']))).toMatchObject([
      { title: 'Advance ready', detail: 'The Silver Caravan', to: '/warbands/w1' },
    ]);
    expect(keys(view(), new Set(['w9']))).toEqual([]);
  });
});

describe('captives', () => {
  type Captive = NonNullable<NonNullable<CampaignView['battles']>[number]['captives']>[number];
  const captive = (o: Partial<Captive>): Captive => ({
    battleId: 'b1',
    warbandId: 'w2',
    warband: 'The Iron Ravens',
    uid: 7,
    name: 'Greta',
    captorId: 'w1',
    captor: 'The Silver Caravan',
    held: true,
    deal: null,
    ...o,
  });
  const deal = (o: Partial<NonNullable<Captive['deal']>>): Captive['deal'] => ({
    id: 'd1',
    kind: 'ransom',
    gold: 30,
    swap: null,
    gear: [],
    status: 'open',
    createdAt: '',
    ...o,
  });
  const fought = (c: Captive): CampaignView['battles'] => [
    {
      id: 'b1',
      round: 1,
      title: '',
      status: 'closed',
      turn: 3,
      warbands: [],
      warbandIds: ['w1', 'w2'],
      marked: ['w1', 'w2'],
      createdAt: '',
      closedAt: '',
      captives: [c],
    },
  ];
  /** The warband on this device; `held`: its man 7 is a captive since that battle, `booked`: a dealing in its chronicle. */
  const mine = (o: { held?: boolean; booked?: string } = {}) => [
    {
      id: 'w1',
      name: 'The Silver Caravan',
      state: {
        models: [{ uid: 7, ...(o.held ? { captive: { by: 'X', round: 1, casualtyId: 3 } } : {}) }],
        campaign: {
          round: 0,
          battles: [{ id: 2, serverId: 'b1' }],
          casualties: [{ id: 3, battleId: 2 }],
          log: o.booked ? [{ data: { deal: o.booked } }] : [],
        },
      } as never,
    },
  ];
  const shown = (c: Captive, o?: Parameters<typeof mine>[0]) =>
    openItems(view({ battles: fought(c) }), ME, [], mine(o)).map((i) => [i.title, i.detail, i.chip, i.to]);
  const theirs = { warbandId: 'w1', warband: 'The Silver Caravan', captorId: 'w2', captor: 'Night Watch' };

  it('the captors: to decide, nothing while they wait for an answer, to book once it is agreed', () => {
    const to = '/warbands/w1/aftermath/b1';
    const decide = ['Captive: Greta (The Iron Ravens)', 'held by The Silver Caravan', 'to decide', to];
    expect(shown(captive({}))).toEqual([decide]);
    expect(shown(captive({ deal: deal({ status: 'rejected' }) }))).toEqual([decide]);
    expect(shown(captive({ deal: deal({}) }))).toEqual([]);
    const agreed = captive({ held: false, deal: deal({ status: 'accepted' }) });
    expect(shown(agreed)).toEqual([['Captive: Greta (The Iron Ravens)', 'held by The Silver Caravan', 'to book', to]]);
    expect(shown(agreed, { booked: 'd1' })).toEqual([]);
  });

  it('his own player: what is asked, and that he never returned with the cause; nothing once he is home', () => {
    const held = { held: true };
    const to = '/warbands/w1';
    expect(shown(captive(theirs), held)).toEqual([]);
    expect(shown(captive({ ...theirs, deal: deal({}) }), held)).toEqual([
      ['Ransom for Greta: 30 gc', 'asked by Night Watch', 'to answer', to],
    ]);
    const swap = { battleId: 'b1', warbandId: 'w2', uid: 4, name: 'Morkar' };
    expect(shown(captive({ ...theirs, deal: deal({ kind: 'exchange', gold: 0, swap }) }), held)).toEqual([
      ['Greta in exchange for Morkar', 'asked by Night Watch', 'to answer', to],
    ]);
    const sold = captive({ ...theirs, deal: deal({ kind: 'sold', gold: 20, status: 'accepted' }) });
    expect(shown(sold, held)).toEqual([['Greta: never returned', 'sold to slavers by Night Watch', 'to book', to]]);
    expect(shown(sold)).toEqual([]);
    expect(shown(captive({ ...theirs, deal: deal({}) }))).toEqual([]);
  });

  it('says nothing of a warband that is not on this device, or of other players’ captives', () => {
    expect(openItems(view({ battles: fought(captive({})) }), ME, [], [])).toEqual([]);
    expect(shown(captive({ captorId: 'w3' }))).toEqual([]);
  });
});

describe('a debrief', () => {
  const battle = (o: object = {}) =>
    ({
      id: 'b1',
      round: 1,
      title: '',
      status: 'closed',
      warbandIds: ['w1'],
      marked: ['w1'],
      createdAt: '',
      closedAt: '',
      ...o,
    }) as never;
  const said = (o: Partial<FullNote> = {}) =>
    ({ id: 'n1', authorId: ME, battleId: 'b1', warbandId: 'w1', tag: 'mood', text: '', ...o }) as FullNote;
  const lines = (battles: never[], notes: FullNote[] | null) =>
    openItems(view({ battles }), ME, [], [], new Set(), notes).filter((i) => i.key.startsWith('debrief:'));

  it('is asked of a closed battle until something is said of it for that warband', () => {
    expect(lines([battle()], [])).toMatchObject([
      {
        title: 'Debrief · Battle 1 · The Silver Caravan',
        detail: 'Four taps for the chronicle',
        chip: 'Debrief',
        to: '/campaign/c1/battles/b1?debrief=w1',
      },
    ]);
    // a moment, another's answer and an answer for another battle are none
    const others = [said({ tag: 'deed' }), said({ authorId: 'user-anna' }), said({ battleId: 'b0' })];
    expect(lines([battle()], others)).toHaveLength(1);
    for (const tag of ['mvp', 'memory', 'mood', 'wish']) expect(lines([battle()], [said({ tag })])).toEqual([]);
  });

  it('is not asked of an open battle, of the history, or while the notes are not known', () => {
    expect(lines([battle({ status: 'open' })], [])).toEqual([]);
    expect(lines([battle({ takenOver: true })], [])).toEqual([]);
    expect(lines([battle()], null)).toEqual([]);
  });

  it('is not asked again once skipped on this device', () => {
    const skipped = (b: string, w: string) => b === 'b1' && w === 'w1';
    expect(openDebriefs(view({ battles: [battle()] }), ME, [], skipped)).toEqual([]);
    localStorage.setItem('debrief-skip:b1:w1', '1');
    expect(lines([battle()], [])).toEqual([]);
    localStorage.clear();
  });
});
