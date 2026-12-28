/* A row of a list that a finger can pull aside: right for more, left for less, far left to remove; held, it opens its menu. Under the
   row a strip says what letting go would do. Every action is one the screen has as a button too, a gesture is only the short way.

   Where the action has neither Undo nor a question of its own, the row asks before a swipe takes it away; the button does as before. */
import { useEffect, useId, useRef, useState, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { SheetDialog } from '../SheetDialog.tsx';
import ui from '../ui.module.css';
import { useSheet } from '../useSheet.ts';
import { useGestures } from './gestures.ts';
import type { Gone, Quick } from './quick.ts';
import { RowMenu } from './RowMenu.tsx';
import styles from './Swipe.module.css';
import { useLongPress } from './useLongPress.ts';
import { useSwipe, type Pull } from './useSwipe.ts';

export type { Gone, Quick } from './quick.ts';

export interface SwipeRowProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  as?: 'li' | 'div';
  /** What moves under the finger and takes the gestures: the row's head. */
  head: ReactNode;
  /** What stays in place: the opened card, the row's tools. */
  children?: ReactNode;
  /** The row's name: title of its menu and of its question. */
  name: string;
  more?: Quick;
  less?: Quick;
  gone?: Gone;
  /** Further actions for the menu, between `less` and `gone`. */
  menu?: Quick[];
  // these, className, data-* and aria-* go to the outer element
  ref?: Ref<HTMLElement>;
}

/** The row slides back for this long (Swipe.module.css has the same), then the strip goes. */
const BACK_MS = 150;

/** What the strip says and how it looks: the action one is in, or in a muted colour the one that comes next. */
function stripOf({ side, zone }: Pull, more?: Quick, less?: Quick, gone?: Quick): { tone: string; text: string } {
  const short = (q?: Quick) => q?.short ?? q?.label ?? '';
  if (zone === 'farLeft') return { tone: 'gone', text: gone?.label ?? '' };
  if (zone === 'left') return { tone: 'less', text: short(less) };
  if (zone === 'right') return { tone: 'more', text: short(more) };
  if (side === 'right') return { tone: 'next', text: short(more) };
  return { tone: 'next', text: less ? short(less) : gone ? 'Keep pulling to remove' : '' };
}

/** The row's own question, for an action that has nothing to catch a slip. */
function RowQuestion({ name, asked, gone }: { name: string; asked: number; gone: Quick }) {
  const { ref, open, close } = useSheet('row question');
  const title = useId();
  useEffect(() => open(), [asked, open]);
  return (
    <SheetDialog dialogRef={ref} labelledBy={title}>
      <div className={ui.page}>
        <h2 id={title}>{gone.label}?</h2>
        <p>{name}</p>
        <div className={ui.actions}>
          <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
            Cancel
          </button>
          <button type="button" className={ui.button} onClick={() => close(gone.run)}>
            {gone.label}
          </button>
        </div>
      </div>
    </SheetDialog>
  );
}

export function SwipeRow({
  as: Tag = 'li',
  head,
  children,
  name,
  more,
  less,
  gone,
  menu,
  ref,
  ...outer
}: SwipeRowProps) {
  const on = useGestures();
  const live = on && !!(more || less || gone || menu?.length);
  const box = useRef<HTMLDivElement>(null);
  const [pull, setPull] = useState<Pull | null>(null);
  const back = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(back.current), []);
  // neither sheet is on the page before it is wanted; after that it stays, as a sheet takes its step in the history away once it is shut
  const [held, setHeld] = useState(0);
  const [question, setQuestion] = useState<{ gone: Gone; asked: number } | null>(null);

  const drop = useSwipe(
    box,
    { right: live && !!more, left: live && !!less, farLeft: live && !!gone },
    {
      pull: (p) => {
        clearTimeout(back.current);
        if (p) setPull(p);
        else back.current = setTimeout(() => setPull(null), BACK_MS);
      },
      act: (zone) => {
        if (zone === 'right') more?.run();
        else if (zone === 'left') less?.run();
        else if (gone?.safe === 'none') setQuestion((q) => ({ gone, asked: (q?.asked ?? 0) + 1 }));
        else gone?.run();
      },
    },
  );
  useLongPress(box, live, () => {
    drop();
    setHeld((n) => n + 1);
  });

  const strip = pull && stripOf(pull, more, less, gone);
  return (
    <Tag {...outer} ref={ref as Ref<never>} data-swipe-row={live ? '' : undefined}>
      <div
        ref={box}
        className={[styles.head, live && styles.live, pull && styles.pulled].filter(Boolean).join(' ')}
        data-swipe-head={live ? '' : undefined}
      >
        {strip && (
          <div className={styles.strip} data-side={pull.side} data-tone={strip.tone} aria-hidden="true">
            <span>{strip.text}</span>
          </div>
        )}
        <div className={styles.body}>{head}</div>
      </div>
      {children}
      {held > 0 && <RowMenu name={name} asked={held} more={more} less={less} menu={menu} gone={gone} />}
      {question && <RowQuestion name={name} asked={question.asked} gone={question.gone} />}
    </Tag>
  );
}
