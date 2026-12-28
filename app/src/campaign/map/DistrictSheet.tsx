/* The sheet of the chosen district beside the map: who holds it and since when, what it gives and for whom that is in effect, who has
   been there, the battles fought there, what it would mean for the two warbands chosen above the map, and the roads out of it. The
   holders are corrected from here too: by a leader at once, by a player as a suggestion. */
import { battlefields, control, explored, fees, neighbours, scenarioHint } from '@mordheim/core';
import type { District, GameData } from '@mordheim/core';
import { useState, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router';
import { Crest } from '../../art/Crest.tsx';
import { battleTitle } from '../../battle/api.ts';
import { useGameData } from '../../game/useGameData.ts';
import ui from '../../ui/ui.module.css';
import type { CampaignView } from '../api.ts';
import type { WantedChange } from '../Corrections.tsx';
import { shortName } from './city.ts';
import styles from './Map.module.css';
import { both, mapModel, warbandOf, type MapModel } from './model.ts';
import { NewBattleHere } from './NewBattleHere.tsx';

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles.part}>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

function HeldBy({ view, m, d }: { view: CampaignView; m: MapModel; d: District }) {
  const here = m.holders[d.id] ?? [];
  if (!here.length) return <p className={ui.muted}>Nobody holds it.</p>;
  const word = control(here) ? 'control' : 'foothold';
  const reason = (warbandId: string) => {
    const c = view.map?.corrections
      .filter((x) => x.district === d.id && x.warbandId === warbandId && x.foothold)
      .at(-1);
    return c ? `${c.reason}${c.by ? ` (${c.by})` : ''}` : '';
  };
  return (
    <ul className={styles.lines}>
      {here.map((h) => {
        const w = warbandOf(m, h.warbandId);
        return (
          <li key={h.warbandId}>
            <Crest wb={w.wb} subtype={w.subtype} size={32} />
            <span>
              <b>{w.name}</b> · {word}
              {h.by === 'battle' && h.round > 0 && ` · since battle ${h.round}`}
              {h.by === 'hand' && (
                <small className={ui.noteLine}>
                  Set by hand, no battle behind it{reason(h.warbandId) ? `: ${reason(h.warbandId)}` : '.'}
                </small>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** What a foothold or control gives; the shards are for whoever wins a battle there, not for the holders. */
function Gives({ m, d }: { m: MapModel; d: District }) {
  const here = m.holders[d.id] ?? [];
  const keeper = control(here);
  const on = m.districtBenefits;
  const lines = d.effects.map((e) => {
    const shards = !!d.abundance && /^Abundance/.test(e.label ?? '');
    const forWhom = shards || !on ? [] : e.tier === 'control' ? (keeper ? [keeper] : []) : here.map((h) => h.warbandId);
    return { label: e.label ?? '', when: shards ? 'battle won' : (e.tier ?? 'foothold'), forWhom };
  });
  return (
    <Part title={on ? 'What it gives' : 'What it gives · switched off for this campaign'}>
      <ul className={styles.lines}>
        {lines.map((l, i) => (
          <li key={i}>
            <span className={styles.chip}>{l.when}</span>
            <span>
              {on ? l.label : <s>{l.label}</s>}
              {l.forWhom.length > 0 && !d.gate && (
                <small className={ui.noteLine}>In effect for {both(l.forWhom.map((w) => warbandOf(m, w).name))}</small>
              )}
            </span>
          </li>
        ))}
      </ul>
      {!!d.hardFought && <p className={ui.noteLine}>Hard fought: its benefits only with control.</p>}
    </Part>
  );
}

/** What the map says to a battle of these two here: whether the place is open, the scenario, the fees. All hints; the leaders decide. */
function Between({ data, m, d, pair }: { data: GameData; m: MapModel; d: District; pair: readonly [string, string] }) {
  const [a, b] = pair;
  const name = (id: string) => warbandOf(m, id).name;
  const field = battlefields(data, m.battles, pair, m).find((f) => f.district === d.id)!;
  const hint = field.open ? scenarioHint(m.holders, a, b, d.id) : null;
  const costs = pair.map((w) => ({ w, ...fees(data, m.holders, w, d.id) }));
  const gate = costs.filter((c) => c.gateFee).map((c) => name(c.w));
  const toll = costs.filter((c) => c.tollTo).map((c) => name(c.w));
  const fresh = m.mapReach && !d.gate ? pair.filter((w) => !explored(m.battles, w).length).map(name) : [];
  const lines = [
    !m.mapReach
      ? 'Open: the reach rule is off.'
      : field.open
        ? `Open: within reach of ${both(field.reachableBy.map(name))}.`
        : 'Not yet: neither has fought here or next to it.',
    hint?.kind === 'surprise' &&
      `Surprise Attack (scenario 9). Attacker: ${name(hint.attacker)}. Defender: ${name(hint.defender)}.`,
    hint?.kind === 'defend' && 'Defend the Find (scenario 1): both have a foothold here.',
    field.open &&
      fresh.length > 0 &&
      `First battle of ${both(fresh)}: the rules of the map set it at one of the four gates.`,
    field.open && m.districtBenefits && gate.length > 0 && `Gate fee of 5 gc: ${both(gate)}, no foothold at a gate.`,
    field.open &&
      m.districtBenefits &&
      toll.length > 0 &&
      `Toll for ${name(costs.find((c) => c.tollTo)!.tollTo!)} if the way leads over the Middle Bridge: ${both(toll)}.`,
  ].filter((x) => x !== false);
  return (
    <Part title={`${name(a)} against ${name(b)} here`}>
      {lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </Part>
  );
}

/** The buttons of a leader, or a player's way to the leaders. A viewer has none. */
function Change({
  id,
  view,
  m,
  d,
  onChange,
}: {
  id: string;
  view: CampaignView;
  m: MapModel;
  d: District;
  onChange: (c: WantedChange) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!view.map || view.role === 'viewer' || !m.warbands.length) return null;
  const lead = view.role === 'leader';
  return (
    <>
      <div className={ui.row}>
        {lead && <NewBattleHere id={id} view={view} district={d.id} />}
        <button type="button" className={ui.buttonQuiet} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {lead ? 'Correct the holders…' : 'Suggest a correction…'}
        </button>
      </div>
      {open && (
        <ul className={styles.lines} aria-label="Whose foothold">
          {m.warbands.map((w) => {
            const holds = !!m.holders[d.id]?.some((h) => h.warbandId === w.id);
            const what = holds ? 'Take the foothold' : 'Give a foothold';
            return (
              <li key={w.id}>
                <Crest wb={w.wb} subtype={w.subtype} size={32} />
                <span>{w.name}</span>
                <button
                  type="button"
                  className={ui.buttonQuiet}
                  aria-label={`${what}: ${w.name}`}
                  onClick={() =>
                    onChange({
                      district: d.id,
                      districtName: d.name,
                      warbandId: w.id,
                      warband: w.name,
                      foothold: !holds,
                    })
                  }
                >
                  {what}…
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export function DistrictSheet({
  id,
  view,
  me,
  district,
  pair,
  titleRef,
  onGo,
  onChange,
}: {
  id: string;
  view: CampaignView;
  me: string;
  district: string;
  /** The two warbands chosen above the map. */
  pair: readonly [string, string] | null;
  /** Its title takes the focus when a district was chosen somewhere else than on the map. */
  titleRef: RefObject<HTMLHeadingElement | null>;
  onGo: (district: string) => void;
  onChange: (c: WantedChange) => void;
}) {
  const data = useGameData();
  const m = mapModel(view, me);
  const d = data.DISTRICTS.find((x) => x.id === district);
  if (!d)
    return (
      <section className={`${ui.card} ${ui.stack} ${styles.district}`} aria-labelledby="map-district">
        <h2 id="map-district" ref={titleRef} tabIndex={-1}>
          District
        </h2>
        <p className={ui.muted}>Choose a district on the map, or in the list.</p>
      </section>
    );
  const been = m.warbands.filter((w) => explored(m.battles, w.id).includes(d.id));
  const fought = (view.battles ?? []).filter((b) => b.district?.id === d.id).reverse();
  const winners = (b: (typeof fought)[number]) =>
    (b.warbandIds ?? []).flatMap((w, i) => (b.outcomes?.[w] === 'victory' ? [b.warbands[i] ?? ''] : []));
  const tags = [d.area, d.gate && 'Gate', d.hardFought && 'Hard fought', d.abundance && 'Abundance of wyrdstone'];
  return (
    <section className={`${ui.card} ${ui.stack} ${styles.district}`} aria-labelledby="map-district">
      <h2 id="map-district" className={styles.title} ref={titleRef} tabIndex={-1}>
        {d.name}
      </h2>
      <p className={styles.tags}>
        {tags.filter(Boolean).map((t) => (
          <span key={String(t)} className={styles.chip}>
            {String(t)}
          </span>
        ))}
      </p>
      <Part title="Held by">
        <HeldBy view={view} m={m} d={d} />
      </Part>
      <Gives m={m} d={d} />
      <Part title="Explored by">
        {been.length ? (
          <ul className={styles.lines}>
            {been.map((w) => (
              <li key={w.id}>
                <Crest wb={w.wb} subtype={w.subtype} size={32} />
                <span>{w.name}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={ui.muted}>Nobody has fought here.</p>
        )}
      </Part>
      {fought.length > 0 && (
        <Part title="Battles here">
          <ul className={styles.battles}>
            {fought.map((b) => (
              <li key={b.id}>
                <Link to={`/campaign/${id}/battles/${b.id}`}>
                  <span>{battleTitle(b)}</span>
                  <small>
                    {b.status === 'open' ? 'live' : winners(b).length ? `won by ${both(winners(b))}` : 'nobody won'}
                  </small>
                </Link>
              </li>
            ))}
          </ul>
        </Part>
      )}
      {pair && <Between data={data} m={m} d={d} pair={pair} />}
      <Part title="Roads to">
        <div className={ui.row}>
          {neighbours(data, d.id).map((n) => {
            const to = data.DISTRICTS.find((x) => x.id === n)!;
            return (
              <button key={n} type="button" className={ui.buttonQuiet} aria-label={to.name} onClick={() => onGo(n)}>
                {shortName(to)}
              </button>
            );
          })}
        </div>
      </Part>
      <Change key={d.id} id={id} view={view} m={m} d={d} onChange={onChange} />
    </section>
  );
}
