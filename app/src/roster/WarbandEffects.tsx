/* Curses and the like that lie on the whole warband (Rob, 27.12.2026). Folded away: most warbands never have one. */
import * as core from '@mordheim/core';
import ui from '../ui/ui.module.css';

export function WarbandEffects({
  ctx,
  onAdd,
  onRemove,
}: {
  ctx: core.Ctx;
  onAdd: () => void;
  onRemove: (id: number) => void;
}) {
  const list = ctx.s.effects ?? [];
  return (
    <details className={ui.card} open={list.length > 0 || undefined}>
      <summary className={ui.fold}>Warband effects{list.length > 0 ? ` (${list.length})` : ''}</summary>
      <div className={ui.page}>
        {list.length === 0 && <p className={ui.muted}>Curses that lie on the whole warband. None.</p>}
        {list.map((e) => (
          <div key={e.id}>
            <p>
              <strong>{core.effectName(ctx.data, e)}</strong>
              <br />
              <small>{core.effectText(ctx.data, e)}</small>
            </p>
            <button
              type="button"
              className={ui.buttonQuiet}
              aria-label={`Remove ${core.effectName(ctx.data, e)}`}
              onClick={() => onRemove(e.id)}
            >
              Remove
            </button>
          </div>
        ))}
        <div className={ui.row}>
          <button type="button" className={ui.buttonQuiet} onClick={onAdd}>
            + Add a warband effect
          </button>
        </div>
      </div>
    </details>
  );
}
