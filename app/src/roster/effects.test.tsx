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
import { AddEffectSheet, EffectRollSheet } from './EffectSheets.tsx';
import { Detail, type UnitActs } from './Detail.tsx';
import { rosterView, unitRow } from './view.ts';
import { WarbandMarks } from './WarbandEffects.tsx';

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

const atRound = (s: core.WarbandState, round: number): core.WarbandState => ({
  ...s,
  campaign: { ...s.campaign, round },
});
const card = (s: core.WarbandState, uid: number) =>
  render(
    <MemoryRouter>
      <Detail
        u={view(s, uid)}
        tab="skills"
        acts={{ addEffect: vi.fn(), rollEffect: vi.fn(), removeEffect: vi.fn(), chaos: [] } as unknown as UnitActs}
      />
    </MemoryRouter>,
  );
const section = () => screen.getByRole('heading', { name: 'Lasting effects' }).closest('section')!;
const give = (s: core.WarbandState, uid: number, key: string) =>
  core.addEffect(ctx(s), { kind: 'model', uid }, { key });
const roll = (s: core.WarbandState, value: number, passTo?: string) => {
  const line = core.effectTestsDue(ctx(s), core.pbRound(ctx(s)))[0]!;
  return core.resolveEffectRoll(ctx(s), core.pbRound(ctx(s)), line.id, {
    roll: { value: [value], by: 'entered' },
    ...(passTo ? { passTo } : {}),
  });
};

describe('an effect on the card is short', () => {
  it('keeps the rule in the bubble of its name', async () => {
    const { s, uid } = captain();
    card(give(s, uid, 'nurgles-rot'), uid);
    expect(screen.queryByText(/deadly contagion/)).toBeNull();
    await userEvent.click(within(section()).getByRole('button', { name: "Nurgle's Rot" }));
    expect(screen.getByRole('tooltip').textContent).toMatch(/deadly contagion/);
  });

  it('says that a test is due, and after the roll when the next one is', () => {
    const { s, uid } = captain();
    const rot = give(atRound(s, 1), uid, 'nurgles-rot');
    card(rot, uid);
    expect(within(section()).getByText('Test due before the next battle')).toBeTruthy();
    cleanup();
    card(roll(rot, 5), uid);
    expect(within(section()).getByText('Rolled after battle 1 · next roll after battle 2')).toBeTruthy();
  });

  it('counts the roll before the first battle', () => {
    const { s, uid } = captain();
    card(roll(give(atRound(s, 0), uid, 'nurgles-rot'), 2), uid);
    expect(within(section()).getByText('Rolled before the first battle · next roll after battle 1')).toBeTruthy();
  });

  it('says so when there was nothing to roll', () => {
    const { s, uid } = captain();
    const wolf = give(atRound(s, 1), uid, 'lycanthropy');
    card(wolf, uid);
    expect(within(section()).getByText('Test due after the battle')).toBeTruthy();
    cleanup();
    const line = core.effectTestsDue(ctx(wolf), 1)[0]!;
    card(core.resolveEffectRoll(ctx(wolf), 1, line.id, { no: true }), uid);
    expect(within(section()).getByText('No roll after battle 1 · next one after battle 2')).toBeTruthy();
  });

  it('tells a warrior who caught it when his first roll is', () => {
    const { s, uid } = captain();
    const other = rosterView(data, s).heroes[1]!.uid;
    const rot = give(atRound(s, 1), uid, 'nurgles-rot');
    card(roll(rot, 6, `m:${other}`), other);
    expect(within(section()).getByText('Caught after battle 1 · first roll after battle 2')).toBeTruthy();
  });

  it('has no status line without a test', () => {
    const { s, uid } = captain();
    card(give(s, uid, 'mandrake-root'), uid);
    expect(within(section()).queryByText(/roll|due/i)).toBeNull();
  });

  it('shows the latest thing that happened and puts the older ones away', () => {
    const { s, uid } = captain();
    const first = roll(give(atRound(s, 1), uid, 'nurgles-rot'), 2);
    const second = roll(atRound(first, 2), 1);
    card(second, uid);
    const lines = () => within(section()).getAllByText(/^Battle \d:/);
    expect(
      lines()
        .filter((l) => !l.closest('details'))
        .map((l) => l.textContent),
    ).toEqual(['Battle 2: Test passed (rolled 1).']);
    const older = within(section()).getByText('History (1)').closest('details')!;
    expect(older.open).toBe(false);
    expect(within(older).getByText('Battle 1: Test passed (rolled 2).')).toBeTruthy();
  });

  it('writes the same side effect taken twice as ×2', () => {
    const { s, uid } = captain();
    card(give(give(s, uid, 'mandrake-root'), uid, 'mandrake-root'), uid);
    const list = within(section()).getByRole('list', { name: /^Lasting effects of/ });
    expect(within(list).getByText('×2')).toBeTruthy();
    expect(within(list).getByText('T −2')).toBeTruthy();
  });

  it('is only the heading and the button when there is nothing', () => {
    const { s, uid } = captain();
    card(s, uid);
    expect(section().textContent).toBe('Lasting effects+ Add effect');
  });
});

describe('the roll sheet', () => {
  function Host({ s, lineId, onSettle }: { s: core.WarbandState; lineId: string; onSettle: () => void }) {
    const { ref, open, close } = useSheet('effect-roll');
    return (
      <>
        <button type="button" onClick={open}>
          Open
        </button>
        <EffectRollSheet dialogRef={ref} close={close} ctx={ctx(s)} lineId={lineId} onSettle={onSettle} />
      </>
    );
  }

  it('folds the rule away and says what the roll will do before it is settled', async () => {
    const { s, uid } = captain();
    const rot = give(s, uid, 'nurgles-rot');
    const onSettle = vi.fn();
    render(<Host s={rot} lineId={core.effectTestsDue(ctx(rot), core.pbRound(ctx(rot)))[0]!.id} onSettle={onSettle} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByText(/deadly contagion/).closest('details')!.open).toBe(false);
    expect(screen.getByText(/tests on Toughness/)).toBeTruthy();
    await userEvent.type(screen.getByRole('textbox', { name: 'D6' }), '5');
    const outcome = screen.getByText('Toughness test failed (rolled 5): T −1.');
    expect(outcome.closest('[aria-live="polite"]')).not.toBeNull();
    expect(onSettle).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByRole('textbox', { name: 'D6' }));
    expect(screen.queryByText(/test failed/)).toBeNull();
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

  it('asks how long a player’s own lasts and which special rules it brings', async () => {
    const { s, uid } = captain();
    const onAdd = vi.fn();
    render(<Host s={s} uid={uid} onAdd={onAdd} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    await userEvent.click(screen.getByRole('button', { name: /^Own effect/ }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Giggle Juice');
    const lasts = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Lasts' });
    expect([...lasts.options].map((o) => o.text)).toEqual([
      'Until it is removed',
      'Next battle only',
      'A number of battles',
    ]);
    expect(screen.queryByRole('group', { name: 'Battles' })).toBeNull();
    await userEvent.selectOptions(lasts, 'A number of battles');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'One battle less' }).disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'One battle more' }));
    const rules = within(screen.getByRole('group', { name: 'Special rules' }));
    expect(rules.getAllByRole('checkbox')).toHaveLength(4);
    for (const t of ['Stupidity', 'Hatred', 'Hatred']) await userEvent.click(rules.getByRole('checkbox', { name: t }));
    await userEvent.click(screen.getByRole('button', { name: 'Add it' }));
    await waitFor(() =>
      expect(onAdd).toHaveBeenCalledWith(
        { kind: 'model', uid },
        expect.objectContaining({ name: 'Giggle Juice', lasts: 3, traits: ['Stupidity'] }),
        'Giggle Juice',
      ),
    );
  });
});

describe('an effect with a time and special rules', () => {
  const drugged = (lasts: number, round = 1) => {
    const { s, uid } = captain();
    const on = core.setCampaignOn(ctx(atRound(s, round)), true);
    const input: core.EffectInput = { key: 'custom', name: 'Drugged', mod: { T: -1 }, lasts, traits: ['Stupidity'] };
    return { s: core.addEffect(ctx(on), { kind: 'model', uid }, input), uid };
  };
  const status = (s: core.WarbandState, uid: number, free = false) =>
    rosterView(data, s, free).heroes.find((h) => h.uid === uid)!.effects[0]!.status;

  it('shows the special rule on the row and explains it behind the name', async () => {
    const { s, uid } = drugged(1);
    expect(unitRow(view(s, uid)).chips).toContainEqual({ label: 'Drugged (T −1, Stupidity)', tone: 'danger' });
    card(s, uid);
    await userEvent.click(within(section()).getByRole('button', { name: 'Drugged' }));
    expect(screen.getByRole('tooltip').textContent).toContain('Leadership test at the start of the turn');
  });

  it('says how long it still lasts', () => {
    const { s, uid } = drugged(2);
    expect(status(s, uid)).toBe('Ends after 2 more battles');
    const fight = (x: core.WarbandState, round: number) =>
      core.addBattle(ctx(atRound(x, round)), { round, outcome: 'Defeat' });
    const one = fight(s, 2);
    expect(status(one, uid)).toBe('Ends after the next battle');
    expect(status(fight(one, 3), uid)).toBe('Ends when the experience for this battle is granted');
  });

  it('is ended by the player outside a campaign, where no battle is counted', () => {
    const { s, uid } = drugged(1);
    expect([status(s, uid, true), status(drugged(3).s, uid, true)]).toEqual([
      'For the next battle only',
      'For 3 battles',
    ]);
    const free = rosterView(data, s, true).heroes.find((h) => h.uid === uid)!;
    const removeEffect = vi.fn();
    render(
      <MemoryRouter>
        <Detail u={free} tab="skills" acts={{ removeEffect, chaos: [] } as unknown as UnitActs} />
      </MemoryRouter>,
    );
    screen.getByRole('button', { name: `Ended: Drugged of ${free.name}` }).click();
    expect(removeEffect).toHaveBeenCalledWith(free.effects[0]!.id);
    expect(screen.queryByRole('button', { name: /^Remove Drugged/ })).toBeNull();
  });

  it('on the whole warband too', () => {
    const { s } = drugged(1);
    const cursed = core.addEffect(ctx(s), { kind: 'warband' }, { key: 'custom', name: 'Ill omen', lasts: 1 });
    const marks = (free?: boolean) =>
      render(<WarbandMarks ctx={ctx(cursed)} onAdd={vi.fn()} onRemove={vi.fn()} free={free} />);
    marks();
    expect(screen.getByText('Ends after the next battle')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove Ill omen', hidden: true }).textContent).toBe('Remove');
    cleanup();
    marks(true);
    expect(screen.getByText('For the next battle only')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ended: Ill omen', hidden: true }).textContent).toBe('Ended');
  });
});
