/* Navigation icons: simple strokes, drawn here (no icon font, no library). */
import type { ReactElement } from 'react';

const base = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

export const HomeIcon = (): ReactElement => (
  <svg {...base}>
    <path d="M3 11l9-7 9 7" />
    <path d="M5 10v10h14V10" />
    <path d="M10 20v-6h4v6" />
  </svg>
);
export const BannerIcon = (): ReactElement => (
  <svg {...base}>
    <path d="M6 3v18" />
    <path d="M6 4h12l-3 4 3 4H6" />
  </svg>
);
export const MapIcon = (): ReactElement => (
  <svg {...base}>
    <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" />
    <path d="M9 4v14M15 6v14" />
  </svg>
);
export const QuillIcon = (): ReactElement => (
  <svg {...base}>
    <path d="M20 4c-6 0-11 5-12 12l-2 4" />
    <path d="M8 16c4 0 8-3 9-8" />
  </svg>
);
export const MoreIcon = (): ReactElement => (
  <svg {...base}>
    <circle cx="5" cy="12" r="1.2" />
    <circle cx="12" cy="12" r="1.2" />
    <circle cx="19" cy="12" r="1.2" />
  </svg>
);
/** The account (campaign app): a person, not three dots – three dots read as a menu or settings (Rob, 19.10.2026). */
export const PersonIcon = (): ReactElement => (
  <svg {...base}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c1-4 4.5-6 8-6s7 2 8 6" />
  </svg>
);
/** The Quick Build's settings: it has no account. */
export const GearIcon = (): ReactElement => (
  <svg {...base}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
  </svg>
);
export const BookIcon = (): ReactElement => (
  <svg {...base}>
    <path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />
    <path d="M5 17a3 3 0 0 1 3-3h10" />
  </svg>
);

export const ShieldIcon = (): ReactElement => (
  <svg {...base}>
    <path d="M12 3l8 3v6c0 4.5-3.2 7.6-8 9-4.8-1.4-8-4.5-8-9V6z" />
    <path d="M9 12l2 2 4-4" />
  </svg>
);

/** The one arrow of the app, turned the way it leads: on to another screen, back, open or closed. `--arrow` in tokens.css is the same for CSS. */
export const ArrowIcon = ({
  to = 'right',
  className,
}: {
  to?: 'right' | 'down' | 'left';
  className?: string;
}): ReactElement => (
  <svg {...base} className={className}>
    <path d="M9 6l6 6-6 6" transform={to === 'right' ? undefined : `rotate(${to === 'down' ? 90 : 180} 12 12)`} />
  </svg>
);
/** The Rules in the navigation: a scroll. */
export const ScrollIcon = (): ReactElement => (
  <svg {...base}>
    <path d="M8 3h11v15a3 3 0 0 1-3 3H7a3 3 0 0 0 3-3V5a2 2 0 0 0-4 0v3h4" />
    <path d="M13 8h3M13 12h3" />
  </svg>
);
/** A wax seal with a tick: the app is stored on this device and starts without a connection. The tick is cut out of the wax. */
export const SealIcon = (): ReactElement => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true">
    <path d="M12.0 2.4Q15.3 -0.2 16.8 3.7Q20.9 3.1 20.3 7.2Q24.2 8.7 21.6 12.0Q24.2 15.3 20.3 16.8Q20.9 20.9 16.8 20.3Q15.3 24.2 12.0 21.6Q8.7 24.2 7.2 20.3Q3.1 20.9 3.7 16.8Q-0.2 15.3 2.4 12.0Q-0.2 8.7 3.7 7.2Q3.1 3.1 7.2 3.7Q8.7 -0.2 12.0 2.4zM7 12.3l1.7-1.7 2.3 2.3 4.9-4.9 1.7 1.7-6.6 6.6z" />
  </svg>
);
export const IconClose = (): ReactElement => (
  <svg {...base}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
export const SparkIcon = (): ReactElement => (
  <svg {...base}>
    <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
    <path d="M19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" />
  </svg>
);
export const IconEdit = (): ReactElement => (
  <svg {...base}>
    <path d="M4 20h4l11-11-4-4L4 16z" />
    <path d="M13 7l4 4" />
  </svg>
);
/** A beetle, the sign everybody knows for "report a bug" (Rob, 20.10.2026: the flag was not found). */
export const BugIcon = (): ReactElement => (
  <svg {...base}>
    <path d="M9.5 5L8 3M14.5 5L16 3" />
    <path d="M9 7.5V7a3 3 0 0 1 6 0v.5" />
    <path d="M12 21c-3 0-5.5-2.5-5.5-5.5v-3A4.5 4.5 0 0 1 11 7.5h2a4.5 4.5 0 0 1 4.5 4.5v3c0 3-2.5 5.5-5.5 5.5z" />
    <path d="M12 10v11" />
    <path d="M6.5 11L3 9.5M6.5 14.5H3M7 18l-3 2M17.5 11L21 9.5M17.5 14.5H21M17 18l3 2" />
  </svg>
);
/** The eye of a password field: "show what is behind it" – here, what the players read of an NPC. */
export const EyeIcon = (): ReactElement => (
  <svg {...base}>
    <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
/** The same eye struck through: the players' view is on. */
export const EyeOffIcon = (): ReactElement => (
  <svg {...base}>
    <path d="M2 12s3.6-6.5 10-6.5c2 0 3.7.6 5.2 1.4M22 12s-3.6 6.5-10 6.5c-2 0-3.7-.6-5.2-1.4" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    <path d="M4 4l16 16" />
  </svg>
);

/** A favourite's pennant (24 × 32): a swallow-tailed flag with a shard of wyrdstone.
    The ground is the element's background; the drawing takes `currentColor`. */
export const FavouritePennant = (): ReactElement => (
  <svg width="24" height="32" viewBox="0 0 24 32" fill="currentColor" aria-hidden="true">
    <path d="M0 0h24v3H0z" opacity=".3" />
    <path d="M2.5 5.5v22.9M21.5 5.5v22.9" fill="none" stroke="currentColor" opacity=".45" />
    <g transform="translate(4 4.5) scale(.6667)">
      <path d="M12.7 1.2 5.4 9.5l6.3 1.3z" />
      <path d="M12.7 1.2l-1 9.6 7.2.5z" opacity=".6" />
      <path d="M5.4 9.5l6.3 1.3-.6 12z" opacity=".8" />
      <path d="M11.7 10.8l7.2.5-7.8 11.5z" opacity=".4" />
    </g>
  </svg>
);

/** A planner's pennant (24 × 32): a shield-shaped tag with a stitched seam and a pair of dividers. */
export const PlannerPennant = (): ReactElement => (
  <svg width="24" height="32" viewBox="0 0 24 32" fill="currentColor" aria-hidden="true">
    <path d="M0 0h24v3H0z" opacity=".22" />
    <path d="M.5 0v25.7L12 31.4l11.5-5.7V0" fill="none" stroke="currentColor" opacity=".65" />
    <path d="M3.5 5.5v18.4l8.5 4.2 8.5-4.2V5.5" fill="none" stroke="currentColor" strokeDasharray="2 2" opacity=".65" />
    <g transform="translate(4.5 5.5) scale(.625)">
      <path d="M11 1h2v2.5h-2z" />
      <path
        fillRule="evenodd"
        d="M12 2.9a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4zm0 1.8a.9.9 0 1 0 0 1.8.9.9 0 0 0 0-1.8z"
      />
      <path d="M10.1 7.2l2 1.1L6.9 23l-1-.5z" />
      <path d="M13.9 7.2l-2 1.1L17.1 23l1-.5z" />
      <path d="M8 16.3q4-2.8 8 0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </g>
  </svg>
);
