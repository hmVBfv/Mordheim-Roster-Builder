/* Lasting effects on the card (Rob, 27.12.2026): their rule, what they changed and the profile that follows; the sheets to add one and to roll
   the one that is due. */
import * as core from '@mordheim/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { useSheet } from '../ui/useSheet.ts';
import { AddEffectSheet } from './EffectSheets.tsx';
import { Detail, type UnitActs } from './Detail.tsx';
import { rosterView, unitRow } from './view.ts';

const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
polyfillDialog();
afterEach(cleanup);

const captain = () => {
  const s = sampleSave();
  return { s, uid: rosterView(data, s).heroes[0]!.uid };
};
const view = (s: core.WarbandState, uid: number) => rosterView(data, s).heroes.find((h) => h.uid === uid)!;
const cell = (s: core.WarbandState, uid: number, key: string) => view(s, uid).stats.find((c) => c.key === key)!;

describe('a warrior with Nurgle’s Rot', () => {
  const rot = () => {
    const { s, uid } = captain();
    return { s: core.addEffect(ctx(s), { kind: 'model', uid }, { key: 'nurgles-rot' }), uid };
  };

  it('shows the effect on the closed row and the card, and offers the roll before the next battle', async () => {
    const { s, uid } = rot();
    const u = view(s, uid);
    expect(unitRow(u).chips.map((c) => c.label)).toContain("Nurgle's Rot");
    const rollEffect = vi.fn();
    const removeEffect = vi.fn();
    render(
      <MemoryRouter>
        <Detail u={u} tab="skills" acts={{ rollEffect, removeEffect, chaos: [] } as unknown as UnitActs} />
      </MemoryRouter>,
    );
    const list = screen.getByRole('list', { name: `Lasting effects of ${u.name}` });
    expect(within(list).getByText("Nurgle's Rot")).toBeTruthy();
    await userEvent.click(within(list).getByRole('button', { name: "Roll for Nurgle's Rot" }));
    expect(rollEffect).toHaveBeenCalledWith(`effect:${u.effects[0]!.id}`);
    await userEvent.click(within(list).getByRole('button', { name: `Remove Nurgle's Rot from ${u.name}` }));
    expect(removeEffect).toHaveBeenCalledWith(u.effects[0]!.id);
  });

  it('has a lower Toughness in his profile once the roll is failed, in red', () => {
    const { s, uid } = rot();
    const before = Number(cell(s, uid, 'T').value);
    const id = `effect:${view(s, uid).effects[0]!.id}`;
    const after = core.resolveEffectRoll(ctx(s), core.pbRound(ctx(s)), id, { roll: { value: [5], by: 'entered' } });
    expect(cell(after, uid, 'T')).toMatchObject({ value: String(before - 1), tone: 'worse' });
    expect(view(after, uid).effects[0]).toMatchObject({ change: 'T −1', bad: true, due: null });
  });

  it('shows on the overview too once there is something, but the way to add one stands with the skills', () => {
    const { s, uid } = rot();
    render(
      <MemoryRouter>
        <Detail u={view(s, uid)} tab="overview" acts={{ addEffect: vi.fn() } as unknown as UnitActs} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Lasting effects' })).toBeTruthy();
  });
});

describe('adding an effect', () => {
  function Host({
    s,
    uid,
    onAdd,
  }: {
    s: core.WarbandState;
    uid: number;
    onAdd: (target: core.EffectTarget, input: core.EffectInput, label: string) => void;
  }) {
    const { ref, open, close } = useSheet('effect');
    return (
      <>
        <button type="button" onClick={open}>
          Open
        </button>
        <AddEffectSheet
          dialogRef={ref}
          close={close}
          ctx={ctx(s)}
          who={{ kind: 'model', uid, name: 'Ulrich', men: [], key: 1 }}
          onAdd={onAdd}
        />
      </>
    );
  }

  it('takes one from the catalogue, or a player’s own with its profile changes', async () => {
    const { s, uid } = captain();
    const onAdd = vi.fn();
    render(<Host s={s} uid={uid} onAdd={onAdd} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    await userEvent.click(screen.getByRole('button', { name: /^Own effect/ }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add it' }).disabled).toBe(true);
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Curse of the Well');
    await userEvent.click(screen.getByRole('button', { name: 'BS: one less' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add it' }));
    // the sheet closes first, then it is added
    await waitFor(() =>
      expect(onAdd).toHaveBeenCalledWith(
        { kind: 'model', uid },
        expect.objectContaining({ key: 'custom', name: 'Curse of the Well', mod: expect.objectContaining({ BS: -1 }) }),
        'Curse of the Well',
      ),
    );
  });
});
