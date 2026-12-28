/* Hired Swords and Dramatis Personae at the table and after it (S3): picked in the battle's protocol, rolled for with a D6 in the aftermath,
   and in the experience table with the rest. */
import * as core from '@mordheim/core';
import type { WarbandState } from '@mordheim/core';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { BattleView, Entry, Side } from '../battle/api.ts';
import { keyOf, warriorsOf } from '../battle/sides.ts';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { ExperienceStep } from './ExperienceStep.tsx';
import { Steps } from './Steps.tsx';
import { takeOverBattle } from './takeover.ts';
import { aftermathView, rollHireCasualty } from './view.ts';

beforeAll(polyfillDialog);
afterEach(() => cleanup());

const ME = 'w-me',
  SK = 'w-them',
  T = '2026-12-28T20:00:00.000Z';
const ctx = (s: WarbandState) => core.ctxOf(data, s);

/** The sample warband with a Halfling Scout and a Dramatis Persona. */
function save(): WarbandState {
  const s = core.hireHS(ctx(sampleSave()), 'halfling', 'hs1');
  return core.hireDP(ctx(s), 'aenur', 'dp1');
}
const DP = data.DRAMATIS.aenur!.name;
const side = (name: string): Side => warriorsOf(data, save(), ME).find((p) => p.label === name)!.side;
let n = 0;
const cas = (victim: Side, attacker: Side | null): Entry => ({
  id: `e${++n}`,
  turn: 2,
  kind: 'casualty',
  payload: { victim, attacker, note: '' },
  author: 'Anna',
  createdAt: T,
  updatedAt: T,
});
const battle = (entries: Entry[]): BattleView => ({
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
    {
      warbandId: SK,
      name: 'Them',
      wbType: 'skaven',
      wbName: 'Skaven',
      playerId: 'u2',
      player: 'Ben',
      outcome: 'defeat',
      revBefore: 1,
    },
  ],
  entries,
  proposals: [],
});
const taken = () =>
  takeOverBattle(
    data,
    save(),
    battle([
      cas(side('Halfling Scout'), { warbandId: SK, uid: 7, idx: 0, name: 'Skritch', grade: 'hero', wb: 'skaven' }),
      cas(side(DP), null),
    ]),
    ME,
    '2026-12-28',
  );
const scout = (s: WarbandState) => (s.hired ?? []).find((h) => h.uid === 'hs1');

describe('a Hired Sword in the protocol', () => {
  it('can be picked, as can a Dramatis Persona, and a recorded one shows in the form again', () => {
    const picks = warriorsOf(data, save(), ME);
    for (const name of ['Halfling Scout', DP]) {
      const p = picks.find((x) => x.label === name)!;
      expect(p.side).toEqual({ warbandId: ME, name, grade: 'hench', wb: 'merc' });
      expect(keyOf(p.side)).toBe(p.key);
    }
  });

  it('is ours in the aftermath: the Hired Sword rolls, a Dramatis Persona goes by rules of his own', () => {
    const a = aftermathView(data, taken(), 'b-1')!;
    expect(a.casualties.map((c) => [c.name, c.ours, c.open, !!c.noRoll])).toEqual([
      ['Halfling Scout', true, true, false],
      [DP, true, false, true],
    ]);
    expect(a.toRoll).toBe(1);
  });

  it('D6 1–2: he is gone and the record closed; 3–6: he stays', () => {
    const s = taken();
    const id = aftermathView(data, s, 'b-1')!.casualties[0]!.id;
    const fine = rollHireCasualty(data, ctx(s), id, 3);
    expect(scout(fine)).toBeTruthy();
    expect(aftermathView(data, fine, 'b-1')!.casualties[0]).toMatchObject({ result: 'recovered', open: false });
    const gone = rollHireCasualty(data, ctx(s), id, 2);
    expect(scout(gone)).toBeUndefined();
    expect(aftermathView(data, gone, 'b-1')!.casualties[0]).toMatchObject({ result: 'dead', ours: true, open: false });
  });
});

/** The same battle with a Human Scout in the Halfling Scout's place: his entry takes him on 1–3. */
const humanScout = (): WarbandState => {
  const s = taken();
  return { ...s, hired: s.hired!.map((h) => ({ ...h, key: 'humanscout' })) };
};

function Harness({ step, start = taken }: { step: 'injuries' | 'experience'; start?: () => WarbandState }) {
  const [s, setS] = useState(start);
  const a = aftermathView(data, s, 'b-1')!;
  const acts = {
    ctx: ctx(s),
    underdog: null,
    edit: (f: (c: core.Ctx) => WarbandState) => setS(f(ctx(s))),
    roll: () => {},
  };
  return (
    <MemoryRouter>
      {step === 'injuries' ? (
        <Steps a={a} data={data} wid={ME} acts={acts} opened="injuries" onOpen={() => {}} />
      ) : (
        <ExperienceStep a={a} data={data} underdog={null} rosterLink="/x" acts={acts} />
      )}
      <output data-testid="scout">{JSON.stringify(scout(s) ?? null)}</output>
    </MemoryRouter>
  );
}

describe('the aftermath screen', () => {
  it('rolls a Hired Sword’s D6 from the casualty table', async () => {
    const user = userEvent.setup();
    render(<Harness step="injuries" />);
    await user.click(screen.getByRole('button', { name: 'Roll for Halfling Scout' }));
    const dlg = screen.getByRole('textbox', { name: 'D6 as rolled', hidden: true }).closest('dialog')!;
    await user.type(within(dlg).getByRole('textbox', { name: 'D6 as rolled', hidden: true }), '1');
    await user.click(within(dlg).getByRole('button', { name: 'Apply', hidden: true }));
    expect(await screen.findByText('null')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Roll for Halfling Scout' })).toBeNull();
  });

  it('asks for a Human Scout’s own range: a 3 takes him', async () => {
    const user = userEvent.setup();
    render(<Harness step="injuries" start={humanScout} />);
    await user.click(screen.getByRole('button', { name: 'Roll for Halfling Scout' }));
    const dlg = screen.getByRole('textbox', { name: 'D6 as rolled', hidden: true }).closest('dialog')!;
    expect(dlg.textContent).toContain('1–3 he is dead, 4–6 he fights on. This range is his own.');
    await user.type(within(dlg).getByRole('textbox', { name: 'D6 as rolled', hidden: true }), '3');
    expect(dlg.textContent).toContain('is dead and gone with his equipment');
    await user.click(within(dlg).getByRole('button', { name: 'Apply', hidden: true }));
    expect(await screen.findByText('null')).toBeTruthy();
    // the record's own codes are the Henchman's: the table does not show them for him
    expect(screen.queryByRole('cell', { name: '1-2' })).toBeNull();
  });

  it('has a line for him in the experience table, with a scenario point, and writes it', async () => {
    const user = userEvent.setup();
    render(<Harness step="experience" />);
    const table = screen.getByRole('table', { name: 'Experience of the battle' });
    expect(within(table).getByRole('row', { name: /Halfling Scout/ })).toBeTruthy();
    expect(within(table).queryByRole('row', { name: new RegExp(DP) })).toBeNull();
    await user.type(screen.getByLabelText('What for'), 'held the gate');
    await user.type(screen.getByLabelText('Scenario points for Halfling Scout'), '1');
    await user.click(screen.getByRole('button', { name: 'Grant and write onto the roster' }));
    expect(JSON.parse(screen.getByTestId('scout').textContent!)).toMatchObject({ exp: 2 });
    // 2 experience: his first advance is offered, as on the roster
    expect(screen.getByRole('button', { name: 'Advance Halfling Scout' })).toBeTruthy();
  });
});
