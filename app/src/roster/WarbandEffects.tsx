/* What lies on the whole warband (Rob, 27.12.2026): curses and the like (`effects`) and the standing advantages it won at places of the
   Exploration chart (`campaign.perks`). A warband that has any shows them as chips under the figures of its head, above the first
   warrior, and a tap opens the words; one that has none – most – keeps the folded card at the end, to add an effect. */
import type * as core from '@mordheim/core';
import ui from '../ui/ui.module.css';
import { advantageViews, type AdvantageView } from './advantages.ts';
import { ChipView } from './Bits.tsx';
import { effectViews } from './effects.ts';
import type { Chip } from './view.ts';
import css from './WarbandEffects.module.css';

/** Whether the head shows them; then the card at the end is not there. */
export const hasWarbandMarks = (ctx: core.Ctx): boolean =>
  (ctx.s.effects?.length ?? 0) + (ctx.s.campaign?.perks?.length ?? 0) > 0;

/** The same thing twice is one chip with "×2". */
function countChips(chips: Chip[]): Chip[] {
  const labels = [...new Set(chips.map((c) => c.label))];
  return labels.map((label) => {
    const same = chips.filter((c) => c.label === label);
    return { label: same.length > 1 ? `${label} ×${same.length}` : label, tone: same[0]!.tone };
  });
}

const owner = (a: AdvantageView): string | null =>
  a.hero ?? (a.heroGone ? 'the Hero who had it is no longer in the warband' : null);

function AddButton({ onAdd }: { onAdd: () => void }) {
  return (
    <div className={ui.row}>
      <button type="button" className={ui.buttonQuiet} onClick={onAdd}>
        + Add a warband effect
      </button>
    </div>
  );
}

export function WarbandMarks({
  ctx,
  onAdd,
  onRemove,
  free = false,
}: {
  ctx: core.Ctx;
  onAdd: () => void;
  onRemove: (id: number) => void;
  /** The warband is in no campaign: no battle is counted, so the player ends an effect that has a time himself. */
  free?: boolean;
}) {
  if (!hasWarbandMarks(ctx)) return null;
  const effects = effectViews(ctx, ctx.s, undefined, free);
  const advantages = advantageViews(ctx);
  const chips = countChips([
    ...effects.map((e): Chip => ({ label: e.title, tone: e.bad ? 'danger' : 'plain' })),
    ...advantages.map((a): Chip => ({ label: a.label, tone: 'plain' })),
  ]);
  return (
    <details className={css.marks} aria-label="Warband effects and advantages">
      <summary className={ui.fold}>
        <span className={css.chips}>
          {chips.map((c) => (
            <ChipView key={c.label} chip={c} />
          ))}
        </span>
      </summary>
      <div className={`${ui.card} ${css.words}`}>
        {effects.length > 0 && (
          <ul aria-label="Warband effects">
            {effects.map((e) => (
              <li key={e.id}>
                <strong>{e.title}</strong>
                {e.text && <small>{e.text}</small>}
                {e.status && <small className={ui.muted}>{e.status}</small>}
                <button
                  type="button"
                  className={ui.buttonQuiet}
                  aria-label={`${e.ownEnd ? 'Ended:' : 'Remove'} ${e.title}`}
                  onClick={() => onRemove(e.id)}
                >
                  {e.ownEnd ? 'Ended' : 'Remove'}
                </button>
              </li>
            ))}
          </ul>
        )}
        {advantages.length > 0 && (
          <ul aria-label="Standing advantages">
            {advantages.map((a, i) => (
              <li key={i}>
                <strong>{a.label}</strong>
                <small>{a.text}</small>
                <small className={ui.muted}>{[owner(a), a.from].filter(Boolean).join(' · ')}</small>
              </li>
            ))}
          </ul>
        )}
        <AddButton onAdd={onAdd} />
      </div>
    </details>
  );
}

/** Folded away at the end of a roster on which nothing lies. */
export function WarbandEffects({ ctx, onAdd }: { ctx: core.Ctx; onAdd: () => void }) {
  if (hasWarbandMarks(ctx)) return null;
  return (
    <details className={ui.card}>
      <summary className={ui.fold}>Warband effects</summary>
      <div className={ui.page}>
        <p className={ui.muted}>Curses that lie on the whole warband. None.</p>
        <AddButton onAdd={onAdd} />
      </div>
    </details>
  );
}
