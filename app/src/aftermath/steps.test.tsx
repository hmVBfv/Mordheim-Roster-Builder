/* The list of steps: every step gone past opens where it stands (#289), without going back over the ones after it. */
import * as core from '@mordheim/core';
import type { WarbandState } from '@mordheim/core';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { BattleView } from '../battle/api.ts';
import { data, sampleSave } from '../test/data.ts';
import { Steps } from './Steps.tsx';
import { takeOverBattle } from './takeover.ts';
import { aftermathView } from './view.ts';

afterEach(() => cleanup());
const T = '2026-10-05T20:00:00.000Z';
const battle = {
  battle: {
    id: 'b-1',
    campaignId: 'c-1',
    round: 1,
    title: 'Ferry',
    scenario: '',
    district: '',
    status: 'closed',
    turn: 3,
    createdAt: T,
    updatedAt: T,
    closedAt: T,
  },
  seq: 1,
  entries: [],
  proposals: [],
  participants: [
    {
      warbandId: 'w-me',
      name: 'Us',
      wbType: 'merc',
      wbName: 'Mercenaries',
      playerId: 'u1',
      player: 'Kai',
      outcome: 'victory',
      revBefore: 1,
    },
  ],
} as BattleView;

/** At the end of the sequence: every step gone past. */
function finished(): WarbandState {
  let s = takeOverBattle(data, sampleSave(), battle, 'w-me', '2026-10-05');
  for (const x of aftermathView(data, s, 'b-1')!.steps)
    s =
      x.key === 'duties'
        ? core.setDutiesDone(core.ctxOf(data, s), 1, true)
        : core.setPostBattleStep(core.ctxOf(data, s), x.key, true, 1);
  return s;
}

function Harness() {
  const [s, setS] = useState(finished);
  const [opened, setOpened] = useState<string | null>(null);
  const ctx = core.ctxOf(data, s);
  return (
    <MemoryRouter>
      <Steps
        a={aftermathView(data, s, 'b-1')!}
        data={data}
        wid="w-me"
        acts={{ ctx, underdog: null, edit: (f) => setS(f(ctx)), roll: () => undefined }}
        opened={opened}
        onOpen={setOpened}
      />
    </MemoryRouter>
  );
}

describe('a step gone past', () => {
  it('has “Open”, the first as much as the last, and closes again; the steps after it stay done', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const steps = aftermathView(data, finished(), 'b-1')!.steps;
    for (const x of steps) expect(screen.getByRole('button', { name: `Open ${x.title}` })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Open Exploration' }));
    const step = document.getElementById('am-step-exploration')!;
    expect(within(step).getByRole('button', { name: 'Record the exploration' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /– next step$/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Close Exploration' }));
    expect(within(step).queryByRole('button', { name: 'Record the exploration' })).toBeNull();
  });
});
