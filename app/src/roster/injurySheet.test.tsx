/* A henchman can be written off as dead without a roll: "Out of action for good" (report of 4.11.2026). The Heroes had it; the D6 sheet is the
   henchmen's way, with the die already on 1 and the man to pick. */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { coarsePointer } from '../test/coarse.ts';
import { polyfillDialog } from '../test/dialog.ts';
import type { InjuryEnv } from './injury.ts';
import { InjurySheet, nameTheMan, type InjuryFor } from './InjurySheet.tsx';

beforeAll(polyfillDialog);
afterEach(cleanup);

const men = [
  { i: 0, name: 'Otto' },
  { i: 1, name: 'Warrior 2' },
];

function open(who: InjuryFor) {
  const onApply = vi.fn();
  const ref = { current: null } as React.RefObject<HTMLDialogElement | null>;
  render(<InjurySheet dialogRef={ref} close={(after) => after?.()} who={{ ...who, key: 1 }} onApply={onApply} />);
  return { d: within(document.querySelector('dialog')!), onApply };
}

describe('a henchman out of action for good', () => {
  it('has the die on 1, names the heading, asks who, and writes the man off as dead', async () => {
    const { d, onApply } = open({ kind: 'hench', uid: 7, name: 'Warriors', men, dice: '1' });
    expect(d.getByRole('heading', { name: 'Out of action for good · Warriors', hidden: true })).toBeTruthy();
    expect((d.getByRole('textbox', { name: 'D6 as rolled', hidden: true }) as HTMLInputElement).value).toBe('1');
    const user = userEvent.setup();
    await user.click(d.getByRole('button', { name: 'Warrior 2', hidden: true }));
    await user.click(d.getByRole('button', { name: 'Apply', hidden: true }));
    expect(onApply).toHaveBeenCalledWith({ d6: 1, member: 1 }, expect.stringMatching(/Warrior 2 is dead/));
  });

  it('is the ordinary roll without the preset: empty die, "Out of action" heading', () => {
    const { d } = open({ kind: 'hench', uid: 7, name: 'Warriors', men });
    expect(d.getByRole('heading', { name: 'Out of action · Warriors', hidden: true })).toBeTruthy();
    expect((d.getByRole('textbox', { name: 'D6 as rolled', hidden: true }) as HTMLInputElement).value).toBe('');
    expect(screen.queryByText(/mistake/)).toBeNull();
  });
});

describe('a row of the protocol', () => {
  it('has the man it names picked already', async () => {
    nameTheMan('Warrior 2');
    const { d, onApply } = open({ kind: 'hench', uid: 7, name: 'Warriors', men });
    expect(d.getByRole('button', { name: 'Warrior 2', hidden: true }).getAttribute('aria-pressed')).toBe('true');
    const user = userEvent.setup();
    await user.type(d.getByRole('textbox', { name: 'D6 as rolled', hidden: true }), '2');
    await user.click(d.getByRole('button', { name: 'Apply', hidden: true }));
    expect(onApply).toHaveBeenCalledWith({ d6: 2, member: 1 }, expect.stringMatching(/Warrior 2 is dead/));
    // and only that sheet: the next one starts with the first man
    cleanup();
    const next = open({ kind: 'hench', uid: 7, name: 'Warriors', men });
    expect(next.d.getByRole('button', { name: 'Otto', hidden: true }).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('under the Curse of the faeries', () => {
  it('rolls the die twice, takes the lower one and says so', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValueOnce(0.9).mockReturnValueOnce(0.1);
    const ref = { current: null } as React.RefObject<HTMLDialogElement | null>;
    render(
      <InjurySheet
        dialogRef={ref}
        close={(after) => after?.()}
        who={{ kind: 'hench', uid: 7, name: 'Warriors', men, key: 1 }}
        onApply={() => {}}
        twice
      />,
    );
    const d = within(document.querySelector('dialog')!);
    await userEvent.click(d.getByRole('button', { name: 'Roll the die', hidden: true }));
    expect((d.getByRole('textbox', { name: 'D6 as rolled', hidden: true }) as HTMLInputElement).value).toBe('1');
    expect(d.getByText(/the lower one counts\. Rolled 6 and 1\./)).toBeTruthy();
    random.mockRestore();
  });
});

/* T10: every die of the sheets is a DieInput – six keys under a finger, a field with a mouse. The D66 of a Hero is two of them, tens and
   units, and the sheet still keeps it as the two digits it always did. */
const env: InjuryEnv = {
  districts: { gaol: false, amphitheatre: false, morr: false, sigmar: false },
  pegLeg: false,
  attacker: null,
  oneEye: false,
};
const hero: InjuryFor = { kind: 'hero', uid: 1, name: 'Magda', env, by: null };

const group = (d: ReturnType<typeof within>, name: string) => within(d.getByRole('group', { name, hidden: true }));
const key = (scope: ReturnType<typeof within>, die: string, n: number) =>
  within(scope.getByRole('radiogroup', { name: die, hidden: true })).getByRole('radio', {
    name: String(n),
    hidden: true,
  });

describe('with a finger', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('a D66 is two dice of six keys, tens and units, and needs both', async () => {
    coarsePointer();
    const user = userEvent.setup();
    const { d, onApply } = open(hero);
    expect(d.queryByRole('textbox', { hidden: true })).toBeNull();
    const roll = group(d, 'D66 as rolled');
    const apply = d.getByRole('button', { name: 'Apply', hidden: true }) as HTMLButtonElement;
    // the units first: not a number yet, and not taken for the tens
    await user.click(key(roll, 'Units', 6));
    expect(apply.disabled).toBe(true);
    expect(key(roll, 'Units', 6).getAttribute('aria-checked')).toBe('true');
    expect(key(roll, 'Tens', 6).getAttribute('aria-checked')).toBe('false');
    await user.click(key(roll, 'Tens', 2));
    expect(d.getByRole('heading', { name: /^26 ·/, hidden: true })).toBeTruthy();
    expect(apply.disabled).toBe(false);
    // a tap on the chosen key empties the die, and the other one stays where it is
    await user.click(key(roll, 'Tens', 2));
    expect(apply.disabled).toBe(true);
    expect(key(roll, 'Units', 6).getAttribute('aria-checked')).toBe('true');
    await user.click(key(roll, 'Tens', 4));
    await user.click(apply);
    expect(onApply).toHaveBeenCalledWith({ hero: expect.objectContaining({ code: '41-55' }) }, expect.any(String));
  });

  it('“Roll the dice” fills both dice', async () => {
    coarsePointer();
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.5).mockReturnValueOnce(0.9); // 4 and 6
    const { d } = open(hero);
    await userEvent.click(d.getByRole('button', { name: 'Roll the dice', hidden: true }));
    const roll = group(d, 'D66 as rolled');
    expect(key(roll, 'Tens', 4).getAttribute('aria-checked')).toBe('true');
    expect(key(roll, 'Units', 6).getAttribute('aria-checked')).toBe('true');
    vi.restoreAllMocks();
  });

  it('a further result of Multiple Injuries has two dice of its own', async () => {
    coarsePointer();
    const user = userEvent.setup();
    const { d } = open({ ...hero, dice: '16' });
    // one die of six keys in a row, like every D6 (#289); a second tap on the chosen one keeps what was entered
    const more = within(d.getByRole('radiogroup', { name: 'D6: how many more', hidden: true }));
    expect(more.getAllByRole('radio', { hidden: true })).toHaveLength(6);
    await user.click(more.getByRole('radio', { name: '2', hidden: true }));
    const first = group(d, 'Further result 1, D66');
    await user.click(key(first, 'Tens', 2));
    await user.click(key(first, 'Units', 2));
    expect(key(group(d, 'Further result 2, D66'), 'Tens', 2).getAttribute('aria-checked')).toBe('false');
    expect(key(group(d, 'D66 as rolled'), 'Units', 6).getAttribute('aria-checked')).toBe('true');
    expect(key(group(d, 'D66 as rolled'), 'Units', 2).getAttribute('aria-checked')).toBe('false');
  });

  it('the D6 of a Henchman is one die of six keys', async () => {
    coarsePointer();
    const user = userEvent.setup();
    const { d, onApply } = open({ kind: 'hench', uid: 7, name: 'Warriors', men });
    expect(d.queryByRole('textbox', { hidden: true })).toBeNull();
    await user.click(key(d, 'D6 as rolled', 2));
    await user.click(d.getByRole('button', { name: 'Apply', hidden: true }));
    expect(onApply).toHaveBeenCalledWith({ d6: 2, member: 0 }, expect.stringMatching(/Otto is dead/));
  });
});

describe('with a mouse', () => {
  it('two fields for a D66: a digit moves on, so typing both is as before', async () => {
    const user = userEvent.setup();
    const { d, onApply } = open(hero);
    const roll = group(d, 'D66 as rolled');
    await user.type(roll.getByRole('textbox', { name: 'Tens', hidden: true }), '45');
    expect((roll.getByRole('textbox', { name: 'Units', hidden: true }) as HTMLInputElement).value).toBe('5');
    await user.click(d.getByRole('button', { name: 'Apply', hidden: true }));
    expect(onApply).toHaveBeenCalledWith({ hero: expect.objectContaining({ code: '41-55' }) }, expect.any(String));
  });

  it('Backspace in the empty units goes back to the tens', async () => {
    const user = userEvent.setup();
    const { d } = open(hero);
    const roll = group(d, 'D66 as rolled');
    const tens = roll.getByRole('textbox', { name: 'Tens', hidden: true }) as HTMLInputElement;
    await user.type(tens, '4');
    await user.keyboard('{Backspace}');
    expect(document.activeElement).toBe(tens);
    expect(tens.value).toBe('4');
  });
});
