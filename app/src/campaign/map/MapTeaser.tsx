/* The map as the overview of a campaign shows it: who holds which district. */
import { Crest } from '../../art/Crest.tsx';
import { Empty } from '../../art/Pixels.tsx';
import ui from '../../ui/ui.module.css';
import styles from '../Campaign.module.css';
import { campaignMap } from '../map.ts';
import type { MapProps } from './MapTab.tsx';

export function MapTeaser({ view }: MapProps) {
  return (
    <section className={ui.section} aria-labelledby="c-map">
      <h2 id="c-map">The map</h2>
      {campaignMap(view).length === 0 && <Empty scene="map" title="No warband holds a district yet." compact />}
      {campaignMap(view).length > 0 && (
        <ul className={styles.list} aria-label="Districts held">
          {campaignMap(view).map((d) => (
            <li key={d.id} className={styles.member}>
              <span className={styles.who}>
                {d.crests.map((c, i) => (
                  <Crest key={i} wb={c.wb} subtype={c.subtype} size={40} />
                ))}
                <span className={styles.heldBy}>
                  {d.name}
                  <small>{d.holders.join(', ')}</small>
                </span>
              </span>
              <span className={`${styles.chip} ${d.holders.length === 1 ? styles.ok : ''}`}>
                {d.holders.length === 1 ? 'control' : `${d.holders.length} footholds`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
