/* Beside "Confirm my warband" (Rob, 28.12.2026): what is rolled before a battle comes first, as whoever dies or leaves no longer counts into
   the rating that the confirmation fixes. Nothing here stops the confirmation. */
import * as core from '@mordheim/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router';
import { db } from '../db/db.ts';
import { useGameData } from '../game/useGameData.ts';
import { editableState } from '../roster/view.ts';
import ui from '../ui/ui.module.css';

export function BeforeHint({ warbandId }: { warbandId: string }) {
  const data = useGameData();
  const rec = useLiveQuery(() => db.warbands.get(warbandId), [warbandId]);
  if (!data || !rec) return null;
  const ctx = core.ctxOf(data, editableState(data, rec.state));
  const round = core.pbRound(ctx);
  const open =
    core.effectTestsDue(ctx, round).filter((l) => l.when === 'before').length +
    core.runesmiths(ctx, round).filter((s) => s.left > 0).length;
  if (!open) return null;
  return (
    <small className={ui.noteLine}>
      {open === 1 ? '1 roll' : `${open} rolls`} before the battle {open === 1 ? 'is' : 'are'} open.{' '}
      <Link to={`/warbands/${warbandId}`}>Roll on the roster</Link>
    </small>
  );
}
