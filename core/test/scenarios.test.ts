/* The rulebook's scenarios by name, and the line that says what was played (order "Chronik-Material", C5). */
import { describe, expect, it } from 'vitest';
import { RULEBOOK_SCENARIOS, scenarioLine } from '../src/index.ts';

describe('the scenarios of the rulebook', () => {
  it('are the nine, in order, and carry no text (ADR 0035)', () => {
    expect(RULEBOOK_SCENARIOS.map((s) => s.no)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(RULEBOOK_SCENARIOS.every((s) => Object.keys(s).join() === 'no,name')).toBe(true);
  });
});

describe('the line of a battle', () => {
  it('names the scenario, who attacked and who defended', () => {
    expect(scenarioLine('Surprise Attack', 'The Caravan', ['Clan Skrittle', 'The Caravan'])).toBe(
      'Scenario: Surprise Attack – The Caravan attacked, Clan Skrittle defended.',
    );
  });
  it('says what is known and no more', () => {
    expect(scenarioLine('Skirmish', '', ['A', 'B'])).toBe('Scenario: Skirmish');
    expect(scenarioLine('', 'A', ['A', 'B'])).toBe('A attacked, B defended.');
    expect(scenarioLine('Skirmish', 'A', ['A', 'B', 'C'])).toBe('Scenario: Skirmish – A attacked.');
    expect(scenarioLine('', '', ['A', 'B'])).toBe('');
  });
});
