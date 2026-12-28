/* The two switches of the map as every member reads them; a leader sets them under House rules. */
import { Link } from 'react-router';
import ui from '../../ui/ui.module.css';
import type { CampaignView } from '../api.ts';
import styles from './Map.module.css';

const LINES = [
  {
    key: 'mapReach',
    name: 'Reach rule',
    on: 'Battles only at a gate, in a district a warband has fought in, or next to one.',
    off: 'A battle may be set in any district.',
  },
  {
    key: 'districtBenefits',
    name: 'District benefits',
    on: 'Footholds and control give their prices, hires, rolls and wyrdstone.',
    off: 'Districts are held for the story only.',
  },
] as const;

export function Switches({ id, view }: { id: string; view: CampaignView }) {
  const { map } = view;
  if (!map) return null;
  return (
    <div className={styles.switches}>
      <ul aria-label="The rules of the map">
        {LINES.map((l) => (
          <li key={l.key}>
            <b>{l.name}</b>
            <span className={styles.chip}>{map[l.key] ? 'As written' : 'Switched off'}</span>
            <small>{map[l.key] ? l.on : l.off}</small>
          </li>
        ))}
      </ul>
      {view.role === 'leader' ? (
        <Link to={`/campaign/${id}/house-rules`} className={ui.buttonQuiet}>
          House rules
        </Link>
      ) : (
        <small className={ui.muted}>Set by the leaders.</small>
      )}
    </div>
  );
}
