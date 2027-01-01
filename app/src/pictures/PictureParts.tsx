/* A picture on screen and the sheet to send one (phase 4a3, part 2;
   concept.md 4.5–4.6): a screenshot from Tabletop Simulator or a photo of
   the table, at a battle (and its turn) or about the campaign in general.
   Who may see it is chosen like a note's: everyone, or leaders only. The
   picture is made smaller on this phone first; what leaves it is only the
   pixels. With a finger, "Take a photo" opens the camera straight away. */
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { TurnField } from '../battle/TurnField.tsx';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import { SwipeRow } from '../ui/swipe/SwipeRow.tsx';
import ui from '../ui/ui.module.css';
import type { BattleChoice } from '../notes/NoteParts.tsx';
import { localAddress, pictureUrl, type PictureMeta, type PictureVisibility, type ShownPicture } from './api.ts';
import styles from './Pictures.module.css';
import { shrink, type Shrunk } from './shrink.ts';

export function PictureCard({
  p,
  cid,
  where,
  canRemove,
  onRemove,
  swipe,
  place,
}: {
  p: ShownPicture;
  /** The name its place on the page goes by, for a way there. */
  place?: string;
  cid: string;
  where?: string;
  canRemove: boolean;
  onRemove: () => void;
  /** The row can be swiped away: on the Notes tab, never at the game night. */
  swipe?: boolean;
}) {
  const src = p.localUrl ?? (p.stored ? pictureUrl(cid, p.id) : undefined);
  const alt = p.caption || `A picture by ${p.uploader}`;
  const look = `${styles.picture} ${p.visibility === 'leader' ? styles.leader : ''}`;
  const shown = (
    <>
      <figure>
        {src ? (
          <a href={src} target="_blank" rel="noopener noreferrer" className={styles.frame}>
            <img src={src} alt={alt} width={p.width} height={p.height} loading="lazy" />
          </a>
        ) : (
          <div className={styles.frame} role="img" aria-label={alt}>
            <span className={ui.muted}>The picture is on its way.</span>
          </div>
        )}
        <figcaption>
          {p.caption && <span>{p.caption}</span>}
          <small>
            {p.uploader}
            {p.turn ? ` · turn ${p.turn}` : ''}
            {where ? ` · ${where}` : ''}
            {p.visibility === 'leader' && <span className={styles.visible}> · ⚑ Leaders only</span>}
            {p.pending && <span className={styles.pending}> · ⏳ on this phone</span>}
            {p.refused && <span className={styles.refused}> · not taken: {p.refused}</span>}
          </small>
        </figcaption>
      </figure>
      {canRemove && (
        <div className={ui.row}>
          <button type="button" className={ui.buttonQuiet} onClick={onRemove}>
            Take out
          </button>
        </div>
      )}
    </>
  );
  if (!swipe)
    return (
      <li className={look} id={place} tabIndex={place ? -1 : undefined}>
        {shown}
      </li>
    );
  return (
    <SwipeRow
      name={alt}
      gone={canRemove ? { label: 'Take out', run: onRemove, safe: 'none' } : undefined}
      head={<div className={look}>{shown}</div>}
    />
  );
}

interface FormProps {
  battles: BattleChoice[];
  /** The battle's page: the picture belongs to this battle, at this turn. Once it is closed there is none of its own, and with `lastTurn` it is picked. */
  fixed?: { battleId: string; turn: number | null; lastTurn?: number };
  canLead: boolean;
  onSave: (meta: PictureMeta, bytes: ArrayBuffer) => void;
}

export function PictureSheet({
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
    <SheetDialog dialogRef={dialogRef} labelledBy="picture-title">
      <PictureForm key={formKey} close={close} {...rest} />
    </SheetDialog>
  );
}

function PictureForm({ close, battles, fixed, canLead, onSave }: FormProps & { close: (then?: () => void) => void }) {
  const ids = { file: useId(), caption: useId(), battle: useId() };
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  // a finger among the pointers: a phone or a tablet, with a camera at hand
  const [coarse] = useState(() => typeof matchMedia === 'function' && matchMedia('(any-pointer: coarse)').matches);
  const [shrunk, setShrunk] = useState<(Shrunk & { url?: string }) | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [turn, setTurn] = useState(fixed?.turn ?? null);
  const [visibility, setVisibility] = useState<PictureVisibility>('public');
  const [battleId, setBattleId] = useState(fixed?.battleId ?? battles.find((b) => b.open)?.id ?? '');
  // the preview's address goes with the preview
  useEffect(
    () => () => {
      if (shrunk?.url) URL.revokeObjectURL(shrunk.url);
    },
    [shrunk],
  );
  const pick = (f: File | undefined) => {
    if (!f) return;
    setReading(true);
    setError(null);
    shrink(f)
      .then((s) => {
        const url = localAddress(s.bytes, s.mime);
        setShrunk({ ...s, ...(url ? { url } : {}) });
      })
      .catch((e: unknown) => {
        setShrunk(null);
        setError(e instanceof Error && e.message ? e.message : 'This picture cannot be read here.');
      })
      .finally(() => setReading(false));
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!shrunk) return;
    const meta: PictureMeta = {
      battleId: battleId || null,
      turn: fixed && battleId === fixed.battleId ? turn : null,
      mime: shrunk.mime,
      bytes: shrunk.bytes.byteLength,
      width: shrunk.width,
      height: shrunk.height,
      caption: caption.trim(),
      visibility,
    };
    close(() => onSave(meta, shrunk.bytes));
  };

  return (
    <form className={ui.page} onSubmit={submit}>
      <h2 id="picture-title">A picture{fixed?.turn ? ` · turn ${fixed.turn}` : ''}</h2>
      {fixed?.lastTurn !== undefined && <TurnField last={fixed.lastTurn} value={turn} onChange={setTurn} />}
      <label className={ui.field} htmlFor={ids.file}>
        <span>Screenshot or photo</span>
        <input
          ref={fileRef}
          id={ids.file}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className={ui.input}
          onChange={(e) => pick(e.target.files?.[0])}
        />
      </label>
      {coarse && (
        <div className={ui.row}>
          <button type="button" className={ui.buttonQuiet} onClick={() => cameraRef.current?.click()}>
            Take a photo
          </button>
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              const photo = e.target.files?.[0];
              if (!photo) return;
              // the field would still name a file that is no longer the one shown
              if (fileRef.current) fileRef.current.value = '';
              e.target.value = '';
              pick(photo);
            }}
          />
        </div>
      )}
      {reading && (
        <p className={ui.muted} role="status">
          Making it smaller…
        </p>
      )}
      {error && (
        <p className={`${ui.message} ${ui.error}`} role="alert">
          {error}
        </p>
      )}
      {shrunk && (
        <figure className={styles.preview}>
          {shrunk.url && <img src={shrunk.url} alt="The picture to send" width={shrunk.width} height={shrunk.height} />}
          <figcaption className={ui.muted}>
            {shrunk.width} × {shrunk.height} · {Math.max(1, Math.round(shrunk.bytes.byteLength / 1024))} KB · only the
            pixels leave this phone
          </figcaption>
        </figure>
      )}
      {!fixed && (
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
      <label className={ui.field} htmlFor={ids.caption}>
        <span>Caption (optional)</span>
        <textarea
          id={ids.caption}
          className={`${ui.textarea} ${ui.writing}`}
          rows={2}
          maxLength={500}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
        />
      </label>
      {canLead && (
        <fieldset className={styles.who}>
          <legend>Who can see it?</legend>
          <label className={styles.choice}>
            <input
              type="radio"
              name="picture-visibility"
              checked={visibility === 'public'}
              onChange={() => setVisibility('public')}
            />{' '}
            👁 Everyone in the campaign
          </label>
          <label className={styles.choice}>
            <input
              type="radio"
              name="picture-visibility"
              checked={visibility === 'leader'}
              onChange={() => setVisibility('leader')}
            />{' '}
            ⚑ Leaders only
          </label>
        </fieldset>
      )}
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className={ui.button} disabled={!shrunk || reading}>
          Save the picture
        </button>
      </div>
    </form>
  );
}
