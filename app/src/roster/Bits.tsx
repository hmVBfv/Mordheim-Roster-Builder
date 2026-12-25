/* The small pieces the list and the detail share: the experience bar (one
   segment per step of the track), the profile strip and the chips. */
import type { CSSProperties } from 'react';
import type { Chip, StatCell, XpView } from './view.ts';
import bitsCss from './Bits.module.css';

/** How far he is on the way from the step he last reached to the next one, in percent. */
export function progress(xp: XpView): number {
  if (xp.next == null) return 100;
  const last = xp.steps.reduce((m, s) => (s.at <= xp.value && s.at > m ? s.at : m), 0);
  return Math.max(0, Math.min(100, Math.round((100 * (xp.value - last)) / (xp.next - last))));
}

/** Where the experience stands, in words: the next step and what waits to be taken. */
export function xpNote(xp: XpView): string {
  const next = xp.next != null ? `next advance at ${xp.next}` : 'all steps reached';
  return `${next}${xp.owed > 0 ? `, ${xp.owed} advance${xp.owed > 1 ? 's' : ''} waiting` : ''}`;
}

/** For a screen reader, on the bar. */
export const xpWords = (xp: XpView): string => `Experience ${xp.value}, ${xpNote(xp)}`;

/* One segment per step, filled from the left up to where he stands – the
   steps below his starting experience as well (Rob, 19.10.2026: a bar that
   turned green only in the middle looked wrong); those whose advance is still
   to be taken in gold, the next one filling as the experience grows. The
   card's own steps keep the starting experience apart (Steps in Detail.tsx). */
export function XpBar({ xp }: { xp: XpView }) {
  const reached = xp.steps.filter((s) => s.state === 'on').length;
  let seen = 0;
  const p = progress(xp);
  return (
    <span
      className={bitsCss.xpBar}
      style={{ '--steps': xp.steps.length } as CSSProperties}
      role="img"
      aria-label={xpWords(xp)}
    >
      {xp.steps.map((s) => {
        if (s.state === 'on') seen++;
        const due = s.state === 'on' && seen > reached - xp.owed;
        const cls =
          s.state === 'next'
            ? bitsCss.next
            : due
              ? bitsCss.due
              : s.state === 'on' || s.state === 'base'
                ? bitsCss.on
                : undefined;
        return (
          <i
            key={s.at}
            className={cls}
            style={s.state === 'next' ? ({ '--p': `${p}%` } as CSSProperties) : undefined}
          />
        );
      })}
    </span>
  );
}

/** Experience in words beside the bar: "Exp 26 / 28", or that an advance waits. */
export function XpLabel({ xp, ready }: { xp: XpView; ready: boolean }) {
  if (ready) return <span className={bitsCss.ready}>◆ Advance ready</span>;
  return (
    <span>
      Exp <b>{xp.value}</b>
      {xp.next != null ? ` / ${xp.next}` : ''}
    </span>
  );
}

/** The class of a profile value: green where it is better than the start, red where it is worse, bold where it only differs; a dash,
    where there is none, stands back. */
export function statClass(c: Pick<StatCell, 'value' | 'tone'> & { changed?: boolean }): string | undefined {
  return c.value === '—'
    ? bitsCss.none
    : c.tone === 'better'
      ? bitsCss.better
      : c.tone === 'worse'
        ? bitsCss.worse
        : c.changed
          ? bitsCss.changed
          : undefined;
}

/** All nine values of the profile and the save in one line. The Sv column is there for every warrior, so that the columns of one row
    stand under those of the next; it is left empty, and unsaid, where the app shows no save (a fallen one, a beast on offer). */
export function Strip({ cells, save }: { cells: StatCell[]; save: string | null }) {
  const all = [...cells, { key: 'Sv', value: save ?? '\u00a0', changed: false }];
  const said = save != null ? all : cells;
  return (
    <span
      className={bitsCss.strip}
      style={{ '--n': all.length } as CSSProperties}
      role="img"
      aria-label={said.map((c) => `${c.key} ${c.value}`).join(', ')}
    >
      {all.map((c) => (
        <span key={c.key} aria-hidden="true" className={statClass(c)}>
          {c.value}
          <small>{c.key}</small>
        </span>
      ))}
    </span>
  );
}

export function ChipView({ chip }: { chip: Chip }) {
  return (
    <span
      className={`${bitsCss.chip} ${chip.tone === 'gold' ? bitsCss.gold : chip.tone === 'danger' ? bitsCss.danger : ''}`}
    >
      {chip.label}
    </span>
  );
}
