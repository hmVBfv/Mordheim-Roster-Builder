/* The rules index: a keyword list A to Z over data/rulebook.json. An entry opens in place; its address is ?v=index&e=<id>. */
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import ui from '../ui/ui.module.css';
import { BlockView } from './BlockView.tsx';
import { FILTERS, findEntries, loadIndex, sourceText, type Entry } from './index.ts';
import styles from './Rules.module.css';

function EntryView({ entry, open, query }: { entry: Entry; open: boolean; query: string }) {
  const [shown, setShown] = useState(open);
  const first = entry.sources[0]!;
  return (
    <details className={`${ui.card} ${styles.entry}`} open={shown} onToggle={(e) => setShown(e.currentTarget.open)}>
      <summary className={`${ui.fold} ${styles.term}`}>
        <span>{entry.term}</span>
        <small className={styles.where}>
          {first.of ?? first.book}
          {entry.sources.length > 1 ? ` and ${entry.sources.length - 1} more` : ''}
        </small>
      </summary>
      {shown && (
        <div className={styles.entryText}>
          {entry.blocks.map((b, i) => (
            <BlockView key={i} b={b} query={query} />
          ))}
          {entry.faq && (
            <section aria-label={`FAQ on ${entry.term}`} className={styles.faq}>
              {[...new Set(entry.faq.map((f) => f.by))].map((by) => (
                <div key={by ?? ''}>
                  <h4>{by ? `FAQ from ${by}` : 'Ultimate FAQ'}</h4>
                  {entry
                    .faq!.filter((f) => f.by === by)
                    .map((f, i) => (
                      <div key={i}>
                        <BlockView b={{ t: 'p', text: `Q: ${f.q}` }} query={query} />
                        <BlockView b={{ t: 'p', text: `A: ${f.a}` }} query={query} />
                      </div>
                    ))}
                </div>
              ))}
            </section>
          )}
          <p className={ui.muted}>Source: {entry.sources.map(sourceText).join('; ')}</p>
        </div>
      )}
    </details>
  );
}

export function RulesIndex() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [params] = useSearchParams();
  const [query, setQuery] = useState('');
  const asked = useDeferredValue(query.trim());
  const wanted = params.get('e');
  // the general rules first (Rob); an entry named by its address may be of any kind
  const [filter, setFilter] = useState(wanted ? 'all' : 'rules');
  useEffect(() => {
    void loadIndex().then(setEntries, () => setEntries([]));
  }, []);

  const found = useMemo(() => {
    if (!entries) return null;
    const groups = FILTERS.find((f) => f.id === filter)!.groups;
    return findEntries(groups.length ? entries.filter((e) => groups.includes(e.group)) : entries, asked);
  }, [entries, filter, asked]);

  const letters = useMemo(() => {
    const by = new Map<string, Entry[]>();
    for (const e of found?.named ?? []) {
      const letter = /\p{L}/u.exec(e.term)?.[0]?.toUpperCase() ?? '#';
      by.set(letter, [...(by.get(letter) ?? []), e]);
    }
    return [...by].sort(([a], [b]) => a.localeCompare(b));
  }, [found]);

  const list = (items: Entry[]) =>
    items.map((e) => <EntryView key={`${e.id}:${e.id === wanted}`} entry={e} open={e.id === wanted} query={asked} />);
  const total = (found?.named.length ?? 0) + (found?.mentioned.length ?? 0);

  return (
    <>
      <label className={ui.field}>
        <span>Find a keyword</span>
        <input
          type="search"
          className={ui.input}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="search"
          placeholder="hiding, parry, leader …"
        />
      </label>
      <div role="group" aria-label="Kind of entry" className={styles.chapters}>
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={
              filter === f.id ? `${styles.chapter} ${styles.filter} ${styles.on}` : `${styles.chapter} ${styles.filter}`
            }
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
          >
            {f.title}
          </button>
        ))}
      </div>
      {!found && <p className={ui.muted}>Loading …</p>}
      {entries?.length === 0 && (
        <p className={ui.muted}>The rules texts are kept on the campaign server: sign in there to read them.</p>
      )}
      {!!entries?.length && found && (
        <p className={ui.muted} role="status">
          {total === 0 ? 'Nothing found.' : `${total} ${total === 1 ? 'entry' : 'entries'}`}
        </p>
      )}
      <div className={styles.results}>
        {letters.map(([letter, items]) => (
          <section key={letter} aria-label={letter} className={styles.results}>
            <h3>{letter}</h3>
            {list(items)}
          </section>
        ))}
        {!!found?.mentioned.length && (
          <section aria-label="Mentioned in" className={styles.results}>
            <h3>Mentioned in</h3>
            {list(found.mentioned)}
          </section>
        )}
      </div>
    </>
  );
}
