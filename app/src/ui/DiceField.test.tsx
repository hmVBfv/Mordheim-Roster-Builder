/* Dice by hand (ADR 0032): a finger taps one of six keys instead of calling up the phone's keyboard; with a mouse the field stays,
   and the focus walks from die to die. */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiceField, DieInput } from './DiceField.tsx';

/** What the device says it has: a touch screen (a coarse pointer) or a mouse alone. */
function pointer(kind: 'coarse' | 'fine') {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: kind === 'coarse' && query === '(any-pointer: coarse)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

const calls: [string[], 'app' | undefined][] = [];

function Dice({ label, n }: { label: string; n: number }) {
  const [value, setValue] = useState<string[]>(Array<string>(n).fill(''));
  return (
    <DiceField
      label={label}
      n={n}
      value={value}
      onChange={(v, by) => {
        calls.push([v, by]);
        setValue(v);
      }}
    />
  );
}

function One() {
  const [value, setValue] = useState('');
  return <DieInput label="Merchant D6" value={value} onChange={setValue} />;
}

const keys = (name: string) => within(screen.getByRole('radiogroup', { name })).getAllByRole('radio');
const key = (name: string, k: number) =>
  within(screen.getByRole('radiogroup', { name })).getByRole('radio', { name: String(k) });
const checked = (name: string) =>
  keys(name)
    .filter((b) => b.getAttribute('aria-checked') === 'true')
    .map((b) => b.textContent);
const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;

afterEach(() => {
  cleanup();
  calls.length = 0;
  vi.unstubAllGlobals();
});

describe('with a finger', () => {
  it('gives each die six keys and no field', () => {
    pointer('coarse');
    render(<Dice label="2D6, die" n={2} />);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getAllByRole('radiogroup')).toHaveLength(2);
    expect(keys('2D6, die 1').map((b) => b.textContent)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(checked('2D6, die 1')).toEqual([]);
  });

  it('a tap enters the die as typed, a tap on the chosen key empties it', async () => {
    pointer('coarse');
    const user = userEvent.setup();
    render(<Dice label="2D6, die" n={2} />);
    await user.click(key('2D6, die 2', 4));
    expect(calls.at(-1)).toEqual([['', '4'], undefined]);
    expect(checked('2D6, die 2')).toEqual(['4']);
    expect(checked('2D6, die 1')).toEqual([]);
    await user.click(key('2D6, die 2', 4));
    expect(calls.at(-1)).toEqual([['', ''], undefined]);
    expect(checked('2D6, die 2')).toEqual([]);
  });

  it('still rolls here, and says so', async () => {
    pointer('coarse');
    const user = userEvent.setup();
    render(<Dice label="D6" n={1} />);
    await user.click(screen.getByRole('button', { name: 'Roll it here' }));
    const [value, by] = calls.at(-1)!;
    expect(by).toBe('app');
    expect(checked('D6')).toEqual(value);
  });

  it('is one stop for the Tab key, and the arrow keys walk the dice faces', async () => {
    pointer('coarse');
    const user = userEvent.setup();
    render(<Dice label="D6" n={1} />);
    await user.tab();
    expect(document.activeElement).toBe(key('D6', 1));
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(document.activeElement).toBe(key('D6', 3));
    expect(checked('D6')).toEqual(['3']);
    await user.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}');
    expect(checked('D6')).toEqual(['6']);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Roll it here' }));
  });

  it('a single die works on its own', async () => {
    pointer('coarse');
    const user = userEvent.setup();
    render(<One />);
    await user.click(key('Merchant D6', 6));
    expect(checked('Merchant D6')).toEqual(['6']);
  });
});

describe('with a mouse', () => {
  it('gives each die a field, which takes 1 to 6 only', async () => {
    pointer('fine');
    const user = userEvent.setup();
    render(<Dice label="D6" n={1} />);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    await user.type(field('D6'), '7');
    expect(field('D6').value).toBe('');
    await user.type(field('D6'), '5');
    expect(field('D6').value).toBe('5');
  });

  it('a valid die moves on to the next field, an invalid one stays', async () => {
    pointer('fine');
    const user = userEvent.setup();
    render(<Dice label="2D6, die" n={2} />);
    await user.click(field('2D6, die 1'));
    await user.keyboard('9');
    expect(document.activeElement).toBe(field('2D6, die 1'));
    await user.keyboard('36');
    expect(field('2D6, die 1').value).toBe('3');
    expect(field('2D6, die 2').value).toBe('6');
    expect(document.activeElement).toBe(field('2D6, die 2'));
  });

  it('Backspace in an empty field goes back and keeps what is there', async () => {
    pointer('fine');
    const user = userEvent.setup();
    render(<Dice label="2D6, die" n={2} />);
    await user.click(field('2D6, die 1'));
    await user.keyboard('3');
    await user.keyboard('{Backspace}');
    expect(document.activeElement).toBe(field('2D6, die 1'));
    expect(field('2D6, die 1').value).toBe('3');
    // the die it went back to is selected: a new number replaces it
    await user.keyboard('5');
    expect(field('2D6, die 1').value).toBe('5');
  });

  it('a full field to move on to is selected, so typing overwrites it', async () => {
    pointer('fine');
    const user = userEvent.setup();
    render(<Dice label="2D6, die" n={2} />);
    await user.click(field('2D6, die 2'));
    await user.keyboard('2');
    await user.click(field('2D6, die 1'));
    await user.keyboard('34');
    expect(field('2D6, die 2').value).toBe('4');
  });

  it('a single die works on its own', async () => {
    pointer('fine');
    const user = userEvent.setup();
    render(<One />);
    await user.type(field('Merchant D6'), '6');
    expect(field('Merchant D6').value).toBe('6');
  });
});
