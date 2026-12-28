/* A returning test outside a campaign (Rob, 28.12.2026): no round moves on there, so it may be rolled as often as the player likes; the card counts
   the rolls instead of naming the battle, and in a campaign everything stays as it is. */
import * as core from '@mordheim/core';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { useSheet } from '../ui/useSheet.ts';
import { EffectRollSheet } from './EffectSheets.tsx';
import { rosterView } from './view.ts';

polyfillDialog();
afterEach(cleanup);

const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
const save = (round = 0): core.WarbandState => {
  const s = sampleSave();
  return { ...s, campaign: { ...s.campaign, round } };
};
const uidOf = (s: core.WarbandState, i = 0) => rosterView(data, s).heroes[i]!.uid;
const give = (s: core.WarbandState, key: string) => core.addEffect(ctx(s), { kind: 'model', uid: uidOf(s) }, { key });
const effect = (s: core.WarbandState, free?: boolean, i = 0) => rosterView(data, s, free).heroes[i]!.effects[0]!;
const settle = (s: core.WarbandState, input: core.EffectRollInput) =>
  core.resolveEffectRoll(ctx(s), core.pbRound(ctx(s)), effect(s, true).due!, input, true);
const d6 = (n: number): core.EffectRollInput => ({ roll: { value: [n], by: 'entered' } });

describe('a returning test on the card of a warband in no campaign', () => {
  it('is due again after every roll, and the history counts the rolls', () => {
    const s = give(save(), 'nurgles-rot');
    expect(effect(s, true)).toMatchObject({ again: false, status: 'Test due before the next battle', history: [] });
    const once = settle(s, d6(5));
    expect(effect(once, true)).toMatchObject({
      again: true,
      change: 'T −1',
      status: 'Rolled once · roll again before the next battle',
      history: ['Roll 1: Test failed (rolled 5): T −1.'],
    });
    const twice = settle(once, d6(1));
    expect(effect(twice, true)).toMatchObject({
      again: true,
      status: 'Rolled 2 times · roll again before the next battle',
      history: ['Roll 1: Test failed (rolled 5): T −1.', 'Roll 2: Test passed (rolled 1).'],
    });
    expect(effect(twice, true).due).not.toBeNull();
  });

  it('is rolled once a round in a campaign, as before', () => {
    const once = settle(give(save(1), 'nurgles-rot'), d6(1));
    expect(effect(once)).toMatchObject({
      due: null,
      again: false,
      status: 'Rolled after battle 1 · next roll after battle 2',
      history: ['Battle 1: Test passed (rolled 1).'],
    });
  });

  it('does not count an answer without a die as a roll', () => {
    const wolf = give(save(), 'lycanthropy');
    const no = settle(wolf, { no: true });
    expect(effect(no, true)).toMatchObject({ again: false, status: 'Test due after the battle', history: [] });
    expect(effect(settle(no, d6(4)), true)).toMatchObject({
      again: true,
      status: 'Rolled once · roll again after the next battle',
      history: ['Roll 1: Rolled 4: nothing happens.'],
    });
  });

  it('lets a warrior who caught it roll, and does not count how he caught it', () => {
    const s = give(save(), 'nurgles-rot');
    const other = uidOf(s, 1);
    const passed = settle(s, { ...d6(6), passTo: `m:${other}` });
    const his = effect(passed, true, 1);
    expect(his).toMatchObject({ again: false, status: 'Caught · first roll after the next battle' });
    expect(his.due).not.toBeNull();
    expect(his.history).toEqual([expect.stringMatching(/^Before the first battle: Caught from /)]);
    const rolled = core.resolveEffectRoll(ctx(passed), 0, his.due!, d6(1), true);
    expect(effect(rolled, true, 1).history[1]).toBe('Roll 1: Test passed (rolled 1).');
  });
});

describe('the roll sheet of a warband in no campaign', () => {
  function Host({ start }: { start: core.WarbandState }) {
    const [s, setS] = useState(start);
    const { ref, open, close } = useSheet('effect-roll');
    const e = effect(s, true);
    return (
      <>
        <button type="button" onClick={open}>
          Open
        </button>
        <ul aria-label="History">
          {e.history.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
        <EffectRollSheet
          dialogRef={ref}
          close={close}
          ctx={ctx(s)}
          lineId={e.due}
          free
          onSettle={(round, id, input) => setS(core.resolveEffectRoll(ctx(s), round, id, input, true))}
        />
      </>
    );
  }

  it('settles the same test twice in a row, and says each time what it will do', async () => {
    render(<Host start={give(save(), 'nurgles-rot')} />);
    for (const [n, roll] of [5, 1].entries()) {
      await userEvent.click(screen.getByRole('button', { name: 'Open' }));
      await userEvent.type(screen.getByRole('textbox', { name: 'D6' }), String(roll));
      expect(screen.getByText(roll === 5 ? /^Toughness test failed/ : /^Toughness test passed/)).toBeTruthy();
      await userEvent.click(screen.getByRole('button', { name: 'Settle it' }));
      expect(await screen.findByText(new RegExp(`^Roll ${n + 1}: `))).toBeTruthy();
    }
    expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      'Roll 1: Test failed (rolled 5): T −1.',
      'Roll 2: Test passed (rolled 1).',
    ]);
  });
});
