/* What the records say of a closed battle (concept.md 4.10): the lines the AI pack carries, for every member – open mechanics, nothing of
   it hidden (useRecords.ts). */
import ui from '../ui/ui.module.css';
import styles from './Battle.module.css';

export function AtAGlance({ lines }: { lines: string[] }) {
  if (!lines.length) return null;
  return (
    <section className={ui.card} aria-labelledby="b-glance">
      <h2 id="b-glance">At a glance</h2>
      <ul className={styles.glance}>
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </section>
  );
}
