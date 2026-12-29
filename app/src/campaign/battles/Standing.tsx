/* The head of the Battles tab: a line per warband – battles played, won, lost or routed, drawn, its own models taken out of action, those of
   them that died, those it took out, and its rating now. The numbers of the battles are the server's (/campaigns/:id/statistics/battles), the
   rating that of the latest mark. */
import { useEffect, useState } from 'react';
import { errorText } from '../../account/api.ts';
import { Crest } from '../../art/Crest.tsx';
import { useOnCampaign } from '../../live/live.ts';
import ui from '../../ui/ui.module.css';
import { readBattleStats, type BattleStats, type CampaignView } from '../api.ts';
import styles from './Battles.module.css';

function useStats(id: string): { warbands: BattleStats[] | null; error: string } {
  const [got, setGot] = useState<{ id: string; warbands: BattleStats[] | null; error: string } | null>(null);
  const load = () => {
    readBattleStats(id)
      .then((r) => setGot({ id, warbands: r.warbands, error: '' }))
      .catch((e: unknown) =>
        // what was read before stays
        setGot((g) => (g?.id === id && g.warbands ? g : { id, warbands: null, error: errorText(e) })),
      );
  };
  useEffect(load, [id]);
  useOnCampaign(id, load);
  return got?.id === id ? got : { warbands: null, error: '' };
}

const COLUMNS = ['Played', 'Won', 'Lost or routed', 'Drawn', 'Out of action', 'Fallen', 'Foes taken out', 'Rating'];

export function Standing({ id, view }: { id: string; view: CampaignView }) {
  const { warbands, error } = useStats(id);
  if (!warbands)
    return error ? (
      <p className={ui.muted} role="status">
        No standing right now: {error}
      </p>
    ) : null;
  const byId = new Map(warbands.map((w) => [w.warbandId, w]));
  const ids = new Set([
    ...view.enrolments.filter((e) => e.status === 'active').map((e) => e.warbandId),
    ...byId.keys(),
  ]);
  const rows = [...ids]
    .map((wid) => {
      const e = view.enrolments.find((x) => x.warbandId === wid);
      const s = byId.get(wid);
      return { wid, e, s, name: s?.name || e?.name || e?.wbName || '' };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!rows.length) return null;
  return (
    <section className={ui.section} aria-labelledby="b-standing">
      <h2 id="b-standing">Standing</h2>
      <div className={styles.standingBox}>
        <table className={styles.standing} aria-labelledby="b-standing" role="table">
          <thead role="rowgroup">
            <tr role="row" className={styles.tally}>
              <th scope="col" role="columnheader">
                Warband
              </th>
              {COLUMNS.map((c) => (
                <th key={c} scope="col" role="columnheader">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {rows.map(({ wid, e, s, name }) => {
              const cells = [
                s?.battles ?? 0,
                s?.victory ?? 0,
                (s?.defeat ?? 0) + (s?.routed ?? 0),
                s?.draw ?? 0,
                s?.suffered ?? 0,
                s ? (s.fallen ?? '–') : 0,
                s?.inflicted ?? 0,
                e?.tag?.totals.rating ?? '–',
              ];
              return (
                <tr key={wid} role="row" className={styles.tally}>
                  <th scope="row" role="rowheader" className={styles.name}>
                    {e && <Crest wb={e.wbType} subtype={e.subtype} size={32} />}
                    <span>
                      {name}
                      {e?.status === 'active' || s?.active ? '' : ' (left)'}
                    </span>
                  </th>
                  {cells.map((v, i) => (
                    <td key={COLUMNS[i]} role="cell">
                      <span className={styles.label} aria-hidden="true">
                        {COLUMNS[i]}
                      </span>
                      <span>{v}</span>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
