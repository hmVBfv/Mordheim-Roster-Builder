/* Setting up a battle (phase 4a2), by a leader: who fights – the warbands
   confirmed in the campaign – where on the map, and a title. It is battle
   N of the campaign: the next one unless the leader says otherwise (a
   campaign that comes into the app at battle 4 starts with 4; battles of
   the history before the app are taken). Then the game night opens.

   The district follows the campaign's map (core mapRules.ts): per district
   whether the ticked warbands reach it, the others locked while the reach
   rule is on unless it is the leaders' call, and under it what the place
   brings. The server asks the same. The district can be picked on the map
   itself (map/CityMap.tsx, loaded when asked for). */
import { battlefields, explored, fees, scenarioHint, type GameData } from '@mordheim/core';
import { Crest } from '../art/Crest.tsx';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { errorText } from '../account/api.ts';
import { useSession } from '../account/session.ts';
import { createBattle } from '../battle/api.ts';
import { PlayedFields, useReleased } from '../battle/PlayedAs.tsx';
import { NOT_SET, pickName, playedAs, type PlayedForm } from '../battle/played.ts';
import { newId } from '../db/ids.ts';
import { loadGameData } from '../game/gameData.ts';
import { useGameData } from '../game/useGameData.ts';
import { inBackground } from '../ui/attempt.tsx';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import { useSheet } from '../ui/useSheet.ts';
import type { CampaignMap, CampaignView } from './api.ts';
import { nextNumber } from './battles/numbers.ts';
import styles from './Campaign.module.css';
import { Switches } from './map/Switches.tsx';

const CityMap = lazy(() => import('./map/CityMap.tsx').then((m) => ({ default: m.CityMap })));

export function Districts({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const data = useGameData();
  return (
    <select className={ui.select} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Not on the map</option>
      {data.DISTRICTS.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name}
        </option>
      ))}
    </select>
  );
}

/** "a", "a and b", "a, b and c" (or with "or"). */
const listed = (names: string[], word = 'and') =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)!}` : (names[0] ?? '');

interface PlaceHint {
  text: string;
  /** What "Use this" fills in: the scenario suggested, and who attacks in it. */
  use?: { scenario: string; attackerId: string };
}

/** What a battle at this district brings for those who fight it: the scenario the map suggests, what the way there costs,
    and a first game away from the gates. Hints only; nothing is booked here, and the scenario is only taken with a tap. */
function placeHints(
  data: GameData,
  map: CampaignMap,
  district: string,
  fighting: string[],
  nameOf: (warbandId: string) => string,
): PlaceHint[] {
  const place = data.DISTRICTS.find((d) => d.id === district);
  if (!place) return [];
  const out: PlaceHint[] = [];
  if (fighting.length === 2) {
    const hint = scenarioHint(map.holders, fighting[0]!, fighting[1]!, district);
    if (hint?.kind === 'surprise')
      out.push({
        text: `Surprise Attack (scenario 9): ${nameOf(hint.attacker)} attacks, ${nameOf(hint.defender)} defends its ground.`,
        use: { scenario: 'Surprise Attack', attackerId: hint.attacker },
      });
    else if (hint)
      out.push({
        text: 'Defend the Find (scenario 1): both hold a foothold here.',
        use: { scenario: 'Defend the Find', attackerId: '' },
      });
  }
  // gate fee and toll are part of what the districts give
  if (map.districtBenefits) {
    const way = fighting.map((id) => ({ id, ...fees(data, map.holders, id, district) }));
    const atGate = way.filter((w) => w.gateFee).map((w) => nameOf(w.id));
    if (atGate.length) out.push({ text: `Gate fee 5 gc for ${listed(atGate)}: no foothold at a gate.` });
    const toll = way.filter((w) => w.tollTo);
    if (toll.length)
      out.push({
        text: `Toll: ${nameOf(toll[0]!.tollTo!)} gains 2D6 gc if ${listed(
          toll.map((w) => nameOf(w.id)),
          'or',
        )} crosses the Middle Bridge.`,
      });
  }
  if (map.mapReach && !place.gate) {
    const fresh = fighting.filter((id) => !explored(map.battles, id).length).map(nameOf);
    if (fresh.length) out.push({ text: `First game of ${listed(fresh)}: the map rules set it at a gate.` });
  }
  return out;
}

interface NewBattleProps {
  id: string;
  view: CampaignView;
  /** The district the sheet opens with ("New battle here…"). */
  district?: string;
  /** The words of the button. */
  label?: string;
}

/** What the sheet opens with. */
export interface NewBattlePreset {
  district?: string;
  /** Exactly these are ticked (a suggested battle); else everyone who has not fought this number. */
  warbandIds?: readonly string[];
}

/** The rules data when it has arrived, without suspending: the button does not wait for it. */
function useDataWhenThere(): GameData | null {
  const [data, setData] = useState<GameData | null>(null);
  useEffect(() => inBackground(loadGameData().then(setData)), []);
  return data;
}

export function NewBattleSheet({ id, view, district: here = '', label = 'New battle' }: NewBattleProps) {
  const sheet = useNewBattle(id, view);
  // one button in the accent colour: without a warband of one's own in, "Enter a warband" is the main one
  const session = useSession();
  const me = session.status === 'in' || session.status === 'unreachable' ? session.user?.id : undefined;
  const quiet = !!me && !view.enrolments.some((e) => e.playerId === me);
  return (
    <>
      <button
        type="button"
        className={quiet || here ? ui.buttonQuiet : ui.button}
        onClick={() => sheet.open({ district: here })}
      >
        {label}
      </button>
      {sheet.element}
    </>
  );
}

/** The sheet "New battle", for a page that opens it from more than one button. */
export function useNewBattle(
  id: string,
  view: CampaignView,
): { open: (preset?: NewBattlePreset) => void; element: ReactNode } {
  const data = useDataWhenThere();
  const { ref, open, close } = useSheet();
  const navigate = useNavigate();
  const ready = view.enrolments.filter((e) => e.status === 'active');
  const [title, setTitle] = useState('');
  const [district, setDistrict] = useState('');
  /** A district out of reach, all the same: the leaders' call. */
  const [outside, setOutside] = useState(false);
  const [onMap, setOnMap] = useState(false);
  const [played, setPlayed] = useState<PlayedForm>(NOT_SET);
  /** The campaign's scenarios are asked for with the first opening. */
  const [wanted, setWanted] = useState(false);
  const scenarios = useReleased(id, wanted);
  /** What the leader ticked or unticked by hand; everyone else follows the battle number. */
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = view.campaign.round + 1;
  /** The first number still free: the history before the app takes its own. */
  const first = Math.max(1, ...(view.battles ?? []).filter((b) => b.takenOver).map((b) => b.round + 1));
  const [number, setNumber] = useState(String(next));
  const round = Number(number);
  const valid = Number.isInteger(round) && round >= first && round <= 999;
  // the battles that have this number already, and who fought them
  const same = (view.battles ?? []).filter((b) => b.round === round);
  const fought = new Set(same.flatMap((b) => b.warbandIds ?? []));
  const fights = (warbandId: string) => ticked[warbandId] ?? !fought.has(warbandId);
  const fighting = ready.map((e) => e.warbandId).filter(fights);
  const map = view.map;
  // by district, whether these warbands may fight there; nothing is said before somebody is ticked
  const reach =
    data && map?.mapReach && fighting.length
      ? new Map(battlefields(data, map.battles, fighting, map).map((f) => [f.district, f.open]))
      : null;
  const beyond = reach?.get(district) === false;
  const nameOf = (warbandId: string) => {
    const e = ready.find((x) => x.warbandId === warbandId) ?? view.enrolments.find((x) => x.warbandId === warbandId);
    return e?.name || e?.wbName || 'another warband';
  };
  const hints = data && map ? placeHints(data, map, district, fighting, nameOf) : [];
  const fighters = fighting.map((w) => ({ id: w, name: nameOf(w) }));
  const areas = data ? Object.entries(Object.groupBy(data.DISTRICTS, (d) => d.area ?? 'Elsewhere')) : [];
  const session = useSession();
  const me = session.status === 'in' || session.status === 'unreachable' ? session.user?.id : undefined;
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      // only what was said is sent
      const said = Object.fromEntries(Object.entries(playedAs(played, fighters)).filter(([, v]) => v));
      const battle = { id: newId(), round, title: title.trim(), district, warbandIds: fighting, ...said };
      // the server notes the call in the battle's protocol
      const sent: typeof battle & { outsideReach?: boolean } = beyond ? { ...battle, outsideReach: true } : battle;
      const v = await createBattle(id, sent);
      close(() => void navigate(`/campaign/${id}/battles/${v.battle.id}`));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const openWith = ({ district: at = '', warbandIds }: NewBattlePreset = {}) => {
    setNumber(String(nextNumber(view)));
    setTitle('');
    setDistrict(at);
    setOutside(false);
    setOnMap(false);
    setPlayed(NOT_SET);
    setWanted(true);
    setTicked(warbandIds ? Object.fromEntries(ready.map((e) => [e.warbandId, warbandIds.includes(e.warbandId)])) : {});
    setError(null);
    open();
  };
  const element = (
    <SheetDialog dialogRef={ref} labelledBy="nb-title" wide={onMap}>
      <form
        className={ui.page}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2 id="nb-title">Battle {valid ? round : next}</h2>
        {ready.length === 0 && (
          <p className={ui.muted}>No warband is confirmed yet: confirm them under Manage first.</p>
        )}
        {ready.length > 0 && (
          <fieldset className={styles.people}>
            <legend>Who fights</legend>
            {ready.map((e) => (
              <label key={e.warbandId} className={styles.choice}>
                <input
                  type="checkbox"
                  checked={fights(e.warbandId)}
                  onChange={(x) => setTicked((t) => ({ ...t, [e.warbandId]: x.target.checked }))}
                />
                <Crest wb={e.wbType} subtype={e.subtype} size={40} />
                <span>
                  {e.name || e.wbName} <small>· {e.player}</small>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <label className={ui.field}>
          <span>Battle number</span>
          <input
            className={ui.input}
            type="number"
            inputMode="numeric"
            min={first}
            max={999}
            step={1}
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            aria-invalid={!valid}
          />
          {!valid && (
            <small className={ui.muted}>
              From {first}
              {first > 1 ? ' – battles before it were played before the app' : ''}.
            </small>
          )}
          {valid && round > next && (
            <small className={ui.muted}>
              The campaign comes to the round before it: battles {next}–{round - 1} are not played here.
            </small>
          )}
        </label>
        {/* outside the label: the field keeps its name */}
        {valid && same.length > 0 && (
          <p className={ui.muted}>
            Battle {round} exists: {same.map((b) => b.title || 'untitled').join(', ')}.
          </p>
        )}
        <label className={ui.field}>
          <span>Title (optional)</span>
          <input
            className={ui.input}
            value={title}
            maxLength={120}
            placeholder="Hel Fenn ferry"
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        {/* a link in it leaves for the house rules: the sheet closes first */}
        <div
          onClickCapture={(e) => {
            const link = (e.target as Element).closest('a');
            if (!link) return;
            e.preventDefault();
            close(() => void navigate(`/campaign/${id}/house-rules`));
          }}
        >
          <Switches id={id} view={view} />
        </div>
        <label className={ui.field}>
          <span>District</span>
          <select className={ui.select} value={district} onChange={(e) => setDistrict(e.target.value)}>
            <option value="">{data ? 'Not on the map' : 'Loading the map…'}</option>
            {areas.map(([area, list]) => (
              <optgroup key={area} label={area}>
                {list!.map((d) => {
                  const open = reach?.get(d.id);
                  return (
                    <option key={d.id} value={d.id} disabled={open === false && !outside}>
                      {reach ? `${d.name} – ${open ? 'open' : 'out of reach'}` : d.name}
                    </option>
                  );
                })}
              </optgroup>
            ))}
          </select>
        </label>
        {map && (
          <button type="button" className={ui.buttonQuiet} aria-expanded={onMap} onClick={() => setOnMap((o) => !o)}>
            {onMap ? 'Close the map' : 'Pick on the map'}
          </button>
        )}
        {onMap && (
          <Suspense fallback={<p className={ui.muted}>Loading the map…</p>}>
            <CityMap
              view={view}
              me={me ?? ''}
              selected={district}
              onSelect={(d) => {
                setDistrict(d);
                setOnMap(false);
              }}
              open={reach && new Set([...reach].flatMap(([d, isOpen]) => (isOpen ? [d] : [])))}
              locked={!outside}
            />
          </Suspense>
        )}
        {beyond && !outside && (
          <p className={ui.muted} role="status">
            {data?.DISTRICTS.find((d) => d.id === district)?.name} is out of reach for the warbands ticked.
          </p>
        )}
        {reach && (
          <label className={styles.choice}>
            <input type="checkbox" checked={outside} onChange={(e) => setOutside(e.target.checked)} />
            <span>Outside the reach rule (leaders’ call)</span>
          </label>
        )}
        {hints.length > 0 && (
          <ul className={ui.lineList} aria-label="At this district">
            {hints.map(({ text, use }) => (
              <li key={text} className={use ? styles.hint : undefined}>
                <span>{text}</span>
                {use && (
                  <button
                    type="button"
                    className={ui.buttonQuiet}
                    onClick={() => setPlayed({ ...pickName(use.scenario), attackerId: use.attackerId })}
                  >
                    Use this
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <PlayedFields value={played} onChange={setPlayed} scenarios={scenarios} fighters={fighters} />
        {error && (
          <p className={`${ui.message} ${ui.error}`} role="alert">
            {error}
          </p>
        )}
        <div className={ui.actions}>
          <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
            Cancel
          </button>
          <button
            type="submit"
            className={ui.button}
            disabled={busy || fighting.length === 0 || !valid || (beyond && !outside)}
          >
            Start the game night
          </button>
        </div>
      </form>
    </SheetDialog>
  );
  return { open: openWith, element };
}
