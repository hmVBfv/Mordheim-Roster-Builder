/* The battles as the overview of a campaign shows them: the last three, and the way to all of them. */
import { Link } from 'react-router';
import { Empty } from '../../art/Pixels.tsx';
import ui from '../../ui/ui.module.css';
import { NewBattleSheet } from '../NewBattle.tsx';
import { BattleList } from './BattleList.tsx';
import type { BattlesProps } from './BattlesTab.tsx';

export function BattlesTeaser({ id, view, lead }: BattlesProps) {
  const battles = view.battles ?? [];
  return (
    <section className={ui.section} aria-labelledby="c-battles">
      <h2 id="c-battles">Battles</h2>
      {battles.length === 0 ? (
        <Empty scene="battle" title="No battles yet." compact />
      ) : (
        <BattleList id={id} view={view} battles={battles.slice(-3).reverse()} />
      )}
      {(lead || battles.length > 0) && (
        <div className={ui.row}>
          {lead && <NewBattleSheet id={id} view={view} />}
          {battles.length > 0 && (
            <Link to={`/campaign/${id}/battles`} className={ui.buttonQuiet}>
              All battles
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
