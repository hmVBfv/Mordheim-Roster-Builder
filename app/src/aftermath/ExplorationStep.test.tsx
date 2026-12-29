/* Step 3 of the aftermath: the dice of the exploration go in, the total gives the shards and the place, "Record" puts the shards into the
   stash – and a roll can be taken back or replaced. */
import * as core from '@mordheim/core';
import type { WarbandState } from '@mordheim/core';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BattleView } from '../battle/api.ts';
import { coarsePointer } from '../test/coarse.ts';
import { data, sampleSave } from '../test/data.ts';
import { ExplorationStep } from './ExplorationStep.tsx';
import { listLines } from './tables.ts';
import { takeOverBattle } from './takeover.ts';
import { aftermathView } from './view.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const ME = 'w-me',
  T = '2026-10-05T20:00:00.000Z';
const battle = (): BattleView =>
  ({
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
        warbandId: ME,
        name: 'Us',
        wbType: 'merc',
        wbName: 'Mercenaries',
        playerId: 'u1',
        player: 'Kai',
        outcome: 'victory',
        revBefore: 1,
      },
    ],
  }) as BattleView;

const fresh = () => takeOverBattle(data, sampleSave(), battle(), ME, '2026-10-05');

function Harness({ draftKey, start = fresh }: { draftKey?: string; start?: () => WarbandState } = {}) {
  const [s, setS] = useState<WarbandState>(start);
  const a = aftermathView(data, s, 'b-1')!;
  const ctx = core.ctxOf(data, s);
  return (
    <MemoryRouter>
      <ExplorationStep a={a} data={data} acts={{ ctx, edit: (f) => setS(f(ctx)) }} draftKey={draftKey} />
      <output data-testid="stash">{s.stash?.wyrd ?? 0}</output>
    </MemoryRouter>
  );
}
const stash = () => Number(screen.getByTestId('stash').textContent);
const para = (re: RegExp) =>
  screen.getByText((_, el) => el?.tagName === 'P' && re.test(el.textContent ?? ''), { selector: 'p' });
const dice = () => screen.getAllByRole('textbox', { name: /^Die \d+$/ });

/** How often a text stands on the step, the folded tables aside. */
const times = (text: string) => {
  const page = document.body.cloneNode(true) as HTMLElement;
  page.querySelectorAll('details').forEach((d) => d.remove());
  return page.textContent!.split(text).length - 1;
};

describe('the text of a place stands once on the step', () => {
  // every place of the chart, with the dice that lead to it still in the fields – as they are right after "Record"
  it.each(data.PB_LOCATIONS.map((l) => [l[0], l[1], listLines(l[2])]))('%s %s', (key, _name, text) => {
    const found = String(key).split(' ');
    const dice = [...found];
    for (const other of ['1', '2', '3', '4', '5', '6']) if (dice.length < 4 && !found.includes(other)) dice.push(other);
    localStorage.setItem(
      'roster.aftermath:k:1:explore',
      JSON.stringify({ dice, by: 'entered', dropped: [], used: [], rerolls: 0, adjusts: 0 }),
    );
    const recorded = () =>
      core.recordExploration(core.ctxOf(data, fresh()), 1, { rolled: dice.map(Number), by: 'entered' });
    // before "Record"
    render(<Harness draftKey="k" />);
    expect(times(String(text))).toBe(1);
    cleanup();
    // recorded, the place not yet taken
    render(<Harness draftKey="k" start={recorded} />);
    expect(core.postbattleState(core.ctxOf(data, recorded()), 1).explore!.location).toBe(key);
    expect(times(String(text))).toBe(1);
    expect(screen.queryByRole('button', { name: /^Record/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Replace the record' })).toBeTruthy();
    cleanup();
    // taken: its card says what it brought, the record says the text
    const taken = () => {
      const s = structuredClone(recorded());
      (s.campaign!.postbattle as Record<number, core.PostBattleState>)[1]!.location = { key: String(key), answers: {} };
      return s;
    };
    render(<Harness draftKey="k" start={taken} />);
    expect(times(String(text))).toBe(1);
    localStorage.clear();
  });
});

describe('the exploration step', () => {
  it('has one die for each Hero who searches and one for the win, from the roster', () => {
    render(<Harness />);
    // three Heroes search (nobody was taken out of action), one die for the win
    expect(dice()).toHaveLength(4);
  });

  it('shows the total, the shards and the place as the dice are typed, and records them into the stash', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(screen.getByRole('button', { name: 'Record the exploration' })).toHaveProperty('disabled', true);
    for (const [i, v] of ['5', '5', '5', '3'].entries()) await user.type(dice()[i]!, v);
    // the example of the rules page: 5 + 5 + 5 + 3 = 18, four shards, and the three 5s – the Market Hall
    expect(para(/= 18 → 4 shards/)).toBeTruthy();
    expect(screen.getByText(/An unusual place: Market hall/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Record: 4 shards into the stash' }));
    expect(stash()).toBe(4);
    expect(screen.getByText(/✓ Explored:/).parentElement!.textContent).toMatch(/18 → 4 shards.*Market hall/);
  });

  it('no double, no unusual place', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    for (const [i, v] of ['1', '2', '4', '3'].entries()) await user.type(dice()[i]!, v);
    expect(screen.getByText('No double, no unusual place.')).toBeTruthy();
  });

  it('a die that is not 1 to 6 is not a die: nothing to record', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    for (const [i, v] of ['7', '2', '4', '3'].entries()) await user.type(dice()[i]!, v);
    expect(screen.getByRole('button', { name: 'Record the exploration' })).toHaveProperty('disabled', true);
  });

  it('“Roll all” rolls in the app and says so; the roll can be taken back', async () => {
    const user = userEvent.setup();
    vi.spyOn(Math, 'random').mockReturnValue(0.99); // every die a 6
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Roll all' }));
    expect(dice().map((d) => (d as HTMLInputElement).value)).toEqual(['6', '6', '6', '6']);
    await user.click(screen.getByRole('button', { name: /^Record: 4 shards into the stash$/ })); // 24
    expect(screen.getByText(/rolled in the app/)).toBeTruthy();
    expect(stash()).toBe(4);
    await user.click(screen.getByRole('button', { name: 'Undo the whole exploration' }));
    expect(stash()).toBe(0);
    expect(screen.queryByText(/✓ Explored:/)).toBeNull();
  });

  it('typing over a rolled die makes it “entered” again; a second record replaces the first', async () => {
    const user = userEvent.setup();
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Roll all' }));
    await user.clear(dice()[0]!);
    await user.type(dice()[0]!, '1');
    await user.click(screen.getByRole('button', { name: /^Record: \d+ shards? into the stash$/ }));
    expect(screen.queryByText(/rolled in the app/)).toBeNull();
    const first = stash();
    await user.clear(dice()[1]!);
    await user.type(dice()[1]!, '1');
    await user.click(screen.getByRole('button', { name: 'Replace the record' }));
    expect(first).toBe(4); // 1 + 6 + 6 + 6 = 19
    expect(stash()).toBe(3); // 1 + 1 + 6 + 6 = 14: the first roll's shards are replaced, not added to
  });

  it('with more than six dice the best six are kept, and the player can keep others', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole('button', { name: '+ A die' }));
    for (const [i, d] of dice().entries()) await user.type(d, String([1, 2, 6, 6, 5, 4, 3][i]));
    expect(dice()).toHaveLength(7);
    expect(para(/6 kept: 2 \+ 6 \+ 6 \+ 5 \+ 4 \+ 3 = 26/)).toBeTruthy();
    const keep = screen.getAllByRole('checkbox', { name: /^Keep die/ });
    expect(keep.filter((k) => (k as HTMLInputElement).checked)).toHaveLength(6);
    expect((within(document.body).getByRole('checkbox', { name: 'Keep die 1' }) as HTMLInputElement).checked).toBe(
      false,
    );
  });
});

describe('what helps the warband (N6)', () => {
  function WithBeggar({ hire }: { hire: string }) {
    const base = takeOverBattle(data, sampleSave(), battle(), ME, '2026-10-05');
    const [s, setS] = useState<WarbandState>({ ...base, hired: [{ key: hire, uid: `hs-${hire}` }] } as WarbandState);
    const a = aftermathView(data, s, 'b-1')!;
    const ctx = core.ctxOf(data, s);
    return (
      <MemoryRouter>
        <ExplorationStep a={a} data={data} acts={{ ctx, edit: (f) => setS(f(ctx)) }} />
        <output data-testid="stash">{s.stash?.wyrd ?? 0}</output>
      </MemoryRouter>
    );
  }

  it('lists what the roster has, and a Beggar’s die adds a field and is kept with the roll', async () => {
    const user = userEvent.setup();
    render(<WithBeggar hire="beggar" />);
    expect(dice()).toHaveLength(4);
    await user.click(screen.getByRole('button', { name: 'Use Beggar' }));
    expect(dice()).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Use Beggar' })).toHaveProperty('disabled', true);
    for (const [i, v] of ['2', '2', '3', '1', '1'].entries()) await user.type(dice()[i]!, v);
    await user.click(screen.getByRole('button', { name: /^Record: \d+ shards? into the stash$/ }));
    expect(screen.getByText(/✓ Explored:/)).toBeTruthy();
  });

  it('a re-roll appears beside every die once it is used, rolls again in the app and counts', async () => {
    const user = userEvent.setup();
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    render(<WithBeggar hire="imperialtactician" />);
    for (const [i, v] of ['1', '1', '1', '1'].entries()) await user.type(dice()[i]!, v);
    expect(screen.queryByRole('button', { name: 'Re-roll die 1' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Use Imperial Tactician' }));
    await user.click(screen.getByRole('button', { name: 'Re-roll die 1' }));
    expect((dice()[0] as HTMLInputElement).value).toBe('6');
    expect(screen.queryByRole('button', { name: 'Re-roll die 2' })).toBeNull(); // one re-roll only
  });

  it('a ±1 changes one die by one, within 1 to 6', async () => {
    const user = userEvent.setup();
    render(<WithBeggar hire="elfranger" />);
    for (const [i, v] of ['6', '2', '3', '4'].entries()) await user.type(dice()[i]!, v);
    await user.click(screen.getByRole('button', { name: 'Use Elf Ranger' }));
    expect(screen.getByRole('button', { name: 'Die 1 one higher' })).toHaveProperty('disabled', true);
    await user.click(screen.getByRole('button', { name: 'Die 2 one higher' }));
    expect((dice()[1] as HTMLInputElement).value).toBe('3');
    expect(screen.queryByRole('button', { name: 'Die 3 one higher' })).toBeNull(); // one change only
  });

  it('a Dwarf Pathfinder adds a die and one is discarded: the lowest by default, the player may choose', async () => {
    const user = userEvent.setup();
    render(<WithBeggar hire="dwarfpathfinder" />);
    await user.click(screen.getByRole('button', { name: 'Use Dwarf Pathfinder' }));
    for (const [i, v] of ['1', '5', '6', '4', '2'].entries()) await user.type(dice()[i]!, v);
    expect(para(/4 kept: 5 \+ 6 \+ 4 \+ 2 = 17/)).toBeTruthy(); // the 1 is dropped
    await user.click(screen.getByRole('checkbox', { name: 'Keep die 1' })); // keep the 1: the lowest of the others (the 2) is dropped instead
    expect(para(/4 kept: 1 \+ 5 \+ 6 \+ 4 = 16/)).toBeTruthy();
    await user.click(screen.getByRole('checkbox', { name: 'Keep die 2' })); // drop the 5: the 2 is kept again, the oldest drop goes
    expect(para(/4 kept: 1 \+ 6 \+ 4 \+ 2 = 13/)).toBeTruthy();
  });
});

describe('what is typed and not yet recorded', () => {
  afterEach(() => localStorage.clear());
  const values = () => dice().map((d) => (d as HTMLInputElement).value);

  it('stays after the page is loaded anew', async () => {
    const user = userEvent.setup();
    render(<Harness draftKey="w1:b-1" />);
    for (const [i, v] of ['5', '2'].entries()) await user.type(dice()[i]!, v);
    cleanup();
    render(<Harness draftKey="w1:b-1" />);
    expect(values()).toEqual(['5', '2', '', '']);
  });

  it('keeps the answers of a place, also the Hero chosen and a die typed for him', async () => {
    const user = userEvent.setup();
    render(<Harness draftKey="w1:b-1" />);
    for (const [i, v] of ['1', '1', '2', '3'].entries()) await user.type(dice()[i]!, v); // 1 1: the Well
    await user.click(screen.getByRole('button', { name: /^Record: \d+ shards? into the stash$/ }));
    const who = screen.getByText('Which Hero searches the well?').closest('fieldset')!;
    await user.click(within(who).getAllByRole('button')[0]!);
    await user.type(screen.getByRole('textbox', { name: 'D6 as rolled' }), '2');
    cleanup();
    // the roll is recorded in the save; the harness starts from before it, so record it again
    render(<Harness draftKey="w1:b-1" />);
    await user.click(screen.getByRole('button', { name: /^Record: \d+ shards? into the stash$/ }));
    expect((screen.getByRole('textbox', { name: 'D6 as rolled' }) as HTMLInputElement).value).toBe('2');
  });
});

describe('the Well', () => {
  it('shows the Toughness of the Hero who searches it and decides from the typed die', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    for (const [i, v] of ['1', '1', '2', '3'].entries()) await user.type(dice()[i]!, v);
    await user.click(screen.getByRole('button', { name: /^Record: \d+ shards? into the stash$/ }));
    const who = screen.getByText('Which Hero searches the well?').closest('fieldset')!;
    await user.click(within(who).getAllByRole('button')[0]!);
    expect(screen.getByText(/^Toughness \d+$/)).toBeTruthy();
    const t = Number(screen.getByText(/^Toughness \d+$/).textContent!.replace(/\D/g, ''));
    const die = screen.getByRole('textbox', { name: 'D6 as rolled' });
    await user.type(die, String(t));
    expect(screen.getByText(`${t}: equal to or under his Toughness – he passes.`)).toBeTruthy();
    await user.clear(die);
    await user.type(die, '6');
    expect(screen.getByText(t >= 6 ? /he passes/ : /he fails/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'OK' }));
    expect(screen.getByRole('list', { name: 'What the place brings' }).textContent).toMatch(
      t >= 6 ? /Nothing|shard/i : /misses the next game/,
    );
  });
});

describe('with a finger (T10)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('each die is six keys with its number, and records what was tapped', async () => {
    coarsePointer();
    const user = userEvent.setup();
    render(<Harness />);
    expect(screen.queryByRole('textbox', { name: /^Die \d+$/ })).toBeNull();
    expect(screen.getAllByRole('radiogroup', { name: /^Die \d+$/ })).toHaveLength(4);
    for (const [i, v] of ['5', '5', '5', '3'].entries())
      await user.click(
        within(screen.getByRole('radiogroup', { name: `Die ${i + 1}` })).getByRole('radio', { name: v }),
      );
    await user.click(screen.getByRole('button', { name: 'Record: 4 shards into the stash' }));
    expect(stash()).toBe(4);
  });
});
