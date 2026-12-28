/* The rolls lasting effects and drugs ask for right after a battle (Rob, 27. and 28.12.2026): the Mandrake Root taken in it, Lycanthropy. They
   follow the injuries, as a warrior who is dead rolls for nothing. Warrior by warrior, each short (the rule folded away); what is settled
   stays in its place; a roll that took a warrior is taken back with the editor's Undo. What is rolled before a battle is on the roster
   (roster/BeforeBattle.tsx). */
import * as core from '@mordheim/core';
import { useEffectRoll } from '../roster/EffectRoll.tsx';
import ui from '../ui/ui.module.css';
import type { DutyActs } from './DutiesStep.tsx';
import styles from './EffectRolls.module.css';
import { effectRollList } from './view.ts';

export function Due({
  acts,
  round,
  line,
  free = false,
}: {
  acts: DutyActs;
  round: number;
  line: core.EffectLine;
  /** The warband is in no campaign (core effectTestsDue). */
  free?: boolean;
}) {
  const roll = useEffectRoll({
    ctx: acts.ctx,
    round,
    line,
    free,
    onSettle: (input) =>
      acts.edit((c) => core.resolveEffectRoll(c, round, line.id, input, free), `${line.title}.`, { gold: 'keep' }),
  });
  return (
    <fieldset className={styles.roll}>
      <legend>{line.title}</legend>
      {roll.fields}
      <div className={ui.actions}>{roll.buttons}</div>
    </fieldset>
  );
}

export function Done({ acts, round, roll }: { acts: DutyActs; round: number; roll: core.EffectRoll }) {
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

export function EffectRolls({ acts, round, waiting }: { acts: DutyActs; round: number; waiting: boolean }) {
  const rolls = effectRollList(acts.ctx.data, acts.ctx.s, round, 'after');
  if (!rolls.length) return null;
  const due = rolls.filter((r) => r.due).length;
  return (
    <>
      {waiting && due > 0 && (
        <p className={styles.when}>
          Drugs and curses come after the injuries: {due === 1 ? '1 roll' : `${due} rolls`} to make then.
        </p>
      )}
      {rolls.map((r) =>
        r.done ? (
          <Done key={r.id} acts={acts} round={round} roll={r.done} />
        ) : waiting ? null : (
          <Due key={r.id} acts={acts} round={round} line={r.due} />
        ),
      )}
    </>
  );
}
