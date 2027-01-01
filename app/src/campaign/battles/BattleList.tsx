/* The battles of a campaign, one entry each – the same on the Battles tab and on the overview: title and state (the way to the battle, its
   protocol and the balance of the round), day and scenario, the place, and for each warband how it ended, the casualties and the rating before
   and after. Narrow, an entry is a card; with room, the entries line up as the columns of one table (Battles.module.css). */
import { Link } from 'react-router';
import { Crest } from '../../art/Crest.tsx';
import { battleTitle, OUTCOME_NAMES, type BattleSummary } from '../../battle/api.ts';
import { playedLine } from '../../battle/played.ts';
import ui from '../../ui/ui.module.css';
import type { CampaignView } from '../api.ts';
import chips from '../Campaign.module.css';
import { MAP_READY } from '../map/ready.ts';
import styles from './Battles.module.css';
import { dayOf, sidesOf } from './numbers.ts';

/** The state a battle is in, as its chip says it. */
function stateOf(b: BattleSummary): string {
  if (b.takenOver) return 'before the app';
  if (b.status === 'open')
    return b.confirmed && b.warbandIds ? `live · ${b.confirmed.length}/${b.warbandIds.length} confirmed` : 'live';
  return b.marked && b.warbandIds ? `closed · ${b.marked.length}/${b.warbandIds.length} marked` : 'closed';
}

const COLUMNS = ['Warband', 'Outcome', 'Out of action', 'Rating'];

function Entry({ id, view, battle: b }: { id: string; view: CampaignView; battle: BattleSummary }) {
  const title = battleTitle(b);
  const fighters = (b.warbandIds ?? []).map((w, i) => ({ id: w, name: b.warbands[i] ?? '' }));
  const played = playedLine(b.scenario?.title || b.scenarioName || '', b.attackerId, fighters);
  const line = [dayOf(b.playedAt), played].filter(Boolean).join(' · ');
  return (
    <li className={styles.entry}>
      <div className={styles.what}>
        <Link to={`/campaign/${id}/battles/${b.id}`} className={styles.title}>
          <span>{title}</span>
          <span className={`${chips.chip} ${b.status === 'open' ? chips.ok : ''}`}>{stateOf(b)}</span>
        </Link>
        {line && <small className={ui.muted}>{line}</small>}
      </div>
      <div className={styles.where}>
        {b.district &&
          (MAP_READY ? (
            <Link to={`/campaign/${id}/map?district=${b.district.id}`} className={ui.buttonQuiet}>
              {b.district.name}
            </Link>
          ) : (
            <span>{b.district.name}</span>
          ))}
      </div>
      <table className={styles.sides} aria-label={`Who fought in ${title}`} role="table">
        <thead className={styles.hidden} role="rowgroup">
          <tr role="row">
            {COLUMNS.map((c) => (
              <th key={c} scope="col" role="columnheader">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {sidesOf(b).map((s) => {
            const e = view.enrolments.find((x) => x.warbandId === s.id);
            const rated = s.before || s.after;
            return (
              <tr key={s.id} role="row" className={styles.side}>
                <th scope="row" role="rowheader" className={styles.name}>
                  {e && <Crest wb={e.wbType} subtype={e.subtype} size={24} />}
                  {s.name}
                </th>
                <td role="cell" className={s.outcome === 'victory' ? styles.won : undefined}>
                  {s.outcome ? OUTCOME_NAMES[s.outcome] : '–'}
                </td>
                <td role="cell">
                  {s.casualties && (
                    <span className={styles.label} aria-hidden="true">
                      out of action{' '}
                    </span>
                  )}
                  {s.casualties ? `${s.casualties.suffered} own · ${s.casualties.inflicted} foe` : '–'}
                </td>
                <td role="cell">
                  {rated && (
                    <span className={styles.label} aria-hidden="true">
                      rating{' '}
                    </span>
                  )}
                  {rated ? `${s.before?.rating ?? '–'} → ${s.after?.rating ?? '–'}` : '–'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </li>
  );
}

export function BattleList({ id, view, battles }: { id: string; view: CampaignView; battles: BattleSummary[] }) {
  return (
    <div className={styles.listBox}>
      {/* the columns' names once, for the eye, where the entries stand as one table; every entry's own table has them for a screen reader */}
      <div className={`${styles.entry} ${styles.heads}`} aria-hidden="true">
        <span>Battle</span>
        <span>Where</span>
        <span className={styles.side}>
          {['Who', ...COLUMNS.slice(1)].map((c) => (
            <span key={c}>{c}</span>
          ))}
        </span>
      </div>
      <ul className={styles.list} aria-label="Battles">
        {battles.map((b) => (
          <Entry key={b.id} id={id} view={view} battle={b} />
        ))}
      </ul>
    </div>
  );
}
