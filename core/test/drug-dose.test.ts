/* The roll after a drug uses up the dose taken for the battle (poisons and drugs can be used once, FAQ "Single use items"); taking the roll
   back gives it back. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
const d6 = (...value: number[]): core.Rolled => ({ value, by: 'entered' });
const ROOT = 'Alraunenwurzel';
const SHADE = 'Purpurschatten';

/** A captain (uid 1) and three warriors in one group (uid 2). */
function warband(): core.WarbandState {
  let s = core.newWarband(data, 'merc');
  s = core.addUnit(ctx(s), 'capt');
  s = core.addUnit(ctx(s), 'warr');
  return core.setQty(ctx(s), s.models[1]!.uid, 3);
}
const ME = warband().models[0]!.uid;
const GROUP = warband().models[1]!.uid;

const give = (s: core.WarbandState, uid: number, gear: Partial<core.Model>): core.WarbandState => ({
  ...s,
  models: s.models.map((m) => (m.uid === uid ? { ...m, ...gear } : m)),
});
const model = (s: core.WarbandState, uid: number) => s.models.find((m) => m.uid === uid)!;
const lines = (s: core.WarbandState) => core.effectTestsDue(ctx(s), 1).filter((l) => l.id.startsWith('drug:'));
const roll = (s: core.WarbandState, id: string, input: core.EffectRollInput = { roll: d6(3, 4) }) =>
  core.resolveEffectRoll(ctx(s), 1, id, input);
const undo = (s: core.WarbandState, id: string) => core.undoEffectRoll(ctx(s), 1, id);

describe('the dose of a drug', () => {
  const hero = () => give(warband(), ME, { rare: { [ROOT]: { q: 1, paid: 28 } } });

  it('is used up with the roll and comes back when the roll is taken back', () => {
    const s = hero();
    const [line] = lines(s);
    expect(line!.dose).toBe(true);
    const after = roll(s, line!.id);
    expect(model(after, ME).rare).toEqual({});
    expect(model(undo(after, line!.id), ME).rare).toEqual({ [ROOT]: { q: 1, paid: 28 } });
  });

  it('is used up whether the drug leaves a side effect or not', () => {
    const s = hero();
    const id = lines(s)[0]!.id;
    const hit = roll(s, id, { roll: d6(1, 2) });
    expect(model(hit, ME).effects).toHaveLength(1);
    expect(model(hit, ME).rare).toEqual({});
    const back = undo(hit, id);
    expect(model(back, ME).effects).toBeUndefined();
    expect(model(back, ME).rare).toEqual(hero().models[0]!.rare);
  });

  it('stays when he did not take it, or the player keeps it', () => {
    const s = hero();
    const id = lines(s)[0]!.id;
    for (const input of [{ no: true }, { roll: d6(3, 4), keepDose: true }]) {
      const after = roll(s, id, input);
      expect(model(after, ME).rare).toEqual(model(s, ME).rare);
      expect(model(undo(after, id), ME).rare).toEqual(model(s, ME).rare);
    }
  });

  it('is one of several, from the equipment list as much as from the price chart', () => {
    for (const [gear, left] of [
      [{ eq: { Dolch: 1, [SHADE]: 2 } }, { eq: { Dolch: 1, [SHADE]: 1 } }],
      [{ eq: { Dolch: 1, [SHADE]: 1 } }, { eq: { Dolch: 1 } }],
      [{ rare: { [SHADE]: { q: 2, paid: 40 } } }, { rare: { [SHADE]: { q: 1, paid: 40 } } }],
    ]) {
      const s = give(warband(), ME, gear!);
      const id = lines(s)[0]!.id;
      const after = roll(s, id);
      expect(model(after, ME)).toMatchObject(left!);
      expect(model(after, ME).eq?.[SHADE]).toBe(left!.eq?.[SHADE]);
      expect(model(undo(after, id), ME)).toEqual(model(s, ME));
    }
  });

  it('is not there to use up once it has left his gear, or for a Fanatic who carries none', () => {
    let gone = hero();
    // the roster closed before the battle still has it, so the roll is asked for
    gone = { ...gone, campaign: { ...gone.campaign, round: 1, snapshots: { '0': { state: hero() } } } };
    gone = give(gone, ME, { rare: {} });
    expect(lines(gone)[0]!.dose).toBeUndefined();
    let s = core.newWarband(data, 'nightgoblins');
    s = core.addUnit(ctx(s), 'fanatic');
    expect(lines(s)[0]!.dose).toBeUndefined();
    const after = roll(s, lines(s)[0]!.id, { roll: d6(3) });
    expect(after.models).toEqual(s.models);
  });

  it('of a group, one for each man, goes when the last man has had his roll', () => {
    const s = give(warband(), GROUP, { eq: { Dolch: 1, [ROOT]: 1 } });
    const ids = lines(s).map((l) => l.id);
    expect(ids).toHaveLength(3);
    let after = roll(s, ids[0]!);
    after = roll(after, ids[1]!);
    expect(model(after, GROUP).eq![ROOT]).toBe(1);
    expect(lines(after)).toHaveLength(1);
    after = roll(after, ids[2]!, { no: true });
    expect(model(after, GROUP).eq![ROOT]).toBeUndefined();
    // whichever roll is taken back, he has not had his: the group holds its doses again
    for (const id of ids) {
      const back = undo(after, id);
      expect(model(back, GROUP).eq![ROOT], id).toBe(1);
      expect(lines(back).map((l) => l.id)).toEqual([id]);
      expect(model(roll(back, id), GROUP).eq![ROOT], id).toBeUndefined();
    }
  });

  it('of a group stays when no man used his up', () => {
    let s = give(warband(), GROUP, { eq: { [ROOT]: 1 } });
    for (const l of lines(s)) s = roll(s, l.id, { no: true });
    expect(model(s, GROUP).eq![ROOT]).toBe(1);
  });

  it('of a Hired Sword goes from his gear', () => {
    let s = warband();
    s = core.hireHS(ctx(s), Object.keys(data.HIREDSWORDS)[0]!, 'h1');
    s = { ...s, hired: s.hired!.map((h) => ({ ...h, eq: { [ROOT]: 1 } })) };
    const id = lines(s)[0]!.id;
    const after = roll(s, id);
    expect(after.hired![0]!.eq).toEqual({});
    expect(undo(after, id).hired![0]!.eq).toEqual({ [ROOT]: 1 });
  });

  it('can still be given back after the save was written and read', () => {
    const s = hero();
    const id = lines(s)[0]!.id;
    const read = core.readSaveText(data, core.buildText(ctx(roll(s, id))));
    expect(read.ok).toBe(true);
    if (read.ok) expect(model(undo(read.state, id), ME).rare).toEqual(model(s, ME).rare);
  });
});
