/* "Material for the chapter" (C5): what there is of this battle for whoever writes its chapter, counted from what the reader may see – and
   each number leads to its place, so what is missing is a tap away. Nothing here has to be done. */
import { Link } from 'react-router';
import { debriefOf, isSealed, momentOf, type Note } from '../notes/api.ts';
import ui from '../ui/ui.module.css';
import styles from './Battle.module.css';
import type { Written } from './useRecords.ts';

/** The name an entry, a note or a picture goes by on the battle's page. */
export const placeOf = (id: string) => `b-item-${id}`;

/** Brings a part of this page into view and gives it the focus. */
function goTo(id: string) {
  const el = document.getElementById(id);
  el?.scrollIntoView?.({ block: 'center' });
  el?.focus({ preventScroll: true });
}

interface Count {
  name: string;
  n: number;
  /** The newest of them on the page. */
  at?: string;
}

interface Item {
  entry: { id: string } | null;
  note: Note | null;
  picture: { id: string } | null;
}
/** Counted in the order of the page, newest first. */
function countsOf(items: readonly Item[], log: boolean): Count[] {
  // the answers of a debrief are counted by themselves, per warband
  const notes = items.flatMap((i) => (i.note && !isSealed(i.note) && !debriefOf(i.note) ? [i.note] : []));
  const kind = (n: (typeof notes)[number]) => (momentOf(n) ? 'Moments' : n.kind === 'quote' ? 'Quotes' : 'Notes');
  const count = (name: string, ids: string[]): Count => ({ name, n: ids.length, at: ids[0] });
  return [
    ...(log
      ? [
          count(
            'Log',
            items.flatMap((i) => (i.entry ? [i.entry.id] : [])),
          ),
        ]
      : []),
    ...['Moments', 'Notes', 'Quotes'].map((name) =>
      count(
        name,
        notes.filter((n) => kind(n) === name).map((n) => n.id),
      ),
    ),
    count(
      'Pictures',
      items.flatMap((i) => (i.picture ? [i.picture.id] : [])),
    ),
  ];
}

export function Material({
  bid,
  items,
  history,
  written,
  own,
  onDebrief,
}: {
  bid: string;
  /** The page's list as it stands, with everything the reader may see. */
  items: readonly Item[];
  /** Played before the app: there is no log and no aftermath. */
  history: boolean;
  /** What the warbands' files have; only of a closed battle. */
  written?: Written[];
  /** The reader's own warbands in this battle: only there can something be added. */
  own: readonly string[];
  /** Opens the debrief of one of them. */
  onDebrief: (warbandId: string) => void;
}) {
  const counts = countsOf(items, !history);
  const sum = (f: (w: Written) => number) => (written ?? []).reduce((n, w) => n + f(w), 0);
  /** The reader's own warband where this is missing; else any of theirs. */
  const mine = (lacks: (w: Written) => boolean) => {
    const list = (written ?? []).filter((w) => own.includes(w.warbandId));
    return (list.find(lacks) ?? list[0])?.warbandId;
  };
  // a debrief is there once one of its questions is answered
  const answers = items.flatMap((i) => (i.note && !isSealed(i.note) && debriefOf(i.note) ? [i.note] : []));
  const debriefed = new Set(answers.map((n) => n.warbandId));
  const undebriefed = own.find((id) => !debriefed.has(id));
  const missing = sum((w) => w.missing);
  const unexplained = written?.find((w) => w.missing > 0 && own.includes(w.warbandId))?.warbandId;
  const interludes = mine((w) => !w.interlude);
  const lives = mine((w) => w.profiles < w.warriors);
  return (
    <section className={ui.card} aria-labelledby="b-material">
      <h2 id="b-material">Material for the chapter</h2>
      <ul className={styles.material}>
        {counts.map((c) => (
          <li key={c.name}>
            {c.at ? (
              <button type="button" className={ui.buttonQuiet} onClick={() => goTo(placeOf(c.at!))}>
                {c.name} {c.n}
              </button>
            ) : (
              <span>
                {c.name} {c.n}
              </span>
            )}
          </li>
        ))}
      </ul>
      {written && (
        <ul className={styles.material}>
          {!history && (
            <li>
              {undebriefed || answers[0] ? (
                <button
                  type="button"
                  className={ui.buttonQuiet}
                  onClick={() => (undebriefed ? onDebrief(undebriefed) : goTo(placeOf(answers[0]!.id)))}
                >
                  Debriefs {sum((w) => Number(debriefed.has(w.warbandId)))} of {written.length}
                </button>
              ) : (
                <span>Debriefs 0 of {written.length}</span>
              )}
            </li>
          )}
          {!history && (
            <li>
              {unexplained ? (
                <Link to={`/warbands/${unexplained}/aftermath/${bid}`} className={ui.buttonQuiet}>
                  Explanations missing {missing}
                </Link>
              ) : missing > 0 ? (
                <button type="button" className={ui.buttonQuiet} onClick={() => goTo('b-fighters')}>
                  Explanations missing {missing}
                </button>
              ) : (
                <span>Explanations missing 0</span>
              )}
            </li>
          )}
          <li>
            <Way to={interludes && `/warbands/${interludes}/story#story-interludes`}>
              Interludes {sum((w) => Number(w.interlude))} of {written.length}
            </Way>
          </li>
          <li>
            <Way to={lives && `/warbands/${lives}/story#story-lives`}>
              Profiles: {sum((w) => w.profiles)} of {sum((w) => w.warriors)} warriors have one
            </Way>
          </li>
        </ul>
      )}
    </section>
  );
}

/** What players write in their own warband's story: a way there for one's own, the number alone for the others'. */
function Way({ to, children }: { to?: string; children: React.ReactNode }) {
  return to ? (
    <Link to={to} className={ui.buttonQuiet}>
      {children}
    </Link>
  ) : (
    <span>{children}</span>
  );
}
