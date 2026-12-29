/* The way from a battle or its aftermath to the sequence of play, at the part one is at. The page is told where the reader came from, in
   the state of the history entry, so that its way back leads there and not to the rules. */
import { Link } from 'react-router';
import { SEQUENCE_RULES } from '../app/paths.ts';
import ui from '../ui/ui.module.css';

export interface CameFrom {
  to: string;
  label: string;
}

export function SequenceLink({ part, from }: { part: 'a' | 'b' | 'c'; from: CameFrom }) {
  return (
    <Link to={`${SEQUENCE_RULES}?p=${part}`} state={{ from }} className={ui.buttonQuiet}>
      Sequence of play
    </Link>
  );
}
