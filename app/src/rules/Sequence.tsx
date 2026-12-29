/* The sequence of play: every step before, during and after a battle (text: sequence.ts). It opens as a list of numbers and names; a tap
   unfolds a step where it stands. Which rows are open lives here only, the part asked for in the address (?p=a, b, c or w) and a row's mark
   too (#seq-B2), so a page can lead to a place. On paper everything is open. */
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Link, useLocation } from 'react-router';
import { RULES, SEQUENCE_RULES } from '../app/paths.ts';
import { FLAVOUR } from '../flavour.ts';
import { BackLink } from '../ui/BackLink.tsx';
import ui from '../ui/ui.module.css';
import tabs from './Rules.module.css';
import { SEQUENCE, SEQUENCE_SOURCE, SEQUENCE_WHO, SEQUENCE_WHO_INTRO, type SeqLink, type SeqStep } from './sequence.ts';
import styles from './Sequence.module.css';
import type { CameFrom } from './SequenceLink.tsx';

const TABS = [
  ['', 'All'],
  ['a', 'Before'],
  ['b', 'Battle'],
  ['c', 'After'],
  ['w', 'Who'],
] as const;
type Part = 'a' | 'b' | 'c' | 'w';

const NUMBERS = new Set([...SEQUENCE.flatMap((p) => p.steps.map((s) => s.id)), ...SEQUENCE_WHO.map((c) => c.id)]);
/* a step or a case named in a text: "(A5)", "see W3", "C4+" – not "D6" or "4+" */
const NAMED = /\b([ABCW]\d{1,2}\+?)(?![A-Za-z0-9])/g;

/** The battle or aftermath the page was opened from (SequenceLink.tsx), if it was. */
const cameFrom = (state: unknown): CameFrom | null => (state as { from?: CameFrom } | null)?.from ?? null;

/** The row a mark in the address names, if there is one. */
const marked = (hash: string): string | null => {
  const id = hash.startsWith('#seq-') ? decodeURIComponent(hash.slice('#seq-'.length)) : '';
  return NUMBERS.has(id) ? id : null;
};

/** A text with every number that exists as a link to its row. */
function Named({ text }: { text: string }) {
  const { search, state } = useLocation();
  return text.split(NAMED).map((piece, i) =>
    i % 2 === 1 && NUMBERS.has(piece) ? (
      <Link key={i} to={{ search, hash: `#seq-${piece}` }} state={state} className={styles.named}>
        {piece}
      </Link>
    ) : (
      <Fragment key={i}>{piece}</Fragment>
    ),
  );
}

function Source({ link }: { link: SeqLink }) {
  if (!link.to) return <span className={styles.page}>{link.label}</span>;
  if (link.to.startsWith('/'))
    return (
      <Link to={link.to} className={styles.source}>
        {link.label}
      </Link>
    );
  return (
    <a href={link.to} target="_blank" rel="noopener noreferrer" className={styles.source}>
      {link.label}
      <span className={styles.out}> ↗</span>
    </a>
  );
}

function StepBody({ step }: { step: SeqStep }) {
  return (
    <>
      <p className={styles.who}>
        <strong>Who:</strong> <Named text={step.who} />
      </p>
      <p>
        <Named text={step.text} />
      </p>
      <ol className={styles.subs}>
        {step.subs.map((s) => (
          <li key={s.name}>
            <strong>{s.name}.</strong> <Named text={s.text} />
          </li>
        ))}
      </ol>
      <div className={styles.sources}>
        <span>Rules:</span>
        {step.rules.map((link) => (
          <Source key={link.label} link={link} />
        ))}
      </div>
      {FLAVOUR === 'campaign' && step.app && (
        <p className={ui.muted}>
          In the app: <Named text={step.app} />
        </p>
      )}
    </>
  );
}

interface RowProps {
  id: string;
  title: string;
  open: boolean;
  onToggle(id: string, open: boolean): void;
  children: ReactNode;
}

/* what a closed row holds is not drawn: a row is its number and name until asked */
function Row({ id, title, open, onToggle, children }: RowProps) {
  return (
    <details id={`seq-${id}`} className={styles.row} open={open} onToggle={(e) => onToggle(id, e.currentTarget.open)}>
      <summary className={`${ui.fold} ${styles.head}`}>
        <span className={styles.number}>{id}</span> <span className={styles.name}>{title}</span>
      </summary>
      {open && <div className={styles.body}>{children}</div>}
    </details>
  );
}

/** A part's heading; its few words of introduction open with it. */
function Heading({ id, title, intro, open, onToggle }: Omit<RowProps, 'children'> & { intro: string }) {
  return (
    <>
      <h2 className={styles.part}>
        <button type="button" aria-expanded={open} onClick={() => onToggle(id, !open)}>
          {title}
        </button>
      </h2>
      {open && (
        <p className={styles.intro}>
          <Named text={intro} />
        </p>
      )}
    </>
  );
}

/** The steps of a part, those of one group together. */
function groups(steps: SeqStep[]): { name: string; steps: SeqStep[] }[] {
  const out: { name: string; steps: SeqStep[] }[] = [];
  for (const step of steps) {
    const last = out.at(-1);
    if (last?.name === step.group) last.steps.push(step);
    else out.push({ name: step.group, steps: [step] });
  }
  return out;
}

/** Whether the page is on its way to paper. */
function usePaper(): boolean {
  const [paper, setPaper] = useState(false);
  useEffect(() => {
    // flushSync: everything must be unfolded before the browser lays the page out
    const before = () => flushSync(() => setPaper(true));
    const after = () => setPaper(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  return paper;
}

export function Sequence() {
  const { search, hash, key, state } = useLocation();
  const from = cameFrom(state);
  const paper = usePaper();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const target = marked(hash);

  // a mark in the address opens its row, once for every time one goes there (state set while rendering, not in an effect)
  const [gone, setGone] = useState<string | null>(null);
  if (target && gone !== key) {
    setGone(key);
    setOpen((was) => new Set(was).add(target));
  }
  useEffect(() => {
    if (!target) return;
    // after the row has been drawn open; the router does not do this by itself
    const frame = requestAnimationFrame(() => document.getElementById(`seq-${target}`)?.scrollIntoView?.());
    return () => cancelAnimationFrame(frame);
  }, [target, key]);

  // the part asked for – unless it would hide the row the address names, or the page goes to paper
  const asked = TABS.find(([p]) => p && p === new URLSearchParams(search).get('p'))?.[0] as Part | undefined;
  const part = paper || (target && asked && target[0]!.toLowerCase() !== asked) ? undefined : asked;
  const parts = SEQUENCE.filter((p) => !part || p.id.toLowerCase() === part);
  const who = !part || part === 'w';

  const isOpen = (id: string) => paper || open.has(id);
  const toggle = (id: string, to: boolean) => {
    // the rows drawn open for paper are not the reader's choice
    if (paper) return;
    setOpen((was) => {
      if (was.has(id) === to) return was;
      const next = new Set(was);
      if (to) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const rows = [...parts.flatMap((p) => p.steps.map((s) => s.id)), ...(who ? SEQUENCE_WHO.map((c) => c.id) : [])];
  const intros = [...parts.map((p) => `intro-${p.id}`), ...(who ? ['intro-W'] : [])];
  const allOpen = rows.every((id) => open.has(id));

  return (
    <section className={part ? `${ui.page} ${ui.measure} ${styles.sequence}` : `${ui.page} ${styles.sequence}`}>
      <div className={styles.top}>
        <BackLink to={from?.to ?? RULES}>{from?.label ?? 'Rules'}</BackLink>
        <div className={styles.titleRow}>
          <h1>Sequence of play</h1>
          <button
            type="button"
            className={ui.buttonQuiet}
            onClick={() => setOpen(allOpen ? new Set() : new Set([...open, ...rows, ...intros]))}
          >
            {allOpen ? 'Close all' : 'Open all'}
          </button>
        </div>
      </div>
      {/* under the title; on a phone at the end of the page, so that the steps start higher */}
      <p className={styles.note}>{SEQUENCE_SOURCE}</p>

      {/* Link, not NavLink: that one compares the path only, and every part has the same */}
      <nav aria-label="Parts" className={`${tabs.chapters} ${styles.tabs}`}>
        {TABS.map(([p, label]) => (
          <Link
            key={label}
            to={p ? `${SEQUENCE_RULES}?p=${p}` : SEQUENCE_RULES}
            state={state}
            className={(part ?? '') === p ? `${tabs.chapter} ${tabs.on}` : tabs.chapter}
            aria-current={(part ?? '') === p ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>

      <div className={part ? styles.parts : `${styles.parts} ${styles.all}`}>
        {parts.map((p) => (
          <section key={p.id} className={styles.column} aria-label={p.title}>
            <Heading
              id={`intro-${p.id}`}
              title={`${p.id} · ${p.title}`}
              intro={p.intro}
              open={isOpen(`intro-${p.id}`)}
              onToggle={toggle}
            />
            {groups(p.steps).map((g) => (
              <Fragment key={g.name}>
                <h3 className={styles.label}>{g.name}</h3>
                <div className={styles.group}>
                  {g.steps.map((step) => (
                    <Row key={step.id} id={step.id} title={step.title} open={isOpen(step.id)} onToggle={toggle}>
                      <StepBody step={step} />
                    </Row>
                  ))}
                </div>
              </Fragment>
            ))}
          </section>
        ))}
        {who && (
          <section className={`${styles.column} ${styles.who4}`} aria-label="Who is affected">
            <Heading
              id="intro-W"
              title="W · Who is affected"
              intro={SEQUENCE_WHO_INTRO}
              open={isOpen('intro-W')}
              onToggle={toggle}
            />
            <div className={styles.group}>
              {SEQUENCE_WHO.map((c) => (
                <Row key={c.id} id={c.id} title={c.title} open={isOpen(c.id)} onToggle={toggle}>
                  <p className={styles.who}>
                    <strong>When:</strong> <Named text={c.when} />
                  </p>
                  <ul className={styles.means}>
                    {c.means.map((m) => (
                      <li key={m}>
                        <Named text={m} />
                      </li>
                    ))}
                  </ul>
                </Row>
              ))}
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
