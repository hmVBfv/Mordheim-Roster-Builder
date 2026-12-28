/* The map of Mordheim, drawn from the districts and roads of the rules data. `CityDrawing` is the picture; `CityMap` is the map to work
   with: every district a button, in a frame of its own that slides and zooms. Both follow the campaign's view. A colour never says
   something alone: control is a ring with one large crest, a foothold set by hand has a dashed edge, what is out of reach is pale. */
import { control, type District } from '@mordheim/core';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { crestFor } from '../../art/crests.ts';
import { useGameData } from '../../game/useGameData.ts';
import ui from '../../ui/ui.module.css';
import type { CampaignView } from '../api.ts';
import { at, CAMPS, CITY, RIVER, SHEET, shortName, sideOf, tapRadius, viewBox, WALL } from './city.ts';
import styles from './Map.module.css';
import { districtLabel, mapModel, warbandOf, type MapModel, type MapWarband } from './model.ts';

/** The crest of a warband on the map, or a shield with its first letter where the art knows none. */
function Shield({ w, x, size, hand }: { w: MapWarband; x: number; size: number; hand: boolean }) {
  const slug = crestFor(w.wb, w.subtype);
  const h = size / 2;
  return (
    <g transform={`translate(${x},0)`} data-warband={w.id}>
      {slug ? (
        <image
          className={styles.crest}
          href={`${import.meta.env.BASE_URL}crests/${slug}.png`}
          x={-h}
          y={-h}
          width={size}
          height={size}
        />
      ) : (
        <>
          <path
            className={styles.shield}
            d={`M${-h * 0.8},${-h} h${h * 1.6} v${h} c0,${h * 0.6} ${-h * 0.8},${h} ${-h * 0.8},${h} c0,0 ${-h * 0.8},${-h * 0.4} ${-h * 0.8},${-h} z`}
          />
          <text className={styles.letter} y="4">
            {w.name.replace(/^The /, '').charAt(0)}
          </text>
        </>
      )}
      {hand && <rect className={styles.byHand} x={-h - 1} y={-h - 1} width={size + 2} height={size + 2} />}
    </g>
  );
}

/** Who stands there: one large crest in a ring, or up to four beside each other. `k`: how much larger than on the big map. */
function Holders({ m, d, r, k }: { m: MapModel; d: District; r: number; k: number }) {
  const here = m.holders[d.id] ?? [];
  const keeper = control(here);
  if (keeper) {
    const w = warbandOf(m, keeper);
    return (
      <>
        <circle className={`${styles.control} ${w.mine ? styles.mine : ''}`} r={r + 3} data-control={keeper} />
        <Shield w={w} x={0} size={30 * k} hand={here[0]!.by === 'hand'} />
      </>
    );
  }
  const shown = here.length > 4 ? here.slice(0, 3) : here;
  const size = (here.length > 2 ? 16 : 20) * k;
  const cells = here.length > 4 ? 4 : here.length;
  const x = (i: number) => (i - (cells - 1) / 2) * size;
  return (
    <>
      {shown.map((h, i) => (
        <Shield key={h.warbandId} w={warbandOf(m, h.warbandId)} x={x(i)} size={size} hand={h.by === 'hand'} />
      ))}
      {here.length > 4 && (
        <text className={styles.letter} x={x(3)} y="4">
          +{here.length - 3}
        </text>
      )}
    </>
  );
}

function Place({ d, r }: { d: District; r: number }) {
  if (!d.gate) return <circle className={styles.disc} r={r} />;
  const w = r - 2;
  return (
    <>
      <path className={styles.disc} d={`M${-w},${-w} v-6 h8 v6 M-4,${-w} v-6 h8 v6 M${w - 8},${-w} v-6 h8 v6`} />
      <rect className={styles.disc} x={-w} y={-w} width={2 * w} height={2 * w} />
    </>
  );
}

/** A comet: the abundance of wyrdstone. */
export const Comet = () => (
  <>
    <circle className={styles.comet} r="3.6" />
    <path className={styles.tail} d="M2,-2 l7,-6 M3,0 l8,-3" />
  </>
);
/** A cross: hard fought. */
export const Cross = () => <path className={styles.cross} d="M-4,-4 l8,8 M4,-4 l-8,8" />;

const NAME_AT = {
  left: (r: number) => ({ x: -r - 7, y: 4, textAnchor: 'end' as const }),
  right: (r: number) => ({ x: r + 7, y: 4, textAnchor: 'start' as const }),
  above: (r: number) => ({ x: 0, y: -r - 10, textAnchor: 'middle' as const }),
  below: (r: number) => ({ x: 0, y: r + 17, textAnchor: 'middle' as const }),
};

function Ground({ selected }: { selected: string }) {
  const data = useGameData();
  const place = new Map(data.DISTRICTS.map((d) => [d.id, at(d)]));
  return (
    <>
      <path className={styles.river} d={RIVER} />
      <ellipse className={styles.wall} {...WALL} />
      {data.DISTRICT_LINKS.map(([a, b]) => {
        const p = place.get(a)!,
          q = place.get(b)!;
        const hot = selected === a || selected === b;
        return (
          <line
            key={`${a}-${b}`}
            className={`${styles.road} ${hot ? styles.hot : ''}`}
            x1={p.x}
            y1={p.y}
            x2={q.x}
            y2={q.y}
          />
        );
      })}
    </>
  );
}

/** The small map: no names, nothing to press, nothing for a screen reader – what it says stands beside it in words. */
export function CityDrawing({ view, me }: { view: CampaignView; me: string }) {
  const data = useGameData();
  const m = mapModel(view, me);
  return (
    <svg className={styles.small} viewBox={viewBox(CITY)} aria-hidden="true">
      <Ground selected="" />
      {data.DISTRICTS.map((d) => (
        <g key={d.id} transform={`translate(${at(d).x},${at(d).y})`}>
          <Place d={d} r={(m.holders[d.id] ?? []).length ? 24 : 15} />
          <Holders m={m} d={d} r={24} k={1.5} />
        </g>
      ))}
    </svg>
  );
}

const ZOOM = { min: 1, max: 2.5, step: 0.5 };
/** The point that stays where it is while the map grows: as a part of the drawing, and where it lies in the frame. */
interface Anchor {
  part: [number, number];
  spot: [number, number];
}
const anchorAt = (f: HTMLElement, x: number, y: number): Anchor => ({
  part: [(f.scrollLeft + x) / (f.scrollWidth || 1), (f.scrollTop + y) / (f.scrollHeight || 1)],
  spot: [x, y],
});

/** The frame of the map: it slides by itself (it scrolls); two fingers or the buttons under it zoom. */
function useFrame(selected: string) {
  const data = useGameData();
  const frame = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(ZOOM.min);
  const anchor = useRef<Anchor | null>(null);
  const now = useRef(zoom);

  useLayoutEffect(() => {
    now.current = zoom;
    const f = frame.current;
    const a = anchor.current;
    anchor.current = null;
    if (!f || !a) return;
    f.scrollLeft = a.part[0] * f.scrollWidth - a.spot[0];
    f.scrollTop = a.part[1] * f.scrollHeight - a.spot[1];
  }, [zoom]);

  useEffect(() => {
    const f = frame.current;
    if (!f) return;
    let start: { apart: number; zoom: number } | null = null;
    const apart = (t: TouchList) => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      start = { apart: apart(e.touches) || 1, zoom: now.current };
    };
    const onMove = (e: TouchEvent) => {
      if (!start || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const [a, b] = [e.touches[0]!, e.touches[1]!];
      const box = f.getBoundingClientRect();
      const next = Math.min(ZOOM.max, Math.max(ZOOM.min, (start.zoom * apart(e.touches)) / start.apart));
      anchor.current = anchorAt(f, (a.clientX + b.clientX) / 2 - box.left, (a.clientY + b.clientY) / 2 - box.top);
      setZoom(next);
    };
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) start = null;
    };
    // not passive: the page must not zoom or slide along with two fingers on the map
    f.addEventListener('touchstart', onStart, { passive: false });
    f.addEventListener('touchmove', onMove, { passive: false });
    f.addEventListener('touchend', onEnd);
    f.addEventListener('touchcancel', onEnd);
    return () => {
      f.removeEventListener('touchstart', onStart);
      f.removeEventListener('touchmove', onMove);
      f.removeEventListener('touchend', onEnd);
      f.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  /** Brings a district into the frame, in its middle; one that is in view already stays, unless `always`. Without one, the middle of the city. */
  const show = (id: string, always = false) => {
    const f = frame.current;
    if (!f) return;
    const d = data.DISTRICTS.find((x) => x.id === id);
    const p = d ? at(d) : { x: WALL.cx, y: WALL.cy };
    const x = ((p.x - SHEET.x) / SHEET.width) * f.scrollWidth;
    const y = ((p.y - SHEET.y) / SHEET.height) * f.scrollHeight;
    const inside = (v: number, from: number, size: number) => v > from + 48 && v < from + size - 48;
    if (!always && inside(x, f.scrollLeft, f.clientWidth) && inside(y, f.scrollTop, f.clientHeight)) return;
    f.scrollLeft = x - f.clientWidth / 2;
    f.scrollTop = y - f.clientHeight / 2;
  };
  const shown = useRef(show);
  useEffect(() => {
    shown.current = show;
  });
  useEffect(() => shown.current(selected), [selected]);

  const step = (by: number) => {
    const f = frame.current;
    if (f) anchor.current = anchorAt(f, f.clientWidth / 2, f.clientHeight / 2);
    setZoom((z) => Math.min(ZOOM.max, Math.max(ZOOM.min, z + by)));
  };
  const reset = () => {
    anchor.current = null;
    setZoom(ZOOM.min);
    // once the drawing has its first size again
    requestAnimationFrame(() => shown.current(selected, true));
  };
  return { frame, zoom, step, reset };
}

export interface CityMapProps {
  view: CampaignView;
  /** The reader's account: the ring of an own warband has the accent colour. */
  me: string;
  /** The chosen district, '' for none. */
  selected: string;
  onSelect: (district: string) => void;
  /** The districts within reach: they get a dashed ring, the others are pale. Null: the reach is not shown. */
  open?: ReadonlySet<string> | null;
  /** The districts out of reach cannot be chosen (`aria-disabled`). Only with `open`. */
  locked?: boolean;
}

/** The map to work with. It suspends until the rules data is there: wrap it in <Suspense>. */
export function CityMap({ view, me, selected, onSelect, open = null, locked = false }: CityMapProps) {
  const data = useGameData();
  const m = mapModel(view, me);
  const { frame, zoom, step, reset } = useFrame(selected);
  return (
    <div className={styles.city}>
      <div className={styles.border}>
        <div ref={frame} className={styles.frame} data-map-frame="">
          <svg
            className={styles.map}
            style={{ '--zoom': zoom } as React.CSSProperties}
            viewBox={viewBox(SHEET)}
            role="group"
            aria-label={`Map of Mordheim with ${data.DISTRICTS.length} districts`}
          >
            <g aria-hidden="true">
              <Ground selected={selected} />
              {CAMPS.map(([name, x, y]) => (
                <text key={name} className={styles.camp} x={x} y={y}>
                  {name}
                </text>
              ))}
            </g>
            {data.DISTRICTS.map((d) => {
              const r = 18;
              const isOpen = !open || open.has(d.id);
              const shut = locked && !isOpen;
              const controlled = !!control(m.holders[d.id]);
              const choose = () => {
                if (!shut) onSelect(d.id);
              };
              return (
                <g
                  key={d.id}
                  role="button"
                  tabIndex={0}
                  aria-label={districtLabel(m, d, open)}
                  aria-pressed={selected === d.id}
                  aria-disabled={shut || undefined}
                  className={styles.node}
                  transform={`translate(${at(d).x},${at(d).y})`}
                  onClick={choose}
                  onKeyDown={(e: KeyboardEvent) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    choose();
                  }}
                >
                  <circle className={styles.tap} r={tapRadius(d, data.DISTRICTS)} />
                  <circle className={styles.under} r={r} />
                  <g className={isOpen || selected === d.id ? undefined : styles.pale}>
                    <Place d={d} r={r} />
                    <Holders m={m} d={d} r={r} k={1} />
                    {open?.has(d.id) && <circle className={styles.reach} r={r + (controlled ? 9 : 6)} />}
                    {!!d.abundance && (
                      <g transform={`translate(${r - 2},${1 - r})`}>
                        <Comet />
                      </g>
                    )}
                    {!!d.hardFought && (
                      <g transform={`translate(${1 - r},${1 - r})`}>
                        <Cross />
                      </g>
                    )}
                    <text className={styles.name} {...NAME_AT[sideOf(d.id)](r)}>
                      {shortName(d)}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
      <div className={styles.size} role="group" aria-label="Size of the map">
        <button
          type="button"
          className={ui.buttonQuiet}
          aria-label="Zoom out"
          disabled={zoom <= ZOOM.min}
          onClick={() => step(-ZOOM.step)}
        >
          <span className={styles.sign}>−</span>
        </button>
        <button
          type="button"
          className={ui.buttonQuiet}
          aria-label="Zoom in"
          disabled={zoom >= ZOOM.max}
          onClick={() => step(ZOOM.step)}
        >
          <span className={styles.sign}>+</span>
        </button>
        <button type="button" className={ui.buttonQuiet} aria-label="Reset the map" onClick={reset}>
          Reset
        </button>
      </div>
    </div>
  );
}
