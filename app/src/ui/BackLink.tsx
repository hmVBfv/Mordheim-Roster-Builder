/* The one way back of a page: the arrow of the icons and where it leads
   (review of 25.12.2026, finding B13 – a "‹" of the title font all but vanished). */
import { Link } from 'react-router';
import { ArrowIcon } from './icons.tsx';
import ui from './ui.module.css';

export function BackLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className={ui.back}>
      <ArrowIcon to="left" />
      {children}
    </Link>
  );
}
