/* What the app booked itself counts as explained in the change list: a rare item that was searched for and handed out of the stash, or passed
   on, and experience that came from more than one place. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { Answer, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);
const CHARM = 'Glücksbringer';
const GOODS = { key: CHARM, rare: true } as const;

/** A leader and a second hero in the aftermath of battle 1, with gold to spend. */
function start(wb = 'merc', units = ['capt', 'champ']): WarbandState {
  let s: WarbandState = {
    ...core.newWarband(data, wb),
    name: 'Silver Caravan',
    campaign: { on: true, round: 1, districts: {}, battles: [{ id: 1, round: 1, outcome: 'Victory' }] },
  };
  for (const u of units) s = core.addUnit(ctx(s), u);
  return core.openLedger(ctx(s));
}
const changes = (before: WarbandState, after: WarbandState) => core.changesSinceMark(data, { before, after }, 1);
const gained = (before: WarbandState, after: WarbandState, uid: number) => {
  const c = changes(before, after).filter((x) => x.kind === 'rare_added' && x.uid === uid);
  expect(c).toHaveLength(1);
  return c[0]!;
};
const search = (s: WarbandState, uid: number, to: 'stash' | number = 'stash') => {
  const t = core.recordSearch(ctx(s), uid, CHARM, { found: true, paid: 10, to });
  expect(t.reason).toBe('');
  return t.state;
};
const give = (s: WarbandState, from: 'stash' | number, to: number) => {
  const t = core.giveItem(ctx(s), from, to, GOODS);
  expect(t.reason).toBe('');
  return t.state;
};

describe('a rare item on a warrior', () => {
  const a = start();
  const [capt, champ] = a.models.map((m) => m.uid) as [number, number];

  it.each<[string, () => WarbandState]>([
    ['searched for and handed out of the stash', () => give(search(a, champ), 'stash', champ)],
    ['searched for and taken at once', () => search(a, champ, champ)],
    ['searched for by one and handed to another', () => give(search(a, capt), 'stash', champ)],
  ])('%s is explained by the search', (_, after) => {
    const c = gained(a, after(), champ);
    expect(c.unexplained).toBe(false);
    expect(c.payload.cause).toMatch(/found Lucky charm \(search, 10 gc\)$/);
  });

  it('that lay in the stash at the mark is explained by the stash', () => {
    const mark = search(a, champ);
    const c = gained(mark, give(mark, 'stash', champ), champ);
    expect(c).toMatchObject({ unexplained: false, payload: { cause: 'Given from the stash' } });
  });

  it('passed on by another warrior is explained by him', () => {
    const mark = search(a, capt, capt);
    const c = gained(mark, give(mark, capt, champ), champ);
    expect(c.unexplained).toBe(false);
    expect(c.payload.cause).toMatch(/^Passed on by /);
  });

  it('kept in the stash carries the search as its cause', () => {
    const c = changes(a, search(a, champ)).find((x) => x.kind === 'stash_added')!;
    expect(c.payload.cause).toMatch(/found Lucky charm \(search, 10 gc\)$/);
  });

  it('that came from nowhere stays without a cause, also beside one that was bought', () => {
    const bought = search(a, champ);
    const typed: WarbandState = {
      ...bought,
      models: bought.models.map((m) => ({ ...m, rare: { [CHARM]: { q: 1 } } })),
    };
    // the one search explains one of the two
    const rows = changes(a, typed).filter((x) => x.kind === 'rare_added');
    expect(rows.map((x) => x.unexplained).sort()).toEqual([false, true]);
  });

  it('sold by one does not explain it on another', () => {
    const mark = search(a, capt, capt);
    const sold = core.sellItem(ctx(mark), capt, GOODS).state;
    const typed: WarbandState = {
      ...sold,
      models: sold.models.map((m) => (m.uid === champ ? { ...m, rare: { [CHARM]: { q: 1 } } } : m)),
    };
    expect(gained(mark, typed, champ).unexplained).toBe(true);
  });
});

describe('experience from more than one place', () => {
  it('names each: the battle and what a place gave', () => {
    const a = start('possessed', ['mag', 'mut']);
    const leader = a.models[0]!.uid;
    let b = core.awardBattleXp(ctx(a), 1);
    b = core.applyPendingXp(ctx(b));
    const answers: Record<string, Answer> = {};
    for (let i = 0; i < 10; i++) {
      const r = core.resolveLocation(ctx(b), '4 4', answers);
      if (r.done) break;
      answers[r.question!.id] = r.question!.options![0]!.id;
    }
    b = core.applyPendingXp(ctx(core.applyLocation(ctx(b), 1, { key: '4 4', answers })));
    const c = changes(a, b).find((x) => x.kind === 'experience' && x.uid === leader)!;
    expect(c).toMatchObject({ unexplained: false, payload: { before: a.models[0]!.exp, gained: 3 } });
    expect(String(c.payload.cause).split('\n')).toEqual([
      'Battle: +2 (survived the battle, led the winning warband)',
      expect.stringMatching(/^\+1 Straggler: /),
    ]);
  });
});
