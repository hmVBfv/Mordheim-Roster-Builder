/* The Fallen under the list (legacy renderFallen): the totals in the line
   that opens it, then the dead by unit – Heroes one by one, henchmen by name
   or counted together – each with his experience, what he carried and what
   he cost the warband. Read-only, on the own roster and on another player's. */
import { Strip } from './Bits.tsx';
import type { FallenView } from './view.ts';
import fallenCss from './Fallen.module.css';
import ui from '../ui/ui.module.css';

export function FallenList({ f }: { f: FallenView }) {
  if (!f.count) return null;
  return (
    <details className={`${ui.card} ${fallenCss.fallenBox}`}>
      <summary className={`${fallenCss.fallen} ${ui.fold}`}>
        <span className={fallenCss.fallenTitle}>Fallen ({f.count})</span>
        <span className={fallenCss.fallenTotals}>
          <span>{f.goldLost} gc lost</span>
          {f.xpLost > 0 && <span>{f.xpLost} Exp lost</span>}
        </span>
      </summary>
      <p className={ui.muted}>
        Removed from the warband; their equipment was lost with them, unless a Prospect took their place and it.
        Experience lost is what they earned in play.
      </p>
      <div className={fallenCss.fallenGroups}>
        {f.groups.map((g) => (
          <section key={g.key} className={fallenCss.fallenGroup} aria-label={`${g.count}× ${g.unit}`}>
            <h3>
              {g.unit}
              <small>{g.kind === 'hero' ? 'Hero unit' : 'Henchmen unit'}</small>
            </h3>
            <p className={fallenCss.fallenNote}>
              <span>
                {g.count} {g.count === 1 ? 'model' : 'models'} fallen
              </span>
              <span>
                {g.xpTotal} Exp{g.xpEarned ? ` (${g.xpEarned} earned in play)` : ''}
              </span>
              <span>{g.goldLost} gc lost</span>
            </p>
            <ul className={fallenCss.fallenRows} aria-label={`Fallen models of ${g.unit}`}>
              {g.entries.map((e, i) => (
                <li key={i}>
                  <span className={fallenCss.fallenName}>
                    {e.count > 1 ? `${e.count}× ` : ''}
                    {e.name}
                  </span>
                  <span className={fallenCss.fallenNums}>
                    <span>
                      {e.xp} Exp{e.xpEarned ? ` (${e.xpEarned} earned in play)` : ''}
                    </span>
                    <span>{e.worth} gc lost</span>
                  </span>
                  {(e.fell || e.joined || e.battles > 0) && (
                    <span className={fallenCss.fallenWhen}>
                      {[
                        e.joined,
                        e.battles > 0 ? `Took part in ${e.battles} ${e.battles === 1 ? 'battle' : 'battles'}` : '',
                        e.fell,
                      ]
                        .filter(Boolean)
                        .map((t) => (
                          <span key={t}>{t}</span>
                        ))}
                    </span>
                  )}
                  {e.last && (
                    <details className={fallenCss.fallenLast}>
                      <summary className={ui.fold}>Last stats and skills</summary>
                      <Strip cells={e.last.stats} save={null} />
                      <span>{e.last.skills.length ? `Skills: ${e.last.skills.join(', ')}` : 'No skills'}</span>
                    </details>
                  )}
                  <span className={fallenCss.fallenGear}>
                    {e.passedOn
                      ? `Gear passed on to ${e.passedOn}`
                      : e.equipment.length
                        ? e.equipment.join(', ')
                        : 'No equipment'}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  );
}
