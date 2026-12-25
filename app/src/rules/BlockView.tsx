/* One block of rules text (heading, paragraph or table), the words of a search marked. */
import { Fragment } from 'react';
import type { Block } from './data.ts';
import { shortColumns } from '../ui/shortColumns.ts';
import styles from './Rules.module.css';
import { mark } from './search.ts';

function Marked({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  return (
    <>
      {mark(text, query).map((m, i) => (m.hit ? <mark key={i}>{m.text}</mark> : <Fragment key={i}>{m.text}</Fragment>))}
    </>
  );
}

export function BlockView({ b, query = '' }: { b: Block; query?: string }) {
  if (b.t === 'h') {
    const H = `h${b.l + 1}` as 'h3' | 'h4' | 'h5';
    return (
      <H id={query ? undefined : b.id || undefined}>
        <Marked text={b.text} query={query} />
      </H>
    );
  }
  if (b.t === 'p')
    return (
      <p>
        <Marked text={b.text} query={query} />
      </p>
    );
  const short = shortColumns(b.rows);
  return (
    <div className={styles.scroll} tabIndex={0} role="region" aria-label="Table">
      <table className={styles.table}>
        {b.head.length > 0 && (
          <thead>
            <tr>
              {b.head.map((c, i) => (
                <th key={i} scope="col">
                  <Marked text={c} query={query} />
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {b.rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={short[j] ? styles.short : undefined}>
                  {c.split('\n').map((l, k) => (
                    <p key={k}>
                      <Marked text={l} query={query} />
                    </p>
                  ))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
