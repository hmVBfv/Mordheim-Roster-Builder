/* After the leader's death two Heroes can be equal in Leadership and experience: the rules ask for a D6 (mordheimer.net, Campaigns: Death of a
   leader). The dialog asks who it was; until then the app goes on with one of them. */
import * as core from '@mordheim/core';
import { useEffect, useId } from 'react';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import { useSheet } from '../ui/useSheet.ts';
import type { StepActs } from './Steps.tsx';

export function LeaderChoice({ ctx, edit }: { ctx: core.Ctx; edit: StepActs['edit'] }) {
  const tied = core.leaderUnitDied(ctx) ? core.leaderTie(ctx) : [];
  const names = tied.map((uid) => ({
    uid,
    name: core.modelLabel(
      ctx,
      ctx.s.models.find((m) => m.uid === uid),
    ),
  }));
  const key = tied.join(' ');
  const { ref, open, close } = useSheet('command');
  const id = useId();
  useEffect(() => {
    if (key) open();
  }, [key, open]);
  return (
    <>
      {tied.length > 0 && (
        <div className={`${ui.card} ${ui.stack}`}>
          <p>
            <strong>Leader slain.</strong> {names.map((n) => n.name).join(' and ')} are equal in Leadership and
            experience.
          </p>
          <div className={ui.row}>
            <button type="button" className={ui.button} onClick={open}>
              Who takes command?
            </button>
          </div>
        </div>
      )}
      <SheetDialog dialogRef={ref} labelledBy={id}>
        <div className={ui.page}>
          <h2 id={id}>Roll a D6: who takes command?</h2>
          <p className={ui.muted}>
            The leader is slain, and these Heroes are equal in Leadership and experience. Roll the D6 at the table and
            choose the one it falls to.
          </p>
          <div className={ui.row}>
            {names.map((n) => (
              <button
                key={n.uid}
                type="button"
                className={ui.button}
                onClick={() =>
                  close(() => edit((c) => core.setLeader(c, n.uid), `${n.name} takes command.`, { gold: 'keep' }))
                }
              >
                {n.name}
              </button>
            ))}
          </div>
          <div className={ui.actions}>
            <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
              Later
            </button>
          </div>
        </div>
      </SheetDialog>
    </>
  );
}
