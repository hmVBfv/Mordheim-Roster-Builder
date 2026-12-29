/* A word on a card that names a rule, and the bubble that says what it does
   (docs/ui.md §5; Rob, 02.10.2026: the Roster Builder's tooltips are
   "essential and must be in"). A tap opens the bubble and keeps it open; a
   tap anywhere, Esc or another word closes it. With a mouse it also opens
   while the pointer rests on the word. Like the Undo notice it lets taps
   pass through (docs/ui.md §1.6): whatever lies under it stays usable, and
   that tap closes it. One bubble at a time.

   The bubble is drawn into <body>, fixed to the word and kept inside the
   screen; it follows the word while the page scrolls. A word inside an open
   <dialog> (a sheet) draws it into that dialog instead: <body> lies under the
   dialog's top layer, and the bubble would not be seen (report #78). */
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import ui from './ui.module.css';

export interface TipEntry {
  name: string;
  line: string;
  text: string;
}

/* which bubble is open, shared by every word */
let openId: string | null = null;
const listeners = new Set<() => void>();
function setOpen(id: string | null) {
  if (openId === id) return;
  openId = id;
  for (const f of listeners) f();
}
function subscribe(f: () => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}

const EDGE = 8;
const GAP = 6;

/** Places the bubble under the word, or over it when there is no room
    below, and never past the edges of the screen. A bubble taller than the
    room on either side takes the larger room and scrolls inside (#259); only
    then does it take touches – a short one still lets taps through. */
function place(word: HTMLElement, bubble: HTMLElement) {
  const r = word.getBoundingClientRect();
  bubble.style.maxHeight = '';
  const w = bubble.offsetWidth,
    natural = bubble.offsetHeight;
  const below = window.innerHeight - r.bottom - GAP - EDGE;
  const above = r.top - GAP - EDGE;
  const under = natural <= below || (natural > above && below >= above);
  const room = under ? below : above;
  if (natural > room) bubble.style.maxHeight = `${Math.max(0, Math.floor(room))}px`;
  const h = bubble.offsetHeight;
  bubble.style.top = `${Math.round(under ? r.bottom + GAP : r.top - GAP - h)}px`;
  bubble.style.left = `${Math.round(Math.min(Math.max(EDGE, r.left), Math.max(EDGE, window.innerWidth - w - EDGE)))}px`;
  bubble.style.pointerEvents = bubble.scrollHeight > bubble.clientHeight + 1 ? 'auto' : '';
}

function TipButton({ label, tips }: { label: string; tips: readonly TipEntry[] }) {
  const id = useId();
  const open = useSyncExternalStore(
    subscribe,
    () => openId === id,
    () => false,
  );
  const pinned = useRef(false);
  const word = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  // where the bubble is drawn: inside the sheet the word is in, else the body (#78); known once the word is touched
  const [host, setHost] = useState<HTMLElement>(() => document.body);

  useLayoutEffect(() => {
    if (!open) {
      pinned.current = false;
      return;
    }
    const follow = (e?: Event) => {
      // scrolling inside the bubble is not the page moving
      if (e?.target instanceof Node && bubble.current?.contains(e.target)) return;
      if (word.current && bubble.current) place(word.current, bubble.current);
    };
    follow();
    // a touch on the bubble (it scrolls) or on its word is not "elsewhere"
    const away = (e: PointerEvent) => {
      if (!word.current?.contains(e.target as Node) && !bubble.current?.contains(e.target as Node)) setOpen(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // the key is used up: the sheet under the bubble stays open
      e.preventDefault();
      setOpen(null);
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [open]);

  // a word that leaves the page takes its bubble with it
  useEffect(
    () => () => {
      if (openId === id) setOpen(null);
    },
    [id],
  );

  const bubbleId = `${id}-tip`;
  return (
    <>
      <button
        ref={word}
        type="button"
        className={ui.tip}
        data-tip=""
        aria-expanded={open}
        aria-describedby={open ? bubbleId : undefined}
        onClick={(e) => {
          if (open && pinned.current) {
            setOpen(null);
            return;
          }
          pinned.current = true;
          setHost(e.currentTarget.closest('dialog') ?? document.body);
          setOpen(id);
        }}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse' && openId !== id) {
            pinned.current = false;
            setHost(e.currentTarget.closest('dialog') ?? document.body);
            setOpen(id);
          }
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse' && openId === id && !pinned.current) setOpen(null);
        }}
      >
        {label}
      </button>
      {open &&
        createPortal(
          <div ref={bubble} id={bubbleId} role="tooltip" className={ui.tipBubble}>
            {tips.map((t, i) => (
              <Fragment key={i}>
                <b>{t.name}</b>
                {t.line && <small>{t.line}</small>}
                <p>{t.text}</p>
              </Fragment>
            ))}
          </div>,
          host,
        )}
    </>
  );
}

/** The word, opening its rules in a bubble; a plain word when there are none. */
export function TipWord({ label, tips }: { label: string; tips: readonly TipEntry[] }) {
  return tips.length ? <TipButton label={label} tips={tips} /> : <>{label}</>;
}
