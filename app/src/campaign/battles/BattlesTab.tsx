/* The "Battles" tab of a campaign (R11): suggestions for the next battle (R12), the standing of each warband, every battle newest first with
   filters by warband, round and district, and who has met whom. Mechanics only, the same for every member (ADR 0002). */
import { useState } from 'react';
import { Empty } from '../../art/Pixels.tsx';
import ui from '../../ui/ui.module.css';
import type { CampaignView } from '../api.ts';
import { NewBattleSheet } from '../NewBattle.tsx';
import { BattleList } from './BattleList.tsx';
import styles from './Battles.module.css';
import { Meetings } from './Meetings.tsx';
import { filterBattles, NO_FILTER, type Filter } from './numbers.ts';
import { Standing } from './Standing.tsx';
import { Suggested } from './Suggested.tsx';

export interface BattlesProps {
  id: string;
  view: CampaignView;
  me: string;
  lead: boolean;
}

function Filters({ view, value, onChange }: { view: CampaignView; value: Filter; onChange: (f: Filter) => void }) {
  const battles = view.battles ?? [];
  const warbands = new Map(
    battles.flatMap((b) => (b.warbandIds ?? []).map((wid, i) => [wid, b.warbands[i] ?? ''] as const)),
  );
  const districts = new Map(battles.flatMap((b) => (b.district ? [[b.district.id, b.district.name] as const] : [])));
  const rounds = [...new Set(battles.map((b) => b.round))].sort((a, b) => b - a);
  const byName = (m: Map<string, string>) => [...m].sort((a, b) => a[1].localeCompare(b[1]));
  const choices: { key: keyof Filter; label: string; all: string; options: (readonly [string, string])[] }[] = [
    { key: 'warband', label: 'Warband', all: 'All warbands', options: byName(warbands) },
    { key: 'round', label: 'Round', all: 'All rounds', options: rounds.map((r) => [String(r), `Round ${r}`]) },
    { key: 'district', label: 'District', all: 'All districts', options: byName(districts) },
  ];
  return (
    <div className={styles.filters}>
      {choices.map((c) => (
        <label key={c.key} className={ui.field}>
          <span>{c.label}</span>
          <select
            className={ui.input}
            value={value[c.key]}
            onChange={(e) => onChange({ ...value, [c.key]: e.target.value })}
          >
            <option value="">{c.all}</option>
            {c.options.map(([v, name]) => (
              <option key={v} value={v}>
                {name}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}

export function BattlesTab({ id, view, lead }: BattlesProps) {
  const [filter, setFilter] = useState(NO_FILTER);
  // the server lists them by round and by when they were set up: the newest first here
  const battles = [...(view.battles ?? [])].reverse();
  const shown = filterBattles(battles, filter);
  return (
    <div className={ui.page}>
      <Suggested id={id} view={view} lead={lead} />
      <Standing id={id} view={view} />
      <section className={ui.section} aria-labelledby="b-list">
        <h2 id="b-list">Battles</h2>
        {lead && (
          <div className={ui.row}>
            <NewBattleSheet id={id} view={view} />
          </div>
        )}
        {battles.length === 0 ? (
          <Empty scene="battle" title="No battles yet." compact />
        ) : (
          <>
            <Filters view={view} value={filter} onChange={setFilter} />
            {shown.length > 0 ? (
              <BattleList id={id} view={view} battles={shown} />
            ) : (
              <>
                <p className={ui.muted}>No battle matches.</p>
                <div className={ui.row}>
                  <button type="button" className={ui.buttonQuiet} onClick={() => setFilter(NO_FILTER)}>
                    Show all battles
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </section>
      <Meetings view={view} battles={battles} />
    </div>
  );
}
