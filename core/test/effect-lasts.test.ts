/* How long a lasting effect lasts and the traits it brings (Rob, 28.12.2026): one entered for the next battle, or for a number of them, goes by
   itself once that battle is counted; Frenzy, Stupidity, Fear and Hatred stand with the rules of the warrior. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState, d = data) => core.ctxOf(d, s);

/** A Captain (named Johann) and three Warriors in a campaign, before its first battle. */
function band() {
  let s = core.newWarband(data, 'merc');
  s = core.addUnit(ctx(s), 'capt');
  s = core.addUnit(ctx(s), 'warr');
  const [capt, warr] = s.models.map((m) => m.uid) as [number, number];
  s = core.setQty(ctx(s), warr, 3);
  s = core.setModelName(ctx(s), capt, 'Johann');
  return { s: core.setCampaignOn(ctx(s), true), capt, warr };
}
const model = (s: WarbandState, uid: number) => s.models.find((m) => m.uid === uid)!;
const T = (s: WarbandState, uid: number) => core.effProfile(ctx(s), model(s, uid))!.T as number;
const names = (s: WarbandState) => core.allEffects(s).map((x) => core.effectName(data, x.effect));

/** The battle of this round is recorded, as the aftermath does when it takes a battle over. */
function fight(s: WarbandState, round: number): WarbandState {
  while ((s.campaign!.round ?? 0) < round) s = core.advanceRound(ctx(s), '2026-12-28');
  return core.addBattle(ctx(s), { round, outcome: 'Defeat' });
}
/** The experience step: the battle is counted. */
const count = (s: WarbandState) => core.countBattle(ctx(s), (s.campaign!.battles as { id: number }[]).at(-1)!.id);
const drugged = (s: WarbandState, uid: number, lasts?: number) =>
  core.addEffect(
    ctx(s),
    { kind: 'model', uid },
    { key: 'custom', name: 'Drugged', text: 'Slow and dull.', mod: { T: -1 }, lasts },
  );
const left = (s: WarbandState) => core.effectBattlesLeft(ctx(s), core.allEffects(s)[0]!.effect);
const notes = (s: WarbandState, round: number) =>
  (core.postbattleState(ctx(s), round).finds ?? []).filter((f) => f.source.startsWith('effect-end:'));

describe('an effect for the next battle only', () => {
  it('counts in that battle and is gone once it is counted; the aftermath and the list of changes say so', () => {
    const { s: s0, capt } = band();
    const base = T(s0, capt);
    let s = drugged(count(fight(s0, 1)), capt, 1);
    expect(left(s)).toBe(1);
    // the battle he was drugged after does not take it away, however often it is counted
    s = count(s);
    expect([T(s, capt), names(s)]).toEqual([base - 1, ['Drugged']]);

    s = fight(s, 2);
    expect([T(s, capt), left(s)]).toEqual([base - 1, 0]);
    const before = s;
    s = count(s);
    expect([T(s, capt), model(s, capt).effects]).toEqual([base, undefined]);
    expect(notes(s, 2).map((f) => [f.kind, f.text])).toEqual([['note', 'Johann: Drugged is over.']]);
    expect(core.diffWarbands(data, before, s, 2).filter((c) => c.kind === 'effect')).toEqual([
      expect.objectContaining({
        uid: capt,
        payload: { effect: 'Drugged (T −1)', added: false, id: core.allEffects(before)[0]!.effect.id },
      }),
    ]);
    // the chronicle knows why it is gone; one the player takes off has no cause
    const why = (after: WarbandState) =>
      core
        .reconcile(core.diffWarbands(data, before, after, 2), { log: after.campaign!.log ?? [] })
        .filter((c) => c.kind === 'effect')
        .map((c) => [c.unexplained, after.campaign!.log!.find((e) => `evt:${e.id}` === c.eventRef)?.text]);
    expect(why(s)).toEqual([[false, 'Johann: Drugged is over.']]);
    expect(why(core.removeEffect(ctx(before), core.allEffects(before)[0]!.effect.id))).toEqual([[true, undefined]]);
    // asked again, it is not said twice
    expect(notes(count(s), 2)).toHaveLength(1);
  });

  it('entered before the first battle it ends with it', () => {
    const { s, capt } = band();
    expect(names(count(fight(drugged(s, capt, 1), 1)))).toEqual([]);
  });

  it('means the next battle of the warband, whatever round that is', () => {
    const { s, capt } = band();
    const later = fight(drugged(count(fight(s, 1)), capt, 1), 4);
    expect(names(later)).toEqual(['Drugged']);
    expect(names(count(later))).toEqual([]);
  });

  it('ends too when the experience of that battle was never granted', () => {
    const { s, capt } = band();
    const skipped = fight(drugged(count(fight(s, 1)), capt, 1), 2);
    expect(names(core.serveSitOuts(ctx(skipped), 2))).toEqual([]);
  });

  it('ends beside a warrior who sits the battle out', () => {
    const { s: s0, capt, warr } = band();
    let s = drugged(count(fight(s0, 1)), capt, 1);
    s = { ...s, models: s.models.map((m) => (m.uid === warr ? { ...m, miss: 1 } : m)) };
    s = count(fight(s, 2));
    expect([names(s), core.postbattleState(ctx(s), 2).satOut]).toEqual([[], [warr]]);
  });

  it('ends on one man of a group, a hired sword and the warband alike', () => {
    const { s: s0, warr } = band();
    let s: WarbandState = { ...s0, hired: [{ uid: 'h1', key: 'ogre', name: 'Grum' }] } as unknown as WarbandState;
    s = core.setMemberName(ctx(s), warr, 1, 'Bert');
    const own = { key: 'custom', name: 'Blessed', lasts: 1 };
    for (const t of [{ kind: 'model', uid: warr, man: 1 }, { kind: 'hire', uid: 'h1' }, { kind: 'warband' }] as const)
      s = core.addEffect(ctx(s), t, own);
    expect(names(s)).toHaveLength(3);
    const before = fight(s, 1);
    s = count(before);
    expect(names(s)).toEqual([]);
    const gone = core
      .reconcile(core.diffWarbands(data, before, s, 1), { log: s.campaign!.log ?? [] })
      .filter((c) => c.kind === 'effect');
    expect(gone.map((c) => [c.hireUid ?? c.uid, c.unexplained])).toEqual([
      [warr, false],
      ['h1', false],
      [null, false],
    ]);
    expect(notes(s, 1).map((f) => f.text)).toEqual([
      'Bert: Blessed is over.',
      'Grum: Blessed is over.',
      `${s.name}: Blessed is over.`,
    ]);
  });
});

describe('an effect for a number of battles', () => {
  it('counts them down and goes after the last', () => {
    const { s: s0, capt } = band();
    let s = drugged(count(fight(s0, 1)), capt, 3);
    const seen: (number | null)[] = [left(s)];
    for (const round of [2, 3]) {
      s = count(fight(s, round));
      seen.push(left(s));
    }
    expect(seen).toEqual([3, 2, 1]);
    expect(names(count(fight(s, 4)))).toEqual([]);
  });

  it('stays until it is removed without a number', () => {
    const { s, capt } = band();
    const for_good = count(fight(drugged(s, capt), 1));
    expect([names(for_good), left(for_good)]).toEqual([['Drugged'], null]);
    expect(core.effectLasts(data, core.allEffects(for_good)[0]!.effect)).toBeNull();
  });

  it('refuses a number that is none', () => {
    const { s, capt } = band();
    const why = (lasts: number) =>
      core.addEffectProblem(ctx(s), { kind: 'model', uid: capt }, { key: 'custom', name: 'X', lasts });
    for (const n of [0, -1, 1.5, core.EFFECT_LASTS_MAX + 1, NaN]) expect(why(n), String(n)).toMatch(/how many battles/);
    for (const n of [1, core.EFFECT_LASTS_MAX]) expect(why(n), String(n)).toBeNull();
  });
});

describe('from the catalogue', () => {
  const extra: core.LastingEffectDef = {
    key: 'brew',
    name: 'Brew',
    scope: 'warrior',
    text: 'A brew that lasts for a while.',
    source: 'test',
    mod: { T: -1 },
    lasts: 1,
    traits: ['Frenzy'],
    test: { when: 'before', kind: 'table', ends: [6] },
  };
  const d2: core.GameData = { ...data, LASTING_EFFECTS: [...data.LASTING_EFFECTS, extra] };

  it('the entry says how long it lasts and what it brings; taken twice, each goes in its own time', () => {
    const { s: s0, capt } = band();
    const me = { kind: 'model', uid: capt } as const;
    let s = core.addEffect(ctx(s0, d2), me, { key: 'brew' });
    s = core.countBattle(ctx(fight(s, 1), d2), null);
    expect(core.allEffects(s)).toEqual([]);
    s = core.addEffect(ctx(s0, d2), me, { key: 'brew' });
    s = fight(s, 1);
    s = core.addEffect(ctx(s, d2), me, { key: 'brew' });
    expect(model(s, capt).effects!.map((e) => core.effectBattlesLeft(ctx(s, d2), e))).toEqual([0, 1]);
    s = core.countBattle(ctx(s, d2), null);
    expect(model(s, capt).effects).toHaveLength(1);
    expect(core.effectTraits(d2, model(s, capt).effects![0]!)).toEqual(['Frenzy']);
  });

  it('a roll taken back does not bring an effect back that has ended since', () => {
    const { s: s0, capt } = band();
    let s = core.addEffect(ctx(s0, d2), { kind: 'model', uid: capt }, { key: 'brew' });
    s = fight(s, 1);
    const id = core.effectTestsDue(ctx(s, d2), 1)[0]!.id;
    const roll = (v: number) => core.resolveEffectRoll(ctx(s, d2), 1, id, { roll: { value: [v], by: 'entered' } });
    const undone = (x: WarbandState) => core.undoEffectRoll(ctx(x, d2), 1, id);
    expect(core.allEffects(undone(roll(6)))).toHaveLength(1);
    const over = undone(core.countBattle(ctx(roll(2), d2), null));
    expect([core.allEffects(over), core.effectRolls(ctx(over, d2), 1)]).toEqual([[], []]);
    // and its number is not given to another, which the note would speak of
    const next = core.addEffect(ctx(over, d2), { kind: 'model', uid: capt }, { key: 'brew' });
    expect(notes(next, 1).map((f) => f.source)).not.toContain(`effect-end:${core.allEffects(next)[0]!.effect.id}`);
  });
});

describe('the traits of an effect', () => {
  const stupid = (s: WarbandState, uid: number) =>
    core.addEffect(
      ctx(s),
      { kind: 'model', uid },
      { key: 'custom', name: 'Hit on the head', mod: { I: -1 }, traits: ['Stupidity', 'Fear'] },
    );

  it('stand with the change in the exports', () => {
    const { s, capt } = band();
    const hit = stupid(s, capt);
    expect(core.effectTraits(data, model(hit, capt).effects![0]!)).toEqual(['Stupidity', 'Fear']);
    const words = 'Hit on the head (I −1, Stupidity, Fear)';
    expect(core.effectRulesFor(ctx(hit), model(hit, capt), model(hit, capt))[0]![0]).toBe(words);
    expect(core.buildText(ctx(hit))).toContain(`Lasting effects: ${words}`);
  });

  it('are only those the rules know, each once', () => {
    const { s, capt } = band();
    const input = (traits: string[]) => ({ key: 'custom', name: 'X', traits: traits as core.EffectTrait[] });
    const me = { kind: 'model', uid: capt } as const;
    expect(core.addEffectProblem(ctx(s), me, input(['Terror']))).toBe('There is no such trait.');
    const got = core.addEffect(ctx(s), me, input(['Fear', 'Fear', 'Frenzy']));
    expect(model(got, capt).effects![0]!.traits).toEqual(['Frenzy', 'Fear']);
    expect(core.effectTraits(data, { id: 1, key: 'custom', traits: ['Terror' as core.EffectTrait, 'Fear'] })).toEqual([
      'Fear',
    ]);
  });
});

describe('in the save', () => {
  it('both keys survive saving and loading, without a note; an effect without them has neither', () => {
    const { s, capt } = band();
    let own = core.addEffect(
      ctx(s),
      { kind: 'model', uid: capt },
      { key: 'custom', name: 'Drugged', lasts: 2, traits: ['Hatred'] },
    );
    own = drugged(own, capt);
    const back = core.loadSave(data, JSON.parse(JSON.stringify(core.exportState(ctx(own)))));
    if (!back.ok) throw new Error('does not load');
    expect(back.notes).toEqual([]);
    const [timed, plain] = back.state.models[0]!.effects!;
    expect(timed).toMatchObject({ lasts: 2, traits: ['Hatred'] });
    expect(Object.keys(plain!)).not.toContain('lasts');
    expect(Object.keys(plain!)).not.toContain('traits');
  });

  it("the note of an ended effect gives none of the player's words away in a cleaned save", () => {
    const { s, capt } = band();
    const over = count(fight(drugged(s, capt, 1), 1));
    expect(JSON.stringify(over)).toContain('Drugged');
    expect(JSON.stringify(core.sanitizeSave(data, JSON.parse(JSON.stringify(over))))).not.toContain('Drugged');
  });
});
