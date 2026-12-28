/* Another player's warband in a campaign (phase 4a1): to read – the
   mechanics are open to every member (ADR 0002). Its latest state (the
   player's work since the last version included), the same cards as one's
   own roster without anything to change, and the totals frozen at its marks. */
import { Crest } from '../art/Crest.tsx';
import { ModelsTile } from '../roster/ModelsTile.tsx';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useOnCampaign } from '../live/live.ts';
import { Link, useParams } from 'react-router';
import { errorText } from '../account/api.ts';
import { stamp } from '../account/time.ts';
import { useGameData } from '../game/useGameData.ts';
import { FallenList } from '../roster/Fallen.tsx';
import { Board } from '../roster/Board.tsx';
import { Sparkline } from '../ui/Sparkline.tsx';
import { ratingSeries } from './ratingSeries.ts';
import headCss from '../roster/Head.module.css';
import { usePrinting } from '../roster/Print.tsx';
import { rosterView } from '../roster/view.ts';
import { readSave } from '../sync/engine.ts';
import ui from '../ui/ui.module.css';
import { TipWord } from '../ui/Tip.tsx';
import { WORTH_TIP } from '../roster/worth.ts';
import { readWarband, type CampaignWarband as Read } from './api.ts';

function Body({ id, read }: { id: string; read: Read }) {
  const data = useGameData();
  const state = useMemo(() => readSave(data, read.draft?.data ?? read.head.data), [data, read]);
  const v = useMemo(() => (state ? rosterView(data, state) : null), [data, state]);
  const { printing } = usePrinting();
  if (!v) return <p className={ui.message}>This warband cannot be read by this version of the app.</p>;
  const start = read.tags.find((t) => t.kind === 'start');
  const late = state?.campaign?.catchUp as
    | {
        peers: number;
        rating: number;
        value: number;
        battles: number;
        gold: number;
        exp: number;
        round: number;
        over?: string[];
      }
    | undefined;
  return (
    <section className={headCss.page}>
      <header className={headCss.head}>
        <div className={headCss.titleRow}>
          <Crest wb={state?.wb as string | undefined} subtype={state?.subtype as string | null | undefined} size={96} />
          <h1>{v.name}</h1>
        </div>
        <p className={headCss.sub}>
          {read.player.displayName} · {v.type}
        </p>
        <dl className={headCss.tiles}>
          <div className={`${headCss.tile} ${headCss.tileGold}`}>
            <dt>Gold</dt>
            <dd>{v.gold} gc</dd>
          </div>
          <div className={headCss.tile}>
            <dt>Rating</dt>
            <dd>{v.rating}</dd>
          </div>
          <ModelsTile models={v.models} max={v.maxModels} bonus={v.maxBonus} />
          <div className={headCss.tile}>
            <dt>
              <TipWord label="Worth" tips={[{ name: 'Worth', line: '', text: WORTH_TIP }]} />
            </dt>
            <dd>{v.worth}</dd>
          </div>
        </dl>
      </header>
      <Sparkline
        title="Rating over the battles"
        unit="rating"
        points={ratingSeries(
          read.tags.map((t) => ({ kind: t.kind, round: t.round, rating: t.totals.rating, at: t.createdAt })),
        )}
      />
      <p className={`${ui.card} ${ui.muted}`}>
        {read.status === 'pending' ? 'Entered, waiting for a leader. ' : ''}
        {start
          ? `Start marked ${stamp(start.createdAt)} (version ${start.rev}): rating ${start.totals.rating}, ${start.totals.gold} gc, ${start.totals.models} models. `
          : ''}
        {read.draft
          ? `Shown with ${read.player.displayName}’s changes since version ${read.head.rev} (${stamp(read.draft.updatedAt)}).`
          : `Version ${read.head.rev}.`}
      </p>
      {late && (
        <div className={`${ui.card} ${ui.stack} ${ui.muted}`} aria-label="Joined late">
          <p>
            Joined late, in round {late.round}: a catch-up of up to {late.gold} gc and {late.exp} rating points of
            experience, by the median of {late.peers} {late.peers === 1 ? 'warband' : 'warbands'} (rating {late.rating},
            value {late.value} gc, {late.battles} {late.battles === 1 ? 'battle' : 'battles'}).
          </p>
          {late.over && late.over.length > 0 && (
            <>
              <p>It exceeds the plan – a leader can still confirm it:</p>
              <ul>
                {late.over.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <Board v={v} printing={printing} after={<FallenList f={v.fallen} />} />
      <div className={ui.row}>
        <Link to={`/campaign/${id}`} className={ui.buttonQuiet}>
          Back to the campaign
        </Link>
      </div>
    </section>
  );
}

export function CampaignWarband() {
  const { id = '', wid = '' } = useParams();
  const [read, setRead] = useState<Read | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    readWarband(id, wid)
      .then((r) => {
        if (live) setRead(r);
      })
      .catch((e: unknown) => {
        if (live) setError(errorText(e));
      });
    return () => {
      live = false;
    };
  }, [id, wid]);
  // its owner saved a new version
  useOnCampaign(id, () => {
    readWarband(id, wid)
      .then(setRead)
      .catch(() => undefined);
  });
  if (error) {
    return (
      <section className={ui.page}>
        <p className={ui.message} role="alert">
          {error}
        </p>
        <div className={ui.row}>
          <Link to={`/campaign/${id}`} className={ui.buttonQuiet}>
            Back to the campaign
          </Link>
        </div>
      </section>
    );
  }
  if (!read) return <p className={`${ui.muted} ${ui.section}`}>Loading…</p>;
  return (
    <Suspense fallback={<p className={ui.muted}>Loading the rules…</p>}>
      <Body id={id} read={read} />
    </Suspense>
  );
}
