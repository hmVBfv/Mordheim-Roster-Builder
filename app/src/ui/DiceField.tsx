/* Dice typed from the table or rolled here (ADR 0032: a roll says which). A finger gets six keys for each die instead of the
   phone's keyboard; with a mouse alone the field stays, and the focus walks on from die to die. */
import { useRef, useSyncExternalStore, type KeyboardEvent } from 'react';
import dice from './Dice.module.css';
import ui from './ui.module.css';

const rollDie = (): number => 1 + Math.floor(Math.random() * 6);
const FACES = ['1', '2', '3', '4', '5', '6'];

/** The dice as typed, once all of them are there: null until then. */
export function diceValues(value: string[], n: number): number[] | null {
  const x = value.slice(0, n).map((s) => (/^[1-6]$/.test(s) ? Number(s) : null));
  return x.length === n && x.every((k) => k !== null) ? (x as number[]) : null;
}

/* `any-pointer`: a touch screen counts also where a mouse or a pen is the main pointer */
const coarsePointer = () => (typeof matchMedia === 'function' ? matchMedia('(any-pointer: coarse)') : null);

function followPointer(changed: () => void) {
  const q = coarsePointer();
  q?.addEventListener('change', changed);
  return () => q?.removeEventListener('change', changed);
}

const useCoarse = (): boolean => useSyncExternalStore(followPointer, () => coarsePointer()?.matches ?? false);

/** One die, with its label: `value` is '1' to '6', or '' while there is none. It brings its own label, so it is not put inside one. */
export function DieInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const coarse = useCoarse();
  const chosen = FACES.indexOf(value);

  if (!coarse) {
    return (
      <label className={ui.field}>
        <span>{label}</span>
        <input
          className={ui.input}
          inputMode="numeric"
          maxLength={1}
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^1-6]/g, ''))}
        />
      </label>
    );
  }

  // a radio group is one stop for the Tab key; the arrows move within it and choose
  const arrows = (e: KeyboardEvent<HTMLDivElement>) => {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const keys = [...e.currentTarget.querySelectorAll('button')];
    const next = (keys.indexOf(e.target as HTMLButtonElement) + step + FACES.length) % FACES.length;
    keys[next]?.focus();
    onChange(FACES[next]!);
  };

  return (
    <div className={ui.field}>
      <span aria-hidden="true">{label}</span>
      <div className={dice.keys} role="radiogroup" aria-label={label} onKeyDown={arrows}>
        {FACES.map((face, i) => (
          <button
            key={face}
            type="button"
            role="radio"
            aria-checked={i === chosen}
            tabIndex={i === Math.max(chosen, 0) ? 0 : -1}
            className={`${ui.buttonQuiet} ${dice.key}`}
            onClick={() => onChange(i === chosen ? '' : face)}
          >
            {face}
          </button>
        ))}
      </div>
    </div>
  );
}

/* to another die's field, its number selected: what is typed next replaces it */
function toField(field: HTMLInputElement | undefined) {
  field?.focus();
  field?.select();
}

export function DiceField({
  label,
  n,
  value,
  onChange,
}: {
  label: string;
  n: number;
  value: string[];
  onChange: (v: string[], by?: 'app') => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const fields = () => [...(row.current?.querySelectorAll('input') ?? [])];

  const enter = (i: number, die: string) => {
    onChange(value.map((v, j) => (j === i ? die : v)));
    if (die) toField(fields()[i + 1]); // no fields under a finger: nowhere to go
  };

  const back = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Backspace') return;
    const all = fields();
    const i = all.indexOf(e.target as HTMLInputElement);
    if (i < 1 || all[i]!.value !== '') return;
    e.preventDefault(); // else the key also deletes in the field it goes back to
    toField(all[i - 1]);
  };

  return (
    <div className={ui.row} ref={row} onKeyDown={back}>
      {Array.from({ length: n }, (_, i) => (
        <DieInput
          key={i}
          label={n > 1 ? `${label} ${i + 1}` : label}
          value={value[i] ?? ''}
          onChange={(die) => enter(i, die)}
        />
      ))}
      <button
        type="button"
        className={ui.buttonQuiet}
        onClick={() =>
          onChange(
            Array.from({ length: n }, () => String(rollDie())),
            'app',
          )
        }
      >
        Roll {n === 1 ? 'it' : 'them'} here
      </button>
    </div>
  );
}
