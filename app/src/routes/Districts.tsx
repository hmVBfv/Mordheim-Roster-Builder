/* The districts a warband holds (phase 4a4; the Roster Builder's campaign
   panel): every district of Mordheim by area with what it gives. A free
   warband sets none · foothold · control by hand, with Undo. In a campaign
   on the server the map follows the battles (campaign/followMap.ts): what
   the warband holds is shown with where it comes from and who stands there
   beside it, and a change by hand is a correction with a reason – a leader
   makes it, a player suggests it. */
import * as core from '@mordheim/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useSession } from '../account/session.ts';
import { campaignKey, getCampaign, type CampaignView } from '../campaign/api.ts';
import { CorrectionForm, Suggestions, type WantedChange } from '../campaign/Corrections.tsx';
import { followCampaignMap } from '../campaign/followMap.ts';
import { db, type StoredWarband } from '../db/db.ts';
import { FLAVOUR } from '../flavour.ts';
import { useGameData } from '../game/useGameData.ts';
import { useOnCampaign } from '../live/live.ts';
import { districtsView, type DistrictRow, type Hold } from '../roster/districts.ts';
import styles from '../roster/House.module.css';
import { useEditor } from '../roster/useEditor.ts';
import { inBackground } from '../ui/attempt.tsx';
import ui from '../ui/ui.module.css';
import { Notice } from '../ui/Notice.tsx';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import { UndoToast } from '../ui/UndoToast.tsx';
import { useSheet } from '../ui/useSheet.ts';
import { useWarbandRecord } from '../sync/local.ts';
import { BackLink } from '../ui/BackLink.tsx';

/* a district's prices never move gold already in hand, like a price house rule */
const KEEP = { gold: 'keep' } as const;
const HOLDS: [Hold, string][] = [
  ['none', 'None'],
  ['foothold', 'Foothold'],
  ['control', 'Control'],
];

/** The warband's campaign as this device last saw it, asked anew here and whenever something changes in it; what its map says goes into
    the warband's file. */
function useCampaignOf(rec: StoredWarband): CampaignView | null {
  const cid = FLAVOUR === 'campaign' ? (rec.campaignId ?? undefined) : undefined;
  const refresh = useCallback(() => {
    if (cid)
      getCampaign(cid)
        .then(followCampaignMap)
        .catch(() => undefined);
  }, [cid]);
  useEffect(refresh, [refresh]);
  useOnCampaign(cid, refresh);
  return (
    useLiveQuery(
      async () => (cid ? (((await db.meta.get(campaignKey(cid)))?.value as CampaignView | undefined) ?? null) : null),
      [cid],
    ) ?? null
  );
}

/** Where a foothold on the campaign's map comes from. */
function sinceText(view: CampaignView | null, warbandId: string, district: string): string {
  const h = view?.map?.holders[district]?.find((x) => x.warbandId === warbandId);
  if (h?.by === 'battle') return `Won in battle ${h.round}.`;
  if (!h) return '';
  const c = view!.map!.corrections.filter((x) => x.warbandId === warbandId && x.district === district).at(-1);
  return c ? `Set by hand: ${c.reason}${c.by ? ` (${c.by})` : ''}` : '';
}

function Body({ rec }: { rec: StoredWarband }) {
  const data = useGameData();
  const session = useSession();
  const ed = useEditor(data, rec);
  const view = useCampaignOf(rec);
  const mine = view?.enrolments.find((e) => e.warbandId === rec.id);
  // the map of the campaign is not the player's to set; a warband still waiting for a leader is not on it yet
  const inCampaign = FLAVOUR === 'campaign' && !!rec.campaignId && mine?.status !== 'pending';
  const lead = view?.role === 'leader';
  const others = useMemo(
    () =>
      (view?.enrolments ?? [])
        .filter((e) => e.warbandId !== rec.id && e.status === 'active')
        .map((e) => ({ name: e.name || e.wbName, districts: e.districts ?? [] })),
    [view, rec.id],
  );
  const v = useMemo(() => districtsView(data, ed.state, others), [data, ed.state, others]);
  const name = ed.state.name || data.WARBANDS[ed.state.wb as string]?.name || 'Warband';
  const on = !!ed.state.campaign?.on;
  const benefits = core.houseRules(ed.state).districtBenefits;
  const { ref, open, close } = useSheet('a correction of the map');
  const [wanted, setWanted] = useState<{ n: number; change: WantedChange } | null>(null);
  const [said, setSaid] = useState<{ n: number; text: string } | null>(null);
  const ask = (d: DistrictRow) => {
    const change = {
      district: d.id,
      districtName: d.name,
      warbandId: rec.id,
      warband: name,
      foothold: d.hold === 'none',
    };
    setWanted((w) => ({ n: (w?.n ?? 0) + 1, change }));
    setSaid(null);
    open();
  };
  const done = (next: CampaignView) =>
    close(() => {
      setSaid({ n: wanted?.n ?? 0, text: lead ? 'The map is corrected.' : 'Sent to the leaders.' });
      inBackground(followCampaignMap(next));
    });
  const canAsk = inCampaign && !!view?.map && !!mine && view.role !== 'viewer';
  return (
    <section className={ui.page}>
      <div>
        <BackLink to={`/warbands/${rec.id}`}>{name}</BackLink>
        <h1>Districts</h1>
      </div>
      {inCampaign ? (
        <p>
          Footholds on the map of the campaign. The map follows the battles: winning at a district gains a foothold
          there, losing one loses it, and the only warband at a district controls it.{' '}
          {lead
            ? 'What no battle shows you correct by hand, with a reason.'
            : 'The leaders correct what no battle shows.'}
        </p>
      ) : (
        <p>
          Footholds on the map of Mordheim. Winning a battle at a district gains a foothold there, losing one loses it.
          Control is the only foothold at a district: set it here when no other warband holds one.
        </p>
      )}
      {!benefits && (
        <p className={ui.message}>District benefits are off (house rules): no district changes a price or an injury.</p>
      )}
      {!on && !inCampaign && (
        <div className={ui.row}>
          <button
            type="button"
            className={ui.button}
            onClick={() => ed.edit((c) => core.setCampaignOn(c, true), 'The campaign layer is on.')}
          >
            Switch the campaign layer on
          </button>
        </div>
      )}
      <dl className={ui.figures}>
        <div>
          <dt>Districts held</dt>
          <dd>{v.held}</dd>
        </div>
        <div>
          <dt>In effect</dt>
          <dd>{v.active.length}</dd>
        </div>
      </dl>
      {inCampaign && view && (
        <Suggestions
          view={view}
          me={'user' in session ? (session.user?.id ?? null) : null}
          onDone={(next) => inBackground(followCampaignMap(next))}
        />
      )}
      {v.active.length > 0 && (
        <section className={styles.group} aria-labelledby="d-active">
          <h2 id="d-active">In effect</h2>
          <ul className={ui.list}>
            {v.active.map((a, i) => (
              <li key={i}>
                <b>{a.district}:</b> {a.label}
              </li>
            ))}
          </ul>
        </section>
      )}
      {(on || inCampaign) &&
        v.areas.map((a) => (
          <section key={a.area} className={styles.group} aria-label={a.area}>
            <h2>{a.area}</h2>
            {a.rows.map((d) => (
              <div key={d.id} className={`${styles.rule} ${d.hold !== 'none' ? styles.on : ''}`}>
                <div className={styles.head}>
                  <span>
                    <b>{d.name}</b>
                    {d.hardFought && (
                      <span className={styles.tag} title="Its benefits only with control">
                        Hard fought
                      </span>
                    )}
                    {d.abundance && (
                      <span className={styles.tag} title="The winner of a battle here gains +1D3 wyrdstone shards">
                        ☄ Wyrdstone
                      </span>
                    )}
                    {d.gate && <span className={styles.tag}>Gate</span>}
                  </span>
                </div>
                {d.effects.map((e, i) => (
                  <span key={i} className={styles.std}>
                    {e.control ? 'With control: ' : ''}
                    {e.label}
                  </span>
                ))}
                {d.others.length > 0 && <span className={styles.std}>Also a foothold here: {d.others.join(', ')}</span>}
                {inCampaign ? (
                  <div className={ui.row} role="group" aria-label={d.name}>
                    {d.hold !== 'none' && (
                      <span>
                        <b>{d.hold === 'control' ? 'Control' : 'Foothold'}</b>{' '}
                        <span className={styles.std}>{sinceText(view, rec.id, d.id)}</span>
                      </span>
                    )}
                    {canAsk && (
                      <button
                        type="button"
                        className={ui.buttonQuiet}
                        aria-label={`${lead ? 'Correct' : 'Suggest a correction'}: ${d.name}`}
                        onClick={() => ask(d)}
                      >
                        {lead ? 'Correct…' : 'Suggest a correction…'}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className={ui.seg} role="group" aria-label={d.name}>
                    {HOLDS.map(([h, label]) => (
                      <button
                        key={h}
                        type="button"
                        aria-pressed={d.hold === h}
                        onClick={() => {
                          if (d.hold !== h)
                            ed.edit((c) => core.setDistrict(c, d.id, h), `${d.name}: ${label.toLowerCase()}.`, KEEP);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </section>
        ))}
      <SheetDialog dialogRef={ref} labelledBy="correction-title">
        {wanted && view && (
          <CorrectionForm
            key={wanted.n}
            view={view}
            change={wanted.change}
            titleId="correction-title"
            onDone={done}
            onCancel={() => close()}
          />
        )}
      </SheetDialog>
      {said && <Notice key={said.n} text={said.text} onDone={() => setSaid(null)} />}
      {ed.notice && <UndoToast key={ed.notice.id} text={ed.notice.text} onUndo={ed.undo} onDone={ed.dismiss} />}
    </section>
  );
}

export function Districts() {
  const { id = '' } = useParams();
  const rec = useWarbandRecord(id);
  if (rec === undefined) return null;
  if (rec === null) {
    return (
      <section className={ui.page}>
        <h1>Not on this device</h1>
        <p>
          <Link to="/warbands" className={ui.buttonQuiet}>
            All warbands
          </Link>
        </p>
      </section>
    );
  }
  return (
    <Suspense fallback={<p className={ui.muted}>Loading the rules…</p>}>
      <Body rec={rec} />
    </Suspense>
  );
}
