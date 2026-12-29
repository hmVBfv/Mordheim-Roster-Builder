/* The steps of the post-battle sequence (phase 4a4; N2 of docs/plan-postbattle.md): each step's body, the list of steps with its progress. */
import * as core from '@mordheim/core';
import type { GameData, WarbandState } from '@mordheim/core';
import { useEffect, useRef, useState } from 'react';
import { InjurySheet, nameTheMan, type InjuryFor } from '../roster/InjurySheet.tsx';
import { RulesTable } from '../ui/RulesTable.tsx';
import { useSheet } from '../ui/useSheet.ts';
import ui from '../ui/ui.module.css';
import { LinkedAbove } from '../ui/linkedAbove.ts';
import styles from './Aftermath.module.css';
import { fromAftermath } from './back.ts';
import { experienceTables, injuryTables, locationGroups, shardsTable, type TableData } from './tables.ts';
import { BalanceStep } from './BalanceStep.tsx';
import { DramatisStep, EquipmentStep, RareStep, RecruitsStep } from './BuyingSteps.tsx';
import { DutiesStep } from './DutiesStep.tsx';
import { EffectRolls } from './EffectRolls.tsx';
import { ExperienceStep } from './ExperienceStep.tsx';
import { ExplorationStep } from './ExplorationStep.tsx';
import { LeaderChoice } from './LeaderChoice.tsx';
import { useTheirResults } from './others.ts';
import { UpkeepSection } from './UpkeepSection.tsx';
import { VeteransStep } from './VeteransStep.tsx';
import { WyrdStep } from './WyrdStep.tsx';
import type { UnderdogView } from './underdog.ts';
import { rollHireCasualty, stepStateOf, type AftermathView, type CasualtyView } from './view.ts';
import { WyrdPrices } from './WyrdPrices.tsx';

const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;

const RESULT_NAME: Record<string, string> = {
  pending: 'To roll',
  recovered: 'Recovered',
  injured: 'Injured',
  dead: 'Dead',
};

/** The casualties of the battle in a table: who, the roll, the result and what it means; our open ones have their "Roll" button. The other
    players' casualties are theirs to roll – listed apart. */
function CasualtyTable({
  rows,
  caption,
  onRoll,
}: {
  rows: CasualtyView[];
  caption: string;
  onRoll?: (c: CasualtyView) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <div className={styles.scroll} tabIndex={0} role="region" aria-label={caption}>
      <table className={styles.casualties}>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Warrior</th>
            <th scope="col">Roll</th>
            <th scope="col">Result</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}>
              <th scope="row">
                {c.name}
                {c.by ? <small>out of action by {c.by}</small> : null}
              </th>
              <td>{c.roll || '–'}</td>
              <td>
                {c.noRoll && c.result === 'pending' ? 'Own rules' : (RESULT_NAME[c.result] ?? c.result)}
                {/* a dead man's meaning is "Dead" too: said once */}
                {c.meaning && c.result !== 'pending' && c.meaning !== RESULT_NAME[c.result] ? (
                  <small> {c.meaning}</small>
                ) : null}
              </td>
              <td>
                {onRoll && c.open ? (
                  <button
                    type="button"
                    className={ui.button}
                    aria-label={`Roll for ${c.name}`}
                    onClick={() => onRoll(c)}
                  >
                    Roll
                  </button>
                ) : c.ours && c.result !== 'pending' ? (
                  <span className={styles.done} role="img" aria-label="rolled">
                    ✓
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface StepActs {
  ctx: core.Ctx;
  /** The underdog bonus worked out from the battle's frozen ratings, null when the battle is not at hand. */
  underdog: UnderdogView | null;
  edit: (action: (ctx: core.Ctx) => WarbandState, text?: string, opts?: { gold?: 'settle' | 'keep' }) => void;
  roll: (c: CasualtyView) => void;
}

/** The injuries step. A model's roll is the aftermath's sheet (acts.roll); a Hired Sword, who is none, has his D6 here. */
function InjuriesBody({ a, data, wid, acts }: { a: AftermathView; data: GameData; wid: string; acts: StepActs }) {
  const sheet = useSheet('injury');
  const [hire, setHire] = useState<(InjuryFor & { key: number; casualtyId: number }) | null>(null);
  return (
    <>
      <p>
        Heroes taken out of action roll a D66 on the Serious Injuries chart; Henchmen and Hired Swords a D6 – 1–2 the
        man is dead, 3–6 he fights on. A few Hired Swords have their own range.
      </p>
      {a.casualties.length === 0 && <p className={ui.muted}>No casualties in this battle.</p>}
      <CasualtyTable
        rows={a.casualties.filter((c) => c.ours)}
        caption="Your casualties"
        onRoll={(c) => {
          if (!c.hireUid) {
            nameTheMan(c.name);
            acts.roll(c);
            return;
          }
          const uid = c.hireUid;
          const lostOn = core.hireLostOn(acts.ctx, uid);
          setHire((p) => ({ kind: 'hire', uid, name: c.name, lostOn, casualtyId: c.id, key: (p?.key ?? 0) + 1 }));
          sheet.open();
        }}
      />
      <TheirCasualties a={a} data={data} wid={wid} />
      {a.toRoll > 0 ? (
        <p className={styles.warn}>{a.toRoll} still to roll.</p>
      ) : (
        <p className={ui.muted}>Nothing left to roll.</p>
      )}
      <EffectRolls acts={acts} round={a.round} waiting={a.casualties.filter((c) => c.open && !c.noRoll).length > 0} />
      <InjurySheet
        dialogRef={sheet.ref}
        close={sheet.close}
        who={hire}
        twice={core.faerieCursed(acts.ctx.s)}
        onApply={(r, text) => {
          if (hire && 'd6' in r)
            acts.edit((c) => rollHireCasualty(data, c, hire.casualtyId, r.d6), text, { gold: 'keep' });
        }}
      />
    </>
  );
}

/** The casualties we caused: the others roll for them, and what they have rolled is read from their warbands when the step is opened. */
function TheirCasualties({ a, data, wid }: { a: AftermathView; data: GameData; wid: string }) {
  const rows = useTheirResults(data, a.casualties, a.local.serverId, wid);
  return <CasualtyTable rows={rows} caption="The others’ casualties – their players roll for them" />;
}

function StepBody({
  k,
  a,
  data,
  wid,
  acts,
}: {
  k: string;
  a: AftermathView;
  data: GameData;
  wid: string;
  acts: StepActs;
}) {
  const from = fromAftermath(a.local.serverId);
  const roster = `/warbands/${wid}`;
  switch (k) {
    case 'injuries':
      return <InjuriesBody a={a} data={data} wid={wid} acts={acts} />;
    case 'experience':
      return <ExperienceStep a={a} data={data} acts={acts} underdog={acts.underdog} rosterLink={`${roster}${from}`} />;
    case 'exploration':
      return <ExplorationStep a={a} data={data} acts={acts} draftKey={`${wid}:${a.local.serverId}`} />;
    case 'wyrdstone':
      return <WyrdStep a={a} data={data} acts={acts} />;
    case 'duties':
      return (
        <>
          <UpkeepSection a={a} acts={acts} />
          <DutiesStep a={a} acts={acts} />
        </>
      );
    case 'veterans':
      return <VeteransStep acts={acts} recruitLink={`${roster}${from}`} />;
    case 'rare':
      return <RareStep a={a} ctx={acts.ctx} tradeLink={`${roster}/trade${from}`} edit={acts.edit} />;
    case 'dramatis':
      return <DramatisStep ctx={acts.ctx} hireLink={`${roster}/hire${from}`} />;
    case 'recruits':
      return <RecruitsStep a={a} ctx={acts.ctx} rosterLink={`${roster}${from}`} tradeLink={`${roster}/trade${from}`} />;
    case 'equipment':
      return <EquipmentStep ctx={acts.ctx} rosterLink={`${roster}${from}`} tradeLink={`${roster}/trade${from}`} />;
    case 'rating':
      return <BalanceStep ctx={acts.ctx} round={a.round} />;
    default:
      return null;
  }
}

/** The tables a step is done with, folded away: the rule at hand without leaving the page. */
function StepTables({ k, a, data }: { k: string; a: AftermathView; data: GameData }) {
  const t = (x: TableData) => (
    <RulesTable key={x.id} caption={x.title} head={x.head} rows={x.rows} note={x.note} link={x.link} rowHeads={false} />
  );
  let body: React.ReactNode = null;
  if (k === 'injuries') {
    const i = injuryTables(data);
    body = (
      <>
        {t(i.hero)}
        {t(i.hench)}
      </>
    );
  } else if (k === 'experience') {
    const e = experienceTables(data);
    body = (
      <>
        {t(e.awards)}
        {t(e.underdog)}
        {t(e.hero)}
        {t(e.hench)}
      </>
    );
  } else if (k === 'exploration')
    body = (
      <>
        {t(shardsTable(data))}
        {locationGroups(data).map((g) => (
          <details key={g.id}>
            <summary className={ui.fold}>{g.title}</summary>
            {t(g.table)}
          </details>
        ))}
      </>
    );
  else if (k === 'wyrdstone')
    body = <WyrdPrices size={a.wyrd.size} shards={a.wyrd.sold ? a.wyrd.sold.shards : a.wyrd.shards || null} />;
  if (!body) return null;
  return (
    <details className={styles.tables}>
      <summary className={ui.fold}>Tables</summary>
      {body}
    </details>
  );
}

/** How the circle of a step looks: its number stays, the colour says how it stands (K11). */
const LOOK = { '': '', done: styles.isDone, skipped: styles.isOpen, 'not finished': styles.isOpen } as const;

/** Brings a step into view, its title under the header. */
export function goToStep(key: string, behavior: ScrollBehavior = 'smooth') {
  const li = document.getElementById(`am-step-${key}`);
  li?.scrollIntoView?.({ behavior, block: 'start' });
  return li;
}

/** Where we are: "Step 3 of 10" and a mark per step (one more with upkeep or duties), each of which takes you to its step. A step opened
    again is the current one while it is open. */
function Progress({ a, current }: { a: AftermathView; current: string | undefined }) {
  const at = a.steps.findIndex((s) => s.key === current);
  // at the end, a step looked into counts as the current one only while something of it is missing
  const doneAll = a.steps.every((s) => s.done) && !a.steps[at]?.open;
  const open = a.steps.filter((s) => s.open).length;
  return (
    <div className={styles.progress}>
      <p aria-live="polite">
        {doneAll
          ? open
            ? `At the end of ${a.steps.length} steps, ${open} still open`
            : `All ${a.steps.length} steps done`
          : `Step ${at + 1} of ${a.steps.length}: ${a.steps[at]?.title}`}
      </p>
      <ol className={styles.dots} aria-label="Steps">
        {a.steps.map((s, i) => (
          <li key={s.key}>
            <button
              type="button"
              className={`${styles.dot} ${LOOK[stepStateOf(s)]} ${s.key === current ? styles.dotActive : ''}`}
              aria-label={[`${i + 1}. ${s.title}`, stepStateOf(s)].filter(Boolean).join(', ')}
              aria-current={s.key === current ? 'step' : undefined}
              onClick={() => goToStep(s.key)}
            >
              {i + 1}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** `opened`: a step the player looks into – gone past, or not reached yet – to enter what is missing; the order of the ticks stays as it
    is, and it is the current step while it is open. */
export function Steps({
  a,
  data,
  wid,
  acts,
  opened,
  onOpen,
}: {
  a: AftermathView;
  data: GameData;
  wid: string;
  acts: StepActs;
  opened: string | null;
  onOpen: (key: string | null) => void;
}) {
  const lastDone = a.steps.filter((s) => s.done).at(-1)?.key;
  const current = (a.steps.find((s) => s.key === opened) ?? a.steps.find((s) => s.active))?.key;
  const list = useRef<HTMLOListElement>(null);
  // after "next step" the one that opens is brought into view: the long one above it has just folded away
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    if (!moved) return;
    const key = list.current?.querySelector('[aria-current="step"]')?.id.replace('am-step-', '');
    if (key) goToStep(key, 'auto')?.querySelector('h3')?.focus({ preventScroll: true });
  }, [moved]);
  const tick = (key: string, on: boolean) =>
    acts.edit((c) =>
      key === 'duties' ? core.setDutiesDone(c, a.round, on) : core.setPostBattleStep(c, key, on, a.round),
    );
  return (
    <section aria-labelledby="am-steps" className={ui.page}>
      <h2 id="am-steps">After the battle</h2>
      <Progress a={a} current={current} />
      <LeaderChoice ctx={acts.ctx} edit={acts.edit} />
      <ol className={styles.steps} ref={list}>
        {a.steps.map((s, i) => {
          const state = stepStateOf(s);
          const again = !s.active && opened === s.key;
          return (
            <li
              key={s.key}
              id={`am-step-${s.key}`}
              className={`${styles.step} ${s.key === current ? styles.active : ''} ${s.locked && !again ? styles.locked : ''}`}
              aria-current={s.key === current ? 'step' : undefined}
            >
              <div className={styles.stepHead}>
                <span
                  className={`${styles.num} ${LOOK[state]}`}
                  role="img"
                  aria-label={[`Step ${i + 1}`, state].filter(Boolean).join(', ')}
                >
                  {i + 1}
                </span>
                <h3 tabIndex={-1}>{s.title}</h3>
                <a href={s.link} {...ext} className={styles.chart} aria-label={`${s.title} on mordheimer.net`}>
                  Rules ↗
                </a>
              </div>
              {s.summary && (s.done || s.active || again) && (
                <p className={styles.result} aria-label={`${s.title}: result`}>
                  {s.summary}
                </p>
              )}
              {(again || (s.done && s.open)) && (
                <div className={styles.allowance}>
                  {s.open ? (
                    <p className={styles.warn}>
                      <strong>{s.open.begun ? 'Not finished' : s.done ? 'Skipped' : 'Not reached yet'}:</strong>{' '}
                      {s.open.text}.
                    </p>
                  ) : (
                    <p className={ui.muted}>Nothing left to enter.</p>
                  )}
                  <button
                    type="button"
                    className={ui.buttonQuiet}
                    aria-expanded={again}
                    aria-label={`${again ? 'Close' : 'Open'} ${s.title}`}
                    onClick={() => onOpen(again ? null : s.key)}
                  >
                    {again ? 'Close' : 'Open'}
                  </button>
                </div>
              )}
              {/* the head links the step's page: no table of the step links it again */}
              <LinkedAbove value={s.link}>
                {(s.active || again) && (
                  <div className={styles.stepBody}>
                    <StepBody k={s.key} a={a} data={data} wid={wid} acts={acts} />
                  </div>
                )}
                {(s.active || s.done || again) && <StepTables k={s.key} a={a} data={data} />}
              </LinkedAbove>
              {s.active && (
                <div className={styles.next}>
                  <button
                    type="button"
                    className={ui.buttonQuiet}
                    onClick={() => {
                      onOpen(null);
                      tick(s.key, true);
                      setMoved((n) => n + 1);
                    }}
                  >
                    {s.open ? 'Skip – next step' : 'Done – next step'}
                  </button>
                </div>
              )}
              {s.done && s.key === lastDone && (
                <div className={ui.row}>
                  <button type="button" className={ui.buttonQuiet} onClick={() => tick(s.key, false)}>
                    Back to this step
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {a.steps.every((s) => s.done) && (
        <p className={ui.message}>
          {a.steps.some((s) => s.open)
            ? 'You are at the end, but not every step has its entry. What is still open is listed above the mark.'
            : 'The sequence is done. Look over what changed, then mark it.'}
        </p>
      )}
    </section>
  );
}
