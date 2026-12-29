/* The frame of every sheet: the native <dialog> with a cross at the top right that stays in view while the sheet scrolls. The title
   (the first <h2> of what it holds) stands beside the cross, the buttons (`ui.actions`, the last thing in it) stay at the lower
   edge; both come from ui.module.css. The cross does what Escape does: the sheet closes, `useSheet` takes its step in the history away.
   Above them a sheet one only reads has a handle for the finger; it shows only there (SheetHandle.module.css), and not at all where
   "Swipe gestures" is off. */
import { useEffect, useLayoutEffect, type ReactNode, type RefObject } from 'react';
import { IconClose } from './icons.tsx';
import handleCss from './SheetHandle.module.css';
import { useGestures } from './swipe/gestures.ts';
import ui from './ui.module.css';
import { useSheetPull } from './useSheetPull.ts';

/** The bar is in view wherever the sheet stands, its answer – why saving failed, "Copied" – is written above it, at the end of what
    scrolls. So the answer to a press in the bar is scrolled into view. */
function useAnswerInView(ref: RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    let pressed = false;
    const onClick = (e: MouseEvent) => {
      pressed = e.target instanceof Element && !!e.target.closest(`.${ui.actions}`);
    };
    const seen = new MutationObserver((list) => {
      if (!pressed) return;
      for (const n of list.flatMap((m) => [...m.addedNodes])) {
        const said =
          n instanceof Element
            ? n.matches('[role="alert"], [role="status"]')
              ? n
              : n.querySelector('[role="alert"]')
            : null;
        if (said) {
          said.scrollIntoView?.({ block: 'nearest' });
          return;
        }
      }
    });
    d.addEventListener('click', onClick, true);
    seen.observe(d, { childList: true, subtree: true });
    return () => {
      d.removeEventListener('click', onClick, true);
      seen.disconnect();
    };
  }, [ref]);
}

/** `wide`: a form with many parts takes more of a desktop's screen. `labelledBy`: the id of its title. `step`: names the step of a sheet
    with several, so each one starts at its top and not where the one before was scrolled to. */
export function SheetDialog({
  dialogRef,
  wide = false,
  labelledBy,
  step,
  children,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  wide?: boolean;
  labelledBy: string;
  step?: string;
  children: ReactNode;
}) {
  const gestures = useGestures();
  useAnswerInView(dialogRef);
  useSheetPull(dialogRef, gestures);
  // a layout effect: whatever the new step focuses afterwards is still scrolled into view
  useLayoutEffect(() => {
    if (dialogRef.current) dialogRef.current.scrollTop = 0;
  }, [dialogRef, step]);
  return (
    <dialog ref={dialogRef} className={wide ? `${ui.sheet} ${ui.sheetWide}` : ui.sheet} aria-labelledby={labelledBy}>
      {gestures && <div className={handleCss.handle} data-sheet-handle="" aria-hidden="true" />}
      <div className={ui.sheetCross}>
        <button
          type="button"
          className={ui.iconButton}
          data-sheet-close=""
          aria-label="Close sheet"
          onClick={(e) => e.currentTarget.closest('dialog')?.close()}
        >
          <IconClose />
        </button>
      </div>
      {children}
    </dialog>
  );
}
