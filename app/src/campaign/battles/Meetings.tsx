/* Who has met whom: warband against warband, how often one on one and how often the row won; battles of three warbands or more are counted
   apart. Folded on a phone and a tablet, open where the screen is wide. */
import { useState } from 'react';
import { Crest } from '../../art/Crest.tsx';
import type { BattleSummary } from '../../battle/api.ts';
import ui from '../../ui/ui.module.css';
import { DESKTOP } from '../../ui/widths.ts';
import type { CampaignView } from '../api.ts';
import styles from './Battles.module.css';
import { meetings, type Meeting } from './numbers.ts';

const Cell = ({ m }: { m: Meeting }) =>
  m.duels || m.larger ? (
    <>
      {m.duels > 0 && (
        <span>
          <span className={styles.part}>{m.duels} met,</span> <span className={styles.part}>{m.won} won</span>
        </span>
      )}
      {m.larger > 0 && <small className={styles.part}>+{m.larger} larger</small>}
    </>
  ) : (
    '–'
  );

export function Meetings({ view, battles }: { view: CampaignView; battles: BattleSummary[] }) {
  const [open, setOpen] = useState(() => typeof matchMedia === 'function' && matchMedia(DESKTOP).matches);
  const { warbands, between } = meetings(battles);
  if (warbands.length < 2) return null;
  const crest = (wid: string) => {
    const e = view.enrolments.find((x) => x.warbandId === wid);
    return e && <Crest wb={e.wbType} subtype={e.subtype} size={32} />;
  };
  return (
    <section className={`${ui.section} ${styles.meetingsBox}`} aria-label="Who met whom">
      <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className={ui.fold}>
          <h2 className={styles.foldTitle}>Who met whom</h2>
        </summary>
        <p className={ui.muted}>
          Row against column (by its number): meetings one on one and how often the row won. Battles of three warbands
          or more are counted apart, as “larger”.
        </p>
        <div className={styles.scroll} tabIndex={0} role="region" aria-label="Who met whom, the table">
          <table className={styles.meetings} aria-label="Who met whom">
            <thead>
              <tr>
                <th scope="col">
                  <span className={styles.hidden}>Warband</span>
                </th>
                {warbands.map((w, i) => (
                  <th key={w.id} scope="col" title={w.name}>
                    {crest(w.id)}
                    <span className={styles.number} aria-hidden="true">
                      {i + 1}
                    </span>
                    <span className={styles.hidden}>{w.name}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {warbands.map((row, i) => (
                <tr key={row.id}>
                  <th scope="row">
                    <span className={styles.name}>
                      {/* the number a column goes by: two warbands of one type share a crest */}
                      <span className={styles.number} aria-hidden="true">
                        {i + 1}
                      </span>
                      {crest(row.id)}
                      {row.name}
                    </span>
                  </th>
                  {warbands.map((column) => (
                    <td key={column.id}>{row.id === column.id ? '–' : <Cell m={between(row.id, column.id)} />}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
