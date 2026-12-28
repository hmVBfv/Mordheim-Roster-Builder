/* The sheet that adds a lasting effect: a short list with the rule text on a tap, and a step of its own for the player's effect. */
import * as core from '@mordheim/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { useSheet } from '../ui/useSheet.ts';
import { AddEffectSheet, type EffectFor } from './EffectSheets.tsx';
import { rosterView } from './view.ts';

const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
polyfillDialog();
afterEach(cleanup);

const captain = () => {
  const s = sampleSave();
  return { s, uid: rosterView(data, s).heroes[0]!.uid };
};
const warrior = (uid: number): EffectFor => ({ kind: 'model', uid, name: 'Ulrich', men: [] });

function Host({
  s,
  who,
  onAdd,
}: {
  s: core.WarbandState;
  who: EffectFor;
  onAdd: (target: core.EffectTarget, input: core.EffectInput, label: string) => void;
}) {
  const { ref, open, close } = useSheet('effect');
  return (
    <>
      <button type="button" onClick={open}>
        Open
      </button>
      <AddEffectSheet dialogRef={ref} close={close} ctx={ctx(s)} who={{ ...who, key: 1 }} onAdd={onAdd} />
    </>
  );
}

async function openSheet(s: core.WarbandState, who: EffectFor, onAdd = vi.fn()) {
  render(<Host s={s} who={who} onAdd={onAdd} />);
  await userEvent.click(screen.getByRole('button', { name: 'Open' }));
  return onAdd;
}

const effects = () => screen.getByRole('list', { name: 'Effects' });
const own = async () => userEvent.click(screen.getByRole('button', { name: /^Own effect/ }));
const more = (k: string) => screen.getByRole<HTMLButtonElement>('button', { name: `${k}: one more` });
const less = (k: string) => screen.getByRole<HTMLButtonElement>('button', { name: `${k}: one less` });
const valueOf = (k: string) => within(screen.getByRole('group', { name: k })).getByRole('status').textContent;

describe('the list of effects', () => {
  it('stands short: the own one first, then a line each with what it changes or asks for', async () => {
    const { s, uid } = captain();
    await openSheet(s, warrior(uid));
    const rows = within(effects()).getAllByRole('button');
    // what only strikes a Sorcerer of the Chaos Dwarfs, a Liche or a wizard of another warband is left out
    const others = [
      'curse-of-stone',
      'liche-wound-lost',
      'liche-wound-gained',
      'spell-stupidity',
      'aberrantius-addiction',
    ];
    const defs = data.LASTING_EFFECTS.filter((d) => d.scope === 'warrior' && !others.includes(d.key));
    const names = () =>
      within(effects())
        .getAllByRole('button')
        .slice(1)
        .map((r) => r.querySelector('strong')!.textContent);
    const [usual, optional] = [defs.filter((d) => !d.optional), defs.filter((d) => d.optional)].map((l) =>
      l.map((d) => d.name),
    );
    expect(names()).toEqual([...usual!, 'From optional rules (3)']);
    expect(rows[0]!.textContent).toBe('Own effect…');
    const row = (name: string) => within(effects()).getByRole('button', { name: new RegExp(`^${name}`) });
    expect(row("Nurgle's Rot").textContent).toBe("Nurgle's Rot test before each battle");
    expect(row('Lycanthropy').textContent).toBe('Lycanthropy roll after the battle');
    expect(row('Mandrake Root').textContent).toBe('Mandrake Root side effect T −1');
    expect(row('Curse of the Old Crone').textContent).toBe('Curse of the Old Crone one value −1');
    expect(row('Addicted to Crimson Shade').textContent).toBe('Addicted to Crimson Shade ');
    for (const d of defs) expect(screen.queryByText(d.text)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Add / })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    // those of optional rules wait behind a line of their own
    await userEvent.click(row('From optional rules'));
    expect(names()).toEqual([...usual!, 'From optional rules (3)', ...optional!]);
    expect(row('Brain surgery: raving').textContent).toBe('Brain surgery: raving lunatic I −1, Fear');
    await userEvent.click(row('From optional rules'));
    expect(names()).toHaveLength(usual!.length + 1);
  });

  it('opens one entry at a time, with its rule and the way to add it', async () => {
    const { s, uid } = captain();
    const onAdd = await openSheet(s, warrior(uid));
    const text = (key: string) => data.LASTING_EFFECTS.find((d) => d.key === key)!.text;
    const shade = () => within(effects()).getByRole('button', { name: /^Crimson Shade side effect/ });
    const mandrake = () => within(effects()).getByRole('button', { name: /^Mandrake Root/ });

    await userEvent.click(shade());
    expect(shade().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(text('crimson-initiative'))).toBeTruthy();
    await userEvent.click(mandrake());
    expect(shade().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(text('crimson-initiative'))).toBeNull();
    expect(screen.getByText(text('mandrake-root'))).toBeTruthy();
    await userEvent.click(mandrake());
    expect(screen.queryByText(text('mandrake-root'))).toBeNull();

    await userEvent.click(shade());
    await userEvent.click(screen.getByRole('button', { name: 'Add Crimson Shade side effect' }));
    await waitFor(() =>
      expect(onAdd).toHaveBeenCalledWith(
        { kind: 'model', uid },
        { key: 'crimson-initiative' },
        'Crimson Shade side effect',
      ),
    );
  });

  it('asks which value the Old Crone has lowered, and offers none that is at 0', async () => {
    const { s: clean, uid } = captain();
    const bs = Number(
      core.effProfile(
        ctx(clean),
        clean.models.find((m) => m.uid === uid)!,
      )!.BS,
    );
    const none = { key: 'custom', name: 'Blind', mod: { BS: -bs } };
    const onAdd = await openSheet(core.addEffect(ctx(clean), { kind: 'model', uid }, none), warrior(uid));
    await userEvent.click(within(effects()).getByRole('button', { name: /^Curse of the Old Crone/ }));
    const add = screen.getByRole<HTMLButtonElement>('button', { name: 'Add Curse of the Old Crone' });
    expect(add.disabled).toBe(true);
    expect(screen.getByRole<HTMLOptionElement>('option', { name: 'BS' }).disabled).toBe(true);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Which value' }), 'WS');
    await userEvent.click(add);
    const input = { key: 'crone-curse', mod: { WS: -1 } };
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith({ kind: 'model', uid }, input, 'Curse of the Old Crone'));
  });

  it("shows a Vampire Nurgle's Rot with the reason he cannot catch it", async () => {
    let s = core.newWarband(data, 'undead');
    s = core.addUnit(ctx(s), 'vamp');
    await openSheet(s, warrior(s.models[0]!.uid));
    const rot = within(effects()).getByRole('button', { name: /^Nurgle's Rot/ });
    expect(rot.textContent).toContain('The Undead are immune.');
    await userEvent.click(rot);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: "Add Nurgle's Rot" }).disabled).toBe(true);
  });

  it('says on the closed line why one cannot be added', async () => {
    const { s: clean, uid } = captain();
    const s = core.addEffect(ctx(clean), { kind: 'model', uid }, { key: 'lycanthropy' });
    await openSheet(s, warrior(uid));
    const row = within(effects()).getByRole('button', { name: /^Lycanthropy/ });
    expect(row.textContent).toContain('He has it already.');
    await userEvent.click(row);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add Lycanthropy' }).disabled).toBe(true);
  });

  it('points to "Next battles" for a warrior who misses a battle, not for the warband', async () => {
    const { s, uid } = captain();
    await openSheet(s, warrior(uid));
    expect(screen.getByText(/“Next battles”/)).toBeTruthy();
    cleanup();
    await openSheet(s, { kind: 'warband', name: 'The warband' });
    expect(screen.queryByText(/“Next battles”/)).toBeNull();
  });
});

describe('a player’s own effect', () => {
  it('is a step of its own: the list is gone, the name has the focus, Back returns', async () => {
    const { s, uid } = captain();
    await openSheet(s, warrior(uid));
    await own();
    expect(screen.queryByRole('list', { name: 'Effects' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Name' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(effects()).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Own effect/ }));
  });

  it('counts its profile changes up and down, from −9 to +9', async () => {
    const { s, uid } = captain();
    const onAdd = await openSheet(s, warrior(uid));
    await own();
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Blessed');
    expect(valueOf('Ld')).toBe('0');
    for (let i = 0; i < 10; i++) await userEvent.click(more('Ld'));
    expect(valueOf('Ld')).toBe('+9');
    expect(more('Ld').disabled).toBe(true);
    for (let i = 0; i < 8; i++) await userEvent.click(less('Ld'));
    expect(valueOf('Ld')).toBe('+1');
    await userEvent.click(less('BS'));
    expect(valueOf('BS')).toBe('−1');
    await userEvent.click(screen.getByRole('button', { name: 'Add it' }));
    await waitFor(() =>
      expect(onAdd).toHaveBeenCalledWith(
        { kind: 'model', uid },
        expect.objectContaining({ key: 'custom', name: 'Blessed', mod: expect.objectContaining({ Ld: 1, BS: -1 }) }),
        'Blessed',
      ),
    );
  });

  it('takes no value of the profile below 0', async () => {
    const { s, uid } = captain();
    const t = Number(
      core.effProfile(
        ctx(s),
        s.models.find((m) => m.uid === uid)!,
      )!.T,
    );
    await openSheet(s, warrior(uid));
    await own();
    for (let i = 0; i < t; i++) await userEvent.click(less('T'));
    expect(valueOf('T')).toBe(`−${t}`);
    expect(less('T').disabled).toBe(true);
  });

  it('counts what his effects already took, and those of the men of a group', async () => {
    const uid = rosterView(data, sampleSave()).henchmen[0]!.uid;
    const s = sampleSave();
    s.models = s.models.map((m) => (m.uid === uid ? { ...m, qty: 2 } : m));
    const T = () =>
      Number(
        core.effProfile(
          ctx(s),
          s.models.find((m) => m.uid === uid)!,
        )!.T,
      );
    const hurt = core.addEffect(ctx(s), { kind: 'model', uid, man: 1 }, { key: 'custom', name: 'Ill', mod: { T: -2 } });
    const men = [0, 1].map((i) => ({ i, name: `Man ${i + 1}` }));
    await openSheet(hurt, { kind: 'model', uid, name: 'Group', men });
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Which man' }), '1');
    await own();
    for (let i = 0; i < T() - 2; i++) await userEvent.click(less('T'));
    expect(less('T').disabled).toBe(true);
    // the healthy man has two more to give; for the whole group the weakest man counts
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Which man' }), '0');
    expect(less('T').disabled).toBe(false);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Which man' }), 'all');
    expect(less('T').disabled).toBe(true);
    expect(valueOf('T')).toBe(`−${T() - 2}`);
  });

  it('has no profile changes for the warband', async () => {
    const { s } = captain();
    await openSheet(s, { kind: 'warband', name: 'The warband' });
    await own();
    expect(screen.queryByRole('group', { name: 'Ld' })).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add it' }).disabled).toBe(true);
  });
});
