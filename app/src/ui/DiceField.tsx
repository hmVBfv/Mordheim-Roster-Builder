/* Dice typed from the table or rolled here (ADR 0032: a roll says which). */
import ui from './ui.module.css';

const rollDie = (): number => 1 + Math.floor(Math.random() * 6);

/** The dice as typed, once all of them are there: null until then. */
export function diceValues(value: string[], n: number): number[] | null {
  const x = value.slice(0, n).map((s) => (/^[1-6]$/.test(s) ? Number(s) : null));
  return x.length === n && x.every((k) => k !== null) ? (x as number[]) : null;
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
  return (
    <div className={ui.row}>
      {Array.from({ length: n }, (_, i) => (
        <label key={i} className={ui.field}>
          <span>{n > 1 ? `${label} ${i + 1}` : label}</span>
          <input
            className={ui.input}
            inputMode="numeric"
            maxLength={1}
            autoComplete="off"
            value={value[i] ?? ''}
            onChange={(e) => onChange(value.map((v, j) => (j === i ? e.target.value.replace(/[^1-6]/g, '') : v)))}
          />
        </label>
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
