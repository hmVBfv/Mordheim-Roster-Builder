/* The rolls lasting effects and drugs ask for after a battle (Rob, 27.12.2026): Nurgle's Rot before the next one, the Mandrake Root taken in
   this one. Warrior by warrior, each short (the rule folded away); what is settled stays in its place; a roll that took a warrior is taken back
   with the editor's Undo. */
import * as core from '@mordheim/core';
import { useEffectRoll } from '../roster/EffectRoll.tsx';
import ui from '../ui/ui.module.css';
import type { DutyActs } from './DutiesStep.tsx';
import styles from './EffectRolls.module.css';
import { effectRollList } from './view.ts';

function Due({ acts, round, line }: { acts: DutyActs; round: number; line: core.EffectLine }) {
  const roll = useEffectRoll({
    ctx: acts.ctx,
    round,
    line,
    onSettle: (input) =>
      acts.edit((c) => core.resolveEffectRoll(c, round, line.id, input), `${line.title}.`, { gold: 'keep' }),
  });
  return (
    <fieldset className={styles.roll}>
      <legend>{line.title}</legend>
      {roll.fields}
      <div className={ui.actions}>{roll.buttons}</div>
    </fieldset>
  );
}

function Done({ acts, round, roll }: { acts: DutyActs; round: number; roll: core.EffectRoll }) {
  return (
    <div className={styles.done}>
      <p>
        <strong>✓</strong> {roll.text}
      </p>
      {!roll.gone && (
        <div className={ui.row}>
          <button
            type="button"
            className={ui.buttonQuiet}
            onClick={() => acts.edit((c) => core.undoEffectRoll(c, round, roll.id), 'Taken back.', { gold: 'keep' })}
          >
            Take it back
          </button>
        </div>
      )}
    </div>
  );
}

export function EffectRolls({ acts, round }: { acts: DutyActs; round: number }) {
  const rolls = effectRollList(acts.ctx.data, acts.ctx.s, round);
  if (!rolls.length) return null;
  return (
    <>
      <p className={styles.when}>Tests due before the next battle are rolled here, ahead of it.</p>
      {rolls.map((r) =>
        r.due ? (
          <Due key={r.id} acts={acts} round={round} line={r.due} />
        ) : (
          <Done key={r.id} acts={acts} round={round} roll={r.done} />
        ),
      )}
    </>
  );
}
