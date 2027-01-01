/* One campaign (phase 4a1; docs/mockups/campaign.html and manage.html):
   the overview every member sees – the warbands entered with their player,
   type and the totals frozen at their last mark, the members – and, for
   leaders, Manage: the name, members and roles, the warbands waiting for a
   leader, moving on to the next round (4a4). Battles (4a2) and their
   aftermath (4a4): what is open for the user is at the top. */
import { useCallback, useEffect, useState } from 'react';
import { useOnCampaign } from '../live/live.ts';
import { Link, NavLink, useNavigate, useParams } from 'react-router';
import { ApiError, errorText } from '../account/api.ts';
import tabsCss from '../ui/Tabs.module.css';
import { useSession } from '../account/session.ts';
import { listPeople, type Person } from '../share/shares.ts';
import { useNotice } from '../ui/Notice.tsx';
import { Crest } from '../art/Crest.tsx';
import { Empty } from '../art/Pixels.tsx';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import { useTabLine } from '../ui/useTabLine.ts';
import { useSheet } from '../ui/useSheet.ts';
import { SwipeHint } from '../ui/swipe/SwipeHint.tsx';
import { SwipeRow } from '../ui/swipe/SwipeRow.tsx';
import {
  advanceRound,
  cachedCampaign,
  confirmEnrolment,
  declineEnrolment,
  deleteCampaign,
  forgetCampaign,
  getCampaign,
  removeMember,
  renameCampaign,
  ROLE_NAMES,
  roundName,
  setMember,
  type CampaignRole,
  type CampaignView,
} from './api.ts';
import styles from './Campaign.module.css';
import { RoleChip } from './RoleChip.tsx';
import { campaignTabs } from './tabs.ts';
import { EnterSheet } from './EnterSheet.tsx';
import { usePlaceName } from './place.ts';
import { stateWord, WarbandsTab } from './WarbandsTab.tsx';
import { HistorySection } from './History.tsx';
import { NotesTab } from '../notes/Notes.tsx';
import { TimelineTab } from '../timeline/Timeline.tsx';
import { ChronicleTab } from '../chronicle/Chronicle.tsx';
import { StatisticsTab } from '../statistics/StatisticsTab.tsx';
import { StyleSection } from '../pack/StyleSection.tsx';
import { CanonSection } from '../canon/CanonSection.tsx';
import { holdingsText } from './map.ts';
import { BattlesTab } from './battles/BattlesTab.tsx';
import { BattlesTeaser } from './battles/BattlesTeaser.tsx';
import { BATTLES_READY } from './battles/ready.ts';
import { MapTab } from './map/MapTab.tsx';
import { MapTeaser } from './map/MapTeaser.tsx';
import { MAP_READY } from './map/ready.ts';
import { BackgroundTab } from '../background/Background.tsx';
import { openItems } from '../open/items.ts';
import { OpenList } from '../open/OpenList.tsx';
import { QuestionsTab } from '../questions/Questions.tsx';
import { useQuestions } from '../questions/useQuestions.ts';
import { RatingLines } from './RatingLines.tsx';
import { useWarbands } from '../sync/local.ts';
import { requestSync } from '../sync/runner.ts';
import { WorldTab } from '../world/World.tsx';
import { AsPlayerTab } from '../notes/AsPlayer.tsx';
import { inBackground } from '../ui/attempt.tsx';
import { useNotes } from '../notes/useNotes.ts';
import { useArrive } from '../ui/useArrive.ts';

/** The campaign as last seen on this device, then as the server has it now. */
function useCampaign(id: string) {
  const [view, setView] = useState<CampaignView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const reload = useCallback(() => {
    getCampaign(id)
      .then((v) => {
        setView(v);
        setError(null);
      })
      .catch((e: unknown) => {
        // gone (left, or deleted by a leader): forget it, and let the sync fetch the warbands that are free again
        if (e instanceof ApiError && e.status === 404) {
          setGone(true);
          inBackground(forgetCampaign(id));
          requestSync(0);
        } else setError(errorText(e));
      });
  }, [id]);
  useEffect(() => {
    let live = true;
    inBackground(
      cachedCampaign(id).then((v) => {
        if (live && v) setView((cur) => cur ?? v);
      }),
    );
    reload();
    return () => {
      live = false;
    };
  }, [id, reload]);
  // another member changed something here (live/live.ts)
  useOnCampaign(id, reload);
  return { view, setView, error, gone, reload };
}

/** A battle played since the campaign last moved on, under the head's "After battle N": "Battle 3 · 4 of 4 marked". */
function roundStand(view: CampaignView): string {
  const battles = (view.battles ?? []).filter((b) => !b.takenOver);
  const round = Math.max(0, ...battles.map((b) => b.round));
  if (round <= view.campaign.round) return '';
  const now = battles.filter((b) => b.round === round);
  const fought = now.reduce((n, b) => n + (b.warbandIds?.length ?? 0), 0);
  const state = now.every((b) => b.status === 'open')
    ? 'live'
    : fought
      ? `${now.reduce((n, b) => n + (b.marked?.length ?? 0), 0)} of ${fought} marked`
      : 'closed';
  return `Battle ${round} · ${state}`;
}

function WarbandRows({ id, view, me }: { id: string; view: CampaignView; me: string }) {
  if (!view.enrolments.length) return <Empty scene="camp" title="No warband entered yet." compact />;
  return (
    <ul className={styles.list} aria-label="Warbands">
      {view.enrolments.map((e) => {
        const st = stateWord(e);
        const t = e.tag?.totals;
        const held = holdingsText(view, e);
        return (
          <li key={e.id}>
            <Link
              to={e.playerId === me ? `/warbands/${e.warbandId}` : `/campaign/${id}/warbands/${e.warbandId}`}
              className={styles.entry}
            >
              <Crest wb={e.wbType} subtype={e.subtype} size={64} />
              <span>
                {e.name || e.wbName}
                <small>
                  {e.player} · {e.wbName}
                  {t ? ` · Rating ${t.rating}` : ''}
                  {held ? ` · ${held}` : ''}
                </small>
                {(e.houseDiffers ?? []).length > 0 && (
                  <small className={styles.differs}>⚠ its own house rules differ</small>
                )}
              </span>
              <span className={`${styles.chip} ${st.cls}`}>{st.word}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** A switch of the map a leader moved since the campaign last moved on: the latest of each, for every member (server/src/map.ts). */
function SwitchNews({ view }: { view: CampaignView }) {
  const latest = new Map(
    (view.map?.history ?? [])
      .flatMap((e) => (e.kind === 'switch' && e.round === view.campaign.round ? [e] : []))
      .map((e) => [e.key, e]),
  );
  if (!latest.size) return null;
  return (
    <section className={`${ui.section} ${styles.wide}`} aria-labelledby="c-map-rules">
      <h2 id="c-map-rules">Changes to the map’s rules</h2>
      {[...latest.values()].map((e) => (
        <p key={e.id} className={ui.message}>
          {e.key === 'mapReach' ? 'Reach rule' : 'District benefits'} {e.on ? 'switched on again' : 'switched off'}
          {e.by ? ` · ${e.by}` : ''} · {new Date(e.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
        </p>
      ))}
    </section>
  );
}

function Overview({
  id,
  view,
  me,
  lead,
  onView,
}: {
  id: string;
  view: CampaignView;
  me: string;
  lead: boolean;
  onView: (v: CampaignView) => void;
}) {
  const questions = useQuestions(id, view.role !== 'viewer');
  const local = useWarbands();
  // with what still waits on this device: a debrief given without a connection is given
  const { notes } = useNotes(id, { id: me, displayName: '' });
  const open = openItems(view, me, questions.data?.questions ?? [], local ?? [], undefined, notes);
  const enter = useArrive('enter-warband');
  return (
    <div className={styles.columns}>
      {open.length > 0 && (
        <section className={`${ui.section} ${styles.wide}`} aria-labelledby="c-open">
          <h2 id="c-open">Open for you</h2>
          <OpenList items={open} />
        </section>
      )}
      <SwitchNews view={view} />
      <div className={ui.page}>
        <section className={ui.section} aria-labelledby="c-warbands">
          <h2 id="c-warbands">Warbands</h2>
          <WarbandRows id={id} view={view} me={me} />
          <div ref={enter} id="enter-warband" tabIndex={-1} className={`${ui.row} ${styles.arrive}`}>
            {view.role !== 'viewer' && (
              <EnterSheet
                id={id}
                rules={view.campaign.houseRules}
                vanilla={!!view.campaign.vanilla}
                // one button in the accent colour: for a leader who has a warband in, the new battle is the main one
                quiet={lead && view.enrolments.some((e) => e.playerId === me)}
                onDone={onView}
              />
            )}
            <Link to={`/campaign/${id}/house-rules`} className={ui.buttonQuiet}>
              House rules
            </Link>
          </div>
        </section>
        <RatingLines id={id} />
        <section className={ui.section} aria-labelledby="c-members">
          <h2 id="c-members">Members</h2>
          <ul className={styles.crew} aria-label="Members">
            {view.members.map((m) => (
              <li key={m.userId} className={styles.crewMember}>
                <span>{m.displayName}</span>
                <RoleChip role={m.role} />
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className={ui.page}>
        <BattlesTeaser id={id} view={view} me={me} lead={lead} />
        <MapTeaser id={id} view={view} me={me} lead={lead} />
      </div>
    </div>
  );
}

function Manage({
  id,
  view,
  me,
  onView,
  onNotice,
}: {
  id: string;
  view: CampaignView;
  me: string;
  onView: (v: CampaignView) => void;
  onNotice: (t: string) => void;
}) {
  const [name, setName] = useState(view.campaign.name);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [adding, setAdding] = useState('');
  const [addRole, setAddRole] = useState<CampaignRole>('player');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  useEffect(() => {
    listPeople()
      .then(setPeople)
      .catch(() => setPeople([]));
  }, []);
  const run = async (f: () => Promise<CampaignView | { left: true }>, text?: string) => {
    setBusy(true);
    setError(null);
    try {
      const v = await f();
      if ('left' in v) {
        void navigate('/campaign', { replace: true });
        return;
      }
      onView(v);
      if (text) onNotice(text);
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === 'last_leader'
          ? 'A campaign keeps at least one leader: make someone else leader first.'
          : errorText(e),
      );
    } finally {
      setBusy(false);
    }
  };
  const waiting = view.enrolments.filter((e) => e.status === 'pending');
  const nextRound = view.campaign.round + 1;
  const ofNext = (view.battles ?? []).filter((b) => b.round === nextRound);
  const stillOpen = ofNext.filter((b) => b.status === 'open').length;
  const satOut = view.enrolments.filter(
    (e) => e.status === 'active' && !ofNext.some((b) => (b.warbandIds ?? []).includes(e.warbandId)),
  );
  const outside = (people ?? []).filter((p) => !view.members.some((m) => m.userId === p.id));
  const round = useArrive('next-round');
  return (
    <div className={styles.columns}>
      <div className={ui.page}>
        <section className={ui.section} aria-labelledby="m-waiting">
          <h2 id="m-waiting">Waiting for a leader</h2>
          {waiting.length === 0 && <p className={ui.muted}>No warband waiting.</p>}
          <ul className={styles.list}>
            {waiting.map((e) => (
              <li key={e.id} className={styles.member}>
                <Crest wb={e.wbType} subtype={e.subtype} size={48} />
                <span>
                  {e.name || e.wbName}
                  <small>
                    {e.player} · {e.wbName}
                  </small>
                </span>
                <span className={styles.controls}>
                  <Link
                    to={`/campaign/${id}/warbands/${e.warbandId}`}
                    className={ui.buttonQuiet}
                    aria-label={`Look at ${e.name || e.wbName}`}
                  >
                    Look
                  </Link>
                  <button
                    type="button"
                    className={ui.button}
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => confirmEnrolment(id, e.id),
                        `${e.name || e.wbName} takes part; its start is marked.`,
                      )
                    }
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    className={ui.buttonQuiet}
                    disabled={busy}
                    onClick={() => void run(() => declineEnrolment(id, e.id), 'Declined; the warband is free again.')}
                  >
                    Decline
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
        <HistorySection id={id} view={view} onView={onView} onNotice={onNotice} />
        <section className={ui.section} aria-labelledby="m-rules">
          <h2 id="m-rules">House rules</h2>
          <p className={ui.muted}>
            The same for every warband of the campaign; each player takes a change over into the warband’s file.
            {view.enrolments.some((e) => (e.houseDiffers ?? []).length)
              ? ` ${view.enrolments
                  .filter((e) => (e.houseDiffers ?? []).length)
                  .map((e) => e.name || e.wbName)
                  .join(', ')}: own rules differ.`
              : ''}
          </p>
          <div className={ui.row}>
            <Link to={`/campaign/${id}/house-rules`} className={ui.buttonQuiet}>
              Set the house rules
            </Link>
          </div>
        </section>
        <StyleSection id={id} />
        <CanonSection id={id} view={view} />
        <section
          ref={round}
          id="next-round"
          tabIndex={-1}
          className={`${ui.section} ${styles.arrive}`}
          aria-labelledby="m-round"
        >
          <h2 id="m-round">The next round</h2>
          <p className={ui.muted}>
            Now: {roundName(view.campaign.round)}.{' '}
            {ofNext.length === 0
              ? `No battle of round ${nextRound} yet.`
              : stillOpen
                ? `${stillOpen} of ${ofNext.length} battle${ofNext.length === 1 ? '' : 's'} of round ${nextRound} still being fought.`
                : `The battle${ofNext.length === 1 ? '' : 's'} of round ${nextRound} ${ofNext.length === 1 ? 'is' : 'are'} closed.`}
            {ofNext.length > 0 && satOut.length > 0
              ? ` ${satOut.map((e) => e.name || e.wbName).join(', ')} fought none: moving on marks ${satOut.length === 1 ? 'it' : 'them'} as having sat the round out.`
              : ''}
          </p>
          <div className={ui.row}>
            <button
              type="button"
              className={ui.button}
              disabled={busy || ofNext.length === 0 || stillOpen > 0}
              onClick={() => void run(() => advanceRound(id), `On to ${roundName(nextRound)}.`)}
            >
              Move on to {roundName(nextRound)}
            </button>
          </div>
        </section>
        <form
          className={ui.section}
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => renameCampaign(id, name), 'Name saved.');
          }}
        >
          <h2>Name</h2>
          <label className={ui.field}>
            <span>Name of the campaign</span>
            <input
              className={ui.input}
              value={name}
              maxLength={80}
              required
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className={ui.row}>
            <button
              type="submit"
              className={ui.buttonQuiet}
              disabled={busy || !name.trim() || name.trim() === view.campaign.name}
            >
              Save the name
            </button>
          </div>
        </form>
      </div>
      <div className={ui.page}>
        <section className={ui.section} aria-labelledby="m-members">
          <h2 id="m-members">Members</h2>
          <SwipeHint />
          <ul className={styles.list}>
            {view.members.map((m) => {
              const takeOut = () =>
                void run(() => removeMember(id, m.userId), `${m.displayName} is no longer part of it.`);
              return (
                <SwipeRow
                  key={m.userId}
                  name={m.displayName}
                  gone={busy ? undefined : { label: 'Take out', run: takeOut, safe: 'none' }}
                  head={
                    <div className={styles.member}>
                      <span>
                        {m.displayName}
                        {m.userId === me ? ' (you)' : ''}
                      </span>
                      <span className={styles.controls}>
                        <select
                          className={ui.select}
                          aria-label={`Role of ${m.displayName}`}
                          value={m.role}
                          disabled={busy}
                          onChange={(e) =>
                            void run(
                              () => setMember(id, m.userId, e.target.value as CampaignRole),
                              `${m.displayName}: ${ROLE_NAMES[e.target.value as CampaignRole]}.`,
                            )
                          }
                        >
                          {(['leader', 'player', 'viewer'] as const).map((r) => (
                            <option key={r} value={r}>
                              {ROLE_NAMES[r]}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className={ui.buttonQuiet}
                          disabled={busy}
                          aria-label={`Take ${m.displayName} out of the campaign`}
                          onClick={takeOut}
                        >
                          Take out
                        </button>
                      </span>
                    </div>
                  }
                />
              );
            })}
          </ul>
        </section>
        <form
          className={ui.section}
          onSubmit={(e) => {
            e.preventDefault();
            const who = outside.find((p) => p.id === adding);
            inBackground(
              run(() => setMember(id, adding, addRole), `${who?.displayName ?? 'Added'}: ${ROLE_NAMES[addRole]}.`).then(
                () => setAdding(''),
              ),
            );
          }}
        >
          <h3>Add someone</h3>
          {people && outside.length === 0 && (
            <p className={ui.muted}>
              Everyone with an account is part of it. New people get an invite from the admin first.
            </p>
          )}
          {outside.length > 0 && (
            <>
              <label className={ui.field}>
                <span>Who</span>
                <select className={ui.select} value={adding} onChange={(e) => setAdding(e.target.value)} required>
                  <option value="">Choose…</option>
                  {outside.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
              </label>
              <label className={ui.field}>
                <span>As</span>
                <select
                  className={ui.select}
                  value={addRole}
                  onChange={(e) => setAddRole(e.target.value as CampaignRole)}
                >
                  {(['player', 'viewer', 'leader'] as const).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_NAMES[r]}
                    </option>
                  ))}
                </select>
              </label>
              <div className={ui.row}>
                <button type="submit" className={ui.button} disabled={busy || !adding}>
                  Add
                </button>
              </div>
            </>
          )}
        </form>
        {error && (
          <p className={`${ui.message} ${ui.error}`} role="alert">
            {error}
          </p>
        )}
        <DeleteSection
          id={id}
          name={view.campaign.name}
          warbands={view.enrolments.filter((e) => e.status === 'active' || e.status === 'pending').length}
        />
      </div>
    </div>
  );
}

/* Deleting the campaign (Rob, 19.10.2026): a leader, with its name typed to
   be sure. Gone for every member; the warbands entered go back to their
   owners as free warbands; the admin can bring it back. */
function DeleteSection({ id, name, warbands }: { id: string; name: string; warbands: number }) {
  const { ref, open, close } = useSheet();
  const navigate = useNavigate();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const same = typed.trim().replace(/\s+/g, ' ') === name;
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteCampaign(id, typed);
      requestSync(0);
      close(() => void navigate('/campaign', { replace: true, state: { deleted: name } }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={`${ui.section} ${styles.dangerZone}`} aria-labelledby="m-delete">
      <h2 id="m-delete">Delete the campaign</h2>
      <p className={ui.muted}>
        For every member at once. The warbands in it stay with their players as free warbands, with all their versions.
      </p>
      <div className={ui.row}>
        <button
          type="button"
          className={`${ui.buttonQuiet} ${styles.dangerButton}`}
          onClick={() => {
            setTyped('');
            setError(null);
            open();
          }}
        >
          Delete the campaign…
        </button>
      </div>
      <SheetDialog dialogRef={ref} labelledBy="del-title">
        <form
          className={ui.page}
          onSubmit={(e) => {
            e.preventDefault();
            if (same) void submit();
          }}
        >
          <h2 id="del-title">Delete “{name}”?</h2>
          <ul className={ui.muted}>
            <li>Nobody can open it any more: its battles, notes, timeline, chronicle and world go with it.</li>
            <li>
              {warbands === 0
                ? 'No warband is entered in it.'
                : `The ${warbands === 1 ? 'warband' : `${warbands} warbands`} in it ${warbands === 1 ? 'goes' : 'go'} back to ${warbands === 1 ? 'its player' : 'their players'}, free, with every version.`}
            </li>
            <li>Only the admin can bring it back.</li>
          </ul>
          <label className={ui.field}>
            <span>Type the name of the campaign</span>
            <input
              className={ui.input}
              value={typed}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setTyped(e.target.value)}
            />
          </label>
          {error && (
            <p className={`${ui.message} ${ui.error}`} role="alert">
              {error}
            </p>
          )}
          <div className={ui.actions}>
            <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
              Keep it
            </button>
            <button type="submit" className={`${ui.button} ${styles.dangerFill}`} disabled={busy || !same}>
              Delete it for everyone
            </button>
          </div>
        </form>
      </SheetDialog>
    </section>
  );
}

export function Campaign() {
  const { id = '', tab } = useParams();
  const session = useSession();
  const user = session.status === 'in' ? session.user : session.status === 'unreachable' ? session.user : null;
  const { view, setView, error, gone } = useCampaign(id);
  const [notice, notify] = useNotice();
  const place = usePlaceName(view?.campaign.place);
  const tabLine = useTabLine();
  if (gone) {
    return (
      <section className={ui.page}>
        <h1>Not a campaign of yours</h1>
        <p className={ui.muted}>
          This campaign does not exist, you are no longer part of it, or a leader deleted it. Warbands of yours that
          were entered in it are with you again, free.
        </p>
        <p>
          <Link to="/campaign" className={ui.buttonQuiet}>
            All campaigns
          </Link>
        </p>
      </section>
    );
  }
  if (!view || !user)
    return error ? (
      <section className={ui.page}>
        <p className={ui.message} role="alert">
          {error}
        </p>
      </section>
    ) : null;
  const lead = view.role === 'leader';
  const playing = roundStand(view);
  const manage = tab === 'manage' && lead;
  const notes = tab === 'notes';
  const timeline = tab === 'timeline';
  const chronicle = tab === 'chronicle';
  const statistics = tab === 'statistics';
  const questions = tab === 'questions' && view.role !== 'viewer';
  const world = tab === 'world';
  const warbands = tab === 'warbands';
  const battles = tab === 'battles' && BATTLES_READY;
  const map = tab === 'map' && MAP_READY;
  // the background and the view as a player: leaders only (the server refuses anyone else)
  const background = tab === 'background' && lead;
  const asPlayer = tab === 'as-player' && lead;
  const content = manage ? (
    <Manage id={id} view={view} me={user.id} onView={setView} onNotice={notify} />
  ) : warbands ? (
    <WarbandsTab id={id} view={view} me={user.id} onView={setView} />
  ) : battles ? (
    <BattlesTab id={id} view={view} me={user.id} lead={lead} />
  ) : map ? (
    <MapTab id={id} view={view} me={user.id} lead={lead} onView={setView} />
  ) : notes ? (
    <NotesTab id={id} view={view} user={user} lead={lead} />
  ) : world ? (
    <WorldTab id={id} view={view} lead={lead} onView={setView} />
  ) : questions ? (
    <QuestionsTab id={id} view={view} user={user} lead={lead} />
  ) : background ? (
    <BackgroundTab id={id} view={view} />
  ) : asPlayer ? (
    <AsPlayerTab id={id} view={view} />
  ) : timeline ? (
    <TimelineTab id={id} view={view} user={user} lead={lead} />
  ) : chronicle ? (
    <ChronicleTab id={id} view={view} lead={lead} />
  ) : statistics ? (
    <StatisticsTab id={id} />
  ) : (
    <Overview id={id} view={view} me={user.id} lead={lead} onView={setView} />
  );
  // the tabs of text and forms keep a measure; those of cards and lists (overview, warbands, battles, map, world) take the whole width
  const prose = manage || notes || timeline || chronicle || questions || background || asPlayer;
  return (
    <section className={`${ui.page} ${prose ? ui.measure : ''}`}>
      <header>
        <h1>{view.campaign.name}</h1>
        <p className={`${ui.muted} ${styles.statusLine}`}>
          <span>
            {[roundName(view.campaign.round), place, view.campaign.vanilla ? 'Vanilla Mordheim' : null]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <RoleChip role={view.role} />
        </p>
        {playing && <p className={ui.muted}>{playing}</p>}
      </header>
      {error && (
        <p className={ui.message} role="status">
          {error} Shown as last seen.
        </p>
      )}
      {/* on a phone the sections are tabs here; from tablet width on they stand in the side navigation */}
      <nav ref={tabLine} className={`${tabsCss.tabs} ${styles.pageTabs}`} aria-label="Campaign">
        {campaignTabs(id, view.role).map((t) => (
          <NavLink key={t.to} to={t.to} end={t.end}>
            {t.label}
          </NavLink>
        ))}
      </nav>
      {content}
      <div className={ui.row}>
        <Link to="/campaign" className={ui.buttonQuiet}>
          All campaigns
        </Link>
      </div>
      {notice}
    </section>
  );
}
