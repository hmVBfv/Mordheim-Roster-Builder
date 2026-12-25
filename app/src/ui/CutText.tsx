/* A rules text that a list cuts short, with the button that shows all of it in place (#272): `children` draws what is read now.
   The button stands after it, never inside, so the line may itself be a button. */
import { useState, type ReactNode } from 'react';
import ui from './ui.module.css';

export function CutText({
  full,
  short,
  name,
  children,
}: {
  full: string;
  /** The text as the list shows it; the same as `full` when nothing is cut. */
  short: string;
  /** What the text is about, for the button's name. */
  name: string;
  children: (text: string) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const label = open ? 'Show less' : 'Show more';
  return (
    <>
      {children(open ? full : short)}
      {full !== short && (
        <button
          type="button"
          className={ui.more}
          aria-expanded={open}
          aria-label={`${label} about ${name}`}
          onClick={() => setOpen(!open)}
        >
          {label}
        </button>
      )}
    </>
  );
}
