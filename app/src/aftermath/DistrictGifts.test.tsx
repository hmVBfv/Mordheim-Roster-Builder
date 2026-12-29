/* What the districts of the campaign map bring in step 3 (K7): the shards of a battle won in a rich district, the extra die of a controlled
   one, and the hints about gate fee and toll. */
import * as core from '@mordheim/core';
import type { DistrictHold, WarbandState } from '@mordheim/core';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BattleView } from '../battle/api.ts';
import { data, sampleSave } from '../test/data.ts';
import { ExplorationStep } from './ExplorationStep.tsx';
import { takeOverBattle } from './takeover.ts';
import { aftermathView } from './view.ts';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});
const ME = 'w-me',
  T = '2026-10-05T20:00:00.000Z';
const battle = (district: string, outcome: string): BattleView =>
  ({
    battle: {
      id: 'b-1',
      campaignId: 'c-1',
      round: 1,
      title: 'Ferry',
      scenario: '',
      district,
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
        warbandId: ME,
        name: 'Us',
        wbType: 'merc',
        wbName: 'Mercenaries',
        playerId: 'u1',
        player: 'Kai',
        outcome,
        revBefore: 1,
      },
    ],
  }) as BattleView;

interface Setup {
  district?: string;
  outcome?: string;
  holds?: Record<string, DistrictHold>;
  benefits?: boolean;
  draftKey?: string;
}
function Harness({ district = '', outcome = 'victory', holds = {}, benefits = true, draftKey }: Setup) {
  const [s, setS] = useState<WarbandState>(() => {
    const t = takeOverBattle(data, sampleSave(), battle(district, outcome), ME, '2026-10-05');
    const held = { ...t, campaign: { ...t.campaign, districts: holds } } as WarbandState;
    return core.setHouseBool(core.ctxOf(data, held), 'districtBenefits', benefits);
  });
  const ctx = core.ctxOf(data, s);
  return (
    <MemoryRouter>
      <ExplorationStep
        a={aftermathView(data, s, 'b-1')!}
        data={data}
        acts={{ ctx, edit: (f) => setS(f(ctx)) }}
        draftKey={draftKey}
      />
      <output data-testid="stash">{s.stash?.wyrd ?? 0}</output>
      <output data-testid="gold">{core.goldCurrent(ctx)}</output>
      <button type="button" onClick={() => setS({ ...s, campaign: { ...s.campaign!, districts: {} } })}>
        lose the districts
      </button>
    </MemoryRouter>
  );
}
const stash = () => Number(screen.getByTestId('stash').textContent);
const gold = () => Number(screen.getByTestId('gold').textContent);
const dice = () => screen.getAllByRole('textbox', { name: /^Die \d+$/ });
const rich = () => screen.getByRole('group', { name: 'Abundance of Wyrdstone: Market Square' });
const intro = () => screen.getByText((_, el) => el?.tagName === 'P' && /^Roll \d+ d/.test(el.textContent ?? ''));

describe('the shards of a battle won in a rich district', () => {
  it('a D6 typed gives one to three shards, which can be taken back', async () => {
    const user = userEvent.setup();
    render(<Harness district="marketsquare" />);
    const take = within(rich()).getByRole('button', { name: 'Take the shards' });
    expect(take).toHaveProperty('disabled', true);
    await user.type(within(rich()).getByRole('textbox', { name: 'D6' }), '4');
    await user.click(within(rich()).getByRole('button', { name: 'Take 2 shards' }));
    expect(stash()).toBe(2);
    expect(screen.getByText(/✓ Market Square:/).parentElement!.textContent).toBe(
      '✓ Market Square: D6 4 → 2 shards more.',
    );
    await user.click(screen.getByRole('button', { name: 'Undo the shards of Market Square' }));
    expect(stash()).toBe(0);
    expect(rich()).toBeTruthy();
  });

  it('rolled here it says so, and spent shards cannot be taken back', async () => {
    const user = userEvent.setup();
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    render(<Harness district="marketsquare" />);
    await user.click(within(rich()).getByRole('button', { name: 'Roll it here' }));
    await user.click(within(rich()).getByRole('button', { name: 'Take 3 shards' }));
    expect(screen.getByText(/rolled in the app/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'One shard less', hidden: true }));
    expect(screen.getByRole('button', { name: 'Undo the shards of Market Square' })).toHaveProperty('disabled', true);
  });

  it('a die typed and not taken outlives a reload', async () => {
    const user = userEvent.setup();
    render(<Harness district="marketsquare" draftKey="w:b" />);
    await user.type(within(rich()).getByRole('textbox', { name: 'D6' }), '5');
    cleanup();
    render(<Harness district="marketsquare" draftKey="w:b" />);
    expect(within(rich()).getByRole('button', { name: 'Take 3 shards' })).toBeTruthy();
  });

  it.each<[string, Setup]>([
    ['lost', { district: 'marketsquare', outcome: 'defeat' }],
    ['another district', { district: 'cityhall' }],
    ['no district benefits', { district: 'marketsquare', benefits: false }],
  ])('nothing to roll: %s', (_, setup) => {
    render(<Harness {...setup} />);
    expect(screen.queryByRole('group', { name: /Abundance of Wyrdstone/ })).toBeNull();
  });
});

describe('the extra die of a controlled district', () => {
  it('is among the dice and in the sentence about them, and is recorded', async () => {
    const user = userEvent.setup();
    render(<Harness holds={{ poorquarter: 'control', execsquare: 'foothold' }} />);
    // three Heroes, the win, and the Poor Quarter
    expect(dice()).toHaveLength(5);
    expect(intro().textContent).toMatch(/^Roll 5 dice: .*one for the win, and one more for controlling Poor Quarter\./);
    expect(screen.getByRole('button', { name: 'Use Poor Quarter' }).textContent).toBe('Used');
    for (const [i, v] of ['1', '2', '3', '4', '6'].entries()) await user.type(dice()[i]!, v);
    await user.click(screen.getByRole('button', { name: /^Record: / }));
    expect(screen.getByText(/✓ Explored:/).parentElement!.textContent).toContain('= 16');
  });

  it('without district benefits it is the roll of the roster alone', () => {
    render(<Harness holds={{ poorquarter: 'control', cityhall: 'control' }} benefits={false} />);
    expect(dice()).toHaveLength(4);
    expect(intro().textContent).not.toContain('Poor Quarter');
    expect(screen.queryByRole('button', { name: /^Use / })).toBeNull();
  });

  it('control lost while the dice lie there does not block the record', async () => {
    const user = userEvent.setup();
    render(<Harness holds={{ poorquarter: 'control' }} />);
    for (const [i, v] of ['1', '2', '3', '4', '6'].entries()) await user.type(dice()[i]!, v);
    await user.click(screen.getByRole('button', { name: 'lose the districts' }));
    expect(intro().textContent).toMatch(/^Roll 4 dice/);
    await user.click(screen.getByRole('button', { name: '− A die' }));
    await user.click(screen.getByRole('button', { name: /^Record: / }));
    expect(screen.getByText(/✓ Explored:/).parentElement!.textContent).toContain('= 10');
  });
});

describe('gate fee and toll', () => {
  it('the gate fee is booked on request, into the gold and the round, and can be taken back', async () => {
    const user = userEvent.setup();
    render(<Harness district="cityhall" outcome="defeat" />);
    const before = gold();
    await user.click(screen.getByRole('button', { name: 'Book 5 gc' }));
    expect(gold()).toBe(before - 5);
    expect(screen.getByText('✓ Gate fee:').parentElement!.textContent).toBe('✓ Gate fee: 5 gc booked.');
    expect(screen.queryByRole('button', { name: 'Book 5 gc' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Take the gate fee back' }));
    expect(gold()).toBe(before);
    expect(screen.getByRole('button', { name: 'Book 5 gc' })).toBeTruthy();
  });

  it('for a battle beyond the gates and for the keeper of the bridge', () => {
    render(<Harness district="cityhall" outcome="defeat" holds={{ middlebridge: 'control' }} />);
    expect(screen.getByText('Gate fee:').parentElement!.textContent).toMatch(/City Hall lies beyond .* 5 gc were due/);
    expect(screen.getByText('Toll:').parentElement!.textContent).toMatch(/2D6 gc/);
  });

  it('not with a foothold at a gate, nor without district benefits', () => {
    render(<Harness district="cityhall" holds={{ southgate: 'foothold' }} />);
    expect(screen.queryByText('Gate fee:')).toBeNull();
    cleanup();
    render(<Harness district="cityhall" holds={{ middlebridge: 'control' }} benefits={false} />);
    expect(screen.queryByText('Gate fee:')).toBeNull();
    expect(screen.queryByText('Toll:')).toBeNull();
  });
});
