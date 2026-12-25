/* A save that holds only under a condition – mounted, in close combat, against shooting or magic – is not the warrior's save
   (Rob, 25.12.2026): the card, the PDF and the TTS text give what holds always and mark it with an asterisk. The data says so
   (`svAlways`); a save that only an attacker's blessed or magic weapon gets past is the warrior's normal save and stays. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { HireRecord, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);

type Kind = 'HIREDSWORDS' | 'DRAMATIS';
function hired(kind: Kind, key: string) {
  const c = ctx(core.newWarband(data, 'merc'));
  const rec = { key, uid: 'h1' } as HireRecord;
  const e = data[kind][key]!;
  return { c, e, rec, label: core.svLabel(core.svOfEntry(c, e, rec)) + core.svMark(e) };
}
function unit(wb: string, id: string, armour?: string) {
  let s = core.addUnit(ctx(core.newWarband(data, wb)), id);
  if (armour) s = core.setEqQty(ctx(s), s.models[0]!.uid, armour, 1);
  return { c: ctx(s), m: s.models[0]! };
}

const HIRED: [Kind, string, string][] = [
  ['HIREDSWORDS', 'freelancer', '4+*'], // 3+ only mounted
  ['HIREDSWORDS', 'roadwarden', '5+*'], // 4+ only mounted
  ['HIREDSWORDS', 'highwayman', '—*'], // 6+ only mounted
  ['HIREDSWORDS', 'cursedhillman', '6+*'], // 5+ only against shooting
  ['DRAMATIS', 'drenok', '6+*'], // 5+ only against missiles
  ['DRAMATIS', 'darkjester', '—*'], // 4+ only in close combat
];

describe('a save that holds only under a condition', () => {
  it.each(HIRED)('%s %s shows %s', (kind, key, label) => {
    expect(hired(kind, key).label).toBe(label);
  });

  it.each(HIRED)('is in the TTS text: %s %s', (kind, key, label) => {
    const { c, e, rec } = hired(kind, key);
    expect(core.ttsTextHS(c, e, null, rec)).toContain(`Sv ${label.replace('—', '-')}`);
  });

  it.each([
    ['strigos', 'domnu'],
    ['nightgoblins', 'snotmob'],
  ])('is no save of its own: %s %s', (wb, id) => {
    const { c, m } = unit(wb, id);
    expect(core.svShownLabel(c, m)).toBe('—*');
    expect(core.ttsText(c, m)).toContain('Sv -*');
  });

  it('leaves armour that counts always, still marked', () => {
    const { c, m } = unit('strigos', 'domnu', 'Leichte Rüstung');
    expect(core.svShownLabel(c, m)).toBe('6+*');
  });

  it('does not mark a save that always holds: the Tomb Robber’s, the Chaos Fury’s', () => {
    expect(hired('HIREDSWORDS', 'tombrobber').label).toBe('5+');
    expect(hired('HIREDSWORDS', 'chaosfury').label).toBe('5+');
  });

  it('is the same in the templates for opponents', () => {
    const t = (key: string) => core.opponentTemplates(data).find((x) => x.key === key)!.sv;
    expect(t('hired/freelancer')).toBe('4+*');
    expect(t('hired/highwayman')).toBe('-*');
    expect(t('dramatis/drenok')).toBe('6+*');
  });
});
