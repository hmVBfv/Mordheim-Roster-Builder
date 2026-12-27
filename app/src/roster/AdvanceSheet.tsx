/* An advance as rolled at the table (phase 3c, mockup roster.html "Advance"):
   the 2D6, the row of the table it lands on, and the choice that row
   leaves – a characteristic (not past the maximum), a skill from his lists
   or a spell instead, or for a group "The lad's got talent". */
import type { StatKey } from '@mordheim/core';
import { useId, useState } from 'react';
import { RuleWords } from '../ui/RuleWords.tsx';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import type { useSheet } from '../ui/useSheet.ts';
import { rowFor, STAT_NAMES, type AdvanceView, type Taken } from './advance.ts';
import styles from './Roster.module.css';

type Sheet = ReturnType<typeof useSheet>;
const rollDie = (): number => 1 + Math.floor(Math.random() * 6);

export type AdvanceChoice =
  | { kind: 'stat'; stat: StatKey }
  | { kind: 'skill'; skill: string }
  | { kind: 'spell'; spell: string; own: boolean }
  | { kind: 'reduce'; spell: string }
  | { kind: 'talent'; man: number; lists: string[] }
  /** A Prospect takes the place of a fallen Hero (Promotion Only): which Hero, which man, his two skill lists. */
  | { kind: 'place'; place: number; man: number; lists: string[] };

function Body({
  v,
  close,
  onApply,
  titleId,
}: {
  v: AdvanceView;
  close: Sheet['close'];
  onApply: (c: AdvanceChoice, text: string) => void;
  titleId: string;
}) {
  const [roll, setRoll] = useState('');
  const [stat, setStat] = useState<StatKey | null>(null);
  const [die, setDie] = useState('');
  const [kind, setKind] = useState<'skill' | 'spell'>('skill'); // what a "new skill" roll gives: a skill, or a spell instead
  const [pick, setPick] = useState<string | null>(null); // "skill:…", "spell:…", "reduce:i"
  const [man, setMan] = useState(0);
  const [lists, setLists] = useState<string[]>([]);
  const [place, setPlace] = useState<number | null>(null);
  const fill = v.fill ?? null;
  const placeOk = fill && place != null && lists.length === 2 ? (fill.heirs.find((h) => h.id === place) ?? null) : null;
  const row = rowFor(v.table, Number(roll));
  const open = row?.stats?.filter((k) => v.canRaise[k]) ?? [];
  // a row that says "roll a D6" is decided by the die, not chosen (#144): 1–3 the first, 4–6 the second; at his maximum he takes the other
  const dieRow = row?.kind === 'stat' && row.d6 && row.stats?.length === 2 ? row.stats : null;
  const dieN = /^[1-6]$/.test(die) ? Number(die) : 0;
  const named = dieRow && dieN ? dieRow[dieN <= 3 ? 0 : 1]! : null;
  const chosenStat =
    row?.kind === 'stat'
      ? dieRow
        ? named && open.includes(named)
          ? named
          : named && open.length === 1
            ? open[0]!
            : null
        : stat && open.includes(stat)
          ? stat
          : open.length === 1
            ? open[0]!
            : null
      : null;
  const again = row?.kind === 'stat' && !open.length;
  const talent = row?.kind === 'talent' ? v.talent : null;
  const talentOk = !!talent && 'men' in talent && (talent.fixed ? true : lists.length === 2);
  const all = v.skills.flatMap((g) => g.items);
  const pickedSpell = pick?.startsWith('spell:') ? v.spells?.items.find((s) => s.key === pick.slice(6)) : undefined;
  const pickedText = pick?.startsWith('skill:') ? all.find((s) => s.key === pick.slice(6))?.text : pickedSpell?.text;

  let choice: AdvanceChoice | null = null;
  let text = '';
  if (row?.kind === 'stat' && chosenStat) {
    choice = { kind: 'stat', stat: chosenStat };
    text = `${v.name}: +1 ${STAT_NAMES[chosenStat]}.`;
  }
  if (row?.kind === 'skill' && pick) {
    const [k, rest] = [pick.slice(0, pick.indexOf(':')), pick.slice(pick.indexOf(':') + 1)];
    if (k === 'skill') {
      choice = { kind: 'skill', skill: rest };
      text = `${v.name} learned ${rest}.`;
    }
    if (k === 'spell') {
      choice = { kind: 'spell', spell: rest, own: !!v.spells?.own };
      text = `${v.name} learned the spell ${v.spells?.items.find((s) => s.key === rest)?.name ?? rest}.`;
    }
    if (k === 'reduce') {
      choice = { kind: 'reduce', spell: rest };
      text = `${v.name}: ${v.spells?.items.find((s) => s.key === rest)?.name ?? rest} is 1 easier to cast.`;
    }
  }
  if (row?.kind === 'talent' && talent && 'men' in talent && talentOk) {
    choice = { kind: 'talent', man, lists };
    text = `${talent.men[man]?.name ?? 'One man'} of ${v.name} is a Hero now.`;
  }

  return (
    <form
      className={ui.page}
      onSubmit={(e) => {
        e.preventDefault();
        if (choice) {
          const c = choice,
            t = text;
          close(() => onApply(c, t));
        }
      }}
    >
      <div className={ui.stack}>
        <h2 id={titleId}>Advance · {v.name}</h2>
        <p className={ui.muted}>
          {v.kind === 'hench'
            ? 'The group rolls 2D6 once on the Henchmen table; every man gets the advance.'
            : v.kind === 'hire'
              ? 'Hired Swords gain experience like Henchmen (2, 5, 9, 14) but roll on the Heroes table.'
              : 'Heroes roll 2D6 on the Heroes table.'}{' '}
          Taken {v.applied} of {v.earned} earned.
        </p>
        {v.applied >= v.earned && (
          <p className={ui.muted}>
            No advance is due by his experience; enter one only if the rules give it (a scenario, a house rule).
          </p>
        )}
      </div>
      <details className={styles.table}>
        <summary className={ui.fold}>The table</summary>
        <ul>
          {v.table.map((r) => (
            <li key={r.from}>
              <b>{r.from === r.to ? r.from : `${r.from}–${r.to}`}</b> {r.label}
              {r.how && <small> – {r.how}</small>}
            </li>
          ))}
        </ul>
      </details>
      {fill && (
        <section className={styles.result} aria-label="Take the place of a fallen Hero">
          <h3>A Hero has fallen</h3>
          <p>
            A {fill.unit} takes the place of a fallen Hero – at any time, with no roll. He becomes that Hero, with his
            rules and his gear; his profile, his advances and his experience stay his own. What he carried goes to the
            stash. He may roll once on the Heroes' table now.
          </p>
          <label className={ui.field}>
            <span>Takes the place of</span>
            <select
              value={place ?? ''}
              onChange={(e) => setPlace(e.target.value === '' ? null : Number(e.target.value))}
            >
              <option value="">Choose a fallen Hero</option>
              {fill.heirs.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </label>
          {fill.men.length > 1 && (
            <div className={styles.pickRow} role="group" aria-label="Which man">
              {fill.men.map((m) => (
                <button key={m.i} type="button" aria-pressed={man === m.i} onClick={() => setMan(m.i)}>
                  {m.name}
                </button>
              ))}
            </div>
          )}
          <p className={ui.muted}>His two skill lists, from those of the warband's Heroes ({lists.length} of 2):</p>
          <div className={styles.pickRow} role="group" aria-label="Skill lists for the Hero">
            {fill.lists.map((l) => {
              const on = lists.includes(l.key);
              return (
                <button
                  key={l.key}
                  type="button"
                  aria-pressed={on}
                  disabled={!on && lists.length >= 2}
                  onClick={() => setLists(on ? lists.filter((x) => x !== l.key) : [...lists, l.key])}
                >
                  {l.name}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className={ui.button}
            disabled={placeOk === null}
            onClick={() => {
              if (placeOk)
                close(() =>
                  onApply(
                    { kind: 'place', place: placeOk.id, man, lists },
                    `${fill.men[man]?.name ?? 'One man'} of ${v.name} took the place of ${placeOk.name}.`,
                  ),
                );
            }}
          >
            Take his place
          </button>
        </section>
      )}
      <label className={ui.field}>
        <span>2D6 as rolled</span>
        <input
          className={ui.input}
          inputMode="numeric"
          maxLength={2}
          value={roll}
          autoComplete="off"
          onChange={(e) => {
            setRoll(e.target.value.replace(/\D/g, ''));
            setStat(null);
            setPick(null);
            setDie('');
          }}
        />
      </label>
      <button
        type="button"
        className={ui.buttonQuiet}
        onClick={() => {
          setRoll(String(rollDie() + rollDie()));
          setStat(null);
          setPick(null);
          setDie('');
        }}
      >
        Roll 2D6 here
      </button>
      <div className={styles.result} aria-live="polite">
        {!row ? (
          <p className={ui.muted}>Enter the total of two dice, 2–12.</p>
        ) : (
          <>
            <h3>
              {roll} · {row.label}
            </h3>
            {row.how && <p>{row.how}</p>}
            {row.kind === 'stat' && (
              <>
                {again ? (
                  <div className={styles.again} role="alert">
                    <p>
                      <b>Roll the 2D6 again.</b>{' '}
                      {row.stats!.length > 1 ? 'Both are at his maximum.' : 'It is at his maximum.'}
                    </p>
                    <button
                      type="button"
                      className={ui.buttonQuiet}
                      onClick={() => {
                        setRoll('');
                        setStat(null);
                        setDie('');
                      }}
                    >
                      Roll again
                    </button>
                  </div>
                ) : dieRow ? (
                  <>
                    <label className={ui.field}>
                      <span>D6 as rolled</span>
                      <input
                        className={ui.input}
                        inputMode="numeric"
                        maxLength={1}
                        value={die}
                        autoComplete="off"
                        onChange={(e) => setDie(e.target.value.replace(/[^1-6]/g, ''))}
                      />
                    </label>
                    <button type="button" className={ui.buttonQuiet} onClick={() => setDie(String(rollDie()))}>
                      Roll the D6 here
                    </button>
                    {chosenStat && (
                      <p>
                        <b>+1 {STAT_NAMES[chosenStat]}</b>
                        {named && named !== chosenStat && (
                          <>
                            {' '}
                            · {STAT_NAMES[named]} is at his maximum: he takes {STAT_NAMES[chosenStat]}
                          </>
                        )}
                      </p>
                    )}
                    <p className={ui.muted}>{v.maxNote}</p>
                  </>
                ) : (
                  <>
                    <div className={styles.pickRow} role="group" aria-label="Characteristic">
                      {row.stats!.map((k) => (
                        <button
                          key={k}
                          type="button"
                          disabled={!v.canRaise[k]}
                          aria-pressed={chosenStat === k}
                          onClick={() => setStat(k)}
                        >
                          +1 {STAT_NAMES[k]}
                          {!v.canRaise[k] && <small> at his maximum</small>}
                        </button>
                      ))}
                    </div>
                    {open.length > 0 && open.length < row.stats!.length && row.stats!.length > 1 && (
                      <p className={ui.muted}>One is at his maximum: he takes the other.</p>
                    )}
                    <p className={ui.muted}>{v.maxNote}</p>
                  </>
                )}
              </>
            )}
            {row.kind === 'skill' && (
              <>
                {v.spells && (
                  <div className={styles.kinds} role="group" aria-label="What he learns">
                    <button
                      type="button"
                      aria-pressed={kind === 'skill'}
                      onClick={() => {
                        setKind('skill');
                        setPick(null);
                      }}
                    >
                      New skill
                    </button>
                    <button
                      type="button"
                      aria-pressed={kind === 'spell'}
                      onClick={() => {
                        setKind('spell');
                        setPick(null);
                      }}
                    >
                      Spell · {v.spells.lore}
                    </button>
                  </div>
                )}
                {(kind === 'skill' || !v.spells) &&
                  v.skills.map((g) => (
                    <div key={g.label} className={styles.skillGroup} role="group" aria-label={g.label}>
                      <span>{g.label}</span>
                      <ul className={styles.pickGrid}>
                        {g.items.map((s) => (
                          <li key={s.key}>
                            <button
                              type="button"
                              disabled={s.known}
                              title={s.text || undefined}
                              aria-pressed={pick === `skill:${s.key}`}
                              onClick={() => setPick(`skill:${s.key}`)}
                            >
                              {s.name}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                {kind === 'spell' && v.spells && (
                  <button
                    type="button"
                    className={ui.buttonQuiet}
                    onClick={() => {
                      // the spell is generated at random (rulebook); a known one is rolled again and gets easier to cast
                      const items = v.spells!.items;
                      const buf = new Uint32Array(1);
                      crypto.getRandomValues(buf);
                      const s = items[buf[0]! % items.length]!;
                      setPick(s.known ? `reduce:${s.key}` : `spell:${s.key}`);
                    }}
                  >
                    Draw a spell at random
                  </button>
                )}
                {kind === 'spell' && v.spells && (
                  <div className={styles.skillGroup} role="group" aria-label={v.spells.lore}>
                    <ul className={styles.pickGrid}>
                      {v.spells.items.map((s) => (
                        <li key={s.key}>
                          {s.known ? (
                            <button
                              type="button"
                              title="Known: rolled again, it gets 1 easier to cast"
                              aria-pressed={pick === `reduce:${s.key}`}
                              onClick={() => setPick(`reduce:${s.key}`)}
                            >
                              {s.name} −1
                              {s.diff && (
                                <small>
                                  cast on {s.diff}
                                  {s.diff.endsWith('auto') ? '' : '+'}
                                </small>
                              )}
                            </button>
                          ) : (
                            <button
                              type="button"
                              title={s.text || undefined}
                              aria-pressed={pick === `spell:${s.key}`}
                              onClick={() => setPick(`spell:${s.key}`)}
                            >
                              {s.name}
                              {s.diff && (
                                <small>
                                  cast on {s.diff}
                                  {s.diff === 'auto' ? '' : '+'}
                                </small>
                              )}
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {pickedText && (
                  <p className={styles.text}>
                    <RuleWords parts={pickedSpell?.parts ?? [pickedText]} />
                  </p>
                )}
              </>
            )}
            {row.kind === 'talent' &&
              talent &&
              ('why' in talent ? (
                <p>No: {talent.why}.</p>
              ) : (
                <>
                  <p>
                    One man of the group becomes a Hero. He keeps his experience, equipment and increases; the rest of
                    the group rolls again, re-rolling 10–12.
                  </p>
                  <div className={styles.pickRow} role="group" aria-label="Who">
                    {talent.men.map((m) => (
                      <button key={m.i} type="button" aria-pressed={man === m.i} onClick={() => setMan(m.i)}>
                        {m.name}
                      </button>
                    ))}
                  </div>
                  {talent.fixed ? (
                    <p className={ui.muted}>His skill lists are fixed: {talent.fixed.join(' and ')}.</p>
                  ) : (
                    <>
                      <p className={ui.muted}>
                        His two skill lists, from those of the warband's Heroes ({lists.length} of 2):
                      </p>
                      <div className={styles.pickRow} role="group" aria-label="Skill lists">
                        {talent.lists.map((l) => {
                          const on = lists.includes(l.key);
                          return (
                            <button
                              key={l.key}
                              type="button"
                              aria-pressed={on}
                              disabled={!on && lists.length >= 2}
                              onClick={() => setLists(on ? lists.filter((x) => x !== l.key) : [...lists, l.key])}
                            >
                              {l.name}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </>
              ))}
          </>
        )}
      </div>
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className={ui.button} disabled={!choice}>
          Apply
        </button>
      </div>
    </form>
  );
}

export function AdvanceSheet({
  dialogRef,
  close,
  view,
  onApply,
}: {
  dialogRef: Sheet['ref'];
  close: Sheet['close'];
  view: (AdvanceView & { key: number }) | null;
  onApply: (c: AdvanceChoice, text: string) => void;
}) {
  const id = useId();
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy={id}>
      {view && <Body key={view.key} v={view} close={close} onApply={onApply} titleId={id} />}
    </SheetDialog>
  );
}

/* Taking back what was taken by mistake: each removal closes the sheet and
   leaves a notice with Undo. */
export type Correction =
  | { kind: 'stat'; stat: StatKey }
  | { kind: 'skill'; index: number }
  | { kind: 'spell'; index: number }
  | { kind: 'unreduce'; index: number };

export function TakenSheet({
  dialogRef,
  close,
  name,
  taken,
  onRemove,
}: {
  dialogRef: Sheet['ref'];
  close: Sheet['close'];
  name: string;
  taken: Taken | null;
  onRemove: (c: Correction, text: string) => void;
}) {
  const id = useId();
  const empty = taken && !taken.advances.length && !taken.skills.length && !taken.spells.length;
  const row = (key: string, label: string, sub: string, c: Correction, text: string) => (
    <li key={key} className={styles.eqRow}>
      <span className={styles.eqName}>
        {label}
        {sub && <small>{sub}</small>}
      </span>
      <button
        type="button"
        className={`${ui.buttonQuiet} ${styles.danger}`}
        onClick={() => close(() => onRemove(c, text))}
      >
        Remove
      </button>
    </li>
  );
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy={id}>
      <div className={ui.page}>
        <h2 id={id}>Advances · {name}</h2>
        <p className={ui.muted}>
          To take back an advance entered by mistake. A real loss (an injury) is entered as an injury.
        </p>
        {empty && <p className={ui.muted}>Nothing taken yet.</p>}
        {taken && (
          <ul className={styles.eqList}>
            {taken.advances.map((a) =>
              row(
                `a:${a.stat}`,
                `+${a.n} ${STAT_NAMES[a.stat]}`,
                '',
                { kind: 'stat', stat: a.stat },
                `${name}: one +1 ${STAT_NAMES[a.stat]} taken back.`,
              ),
            )}
            {taken.skills.map((s) =>
              row(
                `s:${s.i}`,
                s.name,
                s.text.slice(0, 90),
                { kind: 'skill', index: s.i },
                `${name}: ${s.name} taken back.`,
              ),
            )}
            {taken.spells.flatMap((s) =>
              s.red
                ? // one entry for each time it was made easier, so each can be taken back on its own (#151)
                  Array.from({ length: s.red }, (_, n) =>
                    row(
                      `p:${s.i}:${n}`,
                      s.name,
                      '1 easier to cast',
                      { kind: 'unreduce', index: s.i },
                      `${name}: one step easier taken back.`,
                    ),
                  )
                : [row(`p:${s.i}`, s.name, 'spell', { kind: 'spell', index: s.i }, `${name}: ${s.name} taken back.`)],
            )}
          </ul>
        )}
        <div className={ui.actions}>
          <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
            Close
          </button>
        </div>
      </div>
    </SheetDialog>
  );
}
