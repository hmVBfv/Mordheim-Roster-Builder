/* A moment of the battle (C3): who and what, picked with two taps – a heroic
   deed, a blunder, a lucky escape. It becomes a public note, so leaders and
   players alike write it, at any time; words are welcome, never asked for.
   Who can be picked comes from the version each warband went in with. */
import { useId, useState, type RefObject } from 'react';
import { TAG_NAMES, TAGS, type Mention, type Tag } from '../notes/api.ts';
import { pickKey } from '../notes/NoteParts.tsx';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import type { CasualtyPayload } from './api.ts';
import type { Pick } from './sides.ts';
import { TurnField } from './TurnField.tsx';
import styles from './Battle.module.css';

export const MAX_WHO = 4;

/** Both sides of a casualty, as far as they are warriors of a warband: whom a moment about it tells of. */
export const namedIn = (c: CasualtyPayload): Mention[] =>
  [c.victim, c.attacker].flatMap((s) =>
    // without a uid and a rank it is "someone of theirs"; a Hired Sword has a rank
    s?.warbandId && (s.uid != null || s.grade) ? [{ warbandId: s.warbandId, uid: s.uid ?? 0, name: s.name }] : [],
  );

interface FormProps {
  /** null: after the battle, or a battle of the history. */
  turn: number | null;
  /** The battle is closed: the turn is picked, up to this last one. */
  lastTurn?: number;
  /** `own`: offered at once; the others fold out. */
  warbands: { warbandId: string; name: string; own: boolean }[];
  picks: Record<string, Pick[]>;
  picksError: string | null;
  /** Named from the start: the two of a casualty. */
  named: Mention[];
  onSave: (m: { tag: Tag; words: string; mentions: Mention[]; turn: number | null }) => void;
}

/** `formKey` starts the form anew each time the sheet opens. */
export function MomentSheet({
  dialogRef,
  close,
  formKey,
  ...rest
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  close: (then?: () => void) => void;
  formKey: number;
} & FormProps) {
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy="moment-title">
      <MomentForm key={formKey} close={close} {...rest} />
    </SheetDialog>
  );
}

function MomentForm({
  close,
  turn: turn0,
  lastTurn,
  warbands,
  picks,
  picksError,
  named,
  onSave,
}: FormProps & { close: (then?: () => void) => void }) {
  const wordsId = useId();
  const [mentions, setMentions] = useState<Mention[]>(named);
  const [tag, setTag] = useState<Tag | null>(null);
  const [words, setWords] = useState('');
  const [turn, setTurn] = useState(turn0);
  const near = warbands.filter((w) => w.own);
  const far = warbands.filter((w) => !w.own);
  const [others, setOthers] = useState(
    near.length === 0 || named.some((m) => far.some((w) => w.warbandId === m.warbandId)),
  );
  const isOn = (m: Mention) => mentions.some((x) => pickKey(x) === pickKey(m));
  const toggle = (m: Mention) =>
    setMentions((cur) => (isOn(m) ? cur.filter((x) => pickKey(x) !== pickKey(m)) : [...cur, m]));
  /** The warriors of one warband: who stays away last and grey, the Fallen only where the casualty names one. */
  const chips = (warbandId: string): { m: Mention; away?: string }[] => {
    const all = (picks[warbandId] ?? [])
      .filter((p) => !p.dead)
      .map((p) => ({ m: { warbandId, uid: p.side.uid ?? 0, name: p.side.name }, away: p.away }))
      .sort((a, b) => Number(!!a.away) - Number(!!b.away));
    const known = new Set(all.map((c) => pickKey(c.m)));
    const more = named.filter((m) => m.warbandId === warbandId && !known.has(pickKey(m))).map((m) => ({ m }));
    return [...new Map([...more, ...all].map((c) => [pickKey(c.m), c])).values()];
  };
  const loading = !picksError && Object.keys(picks).length === 0;
  const shown = others ? [...near, ...far] : near;
  const ready = mentions.length > 0 && !!tag;
  return (
    <form
      className={ui.page}
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) close(() => onSave({ tag, words: words.trim(), mentions, turn }));
      }}
    >
      <h2 id="moment-title">A moment{turn0 ? ` · turn ${turn0}` : ''}</h2>
      {lastTurn !== undefined && <TurnField last={lastTurn} value={turn} onChange={setTurn} />}
      <fieldset className={styles.side}>
        <legend>Who (up to four)</legend>
        {picksError && <p className={ui.message}>{picksError}</p>}
        {loading && <p className={ui.muted}>Loading the warriors…</p>}
        {shown.map((w) => {
          const list = chips(w.warbandId);
          return (
            <div key={w.warbandId} className={styles.pickFrom} role="group" aria-label={w.name}>
              {warbands.length > 1 && <small className={ui.muted}>{w.name}</small>}
              {!loading && list.length === 0 && (
                <p className={ui.muted}>This roster is not on this device yet: it comes with the connection.</p>
              )}
              <div className={styles.picks}>
                {list.map(({ m, away }) => (
                  <button
                    key={pickKey(m)}
                    type="button"
                    className={ui.buttonQuiet}
                    aria-pressed={isOn(m)}
                    disabled={!isOn(m) && (!!away || mentions.length >= MAX_WHO)}
                    onClick={() => toggle(m)}
                  >
                    {m.name}
                    {away ? ` (${away})` : ''}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        {near.length > 0 && far.length > 0 && !others && (
          <div>
            <button type="button" className={ui.buttonQuiet} onClick={() => setOthers(true)}>
              Others…
            </button>
          </div>
        )}
      </fieldset>
      <fieldset className={styles.side}>
        <legend>What</legend>
        <div className={styles.picks}>
          {TAGS.map((t) => (
            <button
              key={t}
              type="button"
              className={ui.buttonQuiet}
              aria-pressed={tag === t}
              onClick={() => setTag(tag === t ? null : t)}
            >
              {TAG_NAMES[t]}
            </button>
          ))}
        </div>
      </fieldset>
      <label className={ui.field} htmlFor={wordsId}>
        <span>A few words (optional)</span>
        <input
          id={wordsId}
          className={ui.input}
          value={words}
          maxLength={500}
          onChange={(e) => setWords(e.target.value)}
        />
      </label>
      <p className={ui.muted}>👁 Everyone in the campaign reads it.</p>
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className={ui.button} disabled={!ready}>
          Save
        </button>
      </div>
    </form>
  );
}
