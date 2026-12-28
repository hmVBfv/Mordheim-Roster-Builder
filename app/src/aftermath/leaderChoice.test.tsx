/* Two Heroes equal in Leadership and experience after the leader's death: the dialog asks whom the D6 chose. */
import * as core from '@mordheim/core';
import type { WarbandState } from '@mordheim/core';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { data } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { LeaderChoice } from './LeaderChoice.tsx';

beforeAll(polyfillDialog);
afterEach(cleanup);

/** Mercenaries whose Captain has died, with two Champions of the same experience left. */
function orphaned(exp = 8): WarbandState {
  let s = core.newWarband(data, 'merc');
  for (const id of ['capt', 'champ', 'champ']) s = core.addUnit(core.ctxOf(data, s), id);
  const [captain, a, b] = s.models as [core.Model, core.Model, core.Model];
  return {
    ...s,
    models: [
      { ...a, name: 'Ritch', exp: 8 },
      { ...b, name: 'Snik', exp },
    ],
    fallen: [{ uid_def: captain.uid_def, m: captain }],
  } as WarbandState;
}

function Harness({ start }: { start: WarbandState }) {
  const [s, setS] = useState(start);
  const ctx = core.ctxOf(data, s);
  return (
    <>
      <LeaderChoice ctx={ctx} edit={(f) => setS(f(ctx))} />
      <output data-testid="leader">
        {core.modelLabel(
          ctx,
          ctx.s.models.find((m) => m.uid === core.leaderUid(ctx)),
        )}
      </output>
    </>
  );
}

describe('who takes command', () => {
  it('asks, with the names to choose from, and makes the one chosen the leader', async () => {
    const user = userEvent.setup();
    render(<Harness start={orphaned()} />);
    const dialog = await screen.findByRole('dialog', { name: 'Roll a D6: who takes command?' });
    await user.click(within(dialog).getByRole('button', { name: 'Snik' }));
    expect(await screen.findByText('Snik', { selector: 'output' })).toBeTruthy();
    expect(screen.queryByText('Leader slain.')).toBeNull();
  });

  it('asks nothing where experience decides', () => {
    render(<Harness start={orphaned(9)} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Leader slain.')).toBeNull();
  });
});
