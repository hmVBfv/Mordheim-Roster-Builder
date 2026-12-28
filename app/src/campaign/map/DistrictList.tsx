/* The map as a list: every district by area with who holds it, for a small screen and for whoever cannot see the drawing. It says what
   the map shows, in the same words. */
import type { District } from '@mordheim/core';
import { useGameData } from '../../game/useGameData.ts';
import ui from '../../ui/ui.module.css';
import type { CampaignView } from '../api.ts';
import styles from './Map.module.css';
import { holdText, mapModel } from './model.ts';

export function DistrictList({
  view,
  me,
  selected,
  open,
  onSelect,
}: {
  view: CampaignView;
  me: string;
  selected: string;
  open: ReadonlySet<string> | null;
  onSelect: (district: string) => void;
}) {
  const data = useGameData();
  const m = mapModel(view, me);
  const areas = [...new Set(data.DISTRICTS.map((d) => d.area ?? 'Elsewhere'))];
  const signs = (d: District) =>
    [
      d.hardFought && 'hard fought',
      d.abundance && 'abundance of wyrdstone',
      open && (open.has(d.id) ? 'within reach' : 'out of reach'),
    ].filter(Boolean);
  return (
    <details className={styles.list}>
      <summary className={ui.fold}>All districts as a list</summary>
      {areas.map((area) => (
        <section key={area} aria-label={area}>
          <h3>{area}</h3>
          <ul>
            {data.DISTRICTS.filter((d) => (d.area ?? 'Elsewhere') === area)
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((d) => (
                <li key={d.id}>
                  <button type="button" aria-pressed={selected === d.id} onClick={() => onSelect(d.id)}>
                    <b>{d.name}</b>
                    <small>{[holdText(m, d.id), ...signs(d)].join(' · ')}</small>
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </details>
  );
}
