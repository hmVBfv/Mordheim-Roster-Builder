/* The content of the "Map" tab: the two switches, what waits for the leaders, the map with the reach of a warband or of a pair, the sheet
   of the chosen district and the list. The chosen district stands in the address (`?district=marketsquare`), so other screens can link
   to it. Loaded on demand (MapTab.tsx): the drawing and the rules data are no part of the campaign's other tabs. */
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useSearchParams } from 'react-router';
import { useGameData } from '../../game/useGameData.ts';
import { useNotice } from '../../ui/Notice.tsx';
import { SheetDialog } from '../../ui/SheetDialog.tsx';
import ui from '../../ui/ui.module.css';
import { useSheet } from '../../ui/useSheet.ts';
import type { CampaignView } from '../api.ts';
import { CorrectionForm, Suggestions, type WantedChange } from '../Corrections.tsx';
import { CityMap, Comet, Cross } from './CityMap.tsx';
import { DistrictList } from './DistrictList.tsx';
import { DistrictSheet } from './DistrictSheet.tsx';
import styles from './Map.module.css';
import type { MapProps } from './MapTab.tsx';
import { lastBattlefield, mapModel, openDistricts, warbandOf, type MapWarband } from './model.ts';
import { Switches } from './Switches.tsx';

function Legend({ reach }: { reach: boolean }) {
  return (
    <ul className={styles.legend} aria-label="Signs of the map">
      <li>
        <svg viewBox="-14 -14 28 28" aria-hidden="true">
          <circle className={styles.disc} r="8" />
          <circle className={styles.control} r="11" />
        </svg>
        ring and large crest: control, the only foothold
      </li>
      <li>
        <svg viewBox="-14 -14 28 28" aria-hidden="true">
          <circle className={`${styles.control} ${styles.mine}`} r="11" />
        </svg>
        your warband
      </li>
      <li>
        <svg viewBox="-14 -14 28 28" aria-hidden="true">
          <rect className={styles.byHand} x="-9" y="-9" width="18" height="18" />
        </svg>
        set by hand
      </li>
      <li>
        <svg viewBox="-9 -13 26 26" aria-hidden="true">
          <Comet />
        </svg>
        abundance of wyrdstone
      </li>
      <li>
        <svg viewBox="-9 -9 18 18" aria-hidden="true">
          <Cross />
        </svg>
        hard fought
      </li>
      {reach && (
        <li>
          <svg viewBox="-14 -14 28 28" aria-hidden="true">
            <circle className={styles.reach} r="11" />
          </svg>
          within reach
        </li>
      )}
    </ul>
  );
}

function Choose({
  label,
  none,
  value,
  warbands,
  onChange,
}: {
  label: string;
  none: string;
  value: string;
  warbands: MapWarband[];
  onChange: (id: string) => void;
}) {
  return (
    <select className={ui.select} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{none}</option>
      {warbands.map((w) => (
        <option key={w.id} value={w.id}>
          {w.name}
        </option>
      ))}
    </select>
  );
}

export function MapBoard({ id, view: given, me, onView }: MapProps) {
  const data = useGameData();
  /** The server's answer to a change made here: shown until the campaign's own view is as new. */
  const [answer, setAnswer] = useState<CampaignView | null>(null);
  const view = answer && answer.campaign.updatedAt > given.campaign.updatedAt ? answer : given;
  const answered = (v: CampaignView) => {
    setAnswer(v);
    onView?.(v);
  };
  const m = mapModel(view, me);

  const [params, setParams] = useSearchParams();
  const asked = params.get('district');
  const district = data.DISTRICTS.some((d) => d.id === asked) ? asked! : asked === null ? lastBattlefield(m) : '';
  const select = (d: string) => setParams({ district: d }, { replace: true });
  // chosen in the list or by a road: the sheet is where to go on, and on a phone it may be out of view
  const title = useRef<HTMLHeadingElement>(null);
  const toTitle = useRef(false);
  const go = (d: string) => {
    if (d === district) return title.current?.focus();
    toTitle.current = true;
    select(d);
  };
  useEffect(() => {
    if (toTitle.current) title.current?.focus();
    toTitle.current = false;
  }, [district]);

  const [one, setOne] = useState('');
  // a suggested battle names its two warbands in the URL; ids that are not on the map are passed over
  const asPair = (params.get('pair') ?? '').split(',');
  const [first, setFirst] = useState(() => (m.warbands.some((w) => w.id === asPair[0]) ? asPair[0]! : ''));
  const [second, setSecond] = useState(() =>
    asPair[1] !== asPair[0] && m.warbands.some((w) => w.id === asPair[1]) ? asPair[1]! : '',
  );
  const there = (w: string) => m.warbands.some((x) => x.id === w);
  const pair = there(first) && there(second) && first !== second ? ([first, second] as const) : null;
  const reachOf = there(one) ? one : '';
  const open = openDistricts(data, m, { one: reachOf, pair });
  const whose = reachOf
    ? warbandOf(m, reachOf).name
    : pair
      ? `${warbandOf(m, first).name} or ${warbandOf(m, second).name}`
      : '';

  const { ref, open: openSheet, close } = useSheet('a correction of the map');
  const [wanted, setWanted] = useState<{ n: number; change: WantedChange } | null>(null);
  const [notice, notify] = useNotice();
  const ask = (change: WantedChange) => {
    // the form is there before the sheet opens: it takes the focus
    flushSync(() => setWanted((w) => ({ n: (w?.n ?? 0) + 1, change })));
    openSheet();
  };

  return (
    <div className={ui.page}>
      <h2>The map of Mordheim</h2>
      <Switches id={id} view={view} />
      <Suggestions view={view} me={me} onDone={answered} />
      <div className={styles.board}>
        <section className={`${ui.card} ${ui.stack}`} aria-label="Map">
          {m.warbands.length > 0 && (
            <div className={styles.bar}>
              {m.mapReach && (
                <div className={ui.field}>
                  <span>Show the reach of</span>
                  <Choose
                    label="Show the reach of"
                    none="Nobody in particular"
                    value={reachOf}
                    warbands={m.warbands}
                    onChange={setOne}
                  />
                </div>
              )}
              {m.warbands.length > 1 && (
                <div className={ui.field} role="group" aria-labelledby="map-pair">
                  <span id="map-pair">Where could these two fight?</span>
                  <span className={styles.pair}>
                    <Choose
                      label="One warband"
                      none="Choose…"
                      value={first}
                      warbands={m.warbands.filter((w) => w.id !== second)}
                      onChange={setFirst}
                    />
                    <Choose
                      label="The other warband"
                      none="Choose…"
                      value={second}
                      warbands={m.warbands.filter((w) => w.id !== first)}
                      onChange={setSecond}
                    />
                  </span>
                </div>
              )}
            </div>
          )}
          <CityMap view={view} me={me} selected={district} onSelect={select} open={open} />
          <p role="status" className={open ? ui.muted : 'visually-hidden'}>
            {open ? `${open.size} of ${data.DISTRICTS.length} districts within reach of ${whose}.` : ''}
          </p>
          <Legend reach={!!open} />
        </section>
        <DistrictSheet
          id={id}
          view={view}
          me={me}
          district={district}
          pair={pair}
          titleRef={title}
          onGo={go}
          onChange={ask}
        />
        <DistrictList view={view} me={me} selected={district} open={open} onSelect={go} />
      </div>
      <p className={ui.noteLine}>
        Districts and roads after the Mordheim Campaign Map by Beyond the Tabletop, after Chrismish.
      </p>
      <SheetDialog dialogRef={ref} labelledBy="map-correction">
        {wanted && (
          <CorrectionForm
            key={wanted.n}
            view={view}
            change={wanted.change}
            titleId="map-correction"
            onDone={(v) =>
              close(() => {
                answered(v);
                notify(v.role === 'leader' ? 'The map is corrected.' : 'Sent to the leaders.');
              })
            }
            onCancel={() => close()}
          />
        )}
      </SheetDialog>
      {notice}
    </div>
  );
}
