/* Wish #266: a unit with many rules and items (the Rememberer) showed only what fits on one line of its folded row. The line may take two now,
   and cuts after that. jsdom lays nothing out, so this reads the style sheet. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/roster/Board.module.css', 'utf8');
const rule = (sel: string) => new RegExp(`(?:^|\\n)${sel.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';

describe('the equipment and rules line of a folded row', () => {
  it('may run over two lines before it is cut, instead of one', () => {
    const gear = rule('.gear');
    expect(gear).toMatch(/-webkit-line-clamp:\s*2/);
    expect(gear).toMatch(/overflow:\s*hidden/);
    expect(gear).not.toMatch(/white-space:\s*nowrap/);
  });
});
