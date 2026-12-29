/* What a player wrote about a capture stays with it, however the captivity ends, and a warrior's life tells both: taken, and how it went. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { CaptiveFate, LifeChange, ReconciledChange, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);
const SAID = 'The guard of the other camp knocked him down.';

/** A captain and a champion in the aftermath of battle 1; the champion is held captive and his player has said how. */
function taken() {
  let a: WarbandState = {
    ...core.newWarband(data, 'merc'),
    name: 'Silver Caravan',
    campaign: { on: true, round: 1, districts: {} },
  };
  for (const u of ['capt', 'champ']) a = core.addUnit(ctx(a), u);
  const champ = a.models[1]!.uid;
  const held = core.injure(ctx(a), champ, { hero: { code: '61', captured: { fate: 'held', by: 'Clan Skrittle' } } });
  const capture = changes(a, held).find((c) => c.kind === 'captive')!;
  const said = core.setExplanation(ctx(held), capture.changeKey, SAID);
  return { a, champ, capture, held: said };
}
const changes = (before: WarbandState, after: WarbandState) => core.changesSinceMark(data, { before, after }, 1);
const explain = (s: WarbandState) => core.storyOf(s).explain;
const life = (s: WarbandState, uid: number, marked: ReconciledChange[]) =>
  core.lifeOf(data, s, { uid, marks: [{ round: 1, changes: marked as unknown as LifeChange[] }] });

const FATES: [CaptiveFate, string][] = [
  [{ fate: 'ransomed', gold: 40 }, 'ransomed for 40 gc'],
  [{ fate: 'exchanged' }, 'exchanged'],
  [{ fate: 'lost' }, 'never returned'],
];

describe.each(FATES)('a captivity that ends %o', (fate, words) => {
  it('keeps the change its key, and so the explanation', () => {
    const t = taken();
    const over = core.releaseCaptive(ctx(t.held), t.champ, fate);
    const now = changes(t.a, over);
    const end = now.filter((c) => c.kind === 'captive');
    expect(end).toHaveLength(1);
    expect(end[0]!.changeKey).toBe(t.capture.changeKey);
    expect(core.explanationOf(explain(over), end[0]!).text).toBe(SAID);
    expect(core.describeChange(data, end[0]!)).toContain(words);
    expect(core.missingExplanations(now, explain(over)).filter((c) => c.kind === 'captive')).toEqual([]);
  });

  it('is told in his life after the capture', () => {
    const t = taken();
    const over = core.releaseCaptive(ctx(t.held), t.champ, fate);
    // marked while he was still held
    const lines = life(over, t.champ, changes(t.a, t.held));
    const at = lines.findIndex((l) => l.why === SAID);
    expect(at).toBeGreaterThanOrEqual(0);
    const later = lines.slice(at + 1).map((l) => l.text);
    expect(later.join(' ')).toMatch(fate.fate === 'lost' ? /never returned/i : new RegExp(words));
  });
});

describe('explanations written before the capture and its end shared a key', () => {
  it('are still read, from either key', () => {
    const t = taken();
    const over = core.releaseCaptive(ctx(t.held), t.champ, { fate: 'ransomed', gold: 40 });
    const end = changes(t.a, over).find((c) => c.kind === 'captive')!;
    const oldKey = end.changeKey.replace(':captive:held', ':captive:settled');
    expect(oldKey).not.toBe(end.changeKey);
    // written on the line of the ransom, as it was keyed then
    const old = { [oldKey]: 'Paid at the gate.' };
    expect(core.explanationOf(old, end)).toEqual({ key: oldKey, text: 'Paid at the gate.' });
    // a mark frozen back then has the old key, the words were written while he was held
    expect(core.explanationOf({ [end.changeKey]: SAID }, { ...end, changeKey: oldKey })).toEqual({
      key: end.changeKey,
      text: SAID,
    });
    // nothing written: the change's own key is where to write
    expect(core.explanationOf({}, end)).toEqual({ key: end.changeKey, text: '' });
  });

  it('a capture and a homecoming in two marks stay two lines', () => {
    const t = taken();
    const back = core.releaseCaptive(ctx(t.held), t.champ, { fate: 'exchanged' });
    const home = changes(t.held, back).find((c) => c.kind === 'captive')!;
    expect(home.changeKey).not.toBe(t.capture.changeKey);
    expect(core.explanationOf(explain(back), home).text).toBe('');
  });
});
