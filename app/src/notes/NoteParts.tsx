/* A note on screen and the sheet to write one (phase 4a3; docs/mockups/
   visibility.html, game-night.html): who may read it shown in symbol,
   word and its own surface; a sealed note of someone else's as what it is
   – sealed, without its words. Used on the Notes tab and at the game night. */
import { useId, useState, type RefObject } from 'react';
import type { Pick } from '../battle/sides.ts';
import { TurnField } from '../battle/TurnField.tsx';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import { SwipeRow } from '../ui/swipe/SwipeRow.tsx';
import ui from '../ui/ui.module.css';
import {
  besideName,
  debriefOf,
  isSealed,
  KIND_NAMES,
  momentOf,
  momentText,
  noteName,
  onlyNames,
  TAG_NAMES,
  type FullNote,
  type Kind,
  type Mention,
  type Note,
  type NoteBody,
  type Visibility,
} from './api.ts';
import styles from './Notes.module.css';
import choiceCss from '../ui/Choice.module.css';

export const VISIBILITY_WORDS: Record<Visibility, { mark: string; word: string }> = {
  public: { mark: '👁', word: 'Everyone' },
  sealed: { mark: '🔒', word: 'Sealed' },
  leader: { mark: '⚑', word: 'Leaders only' },
};

export function NoteCard({
  n,
  battleName,
  pending,
  refused,
  canEdit,
  canRemove,
  onEdit,
  onRemove,
  swipe,
  place,
}: {
  n: Note;
  /** The name its place on the page goes by, for a way there. */
  place?: string;
  battleName: (id: string | null) => string;
  pending?: boolean;
  refused?: string;
  canEdit: boolean;
  canRemove: boolean;
  onEdit: () => void;
  onRemove: () => void;
  /** The row can be swiped away: on the Notes tab, never at the game night. */
  swipe?: boolean;
}) {
  if (isSealed(n)) {
    return (
      <li className={`${styles.note} ${styles.sealed}`}>
        <small>
          {n.author} · <span className={styles.sealedWord}>🔒 Sealed until {battleName(n.sealedUntil)} is closed</span>
        </small>
        <p className={styles.placeholder}>
          This note is sealed. It opens for everyone when {battleName(n.sealedUntil)} is closed.
        </p>
      </li>
    );
  }
  const v = VISIBILITY_WORDS[n.visibility];
  const speaker = n.kind === 'quote' ? n.mentions[0] : undefined;
  const named = n.kind === 'quote' ? n.mentions.slice(1) : n.mentions;
  const moment = momentOf(n);
  // a moment or an answer of the debrief stands under its own name
  const picked = moment || debriefOf(n);
  const bare = onlyNames(n);
  const look = `${styles.note} ${n.visibility === 'leader' ? styles.leader : ''} ${n.visibility === 'sealed' ? styles.opened : ''}`;
  const words = (
    <>
      <small className={styles.line}>
        <span>
          {picked ? (
            <>
              <span className={styles.kind}>{noteName(n)}</span>
              {n.turn ? ` · turn ${n.turn}` : ''} · {n.author}
            </>
          ) : (
            <>
              {n.author}
              {n.turn ? ` · turn ${n.turn}` : ''}
            </>
          )}
          {pending && <span className={styles.pending}> · ⏳ on this phone</span>}
          {refused && <span className={styles.refused}> · not taken: {refused}</span>}
        </span>
        <span className={n.visibility === 'public' ? undefined : styles.visible}>
          {v.mark}{' '}
          {n.visibility === 'sealed'
            ? n.opened
              ? 'Opened after the battle'
              : `Sealed until ${battleName(n.sealedUntil)} is closed`
            : v.word}
        </span>
      </small>
      {n.kind === 'quote' ? (
        <blockquote className={styles.quote}>
          <p>“{n.text}”</p>
          {speaker && <footer>— {speaker.name}</footer>}
        </blockquote>
      ) : (
        <p>
          {!picked && n.kind !== 'general' && <span className={styles.kind}>{noteName(n)} </span>}
          {bare ? <strong>{bare}</strong> : (besideName(n) ?? n.text)}
        </p>
      )}
      {!bare && !debriefOf(n) && named.length > 0 && <small>With {named.map((m) => m.name).join(', ')}</small>}
      {n.edited && <small>edited</small>}
      {(canEdit || canRemove) && (
        <div className={styles.acts}>
          {canEdit && (
            <button type="button" className={ui.buttonQuiet} onClick={onEdit}>
              Edit
            </button>
          )}
          {canRemove && (
            <button type="button" className={ui.buttonQuiet} onClick={onRemove}>
              Take out
            </button>
          )}
        </div>
      )}
    </>
  );
  if (!swipe)
    return (
      <li className={look} id={place} tabIndex={place ? -1 : undefined}>
        {words}
      </li>
    );
  return (
    <SwipeRow
      name={`A note by ${n.author}`}
      gone={canRemove ? { label: 'Take out', run: onRemove, safe: 'none' } : undefined}
      menu={canRemove && canEdit ? [{ label: 'Edit', run: onEdit }] : undefined}
      head={<div className={look}>{words}</div>}
    />
  );
}

export interface BattleChoice {
  id: string;
  label: string;
  open: boolean;
}

interface FormProps {
  battles: BattleChoice[];
  /** The battle's page: the note belongs to this battle, at this turn. Once it is closed there is none of its own, and with `lastTurn` it is picked. */
  fixed?: { battleId: string; turn: number | null; lastTurn?: number };
  kind: Kind;
  canLead: boolean;
  warbands: { warbandId: string; name: string }[];
  picks: Record<string, Pick[]>;
  note: FullNote | null;
  /** A leader correcting another's words: only the words. */
  wordsOnly?: boolean;
  onSave: (body: NoteBody) => void;
}

export function NoteSheet({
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
    <SheetDialog dialogRef={dialogRef} labelledBy="note-title">
      <NoteForm key={formKey} close={close} {...rest} />
    </SheetDialog>
  );
}

// the men of a group share its uid, and a Hired Sword has none: the name tells them apart
export const pickKey = (m: Mention) => `${m.warbandId}|${m.uid}|${m.name}`;

/** The choice "what it was", among the kinds, of a note that is a moment. */
const MOMENT = 'moment';

function NoteForm({
  close,
  battles,
  fixed,
  kind: kind0,
  canLead,
  warbands,
  picks,
  note,
  wordsOnly,
  onSave,
}: FormProps & { close: (then?: () => void) => void }) {
  const ids = { battle: useId(), kind: useId(), text: useId(), who: useId(), add: useId() };
  const [battleId, setBattleId] = useState<string>(
    note?.battleId ?? fixed?.battleId ?? battles.find((b) => b.open)?.id ?? '',
  );
  const [kind, setKind] = useState<Kind>(note?.kind ?? kind0);
  // a moment stays one until another kind is chosen
  const [tag, setTag] = useState(note?.tag ?? '');
  const moment = note && momentOf(note);
  const [text, setText] = useState(note?.text ?? '');
  const [visibility, setVisibility] = useState<Visibility>(note?.visibility ?? 'public');
  const [mentions, setMentions] = useState<Mention[]>(note?.mentions ?? []);
  const [turn, setTurn] = useState(note?.turn ?? fixed?.turn ?? null);
  // anybody who was ever on a roster can be written about: the Fallen too, and the hired (uid 0, known by name)
  const roster = warbands.flatMap((w) =>
    (picks[w.warbandId] ?? []).map((p) => ({
      warbandId: w.warbandId,
      uid: p.side.uid ?? 0,
      name: p.side.name,
      label: `${p.side.name} (${w.name}${p.side.fallenIdx != null ? ', fallen' : ''})`,
    })),
  );
  // two nameless men of one group who fell read the same: offered once
  const all: (Mention & { label: string })[] = [...new Map(roster.map((m) => [pickKey(m), m])).values()];
  const battle = battles.find((b) => b.id === battleId);
  const canSeal = !!battle && (battle.open || note?.visibility === 'sealed');
  const speaker = kind === 'quote' ? mentions[0] : undefined;
  const others = kind === 'quote' ? mentions.slice(1) : mentions;
  const setSpeaker = (key: string) => {
    const m = all.find((x) => pickKey(x) === key);
    setMentions([
      ...(m ? [{ warbandId: m.warbandId, uid: m.uid, name: m.name }] : []),
      ...others.filter((x) => !m || pickKey(x) !== key),
    ]);
  };
  const add = (key: string) => {
    const m = all.find((x) => pickKey(x) === key);
    if (m && !mentions.some((x) => pickKey(x) === key))
      setMentions([...mentions, { warbandId: m.warbandId, uid: m.uid, name: m.name }]);
  };
  const effective: Visibility = visibility === 'sealed' && !canSeal ? 'public' : visibility;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    // the app's own sentence about a moment follows whom it names
    const own = note && moment && tag && mentions.length > 0 && text === note.text && onlyNames(note);
    // a quote without a speaker keeps the others named after an empty first place out
    close(() =>
      onSave({
        battleId: battleId || null,
        turn: fixed && battleId === fixed.battleId ? turn : (note?.turn ?? null),
        kind,
        text: own
          ? momentText(
              moment,
              mentions.map((m) => m.name),
            )
          : text.trim(),
        visibility: effective,
        mentions,
        // said anew each time: an edit may replace one that was never sent
        ...(note && {
          tag: note.tag === undefined ? undefined : tag,
          protocolEntryId: (battleId || null) === note.battleId ? note.protocolEntryId : null,
          warbandId: note.warbandId,
        }),
      }),
    );
  };

  return (
    <form className={ui.page} onSubmit={submit}>
      <h2 id="note-title">
        {note ? (wordsOnly ? 'Correct the note' : 'Edit the note') : kind === 'quote' ? 'A quote' : 'A note'}
        {fixed?.turn ? ` · turn ${note?.turn ?? fixed.turn}` : ''}
      </h2>
      {/* a sealed one stands before the battle, whatever the turn */}
      {fixed?.lastTurn !== undefined && !wordsOnly && note?.visibility !== 'sealed' && (
        <TurnField last={fixed.lastTurn} value={turn} onChange={setTurn} />
      )}
      {!fixed && !wordsOnly && (
        <label className={ui.field} htmlFor={ids.battle}>
          <span>About</span>
          <select id={ids.battle} className={ui.select} value={battleId} onChange={(e) => setBattleId(e.target.value)}>
            <option value="">The campaign in general</option>
            {battles.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {!wordsOnly && (
        <label className={ui.field} htmlFor={ids.kind}>
          <span>Kind</span>
          <select
            id={ids.kind}
            className={ui.select}
            value={tag && moment ? MOMENT : kind}
            onChange={(e) => {
              const same = e.target.value === MOMENT;
              // an answer of the debrief is one again under its own kind
              const answer = note && debriefOf(note) && e.target.value === note.kind;
              setTag(same || answer ? note!.tag! : '');
              setKind(same ? note!.kind : (e.target.value as Kind));
            }}
          >
            {moment && <option value={MOMENT}>{TAG_NAMES[moment]}</option>}
            {(Object.keys(KIND_NAMES) as Kind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_NAMES[k]}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'quote' && !wordsOnly && (
        <label className={ui.field} htmlFor={ids.who}>
          <span>Who says it?</span>
          <select
            id={ids.who}
            className={ui.select}
            value={speaker ? pickKey(speaker) : ''}
            onChange={(e) => setSpeaker(e.target.value)}
          >
            <option value="">Someone not on a roster</option>
            {all.map((m) => (
              <option key={pickKey(m)} value={pickKey(m)}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={ui.field} htmlFor={ids.text}>
        <span>{kind === 'quote' ? 'What was said' : 'What happened'}</span>
        <textarea
          id={ids.text}
          className={`${ui.textarea} ${ui.writing}`}
          value={text}
          rows={4}
          maxLength={20000}
          required
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {!wordsOnly && all.length > 0 && (
        <div className={ui.field}>
          <label htmlFor={ids.add}>Who is in it? (optional)</label>
          {others.length > 0 && (
            <ul className={styles.chips} aria-label="Named">
              {others.map((m) => (
                <li key={pickKey(m)}>
                  <button
                    type="button"
                    className={ui.buttonQuiet}
                    aria-label={`Take ${m.name} out of the note`}
                    onClick={() => setMentions(mentions.filter((x) => pickKey(x) !== pickKey(m) || x === speaker))}
                  >
                    {m.name} ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          <select id={ids.add} className={ui.select} value="" onChange={(e) => add(e.target.value)}>
            <option value="">Name a warrior…</option>
            {all
              .filter((m) => !mentions.some((x) => pickKey(x) === pickKey(m)))
              .map((m) => (
                <option key={pickKey(m)} value={pickKey(m)}>
                  {m.label}
                </option>
              ))}
          </select>
        </div>
      )}
      {!wordsOnly && (
        <fieldset className={choiceCss.who}>
          <legend>Who can read this?</legend>
          <label className={`${choiceCss.choice} ${effective === 'public' ? choiceCss.chosen : ''}`}>
            <input
              type="radio"
              name="note-visibility"
              checked={effective === 'public'}
              onChange={() => setVisibility('public')}
            />
            <span>
              👁 Everyone in the campaign<small>Players, leaders and viewers, from now on.</small>
            </span>
          </label>
          {canSeal && (
            <label className={`${choiceCss.choice} ${effective === 'sealed' ? choiceCss.chosen : ''}`}>
              <input
                type="radio"
                name="note-visibility"
                checked={effective === 'sealed'}
                onChange={() => setVisibility('sealed')}
              />
              <span>
                🔒 Sealed until {battle!.label} is closed
                <small>Nobody can read it before – not the leader, not the admin. Then it opens for everyone.</small>
              </span>
            </label>
          )}
          {canLead && (
            <label className={`${choiceCss.choice} ${effective === 'leader' ? choiceCss.chosen : ''}`}>
              <input
                type="radio"
                name="note-visibility"
                checked={effective === 'leader'}
                onChange={() => setVisibility('leader')}
              />
              <span>
                ⚑ Leaders only<small>Players and viewers never receive it.</small>
              </span>
            </label>
          )}
        </fieldset>
      )}
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className={ui.button} disabled={!text.trim()}>
          {note ? 'Save' : 'Save the note'}
        </button>
      </div>
    </form>
  );
}
