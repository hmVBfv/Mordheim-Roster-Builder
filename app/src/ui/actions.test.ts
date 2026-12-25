/* Report #40: the buttons at the foot of a sheet stand as people know them from other programs – the main one at the right edge,
   Cancel to the left of it, other actions further left. Read from the sources, so a new sheet cannot forget it. */
import { describe, expect, it } from 'vitest';
import { attr, elements, flat, inside, screens, tag, type El } from '../test/jsx.ts';

const leaves = (e: El) => />\s?(Cancel|Close|Keep it)\s?</.test(flat(e.getText()));
const isMain = (e: El) => attr(e, 'type') === '"submit"' || /^\{(`\$\{)?ui\.button\}/.test(attr(e, 'className'));

/** the rows of buttons: where, their class, what they hold */
const all = screens()
  .flatMap(elements)
  .flatMap(({ el, at }) => {
    const cls = tag(el) === 'div' ? /^\{(?:`\$\{)?ui\.(row|actions)\b/.exec(attr(el, 'className'))?.[1] : undefined;
    return cls ? [{ at, cls, els: inside(el) }] : [];
  });

describe('the buttons at the foot of a sheet', () => {
  it('finds them (the test is not blind)', () => {
    expect(all.filter((r) => r.cls === 'actions').length).toBeGreaterThan(40);
  });

  it("keep Cancel out of a plain row: a sheet's buttons are an actions row", () => {
    const bad = all.filter((r) => r.cls === 'row' && r.els.some(leaves) && r.els.some(isMain));
    expect(bad.map((r) => r.at)).toEqual([]);
  });

  it('put Cancel to the left of the main button', () => {
    const wrong: string[] = [];
    for (const r of all.filter((x) => x.cls === 'actions')) {
      const leave = r.els.findIndex(leaves);
      const main = r.els.findIndex(isMain);
      if (leave >= 0 && main >= 0 && leave > main) wrong.push(r.at);
    }
    expect(wrong).toEqual([]);
  });

  it('put the main button last, at the right edge', () => {
    const wrong: string[] = [];
    for (const r of all.filter((x) => x.cls === 'actions')) {
      const main = r.els.findIndex(isMain);
      if (main >= 0 && main !== r.els.length - 1 && r.els.some(leaves)) wrong.push(r.at);
    }
    expect(wrong).toEqual([]);
  });
});
