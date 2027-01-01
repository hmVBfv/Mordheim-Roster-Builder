/* A battle – the game night (phase 4a2; docs/mockups/game-night.html,
   concept.md 4.5, ADR 0010). Full screen on the phone: the turn, who
   fought, the protocol as it grows, and big buttons below. A leader writes
   the protocol; everybody sees it live (asked every few seconds, only for
   what is newer) and players send corrections. Whatever is entered goes to
   the outbox first and is sent when the server answers: a table without a
   connection loses nothing. A leader closes the battle at the end (phase
   4a4): the protocol is fixed, sealed notes open, and each player goes on
   to the aftermath of their warband. */
import { Crest } from '../art/Crest.tsx';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { onCampaign, pollWhileVisible } from '../live/live.ts';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ApiError, errorText, type Me } from '../account/api.ts';
import { useSession } from '../account/session.ts';
import { useOnline } from '../app/SyncState.tsx';
import { cachedCampaign, dayName, getCampaign, type CampaignRole, type CampaignView } from '../campaign/api.ts';
import { dayOf } from '../campaign/battles/numbers.ts';
import { MAP_READY } from '../campaign/map/ready.ts';
import { db, type OutboxItem } from '../db/db.ts';
import { newId } from '../db/ids.ts';
import { useNotice } from '../ui/Notice.tsx';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import { ArrowIcon } from '../ui/icons.tsx';
import ui from '../ui/ui.module.css';
import { UndoToast } from '../ui/UndoToast.tsx';
import { useSheet } from '../ui/useSheet.ts';
import { useKeepAwake, useWakeLock } from '../ui/useWakeLock.ts';
import {
  battleTitle,
  cachedBattle,
  casualtyText,
  closeBattle,
  decideProposal,
  deleteBattle,
  getBattle,
  howText,
  OUTCOME_NAMES,
  patchBattle,
  routEntry,
  type BattleSummary,
  type BattleView,
  type CasualtyPayload,
  type Entry,
  type EntryBody,
  type Outcome,
  type PlayedAs,
  type Proposal,
} from './api.ts';
import { CasualtySheet, EventSheet, ProposalSheet } from './BattleSheets.tsx';
import { MomentSheet, namedIn } from './MomentSheet.tsx';
import {
  kindOfTag,
  momentText,
  type FullNote,
  type Kind,
  type Mention,
  type NoteBody,
  type Tag,
} from '../notes/api.ts';
import { NoteCard, NoteSheet } from '../notes/NoteParts.tsx';
import { bodyFor, noteRights, useNoteActions } from '../notes/Notes.tsx';
import { useNotes } from '../notes/useNotes.ts';
import { cachedOpponents, getOpponents, type Group } from '../opponents/api.ts';
import scenarioStyles from '../scenarios/Scenarios.module.css';
import { useScenarios } from '../scenarios/useScenarios.ts';
import { DebriefSheet } from '../debrief/DebriefSheet.tsx';
import type { Write } from '../debrief/debrief.ts';
import { skipDebrief } from '../debrief/skip.ts';
import { PictureCard, PictureSheet } from '../pictures/PictureParts.tsx';
import { usePictureActions, usePictures } from '../pictures/usePictures.ts';
import { useFoughtLoader, usePicks, useWarbandLoader } from './picks.ts';
import { AtAGlance } from './AtAGlance.tsx';
import { Material, placeOf } from './Material.tsx';
import { PlayedSheet } from './PlayedAs.tsx';
import { playedLine, scenarioOf } from './played.ts';
import { corrected, countText, dueText, routCount, routText, type RoutCount } from './rout.ts';
import { useRecords } from './useRecords.ts';
import styles from './Battle.module.css';
import { enqueue, flushOutbox, useOutbox } from './outbox.ts';
import { keepTurn, keptTurn, turnSent } from './turn.ts';
import { OwnPlan } from '../plans/Plans.tsx';
const BattleOpponents = lazy(() => import('../opponents/Opponents.tsx').then((m) => ({ default: m.BattleOpponents })));
import { BeforeAfter, VersionLine, useConfirm } from './Versions.tsx';
import { SEQUENCE_RULES } from '../app/paths.ts';
import { SequenceLink, type CameFrom } from '../rules/SequenceLink.tsx';
import { attempt, inBackground } from '../ui/attempt.tsx';

export const POLL_MS = 5000;

type Shown = Entry & { state?: 'pending' | 'refused'; refused?: string };

/** The battle as the server has it, with what this device has not sent yet laid over it. */
function merge(
  view: BattleView,
  outbox: OutboxItem[],
  me: string,
): { entries: Shown[]; proposals: (Proposal & { pending?: boolean })[] } {
  const entries = new Map<string, Shown>(view.entries.map((e) => [e.id, e]));
  const proposals: (Proposal & { pending?: boolean })[] = [...view.proposals];
  for (const i of outbox) {
    const state = i.refused ? 'refused' : 'pending';
    if (i.op === 'entry.put') {
      const cur = entries.get(i.targetId);
      entries.set(i.targetId, {
        ...(cur ?? { id: i.targetId, author: 'you', createdAt: i.at, updatedAt: i.at }),
        ...(i.body as EntryBody),
        state,
        ...(i.refused ? { refused: i.refused } : {}),
      } as Shown);
    } else if (i.op === 'entry.delete' && !i.refused) entries.delete(i.targetId);
    else if (i.op === 'proposal.put' && !proposals.some((p) => p.id === i.targetId)) {
      const b = i.body as { entryId: string | null; text: string };
      proposals.push({
        id: i.targetId,
        targetType: b.entryId ? 'protocol_entry' : 'battle',
        targetId: b.entryId ?? view.battle.id,
        authorId: me,
        author: 'you',
        payload: { text: b.text },
        status: 'open',
        decidedBy: null,
        createdAt: i.at,
        pending: true,
      });
    }
  }
  // newest first: the table looks at what just happened
  const list = [...entries.values()].sort((a, b) => b.turn - a.turn || b.createdAt.localeCompare(a.createdAt));
  return { entries: list, proposals };
}

function useBattle(cid: string, bid: string, userId: string | undefined) {
  const [view, setShown] = useState<BattleView | null>(null);
  const [error, setError] = useState<string | null>(null);
  // every change made here counts up; an answer asked for before it is stale and not shown
  const changes = useRef(0);
  const setView = useCallback((v: BattleView) => {
    changes.current++;
    setShown(v);
  }, []);
  /** Sends what waits, then asks for what is newer than the state seen last (all of it with `full`). */
  const refresh = useCallback(
    (full = false): Promise<void> => {
      const asked = changes.current;
      return (
        (userId ? flushOutbox(userId) : Promise.resolve(0))
          .then(() => (full ? null : cachedBattle(bid)))
          // nothing newer: what is shown stays (it may already show what was just entered here)
          .then((cur) =>
            getBattle(cid, bid, cur?.seq).then((v) => {
              if (v && asked === changes.current) setShown(v);
              setError(null);
            }),
          )
          .catch((e: unknown) => setError(errorText(e)))
      );
    },
    [cid, bid, userId],
  );
  useEffect(() => {
    let live = true;
    inBackground(
      cachedBattle(bid).then((v) => {
        if (live && v) setShown((cur) => cur ?? v);
      }),
    );
    void refresh(true);
    // the server's signal asks at once; the timer stays as the fallback (live/live.ts)
    const stop = pollWhileVisible(() => refresh(), POLL_MS);
    const off = onCampaign(cid, () => refresh());
    return () => {
      live = false;
      stop();
      off();
    };
  }, [cid, bid, refresh]);
  return { view, setView, error, refresh };
}

/** The leaders' groups of opponents, for the casualty sheet: asked for when it opens, the last answer meanwhile. Without them (not a leader's to read, or nothing kept) a name is typed. */
function useFoes(cid: string): { foes: Group[]; loadFoes: () => void } {
  const [foes, setFoes] = useState<Group[]>([]);
  const loadFoes = useCallback(() => {
    inBackground(
      cachedOpponents(cid).then((c) => {
        if (c) setFoes((cur) => (cur.length ? cur : c.groups));
      }),
    );
    inBackground(
      getOpponents(cid).then(
        (o) => setFoes(o.groups),
        () => undefined,
      ),
    );
  }, [cid]);
  return { foes, loadFoes };
}

/** What is odd about the outcomes set: more than one winner, or a draw beside a winner. */
function outcomeProblems(participants: BattleView['participants']): string[] {
  const names = (o: Outcome) => participants.filter((p) => p.outcome === o).map((p) => p.name);
  const won = names('victory');
  const drew = names('draw');
  const out: string[] = [];
  if (won.length > 1) out.push(`More than one warband has “Victory”: ${won.join(', ')}.`);
  if (won.length && drew.length) out.push(`“Draw” beside “Victory”: ${drew.join(', ')} drew, ${won.join(', ')} won.`);
  return out;
}

/** What the campaign says about this battle: the user's role there (undefined until known, from this device or the server) and the
    battle's line in the campaign's list, which names its district. */
function useInCampaign(cid: string, bid: string): { role: CampaignRole | null | undefined; listed?: BattleSummary } {
  const [role, setRole] = useState<CampaignRole | null | undefined>(undefined);
  const [listed, setListed] = useState<BattleSummary>();
  useEffect(() => {
    let live = true;
    const list = (v: CampaignView) => setListed(v.battles?.find((x) => x.id === bid));
    let fresh = false;
    inBackground(
      cachedCampaign(cid).then((v) => {
        if (live && v && !fresh) {
          setRole((r) => r ?? v.role);
          list(v);
        }
      }),
    );
    getCampaign(cid)
      .then((v) => {
        fresh = true;
        if (live) {
          setRole(v.role);
          list(v);
        }
      })
      .catch(() => {
        if (live) setRole((r) => r ?? null);
      });
    return () => {
      live = false;
    };
  }, [cid, bid]);
  return { role, listed };
}

/** What an entry says, on its card and in its menu. */
function EntrySaid({ e, names }: { e: Shown; names: Record<string, string> }) {
  const what = e.kind === 'casualty' ? casualtyText(e.payload, names) : null;
  const how = e.kind === 'casualty' ? howText(e.payload) : '';
  return what ? (
    <p>
      <strong>{what.victim}</strong> is out of action
      {what.by ? (
        <>
          {' '}
          – by <strong>{what.by}</strong>
        </>
      ) : (
        ''
      )}
      {how && ` – ${how}`}.{(e.payload as CasualtyPayload).note ? ` ${(e.payload as CasualtyPayload).note}` : ''}
    </p>
  ) : (
    <p>{(e.payload as { text: string }).text}</p>
  );
}

function EntryCard({
  e,
  names,
  lead,
  canPropose,
  onCorrect,
  onRemove,
  onMoment,
  onMore,
}: {
  e: Shown;
  names: Record<string, string>;
  lead: boolean;
  canPropose: boolean;
  onCorrect: () => void;
  onRemove: () => void;
  /** A moment about this casualty. */
  onMoment: () => void;
  /** The ⋯ of an entry: what a player can do with it. */
  onMore: () => void;
}) {
  const what = e.kind === 'casualty' ? casualtyText(e.payload, names) : null;
  return (
    <li className={`${styles.entry} ${e.kind === 'event' ? styles.event : ''}`} id={placeOf(e.id)} tabIndex={-1}>
      <div className={styles.entryHead}>
        <small>
          Turn {e.turn} · {e.kind === 'casualty' ? 'Out of action' : 'Event'} · {e.author}
          {e.state === 'pending' && <span className={styles.pending}> · ⏳ on this phone</span>}
          {e.state === 'refused' && <span className={styles.refused}> · not taken: {e.refused}</span>}
        </small>
        {!lead && canPropose && e.state !== 'pending' && (
          <button
            type="button"
            className={`${ui.iconButton} ${styles.entryMore}`}
            aria-label={`More for ${what ? what.victim : `“${(e.payload as { text: string }).text}”`}, turn ${e.turn}`}
            onClick={onMore}
          >
            ⋯
          </button>
        )}
      </div>
      <EntrySaid e={e} names={names} />
      {lead && (
        <div className={styles.row}>
          <button type="button" className={ui.buttonQuiet} onClick={onCorrect}>
            Correct
          </button>
          <button type="button" className={ui.buttonQuiet} onClick={onRemove}>
            Take out
          </button>
          {what && (
            <button type="button" className={ui.buttonQuiet} onClick={onMoment}>
              Add a moment
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** How many of a warband are out of action and, from a quarter on, that its Rout test is due: a hint with the way to the rule, until its
    outcome is set. */
function RoutLine({ count, over, from }: { count: RoutCount | null; over: boolean; from: CameFrom }) {
  if (!count) return null;
  return count.due && !over ? (
    <Link to={`${SEQUENCE_RULES}?p=b#seq-B0`} state={{ from }} className={styles.rout}>
      {dueText(count)}
    </Link>
  ) : (
    <small>{countText(count)}</small>
  );
}

export function Battle() {
  const { id: cid = '', bid = '' } = useParams();
  const session = useSession();
  const user = session.status === 'in' ? session.user : session.status === 'unreachable' ? session.user : null;
  const b = useBattle(cid, bid, user?.id);
  const { role, listed } = useInCampaign(cid, bid);
  if (!user)
    return (
      <section className={ui.page}>
        <p className={ui.muted}>Battles live on the campaign server: sign in first.</p>
        <p>
          <Link to="/sign-in" className={ui.button}>
            Sign in
          </Link>
        </p>
      </section>
    );
  if (!b.view || role === undefined)
    return (
      <section className={ui.page}>
        {b.error ? (
          <p className={ui.message} role="alert">
            {b.error}
          </p>
        ) : (
          <p className={ui.muted}>Loading the battle…</p>
        )}
      </section>
    );
  // the sheets need their dialogs from the first render on: the game night mounts once there is a battle
  return (
    <GameNight
      cid={cid}
      bid={bid}
      user={user}
      role={role}
      listed={listed}
      view={b.view}
      setView={b.setView}
      error={b.error}
      refresh={b.refresh}
    />
  );
}

function GameNight({
  cid,
  bid,
  user,
  role,
  listed,
  view,
  setView,
  error,
  refresh,
}: {
  cid: string;
  bid: string;
  user: Me;
  role: CampaignRole | null;
  listed?: BattleSummary;
  view: BattleView;
  setView: (v: BattleView) => void;
  error: string | null;
  refresh: () => Promise<void>;
}) {
  const online = useOnline();
  const outbox = useOutbox(bid, user.id);
  const [shownNotice, show] = useNotice();
  /** The rout just noted in the log, as long as it can be undone with a tap. */
  const [noted, setNoted] = useState<string | null>(null);
  const notify = useCallback(
    (text: string) => {
      setNoted(null);
      show(text);
    },
    [show],
  );
  const lead = role === 'leader';
  const canPropose = role === 'leader' || role === 'player';
  const [turn, setTurn] = useState<number | null>(() => (view.battle.status === 'closed' ? null : keptTurn(bid)));
  const shownTurn = turn ?? view.battle.turn;

  const cas = useSheet();
  const ev = useSheet();
  const prop = useSheet();
  const menu = useSheet();
  const [menuFor, setMenuFor] = useState<Shown | null>(null);
  const { ref: closeRef, open: openClose, close: closeClose } = useSheet();
  const { ref: dropRef, open: openDropSheet, close: closeDrop } = useSheet();
  // notes, pictures … belong to the battle: the leader is asked once more before they go with it
  const [held, setHeld] = useState(false);
  const openDrop = () => {
    setHeld(false);
    openDropSheet();
  };
  const navigate = useNavigate();
  const [formKey, setFormKey] = useState(0);
  const [editing, setEditing] = useState<Shown | null>(null);
  const [about, setAbout] = useState<Shown | null>(null);
  /** Opens a sheet on a new form. The form is in the sheet before it opens: it takes the focus, and what is typed at once stays.
      `set`: what the form starts from. */
  const openForm = (open: () => void, set?: () => void) => {
    flushSync(() => {
      set?.();
      setFormKey((k) => k + 1);
    });
    open();
  };
  const loadWarband = useWarbandLoader(cid);
  const [wantPicks, setWantPicks] = useState(false);
  const fighters = useMemo(() => view.participants.map((p) => p.warbandId), [view.participants]);
  const fighterRefs = useMemo(
    () => view.participants.map((p) => ({ id: p.warbandId, name: p.name || p.wbName })),
    [view.participants],
  );
  const { picks, error: picksError } = usePicks(fighters, loadWarband, wantPicks);
  // a moment is picked from the warriors who went in, and the Rout test counts them; they are fetched with the page, so the sheet
  // opens with them – also at a table that loses its connection later. Of a closed battle they are fetched with the sheet
  const loadFought = useFoughtLoader(cid, view.participants);
  const [wantFought, setWantFought] = useState(false);
  const fought = usePicks(fighters, loadFought, wantFought || view.battle.status !== 'closed', online);
  const momentSheet = useSheet();
  const [momentOn, setMomentOn] = useState<{ entry: Shown; named: Mention[] } | null>(null);
  const openMoment = (entry: Shown | null) =>
    openForm(momentSheet.open, () => {
      setMomentOn(entry && { entry, named: entry.kind === 'casualty' ? namedIn(entry.payload) : [] });
      setWantFought(true);
    });
  const playedSheet = useSheet();
  const { foes, loadFoes } = useFoes(cid);
  // the scenario released to this battle; its rules are open to every member from then on
  const allScenarios = useScenarios(cid).data?.scenarios ?? [];
  const scenarios = allScenarios.filter(
    (s) => s.playedInBattle === bid || (s.visibility === 'public' && s.id === view.battle.scenario),
  );
  // notes of this battle, everybody's (phase 4a3), laid into the protocol by turn
  const noteState = useNotes(cid, user, POLL_MS);
  const battleNotes = useMemo(() => (noteState.notes ?? []).filter((n) => n.battleId === bid), [noteState.notes, bid]);
  const notes = useNoteActions(cid, user, notify, noteState.refresh);
  const noteSheet = useSheet();
  const [noteOf, setNoteOf] = useState<{ note: FullNote | null; kind: Kind }>({ note: null, kind: 'general' });
  const openNote = (note: FullNote | null, kind: Kind) =>
    openForm(noteSheet.open, () => {
      setNoteOf({ note, kind });
      setWantPicks(true);
    });
  // pictures of this battle (4a3, part 2): a screenshot from TTS, a photo of the table
  const pics = usePictures(cid, user, POLL_MS);
  const battlePics = useMemo(() => (pics.pictures ?? []).filter((p) => p.battleId === bid), [pics.pictures, bid]);
  const pictures = usePictureActions(cid, user, notify, pics.refresh);
  const { ref: pictureRef, open: openPicture, close: closePicture } = useSheet();

  // the debrief after the battle (C4), of one warband of one's own
  const debriefSheet = useSheet();
  const [debriefFor, setDebriefFor] = useState<string | null>(null);
  const openDebrief = (warbandId: string) => openForm(debriefSheet.open, () => setDebriefFor(warbandId));
  // "Open for you" comes with the sheet to open in the address: taken out of it first, so that Back does not open it again
  const [params, setParams] = useSearchParams();
  const asked = params.get('debrief');
  const [wanted, setWanted] = useState(asked);
  useEffect(() => {
    if (asked) setParams({}, { replace: true });
  }, [asked, setParams]);
  const mayDebrief =
    !!wanted &&
    view.battle.status === 'closed' &&
    canPropose &&
    view.participants.some((p) => p.warbandId === wanted && p.playerId === user.id);
  const openWanted = useRef<(warbandId: string) => void>(() => undefined);
  useEffect(() => {
    openWanted.current = openDebrief;
  });
  useEffect(() => {
    if (asked || !mayDebrief) return;
    const timer = setTimeout(() => {
      setWanted(null);
      openWanted.current(wanted!);
    }, 0);
    return () => clearTimeout(timer);
  }, [asked, mayDebrief, wanted]);

  const merged = useMemo(() => merge(view, outbox, user.id), [view, outbox, user.id]);
  const timeline = useMemo(() => {
    // without a turn it was said before the battle, or after it
    const closedAt = view.battle.closedAt;
    const turnIn = (turn: number | null, at: string) => turn || (closedAt && at > closedAt ? 100 : 0);
    const turnOf = (n: (typeof battleNotes)[number]) => turnIn(('turn' in n && n.turn) || null, n.createdAt);
    return [
      ...merged.entries.map((e) => ({ turn: e.turn, at: e.createdAt, entry: e, note: null, picture: null })),
      ...battleNotes.map((n) => ({ turn: turnOf(n), at: n.createdAt, entry: null, note: n, picture: null })),
      ...battlePics.map((p) => ({
        turn: turnIn(p.turn, p.createdAt),
        at: p.createdAt,
        entry: null,
        note: null,
        picture: p,
      })),
    ].sort((a, b) => b.turn - a.turn || b.at.localeCompare(a.at));
  }, [merged.entries, battleNotes, battlePics, view.battle.closedAt]);
  const names = useMemo(() => Object.fromEntries(view.participants.map((p) => [p.warbandId, p.name])), [view]);

  const conf = useConfirm(cid, bid, user, view.battle.round, setView, notify);
  const waiting = outbox.filter((i) => !i.refused).length;
  const closed = view.battle.status === 'closed';
  // the phone lies beside the table while the battle is fought
  useWakeLock(useKeepAwake() && !closed);
  // a battle of the history (4a5): played before the app – who fought and how it ended is all there is
  const past = !!view.battle.takenOver;
  const allMarked = view.participants.every((p) => view.marks?.[p.warbandId]);
  // where and when it is fought, and what; a battle of the history says its day with the rest, below
  const district = listed?.district;
  const said = past ? '' : dayOf(view.battle.playedAt);
  const played = playedLine(scenarioOf(view.battle, allScenarios)?.title ?? '', view.battle.attackerId, fighterRefs);
  const records = useRecords(cid, view, closed);
  // written down later: the turn is picked, up to the last one; a battle of the history has none
  const lastTurn = closed && !past ? Math.max(view.battle.turn, ...view.entries.map((e) => e.turn)) : undefined;
  const turnNow = closed ? null : shownTurn;
  const counted = merged.entries.filter((e) => e.state !== 'refused');
  // where the table is in the sequence of play: the game night is on from the start, so "before the battle" is
  // as long as nothing has happened yet
  const part = closed ? 'c' : merged.entries.length === 0 && shownTurn <= 1 ? 'a' : 'b';
  const problems = lead && !closed ? outcomeProblems(view.participants) : [];
  // the warbands of one's own that fought: after the close, their aftermath is what comes next
  const ownFighters = view.participants.filter((p) => p.playerId === user.id);
  // the battle shown takes what was entered at once, so nothing flickers once it is sent
  // (`on`: the battle as the server just answered, where that is newer than the one drawn)
  const writeEntry = async (entryId: string, body: EntryBody, on: BattleView = view) => {
    const at = new Date().toISOString();
    const cur = on.entries.find((e) => e.id === entryId);
    setView({
      ...on,
      entries: [
        ...on.entries.filter((e) => e.id !== entryId),
        { ...(cur ?? { id: entryId, author: user.displayName, createdAt: at }), ...body, updatedAt: at } as Entry,
      ],
    });
    await enqueue({
      key: entryId,
      op: 'entry.put',
      userId: user.id,
      campaignId: cid,
      battleId: bid,
      targetId: entryId,
      body,
    });
    void refresh();
  };
  const removeEntry = async (e: Shown) => {
    setView({ ...view, entries: view.entries.filter((x) => x.id !== e.id) });
    // not sent yet: it need not go at all; the removal goes anyway, in case an earlier send arrived
    await db.outbox.delete(e.id);
    // a moment about it that waits too goes without it: the server may never learn of the entry
    await db.outbox
      .where('battleId')
      .equals(bid)
      .modify((i) => {
        if (i.op === 'note.put' && (i.body as NoteBody).protocolEntryId === e.id)
          i.body = { ...(i.body as NoteBody), protocolEntryId: null };
      });
    await enqueue({
      key: `${e.id}:delete`,
      op: 'entry.delete',
      userId: user.id,
      campaignId: cid,
      battleId: bid,
      targetId: e.id,
      body: null,
    });
    notify('Taken out of the protocol.');
    void refresh();
  };
  const mine = merged.entries.filter((e) => e.author === user.displayName || e.author === 'you');
  const step = (d: number) => {
    const t = Math.min(99, Math.max(1, shownTurn + d));
    setTurn(t);
    // the turn is a convenience: offline it stays on this phone until the next step
    keepTurn(bid, t);
    patchBattle(cid, bid, { turn: t })
      .then((v) => {
        turnSent(bid, t);
        setView(v);
      })
      .catch(() => undefined);
  };
  const outcome = (warbandId: string, o: Outcome) => {
    const inTurn = shownTurn;
    const before = view.participants.find((p) => p.warbandId === warbandId)?.outcome;
    patchBattle(cid, bid, { outcomes: { [warbandId]: o } })
      .then(async (v) => {
        setView(v);
        // what this device has not sent yet counts too: a rout is noted once
        const unsent = (await db.outbox.where('battleId').equals(bid).toArray()).filter((i) => !i.refused);
        const there = routEntry(
          [...v.entries, ...unsent.flatMap((i) => (i.op === 'entry.put' ? [i.body as EntryBody] : []))],
          warbandId,
        );
        if (o !== 'routed' || there) {
          notify(
            before === 'routed' && o !== 'routed' && there
              ? 'Outcome saved. The log still tells of the rout: take it out there if it was none.'
              : 'Outcome saved.',
          );
          return;
        }
        const entryId = newId();
        const text = routText(names[warbandId] || 'A warband', inTurn);
        await writeEntry(entryId, { turn: inTurn, kind: 'event', payload: { text, routOf: warbandId } }, v);
        notify('');
        setNoted(entryId);
      })
      .catch((e: unknown) => notify(errorText(e)));
  };
  const undoNoted = () => {
    const e = merged.entries.find((x) => x.id === noted);
    setNoted(null);
    if (e) attempt(removeEntry(e), 'The entry was not taken out.');
  };
  const savePlayed = (p: PlayedAs) => {
    patchBattle(cid, bid, p)
      .then((v) => {
        setView(v);
        notify('Saved.');
      })
      .catch((e: unknown) => notify(errorText(e)));
  };
  const close = () => {
    closeBattle(cid, bid)
      .then((v) => {
        setView(v);
        notify('Closed. Each player now does the aftermath of their warband.');
      })
      .catch((e: unknown) => notify(errorText(e)));
  };
  const drop = (withContent: boolean) => {
    deleteBattle(cid, bid, withContent)
      .then(() => navigate(`/campaign/${cid}`))
      .catch((e: unknown) => {
        if (!withContent && e instanceof ApiError && e.code === 'in_use') setHeld(true);
        else notify(errorText(e));
      });
  };
  const decide = (p: Proposal, accept: boolean) => {
    decideProposal(cid, bid, p.id, accept)
      .then((v) => {
        setView(v);
        notify(accept ? 'Taken over – correct the entry if it needs it.' : 'Not taken over.');
      })
      .catch((e: unknown) => notify(errorText(e)));
  };

  /** One entry of the protocol, new or corrected. */
  const saveEntry = (body: EntryBody) =>
    attempt(
      writeEntry(editing?.id ?? newId(), body).then(() => notify(editing ? 'Corrected.' : 'In the protocol.')),
      'The entry was not saved.',
    );
  const sendProposal = (text: string) => {
    const pid = newId();
    const entryId = about?.id ?? null;
    setView({
      ...view,
      proposals: [
        ...view.proposals,
        {
          id: pid,
          targetType: entryId ? 'protocol_entry' : 'battle',
          targetId: entryId ?? bid,
          authorId: user.id,
          author: user.displayName,
          payload: { text },
          status: 'open',
          decidedBy: null,
          createdAt: new Date().toISOString(),
        },
      ],
    });
    attempt(
      enqueue({
        key: pid,
        op: 'proposal.put',
        userId: user.id,
        campaignId: cid,
        battleId: bid,
        targetId: pid,
        body: { entryId, text },
      }).then(() => {
        notify('Sent to the leader.');
        void refresh();
      }),
      'The correction was not sent.',
    );
  };
  const saveMoment = ({
    tag,
    words,
    mentions,
    turn: at,
  }: {
    tag: Tag;
    words: string;
    mentions: Mention[];
    turn: number | null;
  }) =>
    attempt(
      notes.save(
        newId(),
        {
          battleId: bid,
          turn: at,
          kind: kindOfTag(tag),
          tag,
          text:
            words ||
            momentText(
              tag,
              mentions.map((m) => m.name),
            ),
          visibility: 'public',
          mentions,
          protocolEntryId: momentOn?.entry.id ?? null,
        },
        'Moment saved.',
      ),
      'The moment was not saved.',
    );
  const saveDebrief = (writes: Write[]) =>
    attempt(
      (async () => {
        for (const w of writes) {
          if (w.body) await notes.save(w.note?.id ?? newId(), w.body, 'Debrief saved.');
          else if (w.note) await notes.remove(w.note);
        }
      })(),
      'The debrief was not saved.',
    );
  const saveNote = (body: NoteBody) => {
    const o = noteOf.note;
    const nid = o?.id ?? newId();
    attempt(
      notes.save(nid, bodyFor(body, o, user), o ? 'Saved.' : body.kind === 'quote' ? 'Quote saved.' : 'Note saved.'),
      'The note was not saved.',
    );
  };

  // a rout just noted can be undone; else what was done last
  const notice = noted ? (
    <UndoToast key={noted} text="Noted in the log" onUndo={undoNoted} onDone={() => setNoted(null)} />
  ) : (
    shownNotice
  );
  const footer = lead || canPropose;

  return (
    <section className={ui.page}>
      <header className={styles.top}>
        <Link to={`/campaign/${cid}`} className={styles.back} aria-label="Back to the campaign">
          <ArrowIcon to="left" />
        </Link>
        <h1>{battleTitle(view.battle)}</h1>
        {waiting > 0 && (
          <span className={styles.waiting} title="Entered here, not yet on the campaign server">
            ⏳ {waiting} waiting
          </span>
        )}
      </header>
      {(district || said) && (
        <p className={styles.facts}>
          {district &&
            (MAP_READY ? (
              <Link to={`/campaign/${cid}/map?district=${district.id}`}>{district.name}</Link>
            ) : (
              <span>{district.name}</span>
            ))}
          {district && said && <span aria-hidden="true">·</span>}
          {said && <span>{said}</span>}
        </p>
      )}
      {(played || lead) && (
        <div className={styles.played}>
          {played && <p>{played}</p>}
          {lead && (
            <button type="button" className={ui.buttonQuiet} onClick={() => openForm(playedSheet.open)}>
              {played ? 'Change' : 'Scenario and attacker…'}
            </button>
          )}
        </div>
      )}
      {!online && (
        <p className={styles.banner} role="status">
          ⚡ No connection. Everything you enter stays on this phone and is sent when the campaign server is reachable
          again. Nothing is lost.
        </p>
      )}
      {online && error && (
        <p className={styles.banner} role="status">
          {error} Shown as last seen.
        </p>
      )}
      {closed && !past && (
        <p className={ui.message}>
          This battle is closed: its protocol is fixed.{' '}
          {allMarked ? 'All warbands are marked.' : 'Each player does the aftermath of their warband and marks it.'}
        </p>
      )}
      {closed && !past && ownFighters.length > 0 && (
        <div className={ui.row}>
          {ownFighters.map((p) => {
            const marked = !!view.marks?.[p.warbandId];
            const label = marked ? 'Open the aftermath again' : 'Your aftermath';
            return (
              <Link
                key={p.warbandId}
                to={`/warbands/${p.warbandId}/aftermath/${bid}`}
                className={marked ? ui.buttonQuiet : ui.button}
              >
                {ownFighters.length > 1 ? `${label}: ${p.name}` : label}
                <ArrowIcon />
              </Link>
            );
          })}
          {/* after the aftermath and quieter: it holds nothing up */}
          {canPropose &&
            ownFighters.map((p) => (
              <button
                key={`debrief:${p.warbandId}`}
                type="button"
                className={ui.buttonQuiet}
                onClick={() => openDebrief(p.warbandId)}
              >
                {ownFighters.length > 1 ? `Debrief: ${p.name}` : 'Debrief'}
              </button>
            ))}
        </div>
      )}
      {past && (
        <p className={ui.message}>
          Played before the app{view.battle.playedAt ? `, on ${dayName(view.battle.playedAt)}` : ''}: the campaign knows
          who fought and how it ended. Notes and pictures about it are welcome.
        </p>
      )}

      <div className={styles.columns}>
        <div className={ui.page}>
          {!past && (
            <div className={styles.turn} aria-label="Turn">
              {lead && !closed ? (
                <button
                  type="button"
                  className={ui.buttonQuiet}
                  aria-label="One turn back"
                  disabled={shownTurn <= 1}
                  onClick={() => step(-1)}
                >
                  −
                </button>
              ) : (
                <span />
              )}
              <span aria-live="polite">Turn {shownTurn}</span>
              {lead && !closed ? (
                <button type="button" className={ui.buttonQuiet} aria-label="Next turn" onClick={() => step(1)}>
                  +
                </button>
              ) : (
                <span />
              )}
            </div>
          )}
          {!past && (
            <div className={ui.row}>
              <SequenceLink part={part} from={{ to: `/campaign/${cid}/battles/${bid}`, label: 'Back to the battle' }} />
            </div>
          )}
          {scenarios.map((s) => (
            <section key={s.id} className={ui.card} aria-label={`Scenario: ${s.title}`}>
              <h2>Scenario: {s.title}</h2>
              {s.body && (
                <details>
                  <summary className={ui.fold}>Rules</summary>
                  <p className={scenarioStyles.text}>{s.body}</p>
                </details>
              )}
            </section>
          ))}
          {closed && records && <AtAGlance lines={records.lines} />}
          <section aria-labelledby="b-protocol" className={ui.page}>
            <h2 id="b-protocol">{past ? 'Notes and pictures' : 'Protocol'}</h2>
            {timeline.length === 0 && (
              <p className={ui.muted}>
                {past
                  ? 'Nothing about it yet.'
                  : closed
                    ? 'Nothing was entered.'
                    : `Nothing yet.${lead ? ' Who goes out of action, you enter below.' : ' A leader writes the protocol; notes and quotes everybody.'}`}
              </p>
            )}
            <ul className={styles.protocol} aria-label="Protocol">
              {timeline.map((t) =>
                t.picture ? (
                  <PictureCard
                    key={t.picture.id}
                    p={t.picture}
                    cid={cid}
                    place={placeOf(t.picture.id)}
                    canRemove={canPropose && (t.picture.uploaderId === user.id || lead)}
                    onRemove={() => attempt(pictures.remove(t.picture!), 'The picture was not taken out.')}
                  />
                ) : t.entry ? (
                  <EntryCard
                    key={t.entry.id}
                    e={t.entry}
                    names={names}
                    lead={lead && !closed}
                    canPropose={canPropose && !closed}
                    onCorrect={() => {
                      const casualty = t.entry!.kind === 'casualty';
                      if (casualty) loadFoes();
                      openForm(casualty ? cas.open : ev.open, () => {
                        setEditing(t.entry!);
                        if (casualty) setWantPicks(true);
                      });
                    }}
                    onRemove={() => attempt(removeEntry(t.entry!), 'The entry was not taken out.')}
                    onMoment={() => openMoment(t.entry!)}
                    onMore={() => {
                      setMenuFor(t.entry!);
                      menu.open();
                    }}
                  />
                ) : (
                  (() => {
                    const n = t.note!;
                    // notes are their writers' to change after closing too, as on the Notes tab (report #35, C5)
                    const r = noteRights(n, user, lead, canPropose);
                    return (
                      <NoteCard
                        key={n.id}
                        n={n}
                        place={placeOf(n.id)}
                        battleName={() => `battle ${view.battle.round}`}
                        pending={'pending' in n ? n.pending : false}
                        refused={'refused' in n ? n.refused : undefined}
                        canEdit={r.edit}
                        canRemove={r.remove}
                        onEdit={() => openNote(n as FullNote, (n as FullNote).kind)}
                        onRemove={() => attempt(notes.remove(n), 'The note was not taken out.')}
                      />
                    );
                  })()
                ),
              )}
            </ul>
          </section>
        </div>
        <div className={ui.page}>
          {lead && <OwnPlan cid={cid} round={view.battle.round} />}
          <section aria-labelledby="b-fighters" className={ui.page}>
            <h2 id="b-fighters" tabIndex={-1}>
              Who fought
            </h2>
            <ul className={styles.fighters}>
              {view.participants.map((p) => (
                <li key={p.warbandId} className={styles.fighter}>
                  <Crest wb={p.wbType} subtype={p.subtype} size={64} />
                  <span>
                    {p.name}
                    <small>
                      {p.player} · {p.wbName}
                    </small>
                    {!closed && (
                      <RoutLine
                        count={routCount(fought.picks[p.warbandId], counted, p.warbandId)}
                        over={!!p.outcome}
                        from={{ to: `/campaign/${cid}/battles/${bid}`, label: 'Back to the battle' }}
                      />
                    )}
                    {closed &&
                      !past &&
                      (() => {
                        const m = view.marks?.[p.warbandId];
                        return (
                          <small className={m ? styles.marked : styles.unmarked}>
                            {m
                              ? `✓ Marked after battle ${view.battle.round} · version ${m.rev}${m.unexplained ? ` · ⚠ ${m.unexplained} without a cause` : ''}`
                              : 'Aftermath not marked yet'}
                          </small>
                        );
                      })()}
                    {!past && (
                      <VersionLine
                        p={p}
                        round={view.battle.round}
                        mine={p.playerId === user.id && canPropose}
                        lead={lead}
                        open={!closed}
                        busy={conf.busy === p.warbandId}
                        error={conf.error?.id === p.warbandId ? conf.error.text : null}
                        online={online}
                        onConfirm={() => void conf.confirm(p)}
                      />
                    )}
                  </span>
                  {lead && !closed ? (
                    <select
                      className={ui.select}
                      aria-label={`Outcome for ${p.name}`}
                      value={p.outcome}
                      onChange={(e) => outcome(p.warbandId, e.target.value as Outcome)}
                    >
                      <option value="">No outcome yet</option>
                      {(Object.keys(OUTCOME_NAMES) as Exclude<Outcome, ''>[]).map((o) => (
                        <option key={o} value={o}>
                          {OUTCOME_NAMES[o]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span>{p.outcome ? OUTCOME_NAMES[p.outcome] : ''}</span>
                  )}
                </li>
              ))}
            </ul>
            {problems.map((x) => (
              <p key={x} className={ui.message}>
                {x}
              </p>
            ))}
          </section>
          <Material
            bid={bid}
            items={timeline}
            history={past}
            written={closed ? records?.written : undefined}
            own={canPropose ? ownFighters.map((p) => p.warbandId) : []}
            onDebrief={openDebrief}
          />
          {lead && !closed && (
            <Suspense fallback={null}>
              <BattleOpponents cid={cid} fighters={fighterRefs} notify={notify} />
            </Suspense>
          )}
          {lead && !past && (
            <section aria-labelledby="b-compare" className={ui.page}>
              <h2 id="b-compare">Before and after</h2>
              <p className={ui.muted}>
                The version each warband went in with, as the player confirmed it, beside the one marked after the
                battle.
              </p>
              <BeforeAfter view={view} />
            </section>
          )}
          {lead && !closed && (
            <section aria-labelledby="b-end" className={ui.page}>
              <h2 id="b-end">End of the battle</h2>
              <p className={ui.muted}>When the last turn is played and the protocol is right, close the battle.</p>
              <div className={ui.row}>
                <button type="button" className={ui.buttonQuiet} onClick={openClose}>
                  Close the battle…
                </button>
                {!past && (
                  <button type="button" className={ui.buttonQuiet} onClick={openDrop}>
                    Delete the battle…
                  </button>
                )}
              </div>
            </section>
          )}
          {merged.proposals.length > 0 && (
            <section aria-labelledby="b-proposals" className={ui.page}>
              <h2 id="b-proposals">Corrections</h2>
              <ul className={styles.protocol} aria-label="Corrections">
                {merged.proposals.map((p) => {
                  const about =
                    p.targetType === 'protocol_entry' ? merged.entries.find((e) => e.id === p.targetId) : null;
                  return (
                    <li key={p.id} className={`${styles.entry} ${styles.event}`}>
                      <small>
                        {p.author}
                        {about ? ` · about turn ${about.turn}` : ' · about the battle'} ·{' '}
                        {p.status === 'open' ? 'open' : p.status === 'accepted' ? 'taken over' : 'not taken over'}
                        {p.pending && <span className={styles.pending}> · ⏳ on this phone</span>}
                      </small>
                      <p>{p.payload.text}</p>
                      {lead && !closed && p.status === 'open' && !p.pending && (
                        <div className={styles.row}>
                          <button type="button" className={ui.button} onClick={() => decide(p, true)}>
                            Take over
                          </button>
                          <button type="button" className={ui.buttonQuiet} onClick={() => decide(p, false)}>
                            Reject
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </div>

      {footer && (
        <div className={styles.actions}>
          {/* the notice stands on top of the buttons, never over them */}
          {notice}
          {lead && !closed && (
            <div className={styles.main} role="group" aria-label="Protocol entry">
              <button
                type="button"
                className={ui.button}
                onClick={() => {
                  loadFoes();
                  openForm(cas.open, () => {
                    setEditing(null);
                    setWantPicks(true);
                  });
                }}
              >
                + Casualty
              </button>
              <button type="button" className={ui.button} onClick={() => openForm(ev.open, () => setEditing(null))}>
                + Event
              </button>
            </div>
          )}
          <div
            className={styles.more}
            role="group"
            aria-label={closed ? 'Add to this battle' : 'More for the protocol'}
          >
            <button type="button" className={ui.buttonQuiet} onClick={() => openMoment(null)}>
              + Moment
            </button>
            <button type="button" className={ui.buttonQuiet} onClick={() => openNote(null, 'general')}>
              + Note
            </button>
            <button type="button" className={ui.buttonQuiet} onClick={() => openNote(null, 'quote')}>
              + Quote
            </button>
            <button type="button" className={ui.buttonQuiet} onClick={() => openForm(openPicture)}>
              + Picture
            </button>
            {lead && !closed && mine.length > 0 && (
              <button
                type="button"
                className={ui.buttonQuiet}
                onClick={() =>
                  attempt(
                    removeEntry(mine.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]!),
                    'The entry was not taken out.',
                  )
                }
              >
                Undo last
              </button>
            )}
          </div>
          {!lead && !closed && (
            <button type="button" className={ui.buttonQuiet} onClick={() => openForm(prop.open, () => setAbout(null))}>
              Suggest a correction
            </button>
          )}
        </div>
      )}

      <DebriefSheet
        dialogRef={debriefSheet.ref}
        close={debriefSheet.close}
        formKey={formKey}
        warbandId={debriefFor}
        cid={cid}
        view={view}
        district={district}
        userId={user.id}
        notes={noteState.notes}
        notesError={noteState.error}
        loadWarband={loadWarband}
        onSave={saveDebrief}
        onSkip={() => {
          if (debriefFor) skipDebrief(bid, debriefFor);
        }}
      />
      <CasualtySheet
        dialogRef={cas.ref}
        close={cas.close}
        formKey={formKey}
        me={user.id}
        participants={view.participants}
        picks={picks}
        picksError={picksError}
        foes={foes}
        turn={shownTurn}
        entry={editing?.kind === 'casualty' ? (editing as Entry & { kind: 'casualty' }) : null}
        onSave={(payload, t) => saveEntry({ turn: t, kind: 'casualty', payload })}
      />
      <EventSheet
        dialogRef={ev.ref}
        close={ev.close}
        formKey={formKey}
        turn={shownTurn}
        entry={editing?.kind === 'event' ? (editing as Entry & { kind: 'event' }) : null}
        onSave={(text, t) =>
          saveEntry({
            turn: t,
            kind: 'event',
            payload: corrected(editing, text),
          })
        }
      />
      <SheetDialog dialogRef={menu.ref} labelledBy="entry-title">
        {menuFor && (
          <div className={ui.page}>
            <h2 id="entry-title">
              Turn {menuFor.turn} · {menuFor.kind === 'casualty' ? 'Out of action' : 'Event'}
            </h2>
            <EntrySaid e={menuFor} names={names} />
            <div className={ui.actions}>
              <button type="button" className={ui.buttonQuiet} onClick={() => menu.close()}>
                Cancel
              </button>
              {menuFor.kind === 'casualty' && (
                <button type="button" className={ui.buttonQuiet} onClick={() => menu.close(() => openMoment(menuFor))}>
                  Add a moment
                </button>
              )}
              <button
                type="button"
                className={ui.button}
                onClick={() => menu.close(() => openForm(prop.open, () => setAbout(menuFor)))}
              >
                Suggest a correction
              </button>
            </div>
          </div>
        )}
      </SheetDialog>
      <ProposalSheet
        dialogRef={prop.ref}
        close={prop.close}
        formKey={formKey}
        about={
          about
            ? about.kind === 'casualty'
              ? `${casualtyText(about.payload, names).victim}, turn ${about.turn}`
              : `“${(about.payload as { text: string }).text}”`
            : null
        }
        onSave={sendProposal}
      />
      <SheetDialog dialogRef={dropRef} labelledBy="drop-title">
        <div className={ui.page}>
          <h2 id="drop-title">Delete {battleTitle(view.battle)}?</h2>
          <ul className={styles.closeList}>
            <li>For a battle made by mistake: it is taken out of the campaign for everyone.</li>
            <li>
              Its protocol ({merged.entries.length} entr{merged.entries.length === 1 ? 'y' : 'ies'}) and the corrections
              go with it.
            </li>
            <li>The warbands and their versions stay as they are.</li>
            <li>
              If notes, pictures or other things of the campaign belong to this battle, you are asked once more before
              they go with it.
            </li>
          </ul>
          {held && (
            <p className={`${ui.message} ${ui.error}`} role="alert">
              Notes, pictures or other things of the campaign belong to this battle. Deleting it now takes all of them
              with it – whoever wrote them, sealed and leader-only ones too – and nothing can bring them back. The
              battle will never have been.
            </p>
          )}
          {!online && <p className={`${ui.message} ${ui.error}`}>Deleting needs the connection.</p>}
          <div className={ui.actions}>
            <button type="button" className={ui.buttonQuiet} onClick={() => closeDrop()}>
              Keep it
            </button>
            <button type="button" className={ui.button} disabled={!online} onClick={() => drop(held)}>
              {held ? 'Delete the battle and everything on it' : 'Delete the battle'}
            </button>
          </div>
        </div>
      </SheetDialog>
      <SheetDialog dialogRef={closeRef} labelledBy="close-title">
        <div className={ui.page}>
          <h2 id="close-title">Close {battleTitle(view.battle)}?</h2>
          <ul className={styles.closeList}>
            <li>The protocol is fixed: no more entries, corrections or outcomes.</li>
            <li>Notes sealed until this battle open for everyone.</li>
            <li>The campaign server takes a backup.</li>
            <li>Each player then does the aftermath of their warband and marks it.</li>
          </ul>
          {waiting > 0 && (
            <p className={`${ui.message} ${ui.error}`}>
              {waiting} entr{waiting === 1 ? 'y waits' : 'ies wait'} on this phone: send {waiting === 1 ? 'it' : 'them'}{' '}
              first – connect, and wait a moment.
            </p>
          )}
          {merged.proposals.some((p) => p.status === 'open') && (
            <p className={ui.muted}>Corrections still open stay as they are.</p>
          )}
          {problems.length > 0 && (
            <div className={`${ui.message} ${ui.error}`} role="alert">
              {problems.map((x) => (
                <p key={x}>{x}</p>
              ))}
              <p>The outcomes are fixed with the protocol.</p>
            </div>
          )}
          <div className={ui.actions}>
            <button type="button" className={ui.buttonQuiet} onClick={() => closeClose()}>
              Cancel
            </button>
            <button
              type="button"
              className={ui.button}
              disabled={waiting > 0 || !online}
              onClick={() => closeClose(close)}
            >
              {problems.length > 0 ? 'Close it anyway' : 'Close the battle'}
            </button>
          </div>
        </div>
      </SheetDialog>
      <PictureSheet
        dialogRef={pictureRef}
        close={closePicture}
        formKey={formKey}
        battles={[{ id: bid, label: `battle ${view.battle.round}`, open: !closed }]}
        fixed={{ battleId: bid, turn: turnNow, lastTurn }}
        canLead={lead}
        onSave={(meta, bytes) => {
          attempt(pictures.send(newId(), meta, bytes), 'The picture was not saved.');
        }}
      />
      <MomentSheet
        dialogRef={momentSheet.ref}
        close={momentSheet.close}
        formKey={formKey}
        turn={momentOn?.entry.turn ?? turnNow}
        lastTurn={lastTurn}
        warbands={view.participants.map((p) => ({
          warbandId: p.warbandId,
          name: p.name || p.wbName,
          // a leader records for the table: all alike
          own: lead || p.playerId === user.id,
        }))}
        picks={fought.picks}
        picksError={fought.error}
        named={momentOn?.named ?? []}
        onSave={saveMoment}
      />
      <NoteSheet
        dialogRef={noteSheet.ref}
        close={noteSheet.close}
        formKey={formKey}
        battles={[{ id: bid, label: `battle ${view.battle.round}`, open: !closed }]}
        fixed={{ battleId: bid, turn: turnNow, lastTurn }}
        kind={noteOf.kind}
        canLead={lead}
        warbands={view.participants.map((p) => ({ warbandId: p.warbandId, name: p.name }))}
        picks={picks}
        note={noteOf.note}
        wordsOnly={!!noteOf.note && noteOf.note.authorId !== user.id}
        onSave={saveNote}
      />
      {lead && (
        <PlayedSheet
          dialogRef={playedSheet.ref}
          close={playedSheet.close}
          formKey={formKey}
          battle={view.battle}
          scenarios={allScenarios}
          fighters={fighterRefs}
          online={online}
          onSave={savePlayed}
        />
      )}
      {!footer && notice}
    </section>
  );
}
