/* The Rules page: the rulebook chapters word for word (data/rulesref.json, read from mordheimer.net), and a search over all of
   them. Reading works offline; nothing here is computed. */
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { FLAVOUR } from '../flavour.ts';
import { POST_BATTLE_RULES, RULES, SEQUENCE_RULES } from '../app/paths.ts';
import ui from '../ui/ui.module.css';
import { BlockView } from './BlockView.tsx';
import { loadRules, type Chapter } from './data.ts';
import { RulesIndex } from './RulesIndex.tsx';
import styles from './Rules.module.css';
import { searchBlocks } from './search.ts';
import { attempt } from '../ui/attempt.tsx';

export function Rules() {
  const [chapters, setChapters] = useState<Chapter[] | null>(null);
  const [params] = useSearchParams();
  const [query, setQuery] = useState('');
  const asked = useDeferredValue(query.trim());
  useEffect(() => {
    attempt(loadRules().then(setChapters), 'The rules could not be loaded.');
  }, []);

  // the index's texts come from the campaign server; the Quick Build has none
  const index = FLAVOUR === 'campaign' && params.get('v') === 'index';
  const current = chapters?.find((c) => c.id === params.get('c')) ?? chapters?.[0];
  const results = useMemo(() => {
    if (!chapters || !asked) return null;
    return chapters
      .map((c) => {
        // a hit is shown under the nearest heading above it, so it can be placed in the chapter
        const hits = searchBlocks(c.blocks, asked).map(({ index }) => {
          let h = '';
          for (let i = index; i >= 0; i--) {
            const b = c.blocks[i]!;
            if (b.t === 'h') {
              h = b.text;
              break;
            }
          }
          return { block: c.blocks[index]!, heading: h };
        });
        return { chapter: c, hits };
      })
      .filter((r) => r.hits.length > 0);
  }, [chapters, asked]);
  const total = results?.reduce((n, r) => n + r.hits.length, 0) ?? 0;

  return (
    <section className={`${ui.page} ${ui.measure}`}>
      <div className={ui.stack}>
        <h1>Rules</h1>
        <p className={ui.muted}>
          {index
            ? 'Rules, skills and equipment by keyword, in the words of the rulebook.'
            : 'The rulebook, word for word. Charts and diagrams are pictures on the original pages.'}
        </p>
        <div className={ui.row}>
          <Link to={SEQUENCE_RULES} className={ui.buttonQuiet}>
            Sequence of play: every step before, during and after a battle
          </Link>
          <Link to={POST_BATTLE_RULES} className={ui.buttonQuiet}>
            After the battle: the ten steps and their tables
          </Link>
        </div>
      </div>
      {FLAVOUR === 'campaign' && (
        <nav aria-label="Rules views" className={styles.chapters}>
          <Link
            to={RULES}
            className={index ? styles.chapter : `${styles.chapter} ${styles.on}`}
            aria-current={index ? undefined : 'page'}
          >
            Chapters
          </Link>
          <Link
            to={`${RULES}?v=index`}
            className={index ? `${styles.chapter} ${styles.on}` : styles.chapter}
            aria-current={index ? 'page' : undefined}
          >
            Index A–Z
          </Link>
        </nav>
      )}

      {index ? (
        <RulesIndex />
      ) : (
        <>
          <label className={ui.field}>
            <span>Search the rules</span>
            <input
              type="search"
              className={ui.input}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
              placeholder="hide, charge, ward save …"
            />
          </label>
          {/* Link, not NavLink: that one compares the path only, and every chapter has the same */}
          <nav aria-label="Chapters" className={styles.chapters}>
            {(chapters ?? []).map((c) => (
              <Link
                key={c.id}
                to={`${RULES}?c=${c.id}`}
                className={!asked && current?.id === c.id ? `${styles.chapter} ${styles.on}` : styles.chapter}
                aria-current={!asked && current?.id === c.id ? 'page' : undefined}
              >
                {c.title}
              </Link>
            ))}
          </nav>

          {chapters === null && <p className={ui.muted}>Loading …</p>}

          {results && (
            <section aria-label="Search results" className={styles.results}>
              <p className={ui.muted}>
                {total === 0
                  ? 'Nothing found. Words match by their stem: hide finds hiding.'
                  : `${total} ${total === 1 ? 'place' : 'places'} in ${results.length} ${results.length === 1 ? 'chapter' : 'chapters'}.`}
              </p>
              {results.map(({ chapter, hits }) => (
                <div key={chapter.id}>
                  <h2>
                    <Link to={`${RULES}?c=${chapter.id}`} onClick={() => setQuery('')}>
                      {chapter.title}
                    </Link>
                  </h2>
                  <ul className={styles.hits}>
                    {hits.map((h, i) => (
                      <li key={i} className={ui.card}>
                        {h.heading && <small className={styles.where}>{h.heading}</small>}
                        <BlockView b={h.block.t === 'h' ? { t: 'p', text: h.block.text } : h.block} query={asked} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}

          {!asked && current && (
            <article className={styles.chapterText} aria-labelledby="rules-chapter">
              <h2 id="rules-chapter">{current.title}</h2>
              {current.blocks.map((b, i) => (
                <BlockView key={i} b={b} />
              ))}
              <p className={ui.muted}>
                Source:{' '}
                <a className={styles.source} href={current.url} target="_blank" rel="noreferrer">
                  {current.url.replace('https://', '')}
                </a>
              </p>
            </article>
          )}
        </>
      )}
    </section>
  );
}
