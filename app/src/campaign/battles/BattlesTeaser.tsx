/* The battles as the overview of a campaign shows them. */
import { Link } from 'react-router';
import { Empty } from '../../art/Pixels.tsx';
import { battleTitle } from '../../battle/api.ts';
import ui from '../../ui/ui.module.css';
import styles from '../Campaign.module.css';
import { NewBattleSheet } from '../NewBattle.tsx';
import type { BattlesProps } from './BattlesTab.tsx';

export function BattlesTeaser({ id, view, lead }: BattlesProps) {
  return (
    <section className={ui.section} aria-labelledby="c-battles">
      <h2 id="c-battles">Battles</h2>
      {(view.battles ?? []).length === 0 && <Empty scene="battle" title="No battles yet." compact />}
      {(view.battles ?? []).length > 0 && (
        <ul className={styles.list} aria-label="Battles">
          {[...(view.battles ?? [])].reverse().map((b) => (
            <li key={b.id}>
              <Link to={`/campaign/${id}/battles/${b.id}`} className={styles.entry}>
                <span>
                  {battleTitle(b)}
                  <small>{b.warbands.join(' · ')}</small>
                </span>
                <span className={`${styles.chip} ${b.status === 'open' ? styles.ok : ''}`}>
                  {b.takenOver
                    ? 'before the app'
                    : b.status === 'open'
                      ? b.confirmed && b.warbandIds
                        ? `live · ${b.confirmed.length}/${b.warbandIds.length} confirmed`
                        : 'live'
                      : b.marked && b.warbandIds
                        ? `closed · ${b.marked.length}/${b.warbandIds.length} marked`
                        : 'closed'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {lead && (
        <div className={ui.row}>
          <NewBattleSheet id={id} view={view} />
        </div>
      )}
    </section>
  );
}
