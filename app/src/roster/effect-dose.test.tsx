/* The roll after a drug: a ticked box says that the dose is used up, and the player may untick it. */
import * as core from '@mordheim/core';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { useSheet } from '../ui/useSheet.ts';
import { EffectRollSheet } from './EffectSheets.tsx';
import { rosterView } from './view.ts';

const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
polyfillDialog();
afterEach(cleanup);

/** The sample warband after its first battle, its first hero with a Mandrake Root in his gear. */
function drugged(root = 1) {
  const s = sampleSave();
  const uid = rosterView(data, s).heroes[0]!.uid;
  const snapshot = {
    ...s,
    models: s.models.map((m) => (m.uid === uid ? { ...m, eq: { ...m.eq, Alraunenwurzel: 1 } } : m)),
  };
  return {
    s: {
      ...snapshot,
      campaign: { ...s.campaign, round: 1, snapshots: { '0': { state: snapshot } } },
      models: snapshot.models.map((m) => (m.uid === uid ? { ...m, eq: { ...m.eq, Alraunenwurzel: root } } : m)),
    } as core.WarbandState,
    uid,
  };
}

function Host({ s, uid, onSettle }: { s: core.WarbandState; uid: number; onSettle: (...a: unknown[]) => void }) {
  const { ref, open, close } = useSheet('effect-roll');
  return (
    <>
      <button type="button" onClick={open}>
        Open
      </button>
      <EffectRollSheet
        dialogRef={ref}
        close={close}
        ctx={ctx(s)}
        lineId={`drug:mandrake-root:m:${uid}`}
        onSettle={onSettle}
      />
    </>
  );
}

async function open(root?: number) {
  const { s, uid } = drugged(root);
  const onSettle = vi.fn();
  render(<Host s={s} uid={uid} onSettle={onSettle} />);
  await userEvent.click(screen.getByRole('button', { name: 'Open' }));
  const box = () => screen.queryByRole('checkbox', { name: 'The dose is used up' }) as HTMLInputElement | null;
  const type = async () => {
    await userEvent.type(screen.getByRole('textbox', { name: '2D6, die 1' }), '3');
    await userEvent.type(screen.getByRole('textbox', { name: '2D6, die 2' }), '4');
  };
  const settle = () => userEvent.click(screen.getByRole('button', { name: 'Settle it' }));
  return { onSettle, box, type, settle };
}

describe('the roll after a drug', () => {
  it('uses up the dose, ticked as soon as he has taken it', async () => {
    const { onSettle, box, type, settle } = await open();
    expect(box()).toBeNull();
    await type();
    expect(box()!.checked).toBe(true);
    await settle();
    await vi.waitFor(() => expect(onSettle).toHaveBeenCalled());
    expect(onSettle.mock.calls[0]![2]).not.toHaveProperty('keepDose');
  });

  it('keeps the dose when the box is unticked', async () => {
    const { onSettle, box, type, settle } = await open();
    await type();
    await userEvent.click(box()!);
    await settle();
    await vi.waitFor(() => expect(onSettle).toHaveBeenCalled());
    expect(onSettle.mock.calls[0]![2]).toMatchObject({ keepDose: true });
  });

  it('asks nothing about a dose that is no longer in his gear', async () => {
    const { box, type } = await open(0);
    await type();
    expect(box()).toBeNull();
  });
});
