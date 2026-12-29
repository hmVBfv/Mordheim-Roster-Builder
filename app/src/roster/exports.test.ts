/* Exports (phase 3e): the Tabletop Simulator cards, the readable text and
   the tool file, each worked out by core and each bringing the warband
   back where it should. */
import * as core from '@mordheim/core';
import { describe, expect, it } from 'vitest';
import { data, sampleSave } from '../test/data.ts';
import { exportCtx, readableText, today, toolFile, ttsCards } from './exports.ts';

const sample = () => exportCtx(data, sampleSave());

describe('Tabletop Simulator cards', () => {
  it('one for each Hero, one for each man of a group (none for the group itself), one for each hired', () => {
    let s = core.newWarband(data, 'merc');
    for (const id of ['capt', 'warr']) s = core.addUnit(core.ctxOf(data, s), id);
    s = core.setQty(core.ctxOf(data, s), s.models[1]!.uid, 2);
    s = core.setMemberName(core.ctxOf(data, s), s.models[1]!.uid, 0, 'Otto');
    s = core.hireHS(core.ctxOf(data, s), 'warlock');
    const ctx = exportCtx(data, s);
    const cards = ttsCards(ctx);
    expect(cards.map((c) => [c.label, c.group])).toEqual([
      ['Mercenary Captain', null],
      ['Otto', 'Warrior'],
      ['Warrior 2', 'Warrior'],
      ['Warlock', null],
    ]);
    // the Heroes' darker gold, the rank and file's lighter one
    expect(cards[0]!.name).toBe('[B8860B]Mercenary Captain[-]');
    expect(cards[1]!.name).toBe('[E8C26B]Otto[-]');
    expect(cards[3]!.name).toBe('[B8860B]Warlock[-]');
    // without effects of their own the men of a group share one description
    expect(cards[2]!.text).toBe(cards[1]!.text);
    expect(cards[0]!.text).toContain('Special Rules:');
    expect(cards[3]!.text).toContain('Hired Sword');
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
  });

  it('a man’s card carries his own lasting effects only, without his name, and his own profile', () => {
    let s = core.newWarband(data, 'merc');
    s = core.addUnit(core.ctxOf(data, s), 'warr');
    const uid = s.models[0]!.uid;
    s = core.setQty(core.ctxOf(data, s), uid, 3);
    s = core.addEffect(core.ctxOf(data, s), { kind: 'model', uid }, { key: 'custom', name: 'Old curse' }, 0);
    s = core.addEffect(core.ctxOf(data, s), { kind: 'model', uid, man: 1 }, { key: 'nurgles-rot' }, 0);
    s = core.addEffect(
      core.ctxOf(data, s),
      { kind: 'model', uid, man: 1 },
      { key: 'custom', name: 'Bad leg', mod: { T: -1 } },
      0,
    );
    const [one, two, three] = ttsCards(exportCtx(data, s));
    expect(two!.text).toContain('• Nurgle');
    expect(two!.text).not.toContain('Warrior 2:');
    for (const other of [one!, three!]) {
      expect(other.text).not.toContain('Nurgle');
      // what sits on the whole group is on every man
      expect(other.text).toContain('• Old curse');
    }
    const T = (text: string) => Number(/ T (\d+)/.exec(text)![1]);
    expect(T(two!.text)).toBe(T(one!.text) - 1);
  });

  it('match the Roster Builder’s texts (core ttsText)', () => {
    const ctx = sample();
    const m = ctx.s.models[0]!;
    expect(ttsCards(ctx).find((c) => c.id === `tts-${m.uid}`)!.text).toBe(core.ttsText(ctx, m));
  });
});

describe('the readable text and the tool file', () => {
  it('the text names the day and the stage, and imports back', () => {
    const ctx = sample();
    const r = readableText(ctx, new Date(2026, 9, 3, 12));
    expect(r.filename).toMatch(/_2026-10-03\.txt$/);
    expect(r.text).toContain('MORDHEIM-DATA:');
    const back = core.readSaveText(data, r.text);
    expect(back.ok && back.state.models.length).toBe(ctx.s.models.length);
  });

  it('the tool file carries the format and the gold in hand, and imports back', () => {
    const ctx = sample();
    const f = toolFile(ctx, 'test-version');
    expect(f.filename).toMatch(/\.json$/);
    const raw = JSON.parse(f.json) as Record<string, unknown>;
    expect(raw).toMatchObject({ format: core.FORMAT, appVersion: 'test-version', goldNow: core.goldCurrent(ctx) });
    const back = core.readSaveText(data, f.json);
    expect(back.ok && core.goldCurrent(core.ctxOf(data, back.state))).toBe(core.goldCurrent(ctx));
  });

  it('a day as file names write it', () => {
    expect(today(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});
