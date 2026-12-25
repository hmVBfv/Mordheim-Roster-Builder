/* The warband's own functions as a visible list (docs/ui.md §3): the ways to
   other screens as rows with an arrow, the things done on the spot as buttons
   without one (review of 25.12.2026, finding B7), each with what it holds
   underneath, not a menu to open first. */
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowIcon } from '../ui/icons.tsx';
import ui from '../ui/ui.module.css';
import boardCss from './Board.module.css';
import controlsCss from './Controls.module.css';

export function Panel({ children, actions, foot }: { children: ReactNode; actions?: ReactNode; foot?: ReactNode }) {
  return (
    <section className={boardCss.panel} aria-labelledby="warband-panel">
      <h2 id="warband-panel">Warband</h2>
      <div className={boardCss.panelCols}>{children}</div>
      {actions && <div className={boardCss.panelActions}>{actions}</div>}
      {foot && <div className={boardCss.panelFoot}>{foot}</div>}
    </section>
  );
}

/* the name is the title; what it holds is its description */
function useNamed(title: string, note?: string) {
  const noteId = useId();
  const body = (
    <span>
      {title}
      {note && <small id={noteId}>{note}</small>}
    </span>
  );
  return { body, named: { 'aria-label': title, 'aria-describedby': note ? noteId : undefined } };
}

/** A way to another screen, with a line saying what it holds. */
export function PanelLink({ title, note, to }: { title: string; note?: string; to: string }) {
  const { body, named } = useNamed(title, note);
  return (
    <Link to={to} {...named} className={controlsCss.rowLink}>
      {body}
      <ArrowIcon />
    </Link>
  );
}

/** A thing to do, as a button. */
export function PanelAction({ title, note, run }: { title: string; note?: string; run: () => void }) {
  const { body, named } = useNamed(title, note);
  return (
    <button type="button" onClick={run} {...named} className={`${ui.buttonQuiet} ${boardCss.panelAction}`}>
      {body}
    </button>
  );
}
