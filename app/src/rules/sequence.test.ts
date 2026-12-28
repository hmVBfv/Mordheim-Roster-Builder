// @vitest-environment node
/* The text of the sequence of play: its numbers hold together, its links lead somewhere and its names are those of the rules data. */
import * as core from '@mordheim/core';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../../../data/rulesref.json';
import { SEQUENCE, SEQUENCE_WHO, SEQUENCE_WHO_INTRO, type SeqStep } from './sequence.ts';

const steps: SeqStep[] = SEQUENCE.flatMap((p) => p.steps);
const numbers = [...steps.map((s) => s.id), ...SEQUENCE_WHO.map((c) => c.id)];
const texts = [
  SEQUENCE_WHO_INTRO,
  ...SEQUENCE.flatMap((p) => [
    p.intro,
    ...p.steps.flatMap((s) => [s.title, s.who, s.text, s.app ?? '', ...s.subs.flatMap((x) => [x.name, x.text])]),
  ]),
  ...SEQUENCE_WHO.flatMap((c) => [c.title, c.when, ...c.means]),
];

const read = (dir: string): string =>
  readdirSync(dir, { withFileTypes: true })
    .map((e) => (e.isDirectory() ? read(join(dir, e.name)) : readFileSync(join(dir, e.name), 'utf8')))
    .join('\n');
/* the data writes apostrophes both ways and names in any case */
const plain = (s: string) => s.replaceAll('’', "'").toLowerCase();

const NAMES = [
  'Mandrake Root',
  'Black Lotus',
  'Dark Venom',
  'Hard Tack',
  'Tarot Cards',
  'Elf Wine',
  'Bugman’s Ale',
  'Mad Cap Mushrooms',
  'Crimson Shade',
  'Vodka',
  'Tears of Shallaya',
  'Evil Jester Mask',
  'Conch Shell Horn',
  'Weaponsmith',
  'Witch',
  'Bounty Hunter',
  'Wood Elf Hunter',
  'Imperial Assassin',
  'Spy',
  'Big Game Hunter',
  'Wyrdstone Hunter',
  'Chaos Icon',
  'Nurgle’s Rot',
  'Always Hungry',
  'Tchar’s Blessing',
  'Foresight',
  'Children of the Horned Rat',
  'Servants Eternal',
  'Dwarf Minor Runes',
  'Rune Use',
  'Fluctuating Form',
  'Send False Signals',
  'Expert Tactician',
  'Clan Skryre Rat Ogre',
  'Addict',
  'Old Battle Wound',
  'Deep Wound',
  'Temple of Skulls',
  'Addicted to Crimson Shade',
  'Beasthound',
  'Beastmaster',
];

describe('the sequence of play', () => {
  it('has its 27 steps and six cases in order', () => {
    expect(steps.map((s) => s.id)).toEqual([
      ...['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9'],
      ...['B0', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6'],
      ...['C1', 'C2', 'C3', 'C4', 'C4+', 'C5', 'C6', 'C7', 'C8', 'C9', 'C10'],
    ]);
    expect(SEQUENCE_WHO.map((c) => c.id)).toEqual(['W1', 'W2', 'W3', 'W4', 'W5', 'W6']);
  });

  it('says of every step whom it applies to, what happens and where to read it', () => {
    for (const s of steps) {
      expect([s.group, s.who, s.text].every(Boolean), s.id).toBe(true);
      expect(s.subs.length, s.id).toBeGreaterThan(0);
      expect(s.rules.length, s.id).toBeGreaterThan(0);
      for (const x of s.subs) expect(Boolean(x.name && x.text), `${s.id} ${x.name}`).toBe(true);
    }
    for (const c of SEQUENCE_WHO) {
      expect(c.when, c.id).toBeTruthy();
      expect(c.means.length, c.id).toBeGreaterThan(0);
    }
  });

  it('keeps the steps of a group together', () => {
    const groups = SEQUENCE.flatMap((p) => p.steps.map((s) => `${p.id} ${s.group}`));
    const runs = groups.filter((g, i) => g !== groups[i - 1]);
    expect(runs).toEqual([
      'A Scenario',
      'A Warband',
      'A Table',
      'B Start of the turn',
      'B The four phases',
      'B End',
      'C The warriors',
      'C Income',
      'C Trading',
      'C Close',
    ]);
  });

  it('links only to chapters that exist', () => {
    const chapters = CHAPTERS.map((c) => c.id);
    for (const s of steps)
      for (const l of s.rules)
        if (l.to.startsWith('/rules?c=')) expect(chapters, `${s.id} ${l.label}`).toContain(l.to.split('=')[1]);
        else expect(l.to === '' || l.to === '/rules/post-battle' || l.to.startsWith('https://'), l.to).toBe(true);
  });

  it('calls the steps after a battle as the post-battle sequence does', () => {
    const after = SEQUENCE[2]!.steps.filter((s) => s.id !== 'C4+');
    expect(after.map((s) => s.title)).toEqual(core.PB_STEPS.map(([, title]) => title));
  });

  it('names only steps and cases that exist', () => {
    const named = texts.flatMap((t) => t.match(/\b[ABCW]\d{1,2}\+?(?![A-Za-z0-9])/g) ?? []);
    expect(named.length).toBeGreaterThan(20);
    expect(named.filter((n) => !numbers.includes(n))).toEqual([]);
  });

  it('names items, skills and effects as the rules data does', () => {
    const data = plain(read(fileURLToPath(new URL('../../../data', import.meta.url))));
    const text = plain(texts.join('\n'));
    expect(NAMES).toHaveLength(41);
    expect(NAMES.filter((n) => !text.includes(plain(n)))).toEqual([]);
    expect(NAMES.filter((n) => !data.includes(plain(n)))).toEqual([]);
  });
});
