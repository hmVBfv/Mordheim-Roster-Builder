/* What changed since the last mark, and marking (phase 4a4). */
import * as core from '@mordheim/core';
import type { GameData, WarbandState } from '@mordheim/core';
import { useEffect, useMemo, useState } from 'react';
import { errorText } from '../account/api.ts';
import { useOnline } from '../app/SyncState.tsx';
import { BeforeAfter } from '../battle/Versions.tsx';
import { markBattle, type BattleView } from '../battle/api.ts';
import { readWarband } from '../campaign/api.ts';
import { db, type StoredWarband } from '../db/db.ts';
import { requireSaved } from '../db/unsaved.ts';
import { saveVersion, versionState } from '../sync/versions.ts';
import { TipWord } from '../ui/Tip.tsx';
import ui from '../ui/ui.module.css';
import { groupChanges, previewChanges, type AnyChange, type ChangeGroup, type ChangeLine } from './changes.ts';
import styles from './Aftermath.module.css';
import type { StepView } from './view.ts';

export function ChangeList({
  groups,
  label,
  onExplain,
}: {
  groups: ChangeGroup[];
  label: string;
  onExplain?: (l: ChangeLine, who: string) => void;
}) {
  return (
    <div className={styles.changes} aria-label={label} role="list">
      {groups.map((g) => (
        <article key={g.key} className={styles.who} role="listitem">
          <h3>{g.name || 'The warband'}</h3>
          {g.lines.map((l) => (
            <div key={l.key} className={`${styles.change} ${l.unexplained ? styles.alert : ''}`}>
              <div className={styles.what}>
                <span>
                  {l.who && `${l.who} · `}
                  {l.tip ? <TipWord label={l.what} tips={[{ name: l.what, line: '', text: l.tip }]} /> : l.what}
                </span>
                {l.from != null && (
                  <>
                    <span className={ui.muted}>{l.from}</span>
                    <span aria-hidden="true">→</span>
                  </>
                )}
                <strong>{l.to}</strong>
                {l.unexplained && <span className={styles.flag}>⚠ no cause found</span>}
              </div>
              {l.why?.split('\n').map((w) => (
                <small key={w}>✓ {w}</small>
              ))}
              {l.unexplained && (
                <small>
                  Nothing in the chronicle explains it. Everyone in the campaign sees this mark; it blocks nothing.
                </small>
              )}
              {l.said && <p className={styles.said}>{l.said}</p>}
              {onExplain && l.story && (
                <button
                  type="button"
                  className={`${ui.buttonQuiet} ${styles.explainButton}`}
                  onClick={() => onExplain(l, l.who || (g.key === 'between' ? '' : g.name) || 'The warband')}
                >
                  {l.said ? 'Edit what happened' : 'Say what happened'}
                </button>
              )}
            </div>
          ))}
        </article>
      ))}
    </div>
  );
}

/** Brings the captives card into view. */
function goToCaptives() {
  const card = document.getElementById('captives');
  card?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  card?.focus({ preventScroll: true });
}

/** What changed since the last mark, and marking. */
export function MarkSection({
  data,
  rec,
  state,
  view,
  cid,
  round,
  steps,
  captives = [],
  onOpen,
  onMarked,
  notify,
  onExplain,
}: {
  data: GameData;
  rec: StoredWarband;
  state: WarbandState;
  view: BattleView;
  cid: string;
  round: number;
  steps: StepView[];
  /** What the captives of this battle still ask of this warband. */
  captives?: readonly { key: string; text: string }[];
  onOpen: (key: string) => void;
  onMarked: () => void;
  notify: (t: string) => void;
  onExplain: (l: ChangeLine, who: string) => void;
}) {
  const [before, setBefore] = useState<{
    state: WarbandState;
    /** The version that went into the battle, if it is a later one than the mark. */ fought: WarbandState | null;
    label: string;
  } | null>(null);
  const [beforeError, setBeforeError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const online = useOnline();
  const entry = view.participants.find((p) => p.warbandId === rec.id);
  const foughtRev = entry?.confirmedAt ? entry.revBefore : null;
  useEffect(() => {
    let live = true;
    readWarband(cid, rec.id)
      .then((r) => {
        const prev = r.tags.filter((t) => t.round < view.battle.round).at(-1);
        if (!prev) throw new Error('This warband has no mark before this battle.');
        const label =
          prev.kind === 'start'
            ? 'the start'
            : prev.kind === 'sat_out'
              ? `the mark of round ${prev.round}, sat out`
              : `the mark after battle ${prev.round}`;
        const later = foughtRev != null && foughtRev > prev.rev ? foughtRev : null;
        return Promise.all([
          versionState(data, rec.id, prev.rev),
          later == null ? null : versionState(data, rec.id, later),
        ]).then(([s, fought]) => ({
          state: s,
          fought,
          label: `${label} (version ${prev.rev}).${later == null ? '' : ` The battle was fought with version ${later}.`}`,
        }));
      })
      .then((b) => {
        if (live) setBefore(b);
      })
      .catch((e: unknown) => {
        if (live) setBeforeError(errorText(e));
      });
    return () => {
      live = false;
    };
  }, [cid, rec.id, data, view.battle.round, foughtRev]);
  const changes: AnyChange[] = useMemo(
    () => (before ? previewChanges(data, before.state, state, round, before.fought) : []),
    [data, before, state, round],
  );
  const groups = useMemo(() => groupChanges(changes, state, data), [changes, state, data]);
  const unexplained = changes.filter(
    (c) => c.unexplained && !core.explanationOf(core.storyOf(state).explain, c).text,
  ).length;
  const unsaid = core.missingExplanations(changes as never, core.storyOf(state).explain).length;
  const mark = view.marks?.[rec.id];

  // what the sequence still waits for, whether its step was gone past or not reached yet (K2)
  const open = steps.filter((s) => s.open);

  const doMark = async () => {
    setBusy(true);
    setError(null);
    try {
      await requireSaved();
      const fresh = (await db.warbands.get(rec.id)) ?? rec;
      const saved = await saveVersion(data, fresh, `after battle ${view.battle.round}`);
      if (!saved.ok) {
        setError(
          `A newer version (${saved.headRev}) was saved on another device: open Versions and take it, then mark again.`,
        );
        return;
      }
      const r = await markBattle(cid, view.battle.id, rec.id, saved.rev);
      const u = r.changes.filter((c) => c.unexplained).length;
      notify(
        `Marked after battle ${view.battle.round}: version ${saved.rev}, ${r.changes.length} change${r.changes.length === 1 ? '' : 's'}${u ? `, ${u} without a cause` : ''}.`,
      );
      onMarked();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="am-changes" className={ui.page}>
      <h2 id="am-changes">What changed</h2>
      {before && (
        <p className={ui.muted}>
          Compared with {before.label}
          {mark ? '' : <small className={ui.noteLine}>A preview; nothing is marked yet.</small>}
        </p>
      )}
      <BeforeAfter view={view} only={rec.id} />
      {beforeError && (
        <p className={ui.message} role="status">
          The comparison needs the campaign server: {beforeError}
        </p>
      )}
      {before && (
        <dl className={styles.summary}>
          <div>
            <dt>Changes</dt>
            <dd>{changes.length}</dd>
          </div>
          <div>
            <dt>Without a cause</dt>
            <dd>{unexplained}</dd>
            <dd className={styles.hint}>nothing in the chronicle explains them</dd>
          </div>
          <div>
            <dt>Not told yet</dt>
            <dd>{unsaid}</dd>
            <dd className={styles.hint}>no “what happened” written yet</dd>
          </div>
        </dl>
      )}
      {before && changes.length === 0 && <p className={ui.muted}>Nothing changed yet.</p>}
      {groups.length > 0 && <ChangeList groups={groups} label="Changes" onExplain={onExplain} />}
      {unsaid > 0 && (
        <p className={ui.muted}>
          “Say what happened” on a change adds a line to that warrior’s story. It is never required: the mark does not
          wait for it.
        </p>
      )}
      <div className={`${ui.card} ${styles.mark}`}>
        {mark && (
          <p>
            ✓ Marked after battle {view.battle.round} – version {mark.rev}, {mark.changes} change
            {mark.changes === 1 ? '' : 's'}
            {mark.unexplained ? `, ${mark.unexplained} without a cause` : ''}. Changed something since? Mark again: the
            newer mark corrects this one.
          </p>
        )}
        {!mark && (open.length > 0 || captives.length > 0) && (
          <>
            <p className={styles.warn} id="am-open">
              <strong>Still open</strong>
            </p>
            <ul className={styles.openList} aria-labelledby="am-open">
              {open.map((s) => (
                <li key={s.key} className={styles.allowance}>
                  <span>
                    {s.title}: {s.open!.text}
                  </span>
                  <button
                    type="button"
                    className={ui.buttonQuiet}
                    aria-label={`Go to ${s.title}`}
                    onClick={() => onOpen(s.key)}
                  >
                    Go to step
                  </button>
                </li>
              ))}
              {captives.map((c) => (
                <li key={c.key} className={styles.allowance}>
                  <span>{c.text}</span>
                  <button
                    type="button"
                    className={ui.buttonQuiet}
                    aria-label={`Go to ${c.text}`}
                    onClick={() => goToCaptives()}
                  >
                    Go to captives
                  </button>
                </li>
              ))}
            </ul>
            <p className={ui.muted}>You can mark without it, for example when it was settled at the table.</p>
          </>
        )}
        <button type="button" className={ui.button} disabled={busy || !online} onClick={() => void doMark()}>
          {mark
            ? `Mark after battle ${view.battle.round} again`
            : `Looks right – mark after battle ${view.battle.round}`}
        </button>
        <small className={ui.muted}>
          Saves a version and freezes rating, gold and models as they are now, with what changed – for everyone in the
          campaign to read.
        </small>
        {error && (
          <p className={`${ui.message} ${ui.error}`} role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
