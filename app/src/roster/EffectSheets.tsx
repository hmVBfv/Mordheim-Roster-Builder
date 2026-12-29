/* Adding a lasting effect (from the catalogue, or the player's own) and rolling for one (Rob, 27.12.2026). The catalogue is a short
   list whose rule text opens on a tap; the player's own effect is a step of its own. */
import * as core from '@mordheim/core';
import { useEffect, useId, useRef, useState } from 'react';
import { ArrowIcon } from '../ui/icons.tsx';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import type { useSheet } from '../ui/useSheet.ts';
import controlsCss from './Controls.module.css';
import { useEffectRoll } from './EffectRoll.tsx';
import css from './EffectSheets.module.css';

type Sheet = ReturnType<typeof useSheet>;

/** Who gets one: a warrior (of a group, one man or all), a hired one, or the warband. */
export type EffectFor =
  | { kind: 'model'; uid: number; name: string; men: { i: number; name: string }[] }
  | { kind: 'hire'; uid: string; name: string }
  | { kind: 'warband'; name: string };

const STATS: core.StatKey[] = ['M', 'WS', 'BS', 'S', 'T', 'W', 'I', 'A', 'Ld'];
const MOST = 9;

/** The lowest a profile value can turn out: "—" counts as 0, dice as their lowest roll. Null if it cannot be told. */
function lowestOf(v: unknown): number | null {
  if (typeof v === 'number') return v;
  const s = String(v ?? '');
  if (s.startsWith('—')) return 0;
  const m = /^(?:(\d*)D\d+|(\d+)(?:\(\d+\))?)((?:[+-]\d+)*)$/.exec(s);
  if (!m) return null;
  const base = m[2] != null ? Number(m[2]) : Number(m[1] || 1);
  return (m[3]!.match(/[+-]\d+/g) ?? []).reduce((n, x) => n + Number(x), base);
}

/** How far a player's own effect may lower each value: none of the effective profile goes below 0. For a whole group the weakest man
    counts. */
function floors(ctx: core.Ctx, t: core.EffectTarget): core.Mods {
  let profile: core.Profile | null = null;
  let own: core.Mods[] = [{}];
  if (t.kind === 'model') {
    const m = ctx.s.models.find((x) => x.uid === t.uid);
    profile = m ? core.effProfile(ctx, m) : null;
    const n = m ? core.memberCount(m) : 1;
    if (m && n > 1)
      own = (t.man != null ? [t.man] : [...Array(n).keys()]).map((i) =>
        core.sumEffects((m.effects ?? []).filter((e) => e.man === i)),
      );
  } else if (t.kind === 'hire') {
    const h = [...(ctx.s.hired ?? []), ...(ctx.s.dp ?? [])].find((x) => x.uid === t.uid);
    profile = h ? core.hsEffProfile(h, ctx.data.HIREDSWORDS[h.key] ?? ctx.data.DRAMATIS[h.key]) : null;
  }
  return Object.fromEntries(
    STATS.map((k) => {
      const value = lowestOf(profile?.[k]);
      const least = value == null ? -MOST : Math.min(...own.map((o) => value + (o[k] ?? 0)));
      return [k, Math.max(-MOST, Math.min(0, -least))];
    }),
  );
}

const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');

/** What an entry of the catalogue changes and brings, or else what it asks for. */
function Chip({ data, def }: { data: core.GameData; def: core.LastingEffectDef }) {
  if (def.pick)
    return (
      <span className={`${css.chip} ${def.pick.by < 0 ? css.bad : css.good}`}>one value {signed(def.pick.by)}</span>
    );
  const change = core.effectChange(data, { id: 0, key: def.key, mod: def.mod });
  if (change) {
    const bad = Object.values(def.mod ?? {}).some((v) => v! < 0) || def.traits?.includes('Stupidity');
    return <span className={`${css.chip} ${bad ? css.bad : css.good}`}>{change}</span>;
  }
  if (!def.test) return null;
  return (
    <span className={css.chip}>{def.test.when === 'before' ? 'test before each battle' : 'roll after the battle'}</span>
  );
}

/** A line of the catalogue: its name and what it does, and on a tap its rule and the way to add it. */
function Entry({
  ctx,
  target,
  def: d,
  shown,
  onToggle,
  onAdd,
}: {
  ctx: core.Ctx;
  target: core.EffectTarget;
  def: core.LastingEffectDef;
  shown: boolean;
  onToggle: () => void;
  onAdd: (input: core.EffectInput) => void;
}) {
  const [picked, setPicked] = useState<core.StatKey | ''>('');
  const by = d.pick?.by ?? 0;
  const inputOf = (k: core.StatKey): core.EffectInput => ({ key: d.key, mod: { [k]: by } });
  // one of whose values the player picks stands open as long as one of them can go down
  const values = d.pick?.of.map((k) => ({ k, why: core.addEffectProblem(ctx, target, inputOf(k)) }));
  const why = values
    ? values.every((v) => v.why)
      ? values[0]!.why
      : null
    : core.addEffectProblem(ctx, target, { key: d.key });
  const add = !values ? { key: d.key } : picked ? inputOf(picked) : null;
  return (
    <li>
      <button
        type="button"
        className={why ? `${css.row} ${css.blocked}` : css.row}
        aria-expanded={shown}
        onClick={onToggle}
      >
        <span className={css.words}>
          <strong>{d.name}</strong> <Chip data={ctx.data} def={d} />
          {why && <small>{why}</small>}
        </span>
        <ArrowIcon to={shown ? 'down' : 'right'} />
      </button>
      {shown && (
        <div className={css.open}>
          <p>{d.text}</p>
          {values && (
            <label className={ui.field}>
              <span>Which value</span>
              <select
                className={ui.input}
                value={picked}
                onChange={(e) => setPicked(e.target.value as core.StatKey | '')}
              >
                <option value="">Choose…</option>
                {values.map((v) => (
                  <option key={v.k} value={v.k} disabled={!!v.why}>
                    {v.k}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className={ui.button}
            aria-label={`Add ${d.name}`}
            disabled={!!why || !add}
            onClick={() => add && onAdd(add)}
          >
            Add
          </button>
        </div>
      )}
    </li>
  );
}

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
  const [rare, setRare] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [mod, setMod] = useState<core.Mods>({});
  const [time, setTime] = useState<'always' | 'next' | 'some'>('always');
  const [battles, setBattles] = useState(2);
  const [traits, setTraits] = useState<core.EffectTrait[]>([]);
  const nameRef = useRef<HTMLInputElement>(null);
  const ownRef = useRef<HTMLButtonElement>(null);
  const wasOwn = useRef(false);
  // the focus follows the step: to the name, and back to where the player came from; each step starts at its top
  useEffect(() => {
    const sheet = (nameRef.current ?? ownRef.current)?.closest('dialog');
    if (sheet && (own || wasOwn.current)) sheet.scrollTop = 0;
    if (own) nameRef.current?.focus();
    else if (wasOwn.current) ownRef.current?.focus();
    wasOwn.current = own;
  }, [own]);
  const target: core.EffectTarget =
    who.kind === 'model'
      ? { kind: 'model', uid: who.uid, ...(man === 'all' ? {} : { man }) }
      : who.kind === 'hire'
        ? { kind: 'hire', uid: who.uid }
        : { kind: 'warband' };
  const floor = floors(ctx, target);
  // another man may bear less than was set for the one before
  const changes: core.Mods = Object.fromEntries(STATS.map((k) => [k, Math.max(floor[k]!, mod[k] ?? 0)]));
  const input: core.EffectInput = {
    key: 'custom',
    name,
    text,
    mod: changes,
    ...(time === 'always' ? {} : { lasts: time === 'next' ? 1 : battles }),
    ...(traits.length ? { traits } : {}),
  };
  const problem = core.addEffectProblem(ctx, target, input);
  const fitting = ctx.data.LASTING_EFFECTS.filter((d) => core.effectIsFor(ctx, target, d));
  const usual = fitting.filter((d) => !d.optional);
  const optional = fitting.filter((d) => d.optional);
  const entry = (d: core.LastingEffectDef) => (
    <Entry
      key={d.key}
      ctx={ctx}
      target={target}
      def={d}
      shown={open === d.key}
      onToggle={() => setOpen(open === d.key ? null : d.key)}
      onAdd={(i) => onAdd(target, i, d.name)}
    />
  );
  return (
    <div className={`${ui.page} ${css.page}`}>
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
      {own ? (
        <>
          <label className={ui.field}>
            <span>Name</span>
            <input
              ref={nameRef}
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
          <div className={css.time}>
            <label className={ui.field}>
              <span>Lasts</span>
              <select className={ui.input} value={time} onChange={(e) => setTime(e.target.value as typeof time)}>
                <option value="always">Until it is removed</option>
                <option value="next">Next battle only</option>
                <option value="some">A number of battles</option>
              </select>
            </label>
            {time === 'some' && (
              <div className={css.battles} role="group" aria-label="Battles">
                <span aria-hidden="true">Battles</span>
                <span className={controlsCss.stepper}>
                  <button
                    type="button"
                    aria-label="One battle less"
                    disabled={battles <= 2}
                    onClick={() => setBattles((n) => n - 1)}
                  >
                    −
                  </button>
                  <b>
                    <output>{battles}</output>
                  </b>
                  <button
                    type="button"
                    aria-label="One battle more"
                    disabled={battles >= core.EFFECT_LASTS_MAX}
                    onClick={() => setBattles((n) => n + 1)}
                  >
                    +
                  </button>
                </span>
              </div>
            )}
          </div>
          {who.kind !== 'warband' && (
            <fieldset className={css.traits}>
              <legend>Special rules</legend>
              {core.EFFECT_TRAITS.map((t) => (
                <label key={t} className={ui.check}>
                  <input
                    type="checkbox"
                    checked={traits.includes(t)}
                    onChange={(e) => setTraits((l) => (e.target.checked ? [...l, t] : l.filter((x) => x !== t)))}
                  />
                  <span>{t}</span>
                </label>
              ))}
            </fieldset>
          )}
          {who.kind !== 'warband' && (
            <fieldset className={css.stats}>
              <legend>Profile changes (no value goes below 0)</legend>
              {STATS.map((k) => (
                <div key={k} className={css.stat} role="group" aria-label={k}>
                  <span aria-hidden="true">{k}</span>
                  <span className={controlsCss.stepper}>
                    <button
                      type="button"
                      aria-label={`${k}: one less`}
                      disabled={changes[k]! <= floor[k]!}
                      onClick={() => setMod((m) => ({ ...m, [k]: changes[k]! - 1 }))}
                    >
                      −
                    </button>
                    <b>
                      <output>{signed(changes[k]!)}</output>
                    </b>
                    <button
                      type="button"
                      aria-label={`${k}: one more`}
                      disabled={changes[k]! >= MOST}
                      onClick={() => setMod((m) => ({ ...m, [k]: changes[k]! + 1 }))}
                    >
                      +
                    </button>
                  </span>
                </div>
              ))}
            </fieldset>
          )}
        </>
      ) : (
        <>
          <ul className={css.list} aria-label="Effects">
            <li>
              <button ref={ownRef} type="button" className={css.row} onClick={() => setOwn(true)}>
                <span className={css.words}>
                  <strong>Own effect…</strong>
                </span>
                <ArrowIcon />
              </button>
            </li>
            {usual.map(entry)}
            {optional.length > 0 && (
              <li>
                <button type="button" className={css.row} aria-expanded={rare} onClick={() => setRare(!rare)}>
                  <span className={css.words}>
                    <strong>From optional rules ({optional.length})</strong>
                  </span>
                  <ArrowIcon to={rare ? 'down' : 'right'} />
                </button>
              </li>
            )}
            {rare && optional.map(entry)}
          </ul>
          {who.kind === 'model' && <p className={css.note}>Missing a battle? Set “Next battles” on the card.</p>}
        </>
      )}
      <div className={ui.actions}>
        {!own && (
          <button type="button" className={ui.buttonQuiet} onClick={onCancel}>
            Cancel
          </button>
        )}
        {own && (
          <button type="button" className={ui.buttonQuiet} onClick={() => setOwn(false)}>
            Back
          </button>
        )}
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
  free,
}: {
  id: string;
  ctx: core.Ctx;
  round: number;
  line: core.EffectLine;
  onSettle: (input: core.EffectRollInput) => void;
  onCancel: () => void;
  free: boolean;
}) {
  const roll = useEffectRoll({ ctx, round, line, onSettle, free });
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
  free = false,
}: {
  dialogRef: Sheet['ref'];
  close: Sheet['close'];
  ctx: core.Ctx;
  lineId: string | null;
  onSettle: (round: number, id: string, input: core.EffectRollInput) => void;
  /** The warband is in no campaign: a returning test may be rolled any time. `onSettle` hands the same to core. */
  free?: boolean;
}) {
  const round = core.pbRound(ctx);
  const line = lineId ? core.effectTestsDue(ctx, round, free).find((l) => l.id === lineId) : undefined;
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
          free={free}
        />
      )}
    </SheetDialog>
  );
}
