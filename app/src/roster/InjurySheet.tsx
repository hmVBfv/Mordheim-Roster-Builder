/* An injury as rolled at the table (phase 3c, V1; mockup roster.html
   "Serious injury"). A Hero: the D66 with the follow-up its row asks for –
   nested where the chart rolls again (Multiple Injuries, a lost pit fight).
   A Henchman or a Hired Sword: one D6. The answers become one roll for
   core's `injure`; "Roll the dice" fills in random dice for those who do
   not roll at the table. */
import * as core from '@mordheim/core';
import type { HeroCode, HeroRoll, InjuryRoll } from '@mordheim/core';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { DieInput } from '../ui/DiceField.tsx';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import type { useSheet } from '../ui/useSheet.ts';
import {
  CHART,
  emptyDraft,
  hatesDefault,
  MULTIPLE,
  questionOf,
  randomD66,
  rollFromDraft,
  saveQuestionOf,
  type InjuryEnv,
  type Option,
  type RollDraft,
} from './injury.ts';
import styles from './Roster.module.css';
import sheetDice from './SheetDice.module.css';

type Sheet = ReturnType<typeof useSheet>;

function Pick({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: Option[];
  value: string | undefined;
  onPick: (k: string) => void;
}) {
  return (
    <div className={`${styles.pickRow} ${styles.pickCol}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={value === o.key} onClick={() => onPick(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Curse of the faeries: every warrior out of action rolls twice for his injury and the lower result counts (mordheimer.net, The Empire in
    Flames, Faerie Ring). */
const CURSE = 'Curse of the faeries: two rolls for his injury, the lower one counts.';

/** The roll the app makes: once, or twice with the lower one. */
function rollLower(roll: () => number, twice: boolean): { value: number; both: number[] } {
  const both = twice ? [roll(), roll()] : [roll()];
  return { value: Math.min(...both), both };
}

const rowLabel = (c: HeroCode) => `${c.replace('-', '–')} · ${CHART[c].label}`;

/** The two dice of a D66, tens first. They are kept as the two digits they always were; while only the units are there, a space stands for
    the missing tens, which no rule reads as a roll (core `heroCodeOf`). With a mouse a digit moves on to the units and Backspace in the empty
    units goes back, so both can be typed in one go. */
function D66Dice({
  dice,
  onChange,
  children,
}: {
  dice: string;
  onChange: (dice: string) => void;
  /** The roll button, on the line of the dice. */
  children: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const fields = () => [...(row.current?.querySelectorAll('input') ?? [])];
  const tens = dice.charAt(0).trim();
  const units = dice.charAt(1).trim();
  const enter = (t: string, u: string) => onChange(((t || ' ') + u).trimEnd());
  const toField = (field: HTMLInputElement | undefined) => {
    field?.focus();
    field?.select();
  };
  const back = (e: KeyboardEvent<HTMLDivElement>) => {
    const [first, second] = fields();
    if (e.key !== 'Backspace' || e.target !== second || second?.value !== '') return;
    e.preventDefault(); // else the key also deletes in the field it goes back to
    toField(first);
  };
  return (
    <div className={sheetDice.row} ref={row} onKeyDown={back}>
      <DieInput
        label="Tens"
        value={tens}
        onChange={(t) => {
          enter(t, units);
          if (t) toField(fields()[1]); // no fields under a finger: nowhere to go
        }}
      />
      <DieInput label="Units" value={units} onChange={(u) => enter(tens, u)} />
      {children}
    </div>
  );
}

/** The fields of one result, and of the results it rolls again. */
function RollFields({
  d,
  set,
  env,
  allowed,
  label,
  twice = false,
}: {
  d: RollDraft;
  set: (d: RollDraft) => void;
  env: InjuryEnv;
  allowed: readonly HeroCode[];
  label: string;
  /** Curse of the faeries: the app's roll is made twice. */
  twice?: boolean;
}) {
  const labelId = useId();
  const [both, setBoth] = useState<number[]>([]);
  const code = core.heroCodeOf(d.dice);
  const ok = code && allowed.includes(code);
  const sq = ok ? saveQuestionOf(code, env) : null;
  const q = ok ? questionOf(code, env) : null;
  const goesOn = ok && (!sq || d.save === 'stands');
  const n = Number(d.pick) || 0;
  return (
    <>
      <div className={ui.field} role="group" aria-labelledby={labelId}>
        <span id={labelId}>{label}</span>
        <D66Dice dice={d.dice} onChange={(dice) => set({ dice })}>
          <button
            type="button"
            className={ui.buttonQuiet}
            onClick={() => {
              const rolled = rollLower(() => Number(randomD66(Math.random)), twice);
              setBoth(twice ? rolled.both : []);
              set({ dice: String(rolled.value) });
            }}
          >
            Roll the dice
          </button>
        </D66Dice>
        {twice && (
          <p className={ui.muted}>
            {CURSE}
            {both.length > 0 && ` Rolled ${both.join(' and ')}.`}
          </p>
        )}
      </div>
      <div className={styles.result} aria-live="polite">
        {!code ? (
          <p className={ui.muted}>Two dice, each 1–6, tens die first: a 2 and a 3 is 23.</p>
        ) : !ok ? (
          <p>{rowLabel(code)}: rolled again here – roll anew.</p>
        ) : (
          <>
            <h3>{rowLabel(code)}</h3>
            {sq && (
              <>
                <p>{sq.note}</p>
                <Pick label={sq.label} options={sq.options} value={d.save} onPick={(k) => set({ ...d, save: k })} />
              </>
            )}
            {goesOn && <p>{CHART[code].how}</p>}
            {goesOn && code === '31' && env.oneEye && (
              <p>
                <b>His other eye too: he must retire from the warband.</b> Dismiss him once this is applied.
              </p>
            )}
            {goesOn && code === '61' && env.districts.gaol && <p>Your control of the Gaol frees him: Full Recovery.</p>}
            {goesOn && code === '65' && env.districts.amphitheatre && (
              <p>Your foothold in the Amphitheatre: he wins the fight. +50 gc, +2 experience.</p>
            )}
            {goesOn && q && code === '16-21' && (
              // a D6 like any other: one row, not six buttons under each other (#289); a tap on the chosen one keeps what was entered
              <DieInput
                label={q.label}
                value={d.pick ?? ''}
                onChange={(k) =>
                  set({
                    ...d,
                    pick: k,
                    more: k ? Array.from({ length: Number(k) }, (_, i) => d.more?.[i] ?? emptyDraft()) : d.more,
                  })
                }
              />
            )}
            {goesOn && q && code !== '16-21' && (
              <Pick
                label={q.label}
                options={q.options}
                value={d.pick}
                onPick={(k) => set({ ...d, pick: k, hates: undefined })}
              />
            )}
            {goesOn && code === '56' && d.pick && (
              <label className={ui.field}>
                <span>Whom he hates</span>
                <input
                  className={ui.input}
                  value={d.hates ?? hatesDefault(d.pick, env)}
                  autoComplete="off"
                  onChange={(e) => set({ ...d, hates: e.target.value })}
                />
              </label>
            )}
            {goesOn && code === '61' && d.pick === 'ransomed' && (
              <label className={ui.field}>
                <span>Ransom paid, in gc</span>
                <input
                  className={ui.input}
                  inputMode="numeric"
                  value={d.gold ?? ''}
                  autoComplete="off"
                  onChange={(e) => set({ ...d, gold: e.target.value.replace(/\D/g, '') })}
                />
              </label>
            )}
            {goesOn && code === '65' && d.pick === 'lost' && (
              <div className={styles.subRoll}>
                <RollFields
                  d={d.then ?? emptyDraft()}
                  set={(t) => set({ ...d, then: t })}
                  env={env}
                  allowed={core.AFTER_PIT}
                  label="Then D66, 11–35"
                />
              </div>
            )}
            {goesOn &&
              code === '16-21' &&
              n > 0 &&
              (d.more ?? []).slice(0, n).map((x, i) => (
                <div key={i} className={styles.subRoll}>
                  <RollFields
                    d={x}
                    set={(t) => set({ ...d, more: (d.more ?? []).map((y, j) => (j === i ? t : y)) })}
                    env={env}
                    allowed={MULTIPLE}
                    label={`Further result ${i + 1}, D66`}
                  />
                </div>
              ))}
          </>
        )}
      </div>
    </>
  );
}

/* The man a line of the battle's protocol names: the aftermath says so right before it opens the sheet of his group. */
let named = '';
export const nameTheMan = (name: string): void => {
  named = name;
};

/** Whom the sheet is for. */
export type InjuryFor =
  | { kind: 'hero'; uid: number; name: string; env: InjuryEnv; by: string | null; dice?: string }
  | {
      kind: 'hench';
      uid: number;
      name: string;
      men: { i: number; name: string }[];
      /** '1': written off as dead without a roll ("Out of action for good"). */ dice?: string;
    }
  | { kind: 'hire'; uid: string; name: string; /** core hireLostOn: lost on this result and below. */ lostOn?: number };

function HeroBody({
  w,
  close,
  onApply,
  titleId,
  twice,
}: {
  twice: boolean;
  w: Extract<InjuryFor, { kind: 'hero' }>;
  close: Sheet['close'];
  onApply: (r: InjuryRoll, text: string) => void;
  titleId: string;
}) {
  const [d, setD] = useState<RollDraft>(emptyDraft(w.dice ?? ''));
  const roll: HeroRoll | null = rollFromDraft(d, w.env);
  return (
    <form
      className={ui.page}
      onSubmit={(e) => {
        e.preventDefault();
        const kept = roll && { ...roll, dice: Number(d.dice) };
        if (kept) close(() => onApply({ hero: kept }, `${w.name}: ${CHART[kept.code].label}.`));
      }}
    >
      <div>
        <h2 id={titleId}>
          {w.dice === '11' ? 'Out of action for good' : 'Serious injury'} · {w.name}
        </h2>
        <p className={ui.muted}>
          {w.dice === '11'
            ? 'Dead – or enter another result if it was a mistake.'
            : w.by
              ? `Out of action by ${w.by}.`
              : 'Heroes out of action roll a D66 after the battle.'}
        </p>
      </div>
      <RollFields d={d} set={setD} env={w.env} allowed={core.HERO_CODES} label="D66 as rolled" twice={twice} />
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className={ui.button} disabled={!roll}>
          Apply
        </button>
      </div>
    </form>
  );
}

function D6Body({
  w,
  close,
  onApply,
  titleId,
  twice,
}: {
  twice: boolean;
  w: Exclude<InjuryFor, { kind: 'hero' }>;
  close: Sheet['close'];
  onApply: (r: InjuryRoll, text: string) => void;
  titleId: string;
}) {
  const preset = w.kind === 'hench' ? (w.dice ?? '') : '';
  const [roll, setRoll] = useState(preset);
  const [man, setMan] = useState(() => (w.kind === 'hench' ? (w.men.find((m) => m.name === named)?.i ?? 0) : 0));
  // the name was meant for this sheet only
  useEffect(() => nameTheMan(''), []);
  const [both, setBoth] = useState<number[]>([]);
  const r = Number(roll);
  const ok = roll !== '' && r >= 1 && r <= 6;
  const who = w.kind === 'hench' ? (w.men.find((m) => m.i === man)?.name ?? w.name) : w.name;
  const lostOn = (w.kind === 'hire' && w.lostOn) || 2;
  const verdict = !ok
    ? 'Enter one die, 1–6.'
    : r <= lostOn
      ? `${r} — ${who} is dead${w.kind === 'hire' ? ' and gone with his equipment' : ''}.`
      : `${r} — ${who} fights on.`;
  const text = !ok
    ? ''
    : r > lostOn
      ? `${who} fights on.`
      : w.kind === 'hench'
        ? `${who} is dead; ${w.men.length - 1 > 0 ? `${w.name}: ${w.men.length - 1} left` : `${w.name} are no more`}.`
        : `${who} is dead.`;
  return (
    <form
      className={ui.page}
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) close(() => onApply(w.kind === 'hench' ? { d6: r, member: man } : { d6: r }, text));
      }}
    >
      <div className={ui.stack}>
        <h2 id={titleId}>
          {preset ? 'Out of action for good' : 'Out of action'} · {w.name}
        </h2>
        {preset && <p className={ui.muted}>Dead – or enter 3–6 if it was a mistake.</p>}
        <p className={ui.muted}>
          {w.kind === 'hire'
            ? 'A Hired Sword out of action rolls a D6 after the battle, like a Henchman'
            : 'Each Henchman taken out of action rolls a D6 after the battle'}
          : {lostOn === 1 ? '1' : `1–${lostOn}`} he is dead, {lostOn + 1}–6 he fights on.
          {lostOn !== 2 && ' This range is his own.'}
        </p>
      </div>
      {w.kind === 'hench' && w.men.length > 1 && (
        <>
          <span>Who was taken out of action?</span>
          <div className={styles.pickRow} role="group" aria-label="Who">
            {w.men.map((m) => (
              <button key={m.i} type="button" aria-pressed={man === m.i} onClick={() => setMan(m.i)}>
                {m.name}
              </button>
            ))}
          </div>
        </>
      )}
      <div className={ui.field}>
        <div className={sheetDice.row}>
          <DieInput label="D6 as rolled" value={roll} onChange={setRoll} />
          <button
            type="button"
            className={ui.buttonQuiet}
            onClick={() => {
              const rolled = rollLower(() => 1 + Math.floor(Math.random() * 6), twice);
              setBoth(twice ? rolled.both : []);
              setRoll(String(rolled.value));
            }}
          >
            Roll the die
          </button>
        </div>
        {twice && (
          <p className={ui.muted}>
            {CURSE}
            {both.length > 0 && ` Rolled ${both.join(' and ')}.`}
          </p>
        )}
      </div>
      <p aria-live="polite">{verdict}</p>
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className={ui.button} disabled={!ok}>
          Apply
        </button>
      </div>
    </form>
  );
}

export function InjurySheet({
  dialogRef,
  close,
  who,
  onApply,
  twice = false,
}: {
  dialogRef: Sheet['ref'];
  close: Sheet['close'];
  who: (InjuryFor & { key: number }) | null;
  onApply: (r: InjuryRoll, text: string) => void;
  /** The warband lies under the Curse of the faeries. */
  twice?: boolean;
}) {
  const id = useId();
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy={id}>
      {who &&
        (who.kind === 'hero' ? (
          <HeroBody key={who.key} w={who} close={close} onApply={onApply} titleId={id} twice={twice} />
        ) : (
          <D6Body key={who.key} w={who} close={close} onApply={onApply} titleId={id} twice={twice} />
        ))}
    </SheetDialog>
  );
}

/** Taking back an injury entered by mistake, and the games he misses. */
export function InjuriesSheet({
  dialogRef,
  close,
  name,
  injuries,
  miss,
  onRemove,
  onMiss,
}: {
  dialogRef: Sheet['ref'];
  close: Sheet['close'];
  name: string;
  injuries: string[];
  miss: number;
  onRemove: (i: number, text: string) => void;
  onMiss: (delta: number) => void;
}) {
  const id = useId();
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy={id}>
      <div className={ui.page}>
        <h2 id={id}>Injuries · {name}</h2>
        <p className={ui.muted}>
          To take back an injury entered by mistake. Battles he misses count down as he sits them out.
        </p>
        {injuries.length === 0 && <p className={ui.muted}>No lasting injuries.</p>}
        <ul className={styles.eqList}>
          {injuries.map((j, i) => (
            <li key={`${i}:${j}`} className={styles.eqRow}>
              <span className={styles.eqName}>{j}</span>
              <button
                type="button"
                className={`${ui.buttonQuiet} ${styles.danger}`}
                onClick={() => close(() => onRemove(i, `${name}: ${j} taken back.`))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <div className={ui.row}>
          <span>Misses</span>
          <span className={styles.stepper}>
            <button
              type="button"
              aria-label={`One battle less for ${name}`}
              disabled={miss <= 0}
              onClick={() => onMiss(-1)}
            >
              −
            </button>
            <span aria-live="polite">
              {miss} battle{miss === 1 ? '' : 's'}
            </span>
            <button type="button" aria-label={`One battle more for ${name}`} onClick={() => onMiss(1)}>
              +
            </button>
          </span>
        </div>
        <div className={ui.actions}>
          <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
            Close
          </button>
        </div>
      </div>
    </SheetDialog>
  );
}

/** How a captivity ended (61 held; Rob, 02.10.2026). */
export function CaptiveSheet({
  dialogRef,
  close,
  who,
  onEnd,
}: {
  dialogRef: Sheet['ref'];
  close: Sheet['close'];
  who: { key: number; name: string; by: string } | null;
  onEnd: (fate: core.CaptiveFate, text: string) => void;
}) {
  const id = useId();
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy={id}>
      {who && <CaptiveBody key={who.key} who={who} close={close} onEnd={onEnd} titleId={id} />}
    </SheetDialog>
  );
}

function CaptiveBody({
  who,
  close,
  onEnd,
  titleId,
}: {
  who: { name: string; by: string };
  close: Sheet['close'];
  onEnd: (fate: core.CaptiveFate, text: string) => void;
  titleId: string;
}) {
  const [pick, setPick] = useState<string | undefined>(undefined);
  const [gold, setGold] = useState('');
  const goldId = useId();
  const fate: core.CaptiveFate | null =
    pick === 'exchanged' || pick === 'lost'
      ? { fate: pick }
      : pick === 'ransomed' && /^\d+$/.test(gold)
        ? { fate: 'ransomed', gold: Number(gold) }
        : null;
  const text = !fate
    ? ''
    : fate.fate === 'lost'
      ? `${who.name} never returned; he and his equipment are lost.`
      : fate.fate === 'ransomed'
        ? `${who.name} ransomed for ${fate.gold} gc; he is back.`
        : `${who.name} exchanged; he is back.`;
  return (
    <form
      className={ui.page}
      onSubmit={(e) => {
        e.preventDefault();
        if (fate) close(() => onEnd(fate, text));
      }}
    >
      <div>
        <h2 id={titleId}>Captivity · {who.name}</h2>
        <p className={ui.muted}>
          Held {who.by ? `by ${who.by}` : 'by the enemy'}. Exchanged or ransomed, he returns with all his equipment;
          otherwise he is lost with it.
        </p>
      </div>
      <Pick
        label="How it ended"
        value={pick}
        onPick={setPick}
        options={[
          { key: 'exchanged', label: 'Exchanged for a captive of ours' },
          { key: 'ransomed', label: 'Ransomed' },
          { key: 'lost', label: 'Never returned (sold, killed or sacrificed)' },
        ]}
      />
      {pick === 'ransomed' && (
        <div className={ui.field}>
          <label htmlFor={goldId}>Ransom paid, in gc</label>
          <input
            id={goldId}
            className={ui.input}
            inputMode="numeric"
            value={gold}
            autoComplete="off"
            onChange={(e) => setGold(e.target.value.replace(/\D/g, ''))}
          />
        </div>
      )}
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className={ui.button} disabled={!fate}>
          Apply
        </button>
      </div>
    </form>
  );
}
