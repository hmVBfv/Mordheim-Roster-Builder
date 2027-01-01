/* What was played and who attacked (C5), in values and words: what the two fields hold and send, and the line the battle's head and the list
   of battles show – the AI pack has the same from core (`scenarioLine`). */
import { RULEBOOK_SCENARIOS, scenarioLine } from '@mordheim/core';
import type { Scenario } from '../scenarios/api.ts';
import type { BattleView, PlayedAs } from './api.ts';

/** What the two fields hold. `pick`: '' nothing, `n:` a scenario of the rulebook by name, `c:` one of the campaign by id, `other` the typed one. */
export interface PlayedForm {
  pick: string;
  other: string;
  attackerId: string;
}
export const NOT_SET: PlayedForm = { pick: '', other: '', attackerId: '' };
export const MAX_SCENARIO_NAME = 80;

export interface Fighter {
  id: string;
  name: string;
}
export type Named = Pick<Scenario, 'id' | 'title' | 'visibility' | 'playedInBattle'>;

const isId = (x: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
export const released = (list: readonly Named[]) => list.filter((s) => s.visibility === 'public');
/** Only where two fight there is one who attacks and one who defends. */
export const attackerOf = (attackerId: string, fighters: readonly Fighter[]) =>
  fighters.length === 2 && fighters.some((f) => f.id === attackerId) ? attackerId : '';

/** The form for a name: one of the rulebook's, or any other. */
export const pickName = (name: string): Pick<PlayedForm, 'pick' | 'other'> =>
  !name
    ? { pick: '', other: '' }
    : RULEBOOK_SCENARIOS.some((s) => s.name === name)
      ? { pick: `n:${name}`, other: '' }
      : { pick: 'other', other: name };

/** What the form says, as the server takes it. */
export const playedAs = (f: PlayedForm, fighters: readonly Fighter[]): PlayedAs => ({
  scenario: f.pick.startsWith('c:') ? f.pick.slice(2) : '',
  scenarioName: f.pick.startsWith('n:') ? f.pick.slice(2) : f.pick === 'other' ? f.other.trim() : '',
  attackerId: attackerOf(f.attackerId, fighters),
});

export type Played = Pick<BattleView['battle'], 'id' | 'scenario' | 'scenarioName' | 'attackerId'>;

/** What was played in a battle: the scenario set, else the one a leader released to it. `of`: that scenario, where it is one of the campaign's
    with rules to read. null where there is none, or none the reader may know. */
export function scenarioOf<T extends Named>(b: Played, scenarios: readonly T[]): { title: string; of?: T } | null {
  const known = scenarios.filter((s) => s.visibility === 'public');
  const set = known.find((s) => s.id === b.scenario);
  if (set) return { title: set.title, of: set };
  const name = b.scenarioName || (isId(b.scenario) ? '' : b.scenario);
  if (name) return { title: name };
  const here = known.find((s) => s.playedInBattle === b.id);
  return here ? { title: here.title, of: here } : null;
}

/** "Scenario: Surprise Attack – A attacked, B defended."; '' where nothing was set. */
export const playedLine = (title: string, attackerId: string | undefined, fighters: readonly Fighter[]) =>
  scenarioLine(
    title,
    fighters.find((f) => f.id === attackerId)?.name ?? '',
    fighters.map((f) => f.name),
  );

/** The form for what a battle says now. */
export const formOf = (b: Played): PlayedForm => ({
  ...(isId(b.scenario) ? { pick: `c:${b.scenario}`, other: '' } : pickName(b.scenarioName || b.scenario)),
  attackerId: b.attackerId ?? '',
});
