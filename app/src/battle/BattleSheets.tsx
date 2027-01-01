/* The sheets of the game night (phase 4a2): a casualty and an event for the
   protocol (leaders), a correction (players). What they make goes to the
   outbox first – a table without a connection loses nothing. */
import { useId, useState, type RefObject } from 'react';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import type { Group } from '../opponents/api.ts';
import { HOW_NAMES, HOWS, MAX_HOW, type CasualtyPayload, type Entry, type Participant, type Side } from './api.ts';
import { keyOf, type Pick } from './sides.ts';
import styles from './Battle.module.css';

type Sheet = { dialogRef: RefObject<HTMLDialogElement | null>; close: (then?: () => void) => void };

const ENV = 'env';
const OTHER = 'other';

/** What a profile of the opponents is called in the protocol. */
const foeName = (g: Group, p: Group['profiles'][number]) => p.name.trim() || p.type.trim() || g.name;

function SidePicker({
  label,
  participants,
  picks,
  foes,
  value,
  onChange,
  attacker,
  kept,
}: {
  label: string;
  participants: Participant[];
  picks: Record<string, Pick[]>;
  /** The leaders' groups of opponents, offered under "Someone else". */
  foes: Group[];
  attacker?: boolean;
  /** Whom the entry being corrected already names: still offered, whatever became of him since. */
  kept?: { warband: string; pick: string };
  value: { warband: string; pick: string; name: string };
  onChange: (v: { warband: string; pick: string; name: string }) => void;
}) {
  const ids = { wb: useId(), who: useId(), foe: useId(), name: useId() };
  const isKept = (p: Pick) => kept?.warband === value.warband && kept.pick === p.key;
  // the Fallen fight no more; who cannot be in the battle stands last, greyed out
  const list = (picks[value.warband] ?? [])
    .filter((p) => !p.dead || isKept(p))
    .sort((a, b) => Number(!!a.away) - Number(!!b.away));
  const profiles = foes.filter((g) => g.profiles.length > 0);
  const foe = profiles
    .flatMap((g) => g.profiles.map((p) => ({ key: `${g.id}:${p.id}`, name: foeName(g, p) })))
    .find((x) => x.name === value.name);
  const free = value.warband === OTHER || (value.warband && value.warband !== ENV && list.length === 0);
  return (
    <fieldset className={styles.side}>
      <legend>{label}</legend>
      <label className={ui.field} htmlFor={ids.wb}>
        <span>Warband</span>
        <select
          id={ids.wb}
          className={ui.select}
          value={value.warband}
          required={!attacker}
          onChange={(e) => onChange({ warband: e.target.value, pick: '', name: '' })}
        >
          <option value="">{attacker ? 'Nobody in particular' : 'Choose…'}</option>
          {participants.map((p) => (
            <option key={p.warbandId} value={p.warbandId}>
              {p.name}
            </option>
          ))}
          {attacker && <option value={ENV}>The surroundings</option>}
          <option value={OTHER}>Someone else</option>
        </select>
      </label>
      {value.warband && value.warband !== ENV && value.warband !== OTHER && list.length > 0 && (
        <label className={ui.field} htmlFor={ids.who}>
          <span>Who</span>
          <select
            id={ids.who}
            className={ui.select}
            value={value.pick}
            required={!attacker}
            onChange={(e) => onChange({ ...value, pick: e.target.value })}
          >
            <option value="">{attacker ? 'Someone of theirs' : 'Choose…'}</option>
            {list.map((p) => (
              <option key={p.key} value={p.key} disabled={!!p.away && !isKept(p)}>
                {p.label}
                {p.away ? ` (${p.away})` : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {value.warband === OTHER && profiles.length > 0 && (
        <label className={ui.field} htmlFor={ids.foe}>
          <span>Opponent</span>
          <select
            id={ids.foe}
            className={ui.select}
            value={foe?.key ?? ''}
            onChange={(e) => {
              const [gid, pid] = e.target.value.split(':');
              const g = profiles.find((x) => x.id === gid);
              const p = g?.profiles.find((x) => x.id === pid);
              onChange({ ...value, name: g && p ? foeName(g, p) : '' });
            }}
          >
            <option value="">Someone not listed</option>
            {profiles.map((g) => (
              <optgroup key={g.id} label={g.name}>
                {g.profiles.map((p) => (
                  <option key={p.id} value={`${g.id}:${p.id}`}>
                    {foeName(g, p)}
                    {p.count > 1 ? ` ×${p.count}` : ''}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      )}
      {free && (
        <label className={ui.field} htmlFor={ids.name}>
          <span>Name</span>
          <input
            id={ids.name}
            className={ui.input}
            value={value.name}
            maxLength={120}
            required
            onChange={(e) => onChange({ ...value, name: e.target.value })}
          />
        </label>
      )}
    </fieldset>
  );
}

const sideFrom = (
  v: { warband: string; pick: string; name: string },
  picks: Record<string, Pick[]>,
  participants: Participant[],
): Side | null => {
  if (v.warband === ENV) return { name: 'The surroundings', env: true };
  if (v.warband === OTHER) return v.name.trim() ? { name: v.name.trim() } : null;
  const p = participants.find((x) => x.warbandId === v.warband);
  if (!p) return null;
  const hit = (picks[v.warband] ?? []).find((x) => x.key === v.pick);
  if (hit) return hit.side;
  if (v.name.trim()) return { warbandId: p.warbandId, name: v.name.trim(), wb: p.wbType };
  return null;
};
const valueFrom = (s: Side | null | undefined) =>
  !s
    ? { warband: '', pick: '', name: '' }
    : s.env
      ? { warband: ENV, pick: '', name: '' }
      : !s.warbandId
        ? { warband: OTHER, pick: '', name: s.name }
        : { warband: s.warbandId, pick: keyOf(s), name: s.uid == null ? s.name : '' };

/** A casualty: new, or an entry to correct (same id). `formKey` starts the form anew each time the sheet opens. */
export function CasualtySheet({ dialogRef, close, formKey, ...rest }: Sheet & { formKey: number } & CasualtyFormProps) {
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy="cas-title">
      <CasualtyForm key={formKey} close={close} {...rest} />
    </SheetDialog>
  );
}

interface CasualtyFormProps {
  participants: Participant[];
  picks: Record<string, Pick[]>;
  picksError: string | null;
  foes: Group[];
  turn: number;
  /** Who enters it: with one warband of theirs fighting, a new casualty starts with it. */
  me: string;
  entry: (Entry & { kind: 'casualty' }) | null;
  onSave: (payload: CasualtyPayload, turn: number) => void;
}

function CasualtyForm({
  close,
  participants,
  picks,
  picksError,
  foes,
  turn,
  me,
  entry,
  onSave,
}: CasualtyFormProps & { close: Sheet['close'] }) {
  // the warband that need not be chosen: the only one that fights, or else the only one of one's own
  const own = participants.filter((p) => p.playerId === me);
  const usual = participants.length === 1 ? participants[0] : own.length === 1 ? own[0] : undefined;
  const [victim, setVictim] = useState(
    entry ? valueFrom(entry.payload.victim) : { warband: usual?.warbandId ?? '', pick: '', name: '' },
  );
  const [attacker, setAttacker] = useState(valueFrom(entry?.payload.attacker));
  const [how, setHow] = useState(entry?.payload.how ?? []);
  const [note, setNote] = useState(entry?.payload.note ?? '');
  const v = sideFrom(victim, picks, participants);
  /** Nobody picked of a warband: someone of theirs. */
  const by = (): Side | null => {
    if (!attacker.warband) return null;
    const s = sideFrom(attacker, picks, participants);
    if (s) return s;
    const p = participants.find((x) => x.warbandId === attacker.warband);
    return p ? { warbandId: p.warbandId, name: p.name, wb: p.wbType } : null;
  };
  const ready = !!v && (attacker.warband !== OTHER || !!attacker.name.trim());
  return (
    <form
      className={ui.page}
      onSubmit={(e) => {
        e.preventDefault();
        if (!v) return;
        const a = by();
        close(() =>
          onSave({ victim: v, attacker: a, note: note.trim(), ...(how.length > 0 && { how }) }, entry?.turn ?? turn),
        );
      }}
    >
      <h2 id="cas-title">{entry ? 'Correct the casualty' : `Out of action · turn ${turn}`}</h2>
      {picksError && <p className={ui.message}>{picksError}</p>}
      <SidePicker
        label="Out of action"
        participants={participants}
        picks={picks}
        foes={foes}
        value={victim}
        onChange={setVictim}
        kept={entry ? valueFrom(entry.payload.victim) : undefined}
      />
      <SidePicker
        label="Taken out by"
        participants={participants}
        picks={picks}
        foes={foes}
        value={attacker}
        onChange={setAttacker}
        kept={entry ? valueFrom(entry.payload.attacker) : undefined}
        attacker
      />
      <fieldset className={styles.side}>
        <legend>How (optional)</legend>
        <div className={styles.picks}>
          {HOWS.map((h) => (
            <button
              key={h}
              type="button"
              className={ui.buttonQuiet}
              aria-pressed={how.includes(h)}
              disabled={!how.includes(h) && how.length >= MAX_HOW}
              onClick={() => setHow(how.includes(h) ? how.filter((x) => x !== h) : [...how, h])}
            >
              {HOW_NAMES[h]}
            </button>
          ))}
        </div>
      </fieldset>
      <label className={ui.field}>
        <span>What happened (optional)</span>
        <input className={ui.input} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className={ui.button} disabled={!ready}>
          {entry ? 'Save the correction' : 'Add to the protocol'}
        </button>
      </div>
    </form>
  );
}

/** Something else that happened: the ferry drifts, a building collapses. */
export function EventSheet({ dialogRef, close, formKey, ...rest }: Sheet & { formKey: number } & EventFormProps) {
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy="ev-title">
      <EventForm key={formKey} close={close} {...rest} />
    </SheetDialog>
  );
}

interface EventFormProps {
  turn: number;
  entry: (Entry & { kind: 'event' }) | null;
  onSave: (text: string, turn: number) => void;
}

function EventForm({ close, turn, entry, onSave }: EventFormProps & { close: Sheet['close'] }) {
  const [text, setText] = useState(entry?.payload.text ?? '');
  return (
    <form
      className={ui.page}
      onSubmit={(e) => {
        e.preventDefault();
        close(() => onSave(text.trim(), entry?.turn ?? turn));
      }}
    >
      <h2 id="ev-title">{entry ? 'Correct the event' : `Event · turn ${turn}`}</h2>
      <label className={ui.field}>
        <span>What happened</span>
        <textarea
          className={`${ui.textarea} ${ui.writing}`}
          value={text}
          maxLength={1000}
          rows={3}
          required
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className={ui.button} disabled={!text.trim()}>
          {entry ? 'Save the correction' : 'Add to the protocol'}
        </button>
      </div>
    </form>
  );
}

/** A correction for the leader: of one entry, or of the battle. */
export function ProposalSheet({ dialogRef, close, formKey, ...rest }: Sheet & { formKey: number } & ProposalFormProps) {
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy="prop-title">
      <ProposalForm key={formKey} close={close} {...rest} />
    </SheetDialog>
  );
}

interface ProposalFormProps {
  about: string | null;
  onSave: (text: string) => void;
}

function ProposalForm({ close, about, onSave }: ProposalFormProps & { close: Sheet['close'] }) {
  const [text, setText] = useState('');
  return (
    <form
      className={ui.page}
      onSubmit={(e) => {
        e.preventDefault();
        close(() => onSave(text.trim()));
      }}
    >
      <h2 id="prop-title">Suggest a correction</h2>
      <p className={ui.muted}>
        {about ? `About: ${about}` : 'About the battle.'} Only a leader writes the protocol; they take it over or not.
      </p>
      <label className={ui.field}>
        <span>What should it say?</span>
        <textarea
          className={`${ui.textarea} ${ui.writing}`}
          value={text}
          maxLength={1000}
          rows={3}
          required
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className={ui.button} disabled={!text.trim()}>
          Send to the leader
        </button>
      </div>
    </form>
  );
}
