/* Why a warrior misses the next battle, asked when that is switched on by hand (#296): what is chosen or typed here is what the card says and
   what the chronicle keeps once the battle is counted – never a guess from the injuries he carries. Nothing chosen: "not taking part". */
import * as core from '@mordheim/core';
import { useId, useState, type RefObject } from 'react';
import choice from '../ui/Choice.module.css';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';

export interface AwayAsk {
  /** A new one each time, so the form starts empty. */
  key: number;
  who: string;
  /** The reasons his injuries offer, beside "by choice" and his own words. */
  reasons: { label: string; why: string }[];
  /** In a campaign the others read it in the chronicle. */
  shared: boolean;
  save: (why: string) => void;
}

const OWN = 'own';

/** What his injuries can keep him out for: an Old Battle Wound on a 1, a Deep Wound. The wording of the latter is the injury's, which the
    post-battle sequence knows it by (core pbLaidUp). */
export function awayReasons(data: core.GameData, codes: string[]): AwayAsk['reasons'] {
  const out: AwayAsk['reasons'] = [];
  if (codes.includes('32')) out.push({ label: 'Old Battle Wound (rolled a 1)', why: 'Old Battle Wound' });
  if (codes.includes('35')) out.push({ label: 'Deep Wound', why: data.INJEN['35']! });
  out.push({ label: 'By choice', why: 'by choice' });
  return out;
}

function AwayForm({ ask, titleId, close }: { ask: AwayAsk; titleId: string; close: (then?: () => void) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [words, setWords] = useState('');
  const name = useId();
  const option = (value: string, label: string) => (
    <label key={value} className={picked === value ? `${choice.choice} ${choice.chosen}` : choice.choice}>
      <input type="radio" name={name} checked={picked === value} onChange={() => setPicked(value)} />
      <span>{label}</span>
    </label>
  );
  return (
    <form
      method="dialog"
      className={ui.page}
      onSubmit={(e) => {
        e.preventDefault();
        const why = picked === OWN ? core.ownReason(words) : (picked ?? '');
        close(() => ask.save(why));
      }}
    >
      <h2 id={titleId}>Why does {ask.who} miss it?</h2>
      <fieldset className={choice.who} aria-labelledby={titleId}>
        {ask.reasons.map((r) => option(r.why, r.label))}
        {option(OWN, 'Another reason')}
      </fieldset>
      {picked === OWN && (
        <label className={ui.field}>
          <span>Reason</span>
          <input className={ui.input} value={words} maxLength={60} onChange={(e) => setWords(e.target.value)} />
        </label>
      )}
      <p className={ui.muted}>
        Without a reason it reads “not taking part”.
        {ask.shared && ' Everyone in the campaign can read it in the chronicle.'}
      </p>
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className={ui.button}>
          Misses next battle
        </button>
      </div>
    </form>
  );
}

export function AwaySheet({
  dialogRef,
  close,
  ask,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  close: (then?: () => void) => void;
  ask: AwayAsk | null;
}) {
  const id = useId();
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy={id}>
      {ask && <AwayForm key={ask.key} ask={ask} titleId={id} close={close} />}
    </SheetDialog>
  );
}
