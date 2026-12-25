/* Rob, 23.12.2026 (report #268): "No Armour, No Toys!" of the Slayer Cult stood without its name inside the text of "Damnable Luck", but mordheimer.net
   gives it as a rule of its own. Whatever else the warband rules hold in one block that the page has apart is looked for in every warband. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const rulesOf = (wb: string) => core.ruleDefs(data.WARBANDS[wb]!.rules, 'test');

describe('the warband rules of the Slayer Cult', () => {
  it('give No Armour, No Toys! as a rule of its own, not inside Damnable Luck', () => {
    const rules = rulesOf('slayercult');
    const names = rules.map((r) => r.name);
    expect(names).toContain('No Armour, No Toys!');
    expect(names.indexOf('No Armour, No Toys!')).toBe(names.indexOf('Damnable Luck') + 1);
    expect(rules.find((r) => r.name === 'Damnable Luck')!.text).not.toMatch(/No Armour/);
    expect(rules.find((r) => r.name === 'No Armour, No Toys!')!.text).toMatch(
      /^Slayers may never use armour of any kind/,
    );
  });

  it('give the Rite of Dragonslaying with its conditions, and without the text of the cloak', () => {
    const rites = rulesOf('slayercult').find((r) => r.name === 'SLAYER RITES')!.text;
    expect(rites).toMatch(
      /THE RITE OF DRAGONSLAYING — If a slayer that takes out a model with all the following conditions: large or gigantic monster; scaled/,
    );
    expect(rites).toMatch(/it has Skull of Iron and\/or 4\+ ?wounds/);
    expect(rites).toMatch(/tan the hide and gain a Sea Dragon Cloak for free/);
    expect(rites).not.toMatch(/Acquiring: Special|SPECIAL RULES|Scales|see above/);
  });
});

describe('the warband rules of every warband', () => {
  it('have no rule whose name stands unmarked inside the text of another ("… result. No Armour, No Toys! Slayers …")', () => {
    const found: string[] = [];
    const unmarked = [
      /(?<=[.!?)] )((?:[A-Z][A-Za-z'’-]+,? ){1,5}[A-Z][A-Za-z'’-]+[!:]) (?=[A-Z])/g,
      /(?<=[.!?)] )([A-Z][A-Za-z'’-]+(?: [A-Za-z'’-]+){0,4}:) (?=[A-Z])/g,
    ];
    for (const [wb, w] of Object.entries(data.WARBANDS)) {
      const rest = String(w.rules || '').replace(/<b>.*?<\/b>/g, '\u0001');
      for (const re of unmarked) for (const m of rest.matchAll(re)) found.push(`${wb}: ${m[1]}`);
    }
    expect(found).toEqual([]);
  });
});
