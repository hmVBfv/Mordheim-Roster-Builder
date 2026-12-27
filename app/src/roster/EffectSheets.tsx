/* Adding a lasting effect (from the catalogue, or the player's own) and rolling for one (Rob, 27.12.2026). */
import * as core from '@mordheim/core';
import { useId, useState } from 'react';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import type { useSheet } from '../ui/useSheet.ts';
import { useEffectRoll } from './EffectRoll.tsx';
import styles from './Roster.module.css';

type Sheet = ReturnType<typeof useSheet>;

/** Who gets one: a warrior (of a group, one man or all), a hired one, or the warband. */
export type EffectFor =
  | { kind: 'model'; uid: number; name: string; men: { i: number; name: string }[] }
  | { kind: 'hire'; uid: string; name: string }
  | { kind: 'warband'; name: string };

const STATS: core.StatKey[] = ['M', 'WS', 'BS', 'S', 'T', 'W', 'I', 'A', 'Ld'];

function AddPage({
  ctx,
  who,
  onAdd,
  onCancel,
  id,
}: {
  id: string;
  ctx: core.Ctx;
  who: EffectFor;
  onAdd: (target: core.EffectTarget, input: core.EffectInput, label: string) => void;
  onCancel: () => void;
}) {
  const men = who.kind === 'model' && who.men.length > 1 ? who.men : [];
  const [man, setMan] = useState<number | 'all'>(men.length ? men[0]!.i : 'all');
  const [own, setOwn] = useState(false);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [mod, setMod] = useState<Record<string, string>>({});
  const target: core.EffectTarget =
    who.kind === 'model'
      ? { kind: 'model', uid: who.uid, ...(man === 'all' ? {} : { man }) }
      : who.kind === 'hire'
        ? { kind: 'hire', uid: who.uid }
        : { kind: 'warband' };
  const scope = who.kind === 'warband' ? 'warband' : 'warrior';
  const input: core.EffectInput = {
    key: 'custom',
    name,
    text,
    mod: Object.fromEntries(STATS.map((k) => [k, Math.max(-9, Math.min(9, Math.trunc(Number(mod[k]) || 0)))])),
  };
  const problem = core.addEffectProblem(ctx, target, input);
  return (
    <div className={ui.page}>
      <h2 id={id}>Lasting effect for {who.name}</h2>
      {men.length > 0 && (
        <label className={ui.field}>
          <span>Which man</span>
          <select
            className={ui.input}
            value={String(man)}
            onChange={(e) => setMan(e.target.value === 'all' ? 'all' : Number(e.target.value))}
          >
            {men.map((m) => (
              <option key={m.i} value={m.i}>
                {m.name}
              </option>
            ))}
            <option value="all">The whole group</option>
          </select>
        </label>
      )}
      <div className={`${styles.pickRow} ${styles.pickCol}`} role="group" aria-label="Effects">
        {ctx.data.LASTING_EFFECTS.filter((d) => d.scope === scope).map((d) => {
          const why = core.addEffectProblem(ctx, target, { key: d.key });
          return (
            <button key={d.key} type="button" disabled={!!why} onClick={() => onAdd(target, { key: d.key }, d.name)}>
              <strong>{d.name}</strong>
              {d.mod ? ` (${core.modText(d.mod)})` : ''}
              <br />
              <small>{why ?? d.text}</small>
            </button>
          );
        })}
        <button type="button" aria-expanded={own} onClick={() => setOwn((v) => !v)}>
          <strong>Own effect…</strong>
          <br />
          <small>A name, what it does and what it changes in the profile.</small>
        </button>
      </div>
      {own && (
        <>
          <label className={ui.field}>
            <span>Name</span>
            <input
              className={ui.input}
              value={name}
              maxLength={core.EFFECT_NAME_MAX}
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className={ui.field}>
            <span>What it does (optional)</span>
            <textarea
              className={`${ui.textarea} ${ui.writing}`}
              value={text}
              maxLength={core.EFFECT_TEXT_MAX}
              rows={3}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          {who.kind !== 'warband' && (
            <fieldset className={styles.statChanges}>
              <legend>Profile changes, like -1 or +1</legend>
              {STATS.map((k) => (
                <label key={k} className={ui.field}>
                  <span>{k}</span>
                  <input
                    className={ui.input}
                    inputMode="text"
                    autoComplete="off"
                    maxLength={2}
                    value={mod[k] ?? ''}
                    onChange={(e) =>
                      setMod((m) => ({ ...m, [k]: e.target.value.replace('−', '-').replace(/[^+\-\d]/g, '') }))
                    }
                  />
                </label>
              ))}
            </fieldset>
          )}
        </>
      )}
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={onCancel}>
          Cancel
        </button>
        {own && (
          <button
            type="button"
            className={ui.button}
            disabled={!!problem}
            onClick={() => onAdd(target, input, name.trim())}
          >
            Add it
          </button>
        )}
      </div>
    </div>
  );
}

export function AddEffectSheet({
  dialogRef,
  close,
  ctx,
  who,
  onAdd,
}: {
  dialogRef: Sheet['ref'];
  close: Sheet['close'];
  ctx: core.Ctx;
  who: (EffectFor & { key: number }) | null;
  onAdd: (target: core.EffectTarget, input: core.EffectInput, label: string) => void;
}) {
  const id = useId();
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy={id}>
      {who && (
        <AddPage
          id={id}
          key={who.key}
          ctx={ctx}
          who={who}
          onAdd={(t, i, label) => close(() => onAdd(t, i, label))}
          onCancel={() => close()}
        />
      )}
    </SheetDialog>
  );
}

function RollPage({
  ctx,
  round,
  line,
  onSettle,
  onCancel,
  id,
}: {
  id: string;
  ctx: core.Ctx;
  round: number;
  line: core.EffectLine;
  onSettle: (input: core.EffectRollInput) => void;
  onCancel: () => void;
}) {
  const roll = useEffectRoll({ ctx, round, line, onSettle });
  return (
    <div className={ui.page}>
      <h2 id={id}>{line.title}</h2>
      {roll.fields}
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={onCancel}>
          Cancel
        </button>
        {roll.buttons}
      </div>
    </div>
  );
}

export function EffectRollSheet({
  dialogRef,
  close,
  ctx,
  lineId,
  onSettle,
}: {
  dialogRef: Sheet['ref'];
  close: Sheet['close'];
  ctx: core.Ctx;
  lineId: string | null;
  onSettle: (round: number, id: string, input: core.EffectRollInput) => void;
}) {
  const round = core.pbRound(ctx);
  const line = lineId ? core.effectTestsDue(ctx, round).find((l) => l.id === lineId) : undefined;
  const id = useId();
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy={id}>
      {line && (
        <RollPage
          id={id}
          key={line.id}
          ctx={ctx}
          round={round}
          line={line}
          onSettle={(input) => close(() => onSettle(round, line.id, input))}
          onCancel={() => close()}
        />
      )}
    </SheetDialog>
  );
}
