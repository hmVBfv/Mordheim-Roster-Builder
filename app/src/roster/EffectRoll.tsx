/* One roll a lasting effect or a drug asks for (core effectTestsDue): what is tested, the rule folded away, the question, then the dice – typed
   or rolled here – and, when a 6 passes the effect on, to whom; after a drug, whether the dose is used up. Before it is settled it says what
   settling will do. Used on the warrior's card and in the post-battle sequence, so the fields and the buttons come apart. */
import * as core from '@mordheim/core';
import { useState, type ReactNode } from 'react';
import { DiceField, diceValues } from '../ui/DiceField.tsx';
import ui from '../ui/ui.module.css';
import styles from './Effects.module.css';

/** What "Settle it" would record, in core's words: the roll is made on the state as it stands, and that state is thrown away. */
function outcomeOf(
  ctx: core.Ctx,
  round: number,
  line: core.EffectLine,
  input: core.EffectRollInput,
  free: boolean,
): string {
  const after = core.ctxOf(ctx.data, core.resolveEffectRoll(ctx, round, line.id, input, free));
  const text = core.effectRolls(after, round).find((r) => r.id === line.id)?.text ?? '';
  // the title stands above the field already
  const said = text.replace(`${line.title} – `, '');
  return said.charAt(0).toUpperCase() + said.slice(1);
}

export function useEffectRoll({
  ctx,
  round,
  line,
  onSettle,
  free = false,
}: {
  ctx: core.Ctx;
  round: number;
  line: core.EffectLine;
  onSettle: (input: core.EffectRollInput) => void;
  /** The warband is in no campaign (core effectTestsDue). */
  free?: boolean;
}): { fields: ReactNode; buttons: ReactNode } {
  const [dice, setDice] = useState<string[]>(Array<string>(line.dice).fill(''));
  const [by, setBy] = useState<'entered' | 'app'>('entered');
  const [to, setTo] = useState('');
  const [used, setUsed] = useState(true);
  const rolled = line.dice ? diceValues(dice, line.dice) : null;
  const passes = line.toughness != null && rolled?.[0] === 6 && line.effectId != null;
  const candidates = passes ? core.passCandidates(ctx, line.effectId!) : [];
  const input: core.EffectRollInput = {
    roll: rolled ? { value: rolled, by } : undefined,
    ...(to ? { passTo: to } : {}),
    ...(line.dose && !used ? { keepDose: true } : {}),
  };
  const man = line.target.kind === 'model' && line.target.man != null;
  const problem = core.effectRollProblem(ctx, round, line.id, input, free);
  const outcome = line.dice && rolled && !problem ? outcomeOf(ctx, round, line, input, free) : '';
  const fields = (
    <>
      {line.toughness != null && (
        <p>
          {line.who} tests on Toughness <strong>{line.toughness}</strong>.
        </p>
      )}
      {line.ld != null && (
        <p>
          {line.who} tests on Leadership <strong>{line.ld}</strong> with 2D6.
        </p>
      )}
      <details className={styles.more}>
        <summary className={ui.fold}>Rule</summary>
        <p>{line.text}</p>
      </details>
      {line.ask && <p>{line.ask}</p>}
      {line.dice > 0 && (
        <DiceField
          label={line.dice === 1 ? 'D6' : '2D6, die'}
          n={line.dice}
          value={dice}
          onChange={(v, b) => {
            setDice(v);
            setBy(b ?? 'entered');
            setTo('');
          }}
        />
      )}
      {candidates.length > 0 && (
        <>
          <label className={ui.field}>
            <span>A 6: who catches it?</span>
            <select className={ui.input} value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Choose…</option>
              {candidates.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <div className={ui.row}>
            <button
              type="button"
              className={ui.buttonQuiet}
              onClick={() => setTo(candidates[Math.floor(Math.random() * candidates.length)]!.key)}
            >
              Pick at random
            </button>
          </div>
        </>
      )}
      {line.dose && rolled && (
        <label className={ui.check}>
          <input type="checkbox" checked={used} onChange={(e) => setUsed(e.target.checked)} />
          <span>
            The dose is used up
            {man && <small className={ui.noteLine}>The group’s doses go with the roll of its last man.</small>}
          </span>
        </label>
      )}
      {problem && rolled && <p role="alert">{problem}</p>}
      <p className={styles.outcome} aria-live="polite">
        {outcome}
      </p>
    </>
  );
  const buttons = (
    <>
      {line.ask && (
        <button type="button" className={ui.buttonQuiet} onClick={() => onSettle({ no: true })}>
          No
        </button>
      )}
      <button type="button" className={ui.button} disabled={!!problem} onClick={() => onSettle(input)}>
        {line.act ?? 'Settle it'}
      </button>
    </>
  );
  return { fields, buttons };
}
