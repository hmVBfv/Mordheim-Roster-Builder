/* Written down after the battle was closed (C5): the turn it belongs to, or none – "After the battle". */
import { useId } from 'react';
import ui from '../ui/ui.module.css';

export function TurnField({
  last,
  value,
  onChange,
}: {
  /** The last turn of the battle. */
  last: number;
  value: number | null;
  onChange: (turn: number | null) => void;
}) {
  const id = useId();
  return (
    <label className={ui.field} htmlFor={id}>
      <span>Turn</span>
      <select
        id={id}
        className={ui.select}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
      >
        <option value="">After the battle</option>
        {Array.from({ length: last }, (_, i) => i + 1).map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
}
