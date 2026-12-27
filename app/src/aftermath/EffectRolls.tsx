/* The rolls lasting effects and drugs ask for after a battle (Rob, 27.12.2026): Nurgle's Rot before the next one, the Mandrake Root taken in
   this one. What is settled stays listed; a roll that took a warrior is taken back with the editor's Undo. */
import * as core from '@mordheim/core';
import { useEffectRoll } from '../roster/EffectRoll.tsx';
import ui from '../ui/ui.module.css';
import styles from './Aftermath.module.css';
import type { DutyActs } from './DutiesStep.tsx';

function Due({ acts, round, line }: { acts: DutyActs; round: number; line: core.EffectLine }) {
  const roll = useEffectRoll({
    ctx: acts.ctx,
    round,
    line,
    onSettle: (input) =>
      acts.edit((c) => core.resolveEffectRoll(c, round, line.id, input), `${line.title}.`, { gold: 'keep' }),
  });
  return (
    <fieldset className={styles.scenario}>
      <legend>{line.title}</legend>
      {roll.fields}
      <div className={ui.actions}>{roll.buttons}</div>
    </fieldset>
  );
}

export function EffectRolls({ acts, round }: { acts: DutyActs; round: number }) {
  const due = core.effectTestsDue(acts.ctx, round);
  const done = core.effectRolls(acts.ctx, round);
  if (!due.length && !done.length) return null;
  return (
    <>
      <p>Lasting effects and drugs ask for a roll before the next battle.</p>
      {done.map((r) => (
        <div key={r.id} className={styles.recorded}>
          <p>
            <strong>✓</strong> {r.text}
          </p>
          {!r.gone && (
            <div className={ui.row}>
              <button
                type="button"
                className={ui.buttonQuiet}
                onClick={() => acts.edit((c) => core.undoEffectRoll(c, round, r.id), 'Taken back.', { gold: 'keep' })}
              >
                Take it back
              </button>
            </div>
          )}
        </div>
      ))}
      {due.map((line) => (
        <Due key={line.id} acts={acts} round={round} line={line} />
      ))}
    </>
  );
}
