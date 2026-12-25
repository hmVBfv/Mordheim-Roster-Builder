/* "What's new" where it is seen (wish #155): a button in the header beside "Bug", a card on Home, and the one under More –
   each opens the same sheet with the changes of every update. */
import { useState, type ReactNode } from 'react';
import { SparkIcon } from '../ui/icons.tsx';
import ui from '../ui/ui.module.css';
import { useSheet } from '../ui/useSheet.ts';
import { ChangelogSheet } from './ChangelogSheet.tsx';
import type { Entry } from './parse.ts';
import styles from './Changelog.module.css';
import { useEntries } from './useEntries.ts';

/** The newest day's changes: what the card on Home shows. */
export function newestChanges(entries: Entry[], max = 3) {
  const day = entries[0]?.date;
  return entries
    .filter((e) => e.date === day)
    .flatMap((e) => e.changes)
    .slice(0, max);
}

function WithSheet({ children }: { children: (open: () => void) => ReactNode }) {
  const { ref, open, close } = useSheet('changelog', { outside: true });
  // the list is put in the sheet when it is first opened: a closed sheet on every screen would carry the text of all the changes
  const [opened, setOpened] = useState(false);
  const entries = useEntries(opened);
  return (
    <>
      {children(() => {
        setOpened(true);
        open();
      })}
      <ChangelogSheet dialogRef={ref} close={close} title="What's new" entries={entries} />
    </>
  );
}

/** In the header, beside the report button. */
export function WhatsNewHeaderButton() {
  return (
    <WithSheet>
      {(open) => (
        <button type="button" className={styles.headerButton} onClick={open}>
          <SparkIcon />
          <span>What's new</span>
        </button>
      )}
    </WithSheet>
  );
}

/** The last card on Home: one line that folds out the newest changes, and the way to all of them. */
export function WhatsNewCard() {
  const entries = useEntries();
  const changes = newestChanges(entries ?? []);
  if (!changes.length) return null;
  return (
    <WithSheet>
      {(open) => (
        <section className={`${ui.card} ${styles.news}`} aria-labelledby="whats-new-card">
          <details>
            <summary className={`${ui.fold} ${styles.newsTitle}`}>
              <h2 id="whats-new-card">What's new</h2>
            </summary>
            <div className={ui.stack}>
              <ul className={styles.cardList}>
                {changes.map((c, i) => (
                  <li key={i}>
                    <b className={styles[c.kind.toLowerCase()]}>{c.kind}:</b> {c.text}
                  </li>
                ))}
              </ul>
              <div className={ui.row}>
                <button type="button" className={ui.buttonQuiet} onClick={open}>
                  All changes
                </button>
              </div>
            </div>
          </details>
        </section>
      )}
    </WithSheet>
  );
}

/** Under More. */
export function WhatsNewButton() {
  return (
    <WithSheet>
      {(open) => (
        <div className={ui.row}>
          <button type="button" className={ui.buttonQuiet} onClick={open}>
            What's new
          </button>
        </div>
      )}
    </WithSheet>
  );
}
