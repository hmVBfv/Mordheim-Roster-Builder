/* What the app booked itself has a cause in the change list, and nothing it did is missing from it. Each case is a warband at its mark, what
   the player then did, and the line the list must show. What was typed in by hand keeps its "no cause found". */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { Answer, HeroRoll, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);

/** A captain, a champion and three warriors in the aftermath of battle 1. */
function start(): WarbandState {
  let s: WarbandState = {
    ...core.newWarband(data, 'merc'),
    name: 'Silver Caravan',
    campaign: { on: true, round: 1, districts: {} },
  };
  for (const u of ['capt', 'champ', 'warr']) s = core.addUnit(ctx(s), u);
  return core.setQty(ctx(s), s.models[2]!.uid, 3);
}
const uids = (s: WarbandState) => s.models.map((m) => m.uid) as [number, number, number];
const changes = (before: WarbandState, after: WarbandState, fought?: WarbandState) =>
  core.changesSinceMark(data, { before, fought, after }, 1);
const of = (cs: core.ReconciledChange[], kind: string, uid?: number) =>
  cs.filter((c) => c.kind === kind && (uid === undefined || c.uid === uid));
const one = (cs: core.ReconciledChange[], kind: string, uid?: number) => {
  const c = of(cs, kind, uid);
  expect(c, kind).toHaveLength(1);
  return c[0]!;
};
/** The words of the cause, as the app reads them from the save. */
const why = (s: WarbandState, c: core.ReconciledChange): string | undefined => {
  if (c.payload.cause) return String(c.payload.cause);
  const [type, id] = (c.eventRef ?? '').split(':');
  if (type === 'evt') return s.campaign!.log!.find((e) => String(e.id) === id)?.text;
  const cas = type === 'cas' ? s.campaign!.casualties!.find((x) => String(x.id) === id) : undefined;
  return cas && core.casualtyText(ctx(s), cas);
};
const injure = (s: WarbandState, uid: number, hero: HeroRoll) => core.injure(ctx(s), uid, { hero });

/** Takes a place: the lowest of each roll, the first option of each choice. */
function takePlace(s: WarbandState, key: string): WarbandState {
  const answers: Record<string, Answer> = {};
  for (let i = 0; i < 40; i++) {
    const r = core.resolveLocation(ctx(s), key, answers);
    if (r.done) return core.applyLocation(ctx(s), 1, { key, answers });
    const q = r.question!;
    answers[q.id] =
      q.kind === 'pass'
        ? true
        : q.kind !== 'roll'
          ? (q.options?.[0]?.id ?? 0)
          : q.dice
            ? Array.from({ length: q.min! }, () => 1)
            : q.min!;
  }
  throw new Error(`no end: ${key}`);
}

describe('what was missing from the list', () => {
  it.each<[string, HeroRoll, number]>([
    ['Deep Wound', { code: '35', games: 2 }, 2],
    ['Smashed Leg', { code: '25', d6: 4 }, 1],
    ['Arm Wound', { code: '23', d6: 4 }, 1],
  ])('a game to miss after a %s', (name, roll, games) => {
    const a = start(),
      [, champ] = uids(a);
    const b = injure(a, champ, roll);
    const c = one(changes(a, b), 'misses', champ);
    expect(c).toMatchObject({ payload: { before: 0, after: games }, unexplained: false });
    expect(why(b, c)).toContain(name);
  });

  it('a game to miss from the Well, and one served', () => {
    const a = start(),
      [, champ] = uids(a);
    // the Well: a Toughness test, and who fails it misses the next game
    const answers: Record<string, Answer> = {};
    for (
      let r = core.resolveLocation(ctx(a), '1 1', answers);
      !r.done;
      r = core.resolveLocation(ctx(a), '1 1', answers)
    ) {
      const q = r.question!;
      answers[q.id] = q.kind === 'pass' ? false : q.kind === 'roll' ? 6 : champ;
    }
    const b = core.applyLocation(ctx(a), 1, { key: '1 1', answers });
    const c = one(changes(a, b), 'misses', champ);
    expect(c).toMatchObject({ payload: { before: 0, after: 1 }, unexplained: false });
    expect(why(b, c)).toBe('Found a place: Well.');

    const next = core.advanceRound(ctx(b), '2026-12-28');
    const served = core.serveSitOuts(ctx(next), 2);
    const s = one(changes(b, served), 'misses', champ);
    expect(s).toMatchObject({ payload: { before: 1, after: 0 }, unexplained: false });
    expect(why(served, s)).toMatch(/sat out the battle/);
    // set by hand, nothing explains it
    expect(one(changes(a, core.adjustMiss(ctx(a), champ, 1)), 'misses', champ).unexplained).toBe(true);
  });

  it('a capture: still held, settled at once, and the ransom paid later', () => {
    const a = start(),
      [, champ] = uids(a);
    const held = injure(a, champ, { code: '61', captured: { fate: 'held', by: 'Clan Skrittle' } });
    expect(one(changes(a, held), 'captive', champ)).toMatchObject({
      payload: { fate: 'held', by: 'Clan Skrittle' },
      eventRef: expect.stringMatching(/^cas:/),
      unexplained: false,
    });
    const back = core.releaseCaptive(ctx(held), champ, { fate: 'ransomed', gold: 30 });
    const paid = one(changes(held, back), 'captive', champ);
    expect(paid).toMatchObject({
      payload: { fate: 'ransomed', gold: 30, heldBy: 'Clan Skrittle' },
      unexplained: false,
    });
    expect(why(back, paid)).toMatch(/was ransomed for 30 gc and returns with all his equipment/);
    // captured and home again between two marks
    for (const b of [back, injure(a, champ, { code: '61', captured: { fate: 'ransomed', gold: 30 } })])
      expect(one(changes(a, b), 'captive', champ)).toMatchObject({
        payload: { fate: 'ransomed', gold: 30 },
        unexplained: false,
      });
  });

  it('what a place put into the stash, and the advantage it gave', () => {
    const a = start();
    const b = takePlace(a, '4 4 4 4');
    const found = of(changes(a, b), 'stash_added')[0]!;
    expect(found).toMatchObject({ payload: { before: 0 }, unexplained: false });
    expect(why(b, found)).toMatch(/^Found a place: /);

    const f = takePlace(a, '6 6 6');
    const perk = one(changes(a, f), 'perk');
    expect(perk.payload).toMatchObject({ perk: 'Returning a favour', state: 'won' });
    expect(why(f, perk)).toBe('Found a place: Returning a favour.');
  });

  it('the experience and the skill of a man made a Hero, counted from the group he came from', () => {
    const a = start(),
      warr = uids(a)[2];
    let b = core.applyPendingXp(ctx(core.grantXp(ctx(a), warr, 2, 'survived')));
    b = core.promoteHench(ctx(b), warr, 0);
    const hero = b.models.at(-1)!.uid;
    b = core.addSkillFromList(ctx(b), hero, 'Strike to Injure');
    b = core.addAdvance(ctx(b), hero, 'WS');
    const cs = changes(a, b);
    expect(one(cs, 'promoted', hero).unexplained).toBe(false);
    expect(one(cs, 'experience', hero)).toMatchObject({ payload: { before: 0, after: 2 }, unexplained: false });
    expect(one(cs, 'experience', warr)).toMatchObject({ payload: { gained: 2 }, unexplained: false });
    expect(one(cs, 'skill', hero)).toMatchObject({ payload: { skill: 'Strike to Injure' }, unexplained: false });
    expect(one(cs, 'stat', hero).unexplained).toBe(false);
    expect(of(cs, 'gear_added')).toEqual([]);
    // experience typed in for him afterwards is still a question
    expect(one(changes(a, core.setModelExp(ctx(b), hero, 9)), 'experience', hero).unexplained).toBe(true);
  });

  it('the leader changes with the death of the old one, or by choice', () => {
    const a = start(),
      [capt, champ] = uids(a);
    const b = injure(a, capt, { code: '11-15' });
    const c = one(changes(a, b), 'leader');
    expect(c).toMatchObject({
      payload: { before: 'Mercenary Captain', after: 'Champion', beforeUid: capt, afterUid: champ },
      eventRef: expect.stringMatching(/^cas:/),
      unexplained: false,
    });
    expect(of(changes(a, core.addUnit(ctx(a), 'champ')), 'leader')).toEqual([]);
  });

  it('gear lost to robbers names them; what he sold himself does not', () => {
    const armed = core.toggleEq(ctx(start()), uids(start())[1], 'Schwert', true),
      champ = uids(armed)[1];
    const robbed = injure(armed, champ, { code: '36' });
    const c = of(changes(armed, robbed), 'gear_removed', champ).find((x) => x.payload.item === 'Schwert')!;
    expect(why(robbed, c)).toMatch(/was Robbed/);
    const pit = injure(armed, champ, { code: '65', pit: { won: false, then: { code: '26' } } });
    const p = of(changes(armed, pit), 'gear_removed', champ).find((x) => x.payload.item === 'Schwert')!;
    expect(why(pit, p)).toMatch(/lost his pit fight/);
    const sold = one(changes(armed, core.toggleEq(ctx(armed), champ, 'Schwert', false)), 'gear_removed', champ);
    expect(sold).toMatchObject({ eventRef: null, unexplained: false });
  });
});

describe('what was called "no cause found" although the app booked it', () => {
  it('a rare item from a place that a warrior takes', () => {
    let a = core.openLedger(ctx(start()));
    a = { ...a, campaign: { ...a.campaign!, battles: [{ id: 900, round: 1 }] } };
    const t = takePlace(a, '5 5');
    const it = t.stash!.items!.find((x) => x.rare && x.key)!;
    const given = core.giveItem(ctx(t), 'stash', uids(a)[1], { key: it.key!, rare: true });
    expect(given).toMatchObject({ ok: true });
    const b = given.state;
    const c = one(changes(a, b), 'rare_added');
    expect(c.unexplained).toBe(false);
    expect(why(b, c)).toMatch(/^Found a place: /);
    // the same item put on him by hand, with no place behind it, stays a question
    const typed = { ...b, campaign: a.campaign };
    expect(one(changes(a, typed), 'rare_added').unexplained).toBe(true);
  });

  it('every result of Multiple Injuries, but not an injury it did not give', () => {
    const a = start(),
      [, champ] = uids(a);
    const b = injure(a, champ, {
      code: '16-21',
      more: [{ code: '26' }, { code: '22' }, { code: '24', d6: 5 }, { code: '35', games: 1 }],
    });
    const cs = changes(a, b);
    expect(of(cs, 'injury', champ).map((c) => [c.payload.code, c.unexplained])).toEqual([
      ['26', false],
      ['22', false],
      ['24b', false],
    ]);
    expect(one(cs, 'misses', champ).unexplained).toBe(false);
    const more = {
      ...b,
      models: b.models.map((m) => (m.uid === champ ? { ...m, inj: [...m.inj!, { code: '33', name: 'Nervous' }] } : m)),
    } as WarbandState;
    expect(of(changes(a, more), 'injury', champ).map((c) => c.unexplained)).toEqual([false, false, false, true]);
  });

  it('experience an injury brought: Survives Against the Odds, a pit fight won', () => {
    const a = start(),
      [, champ] = uids(a);
    for (const [roll, gained] of [
      [{ code: '66' }, 1],
      [{ code: '65', pit: { won: true } }, 2],
    ] as [HeroRoll, number][])
      expect(one(changes(a, injure(a, champ, roll)), 'experience', champ)).toMatchObject({
        payload: { gained },
        unexplained: false,
      });
  });

  it("Nurgle's Rot that grew is one line with its roll; whoever caught it names the one he has it from", () => {
    let a = start();
    const [capt, champ] = uids(a);
    a = core.addEffect(ctx(a), { kind: 'model', uid: champ }, { key: 'nurgles-rot' }, 0);
    const id = a.models[1]!.effects![0]!.id;
    const b = core.resolveEffectRoll(ctx(a), 1, `effect:${id}`, {
      roll: { value: [6], by: 'entered' },
      passTo: `m:${capt}`,
    });
    const cs = changes(a, b);
    const grown = one(cs, 'effect', champ);
    expect(grown).toMatchObject({
      payload: {
        effect: "Nurgle's Rot",
        before: core.modText(a.models[1]!.effects![0]!.mod) || '—',
        after: core.modText(b.models[1]!.effects![0]!.mod),
        cause: 'Toughness test failed (rolled 6)',
      },
      unexplained: false,
    });
    expect(one(cs, 'effect', capt)).toMatchObject({
      payload: { added: true, cause: 'Caught from Champion' },
      unexplained: false,
    });
    // a passed test changes nothing; taken off by hand, nothing says why
    const passed = core.resolveEffectRoll(ctx(a), 1, `effect:${id}`, { roll: { value: [1], by: 'entered' } });
    expect(of(changes(a, passed), 'effect')).toEqual([]);
    expect(one(changes(a, core.removeEffect(ctx(a), id)), 'effect', champ)).toMatchObject({
      payload: { added: false },
      unexplained: true,
    });
  });

  it('two effects of one warrior that end with the battle each name their own end', () => {
    let a = core.setCampaignOn(ctx({ ...start(), campaign: undefined }), true);
    const [capt] = uids(a);
    const on = { kind: 'model', uid: capt } as const;
    a = core.addEffect(ctx(a), on, { key: 'custom', name: 'Drugged', mod: { T: -1 }, traits: ['Stupidity'], lasts: 1 });
    a = core.addEffect(ctx(a), on, { key: 'custom', name: 'Blessed', mod: { I: 1 }, lasts: 1 });
    a = core.advanceRound(ctx(a), '2026-12-28');
    a = core.addBattle(ctx(a), { round: 1, outcome: 'Defeat' });
    const b = core.countBattle(ctx(a), (a.campaign!.battles as { id: number }[]).at(-1)!.id);
    const gone = of(changes(a, b), 'effect', capt);
    expect(gone.map((c) => [c.payload.effect, why(b, c), c.unexplained]).sort()).toEqual([
      ['Blessed (I +1)', 'Mercenary Captain: Blessed is over.', false],
      ['Drugged (T −1, Stupidity)', 'Mercenary Captain: Drugged is over.', false],
    ]);
  });

  it('an effect goes along with a man promoted out of his group, and away with one who dies', () => {
    let a = start();
    const warr = uids(a)[2];
    a = core.addEffect(ctx(a), { kind: 'model', uid: warr, man: 1 }, { key: 'nurgles-rot' }, 0);
    expect(of(changes(a, core.promoteHench(ctx(a), warr, 1)), 'effect')).toEqual([]);
    expect(of(changes(a, core.killHenchMember(ctx(a), warr, 1)), 'effect')).toEqual([]);
  });

  it('an advance taken after the mark, still in the round of the battle before', () => {
    const a = start(),
      [, champ] = uids(a);
    let b = core.addAdvance(ctx(a), champ, 'WS');
    expect(b.campaign!.log!.at(-1)!.round).toBe(1);
    b = core.advanceRound(ctx(b), '2026-12-28');
    expect(one(core.changesSinceMark(data, { before: a, after: b }, 2), 'stat', champ).unexplained).toBe(false);
    // an advance from before the mark explains nothing that came after it
    const typed = {
      ...b,
      models: b.models.map((m) => (m.uid === champ ? { ...m, adv: { WS: 2 } } : m)),
    } as WarbandState;
    expect(one(changes(b, typed), 'stat', champ).unexplained).toBe(true);
  });
});

describe('between the battles', () => {
  it('what changed up to the version of the battle stands apart, under keys of its own', () => {
    const mark = start(),
      [, champ] = uids(mark);
    const fought = core.addAdvance(ctx(mark), champ, 'WS');
    const after = core.addAdvance(ctx(fought), champ, 'WS');
    const cs = changes(mark, after, fought);
    expect(
      of(cs, 'stat').map((c) => [c.payload.between ?? false, c.payload.before, c.payload.after, c.unexplained]),
    ).toEqual([
      [true, 0, 1, false],
      [false, 1, 2, false],
    ]);
    expect(new Set(cs.map((c) => c.changeKey)).size).toBe(cs.length);
    // without a version of its own the list is the plain comparison
    expect(changes(mark, after, undefined).some((c) => c.payload.between)).toBe(false);
  });

  it('a save with broken records neither throws nor explains anything', () => {
    const a = start(),
      [, champ] = uids(a);
    const deep: Record<string, unknown> = { code: '16-21' };
    deep.more = [deep];
    const b = {
      ...core.adjustMiss(ctx(a), champ, 1),
      campaign: {
        ...a.campaign!,
        casualties: [
          { id: 1, round: 1, victim: {}, attacker: {}, result: 'injured', injury: { hero: deep } },
          {
            id: 2,
            round: 1,
            victim: { uid: champ },
            attacker: {},
            result: 'injured',
            injury: { hero: { code: '16-21', more: 7 } },
          },
        ],
        postbattle: { 1: { effects: 'x', finds: null, duties: 3 }, 2: { effects: [null, 4, { effectId: 1 }] }, x: {} },
      },
    } as unknown as WarbandState;
    expect(() => changes(a, b)).not.toThrow();
  });
});
