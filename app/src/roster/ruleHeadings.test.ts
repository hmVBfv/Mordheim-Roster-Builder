/* Report #268: the Slayer Rites of the Slayer Cult hold several rites in one rule, each under a heading in capitals ("THE RITE OF DRAGONSLAYING — …"),
   and the card showed them as one block. Every such heading begins a line of its own, for any warband. jsdom lays nothing out, so the line breaks
   are read in the text and the style sheet. */
import { readFileSync } from 'node:fs';
import * as core from '@mordheim/core';
import { describe, expect, it } from 'vitest';
import { data } from '../test/data.ts';
import { warbandRuleTexts } from './tips.ts';

const rulesOf = (wb: string) => warbandRuleTexts(core.ctxOf(data, core.newWarband(data, wb))).rules;

describe('a rule with several headings in capitals', () => {
  it('starts each heading on a line of its own: the Slayer Rites', () => {
    const rites = rulesOf('slayercult').find((r) => r.name === 'SLAYER RITES')!;
    expect(rites).toBeTruthy();
    const lines = rites.text.split('\n');
    expect(lines.length).toBe(2);
    expect(lines[0]).toMatch(/^THE RITE OF TROLLSLAYING — /);
    expect(lines[1]).toMatch(/^THE RITE OF DRAGONSLAYING — /);
  });

  it('is done the same way in every warband, and never breaks a text without such headings', () => {
    for (const wb of Object.keys(data.WARBANDS)) {
      for (const r of rulesOf(wb)) {
        for (const line of r.text.split('\n').slice(1)) expect(line).toMatch(/^(?:THE )?[A-Z][A-Z' ]{5,} — /);
      }
    }
  });

  it('shows the line breaks', () => {
    const css = readFileSync('src/roster/WarbandRules.module.css', 'utf8');
    const dd = /(?:^|\n)\.wbRuleList dd\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(dd).toMatch(/white-space:\s*pre-line/);
  });
});
