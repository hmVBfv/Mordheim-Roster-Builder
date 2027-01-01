/* What was played in a battle and who attacked. Of the rulebook's scenarios
   the app knows the number and the name, never the text (ADR 0035). */

/** The scenarios of the rulebook by their number there, in its order. */
export const RULEBOOK_SCENARIOS: readonly { no: number; name: string }[] = [
  { no: 1, name: 'Defend the Find' },
  { no: 2, name: 'Skirmish' },
  { no: 3, name: 'Wyrdstone Hunt' },
  { no: 4, name: 'Breakthrough' },
  { no: 5, name: 'Street Fight' },
  { no: 6, name: 'Chance Encounter' },
  { no: 7, name: 'Hidden Treasure' },
  { no: 8, name: 'Occupy' },
  { no: 9, name: 'Surprise Attack' },
];

/**
 * “Scenario: Surprise Attack – A attacked, B defended.” – the battle's head, the list of battles and the AI pack say it in the same words.
 * Who defended is only known where two fought. '' where nothing was set.
 */
export function scenarioLine(scenario: string, attacker: string, fighters: readonly string[]): string {
  const others = fighters.filter((n) => n !== attacker);
  const defended = attacker && fighters.length === 2 && others.length === 1 ? `, ${others[0]} defended` : '';
  const sides = attacker ? `${attacker} attacked${defended}.` : '';
  return [scenario && `Scenario: ${scenario}`, sides].filter(Boolean).join(' – ');
}
