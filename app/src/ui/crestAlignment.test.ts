/* Report #260: in the warband list the crest moved right by a different amount for each warband. `.listLink` centres its
   content on the main axis (right for a column), and the crest entry turns it into a row, so crest and text were
   centred together and the crest followed the width of the text. jsdom lays nothing out, so this reads the style sheet. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/ui/ui.module.css', 'utf8');
const rule = (sel: string) => new RegExp(`(?:^|\\n)${sel.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';

describe('the crest entries of the warband list', () => {
  it('start at the left edge, whatever the width of the text beside the crest', () => {
    const row = rule('.listLinkCrest');
    expect(row).toContain('flex-direction: row');
    expect(row).toMatch(/justify-content:\s*flex-start/);
  });
});
