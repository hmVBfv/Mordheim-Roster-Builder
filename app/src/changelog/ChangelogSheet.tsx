/* The changes of the updates as a sheet (wish #154): under More for what this version holds, and from the update notice for
   what the next one brings. */
import { useId } from 'react';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import type { useSheet } from '../ui/useSheet.ts';
import styles from './Changelog.module.css';
import type { Entry } from './parse.ts';

type Sheet = ReturnType<typeof useSheet>;

/** One heading for each day, however many files it has (entries come newest first). */
function days(entries: Entry[]): { date: string; changes: Entry['changes'] }[] {
  const out: { date: string; changes: Entry['changes'] }[] = [];
  for (const e of entries) {
    const last = out[out.length - 1];
    if (last?.date === e.date) last.changes.push(...e.changes);
    else out.push({ date: e.date, changes: [...e.changes] });
  }
  return out;
}

const named = (date: string, how: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', how);

/** The days of one calendar month, under the month's name. */
function months(entries: Entry[]) {
  const out: { key: string; name: string; days: ReturnType<typeof days>; count: number }[] = [];
  for (const d of days(entries)) {
    const key = d.date.slice(0, 7);
    if (out.at(-1)?.key !== key)
      out.push({ key, name: named(d.date, { month: 'long', year: 'numeric' }), days: [], count: 0 });
    const m = out.at(-1)!;
    m.days.push(d);
    m.count += d.changes.length;
  }
  return out;
}

function Day({ d }: { d: ReturnType<typeof days>[number] }) {
  return (
    <section className={styles.entry}>
      <h3>
        <time dateTime={d.date}>{named(d.date, { day: 'numeric', month: 'long', year: 'numeric' })}</time>
      </h3>
      <ul>
        {d.changes.map((c, i) => (
          <li key={i}>
            <b className={styles[c.kind.toLowerCase()]}>{c.kind}:</b> {c.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The changes, a heading for each day. The newest month is open, every month before it is folded up under its name (review B2: the
    list was 22,000 px long on a phone); what lies in one month only needs no fold. */
export function ChangelogList({ entries }: { entries: Entry[] }) {
  const all = months(entries);
  if (all.length === 0) return <p className={ui.muted}>Nothing listed yet.</p>;
  if (all.length === 1)
    return (
      <>
        {all[0]!.days.map((d) => (
          <Day key={d.date} d={d} />
        ))}
      </>
    );
  return (
    <>
      {all.map((m, i) => (
        <details key={m.key} className={styles.month} open={i === 0}>
          <summary className={ui.fold}>
            <span>
              {m.name}{' '}
              <small className={ui.muted}>
                · {m.count} change{m.count === 1 ? '' : 's'}
              </small>
            </span>
          </summary>
          {m.days.map((d) => (
            <Day key={d.date} d={d} />
          ))}
        </details>
      ))}
    </>
  );
}

export function ChangelogSheet({
  dialogRef,
  close,
  title,
  entries,
}: {
  dialogRef: Sheet['ref'];
  close: Sheet['close'];
  title: string;
  /** null: the sheet is not opened yet and holds nothing */ entries: Entry[] | null;
}) {
  const id = useId();
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy={id}>
      {entries && (
        <div className={ui.page}>
          <h2 id={id}>{title}</h2>
          <ChangelogList entries={entries} />
          <div className={ui.actions}>
            <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
              Close
            </button>
          </div>
        </div>
      )}
    </SheetDialog>
  );
}
