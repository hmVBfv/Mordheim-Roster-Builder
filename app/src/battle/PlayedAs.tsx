/* What was played and who attacked (C5): picked when a battle is set up, and by a leader on its page at any time, after closing too. One of
   the rulebook's scenarios by its name, one of the campaign's that is released, or one of the table's own by a name typed here. Nothing of it
   has to be said. */
import { RULEBOOK_SCENARIOS } from '@mordheim/core';
import { useEffect, useId, useState, type RefObject } from 'react';
import { cachedScenarios, getScenarios } from '../scenarios/api.ts';
import { inBackground } from '../ui/attempt.tsx';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import type { PlayedAs } from './api.ts';
import {
  attackerOf,
  formOf,
  MAX_SCENARIO_NAME,
  playedAs,
  released,
  type Fighter,
  type Named,
  type Played,
  type PlayedForm,
} from './played.ts';

/** The campaign's scenarios, asked for once `active`; the ones seen last without a connection. */
export function useReleased(cid: string, active: boolean): Named[] {
  const [list, setList] = useState<Named[]>([]);
  useEffect(() => {
    if (!active) return;
    let live = true;
    let fresh = false;
    inBackground(
      cachedScenarios(cid).then((c) => {
        if (live && !fresh && c) setList(released(c.scenarios));
      }),
    );
    inBackground(
      getScenarios(cid).then(
        (c) => {
          fresh = true;
          if (live) setList(released(c.scenarios));
        },
        // the rulebook's can be picked all the same
        () => undefined,
      ),
    );
    return () => {
      live = false;
    };
  }, [cid, active]);
  return list;
}

/** The two fields: the scenario, and with exactly two warbands who attacked. */
export function PlayedFields({
  value,
  onChange,
  scenarios,
  fighters,
}: {
  value: PlayedForm;
  onChange: (v: PlayedForm) => void;
  scenarios: readonly Named[];
  fighters: readonly Fighter[];
}) {
  const ids = { scenario: useId(), other: useId(), hint: useId(), attacker: useId() };
  const unknown = value.pick.startsWith('c:') && !scenarios.some((s) => `c:${s.id}` === value.pick);
  return (
    <>
      <label className={ui.field} htmlFor={ids.scenario}>
        <span>Scenario (optional)</span>
        <select
          id={ids.scenario}
          className={ui.select}
          value={value.pick}
          onChange={(e) => onChange({ ...value, pick: e.target.value })}
        >
          <option value="">– not set –</option>
          <option value="other">Your own scenario…</option>
          <optgroup label="The rulebook">
            {RULEBOOK_SCENARIOS.map((s) => (
              <option key={s.no} value={`n:${s.name}`}>
                {s.name}
              </option>
            ))}
          </optgroup>
          {(scenarios.length > 0 || unknown) && (
            <optgroup label="This campaign">
              {unknown && <option value={value.pick}>A scenario of the campaign</option>}
              {scenarios.map((s) => (
                <option key={s.id} value={`c:${s.id}`}>
                  {s.title}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      {value.pick === 'other' && (
        <>
          <label className={ui.field} htmlFor={ids.other}>
            <span>Name of the scenario</span>
            <input
              id={ids.other}
              className={ui.input}
              value={value.other}
              aria-describedby={ids.hint}
              maxLength={MAX_SCENARIO_NAME}
              onChange={(e) => onChange({ ...value, other: e.target.value })}
            />
          </label>
          <p id={ids.hint} className={ui.muted}>
            A name is enough. If you want its rules and NPCs in the app, write it under World, Scenarios: once released,
            it is listed here too.
          </p>
        </>
      )}
      {fighters.length === 2 && (
        <label className={ui.field} htmlFor={ids.attacker}>
          <span>Attacker (optional)</span>
          <select
            id={ids.attacker}
            className={ui.select}
            value={attackerOf(value.attackerId, fighters)}
            onChange={(e) => onChange({ ...value, attackerId: e.target.value })}
          >
            <option value="">– not set –</option>
            {fighters.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}

interface SheetProps {
  battle: Played;
  scenarios: readonly Named[];
  fighters: readonly Fighter[];
  online: boolean;
  onSave: (p: PlayedAs) => void;
}

/** A leader says what was played, on the battle's page. `formKey` starts the form anew each time the sheet opens. */
export function PlayedSheet({
  dialogRef,
  close,
  formKey,
  ...rest
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  close: (then?: () => void) => void;
  formKey: number;
} & SheetProps) {
  return (
    <SheetDialog dialogRef={dialogRef} labelledBy="played-title">
      <PlayedSheetForm key={formKey} close={close} {...rest} />
    </SheetDialog>
  );
}

function PlayedSheetForm({
  close,
  battle,
  scenarios,
  fighters,
  online,
  onSave,
}: SheetProps & { close: (then?: () => void) => void }) {
  const list = released(scenarios);
  const [form, setForm] = useState<PlayedForm>(() => formOf(battle));
  return (
    <form
      className={ui.page}
      onSubmit={(e) => {
        e.preventDefault();
        close(() => onSave(playedAs(form, fighters)));
      }}
    >
      <h2 id="played-title">Scenario and attacker</h2>
      <PlayedFields value={form} onChange={setForm} scenarios={list} fighters={fighters} />
      <p className={ui.muted}>👁 Everyone in the campaign reads it. It can be changed at any time.</p>
      {!online && <p className={`${ui.message} ${ui.error}`}>Changing it needs the connection.</p>}
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className={ui.button} disabled={!online}>
          Save
        </button>
      </div>
    </form>
  );
}
