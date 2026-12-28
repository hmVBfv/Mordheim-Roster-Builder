/* The map as the overview of a campaign shows it: a small one without names that leads to the "Map" tab. Who holds which district stands
   beside it in words for a screen reader. */
import { lazy, Suspense } from 'react';
import { Link } from 'react-router';
import { Empty } from '../../art/Pixels.tsx';
import ui from '../../ui/ui.module.css';
import { campaignMap } from '../map.ts';
import styles from './Map.module.css';
import type { MapProps } from './MapTab.tsx';

const CityDrawing = lazy(() => import('./CityMap.tsx').then((m) => ({ default: m.CityDrawing })));

export function MapTeaser({ id, view, me }: MapProps) {
  const held = campaignMap(view);
  const to = `/campaign/${id}/map`;
  return (
    <section className={ui.section} aria-labelledby="c-map">
      <h2 id="c-map">The map</h2>
      {held.length === 0 && (
        <>
          <Empty scene="map" title="No warband holds a district yet." compact />
          <div className={ui.row}>
            <Link to={to} className={ui.buttonQuiet}>
              Open the map
            </Link>
          </div>
        </>
      )}
      {held.length > 0 && (
        <>
          <Link to={to} className={styles.teaser} aria-label="Open the map">
            <Suspense fallback={null}>
              <CityDrawing view={view} me={me} />
            </Suspense>
          </Link>
          <ul className="visually-hidden" aria-label="Districts held">
            {held.map((d) => (
              <li key={d.id}>
                <div>{d.name}</div>
                <div>{d.holders.join(', ')}</div>
                <div>{d.holders.length === 1 ? 'control' : `${d.holders.length} footholds`}</div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
