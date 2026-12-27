/* What holding a row opens: a sheet to read, with every action the row has – those of its gestures too, so none of them needs a swipe. */
import { useEffect, useId } from 'react';
import { SheetDialog } from '../SheetDialog.tsx';
import ui from '../ui.module.css';
import { useSheet } from '../useSheet.ts';
import type { Quick } from './quick.ts';
import styles from './Swipe.module.css';

export interface RowActions {
  more?: Quick;
  less?: Quick;
  /** Further actions, between `less` and `gone`. */
  menu?: Quick[];
  gone?: Quick;
}

/** `asked`: how often it was asked for; it opens each time that rises. */
export function RowMenu({ name, asked, more, less, menu = [], gone }: RowActions & { name: string; asked: number }) {
  const { ref, open, close } = useSheet('row menu', { outside: true });
  const title = useId();
  useEffect(() => open(), [asked, open]);
  // the sheet closes first: the action may take the row away, or open a sheet of its own
  const entry = (q: Quick, key: string, tone?: 'more' | 'gone') => (
    <button
      key={key}
      type="button"
      className={`${ui.buttonQuiet} ${styles.entry}`}
      data-tone={tone}
      onClick={() => close(q.run)}
    >
      {q.label}
    </button>
  );
  return (
    <SheetDialog dialogRef={ref} labelledBy={title}>
      <div className={ui.page}>
        <h2 id={title}>{name}</h2>
        <div className={styles.entries}>
          {more && entry(more, 'more', 'more')}
          {less && entry(less, 'less')}
          {menu.map((q, i) => entry(q, `menu-${i}`))}
          {gone && entry(gone, 'gone', 'gone')}
        </div>
        <div className={ui.actions}>
          <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
            Close
          </button>
        </div>
      </div>
    </SheetDialog>
  );
}
