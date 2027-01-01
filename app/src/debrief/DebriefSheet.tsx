/* The debrief after a battle (C4): warrior of the battle, the moment to
   remember, the mood in camp, what they want next – four taps, each a public
   note. The sheet shows what was answered before and changes those notes; a
   question nobody answers writes nothing. */
import type { GameData, WarbandState } from '@mordheim/core';
import { useEffect, useId, useState, type RefObject } from 'react';
import { namedIn } from '../battle/MomentSheet.tsx';
import { useFoughtLoader, usePicks } from '../battle/picks.ts';
import { battleTitle, type BattleSummary, type BattleView, type CasualtyPayload } from '../battle/api.ts';
import battleStyles from '../battle/Battle.module.css';
import { cachedCampaign, type CampaignView } from '../campaign/api.ts';
import { db } from '../db/db.ts';
import type { Mention, Note } from '../notes/api.ts';
import { pickKey } from '../notes/NoteParts.tsx';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import { inBackground } from '../ui/attempt.tsx';
import {
  absentees,
  answersOf,
  choicesOf,
  MAX_WISHES,
  memoryOptions,
  MOODS,
  wishOptions,
  writesOf,
  type Choices,
  type Write,
} from './debrief.ts';
import styles from './Debrief.module.css';

interface FormProps {
  cid: string;
  warbandId: string;
  view: BattleView;
  district?: BattleSummary['district'];
  userId: string;
  /** Every note of the campaign; null while none is here yet. */
  notes: Note[] | null;
  /** Why they are not: without a connection and never seen, the debrief starts empty. */
  notesError: string | null;
  loadWarband: (warbandId: string) => Promise<unknown>;
  onSave: (writes: Write[]) => void;
  onSkip: () => void;
}

/** `formKey` starts the form anew each time the sheet opens. */
export function DebriefSheet({
  dialogRef,
  close,
  formKey,
  warbandId,
  ...rest
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  close: (then?: () => void) => void;
  formKey: number;
  warbandId: string | null;
} & Omit<FormProps, 'warbandId'>) {
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy="debrief-title">
      {warbandId && <DebriefForm key={`${formKey}:${warbandId}`} close={close} warbandId={warbandId} {...rest} />}
    </SheetDialog>
  );
}

/** The warband as it is now – this device's own file first, which is ahead of the server's after an aftermath without a connection –
    and where it stands on the map. */
function useOwnWarband(cid: string, warbandId: string, load: (warbandId: string) => Promise<unknown>) {
  const [got, setGot] = useState<{ state: WarbandState; data: GameData } | null>(null);
  const [campaign, setCampaign] = useState<CampaignView | null>(null);
  useEffect(() => {
    let live = true;
    inBackground(
      cachedCampaign(cid).then((v) => {
        if (live) setCampaign(v);
      }),
    );
    inBackground(
      (async () => {
        const [{ readSave }, data] = await Promise.all([
          import('../sync/engine.ts'),
          import('../game/gameData.ts').then((m) => m.loadGameData()),
        ]);
        const here = await db.warbands.get(warbandId);
        const state = here?.state ?? readSave(data as GameData, await load(warbandId));
        if (live && state) setGot({ state, data: data as GameData });
      })(),
    );
    return () => {
      live = false;
    };
  }, [cid, warbandId, load]);
  const holds = campaign?.enrolments.find((e) => e.warbandId === warbandId)?.districts ?? [];
  return { own: got, holds };
}

function DebriefForm({
  cid,
  warbandId,
  view,
  district,
  userId,
  notes,
  notesError,
  loadWarband,
  onSave,
  onSkip,
  close,
}: FormProps & { close: (then?: () => void) => void }) {
  const otherId = useId();
  const [picked, setPicked] = useState<Partial<Choices>>({});
  const me = view.participants.find((p) => p.warbandId === warbandId);
  const name = me?.name || me?.wbName || '';
  const title = `Debrief · ${battleTitle(view.battle)} · ${name}`;
  const loadFought = useFoughtLoader(cid, view.participants);
  const { picks, error: picksError } = usePicks([warbandId], loadFought, true);
  const { own, holds } = useOwnWarband(cid, warbandId, loadWarband);
  if (!notes && !notesError)
    return (
      <div className={ui.page}>
        <h2 id="debrief-title">{title}</h2>
        <p className={ui.muted}>Loading…</p>
        <div className={ui.actions}>
          <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
            Cancel
          </button>
        </div>
      </div>
    );

  const battleNotes = (notes ?? []).filter((n) => n.battleId === view.battle.id);
  const answers = answersOf(battleNotes, view.battle.id, warbandId, userId);
  const names = Object.fromEntries(view.participants.map((p) => [p.warbandId, p.name]));
  const memories = memoryOptions(view.entries, battleNotes, names);
  const wishes = wishOptions({
    warbandId,
    round: view.battle.round,
    entries: view.entries,
    names,
    state: own?.state ?? null,
    data: own?.data ?? null,
    district: district ? { name: district.name, held: holds.some((d) => d.id === district.id) } : null,
  });

  /* who fought: the warriors as they went in, without those who stayed away, and everybody the protocol names */
  const away = own ? absentees(own.data, own.state, view.battle.round) : new Set<number>();
  const warriors: Mention[] = [
    ...new Map(
      [
        ...(picks[warbandId] ?? [])
          .filter((p) => !p.dead && !(p.side.uid != null && away.has(p.side.uid)))
          .map((p) => ({ warbandId, uid: p.side.uid ?? 0, name: p.side.name })),
        ...view.entries.flatMap((e) =>
          e.kind === 'casualty' ? namedIn(e.payload as CasualtyPayload).filter((m) => m.warbandId === warbandId) : [],
        ),
        ...(answers.mvp?.mentions.slice(0, 1) ?? []),
      ].map((m) => [pickKey(m), m]),
    ).values(),
  ];

  const saved = choicesOf(answers, memories, wishes);
  const shown: Choices = { ...saved, ...picked };
  const offered = [...new Set([...wishes, ...shown.wish])];
  const writes = writesOf(picked, answers, { battleId: view.battle.id, warbandId, warriors, memories });
  const answered = Object.keys(answers).length > 0;
  const other = shown.memory && 'other' in shown.memory ? shown.memory.other : null;
  const ready = !!(shown.mvp || shown.mood || shown.wish.length || (shown.memory && other !== '')) || writes.length > 0;
  const pick = (c: Partial<Choices>) => setPicked((cur) => ({ ...cur, ...c }));
  const chip = (label: string, on: boolean, tap: () => void, disabled = false) => (
    <button key={label} type="button" className={ui.buttonQuiet} aria-pressed={on} disabled={disabled} onClick={tap}>
      {label}
    </button>
  );

  return (
    <form
      className={ui.page}
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) close(() => onSave(writes));
      }}
    >
      <h2 id="debrief-title">{title}</h2>
      <fieldset className={battleStyles.side}>
        <legend>Warrior of the battle</legend>
        {picksError && <p className={ui.message}>{picksError}</p>}
        {!picksError && !picks[warbandId] && <p className={ui.muted}>Loading the warriors…</p>}
        <div className={battleStyles.picks}>
          {warriors.map((m) => {
            const key = pickKey(m);
            return (
              <button
                key={key}
                type="button"
                className={ui.buttonQuiet}
                aria-pressed={shown.mvp === key}
                onClick={() => pick({ mvp: shown.mvp === key ? null : key })}
              >
                {m.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      <fieldset className={battleStyles.side}>
        <legend>The moment to remember</legend>
        <div className={styles.stack}>
          {memories.map((o) => {
            const on = !!shown.memory && 'option' in shown.memory && shown.memory.option === o.key;
            return (
              <button
                key={o.key}
                type="button"
                className={ui.buttonQuiet}
                aria-pressed={on}
                onClick={() => pick({ memory: on ? null : { option: o.key } })}
              >
                {o.label}
              </button>
            );
          })}
          {chip('Something else…', other !== null, () => pick({ memory: other === null ? { other: '' } : null }))}
        </div>
        {other !== null && (
          <label className={ui.field} htmlFor={otherId}>
            <span>What was it?</span>
            <input
              id={otherId}
              className={ui.input}
              value={other}
              maxLength={500}
              onChange={(e) => pick({ memory: { other: e.target.value } })}
            />
          </label>
        )}
      </fieldset>
      <fieldset className={battleStyles.side}>
        <legend>Mood in camp</legend>
        <div className={battleStyles.picks}>
          {MOODS.map((m) => chip(m, shown.mood === m, () => pick({ mood: shown.mood === m ? null : m })))}
        </div>
      </fieldset>
      <fieldset className={battleStyles.side}>
        <legend>What they want next (up to two)</legend>
        <div className={battleStyles.picks}>
          {offered.map((w) => {
            const on = shown.wish.includes(w);
            return chip(
              w,
              on,
              () => pick({ wish: on ? shown.wish.filter((x) => x !== w) : [...shown.wish, w] }),
              !on && shown.wish.length >= MAX_WISHES,
            );
          })}
        </div>
      </fieldset>
      <p className={ui.muted}>👁 Everyone in the campaign reads it.</p>
      <div className={ui.actions}>
        {!answered && (
          <button type="button" className={ui.buttonQuiet} onClick={() => close(onSkip)}>
            Skip
          </button>
        )}
        <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className={ui.button} disabled={!ready}>
          Save
        </button>
      </div>
    </form>
  );
}
