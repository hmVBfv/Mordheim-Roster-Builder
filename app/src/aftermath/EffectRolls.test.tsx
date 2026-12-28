/* The rolls of lasting effects and drugs in the sequence after a battle (Rob, 27.12.2026). */
import * as core from '@mordheim/core';
import type { WarbandState } from '@mordheim/core';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { data, sampleSave } from '../test/data.ts';
import { DutiesStep } from './DutiesStep.tsx';
import { aftermathView, effectRollList } from './view.ts';
import { takeOverBattle } from './takeover.ts';
import type { BattleView } from '../battle/api.ts';

afterEach(cleanup);
const T = '2026-10-05T20:00:00.000Z';
const battle = {
  battle: {
    id: 'b-1',
    campaignId: 'c-1',
    round: 1,
    title: 'Ferry',
    scenario: '',
    district: '',
    status: 'closed',
    turn: 3,
    createdAt: T,
    updatedAt: T,
    closedAt: T,
  },
  seq: 1,
  entries: [],
  proposals: [],
  participants: [
    {
      warbandId: 'w-me',
      name: 'Us',
      wbType: 'merc',
      wbName: 'Mercenaries',
      playerId: 'u1',
      player: 'Kai',
      outcome: 'victory',
      revBefore: 1,
    },
  ],
} as BattleView;

function rotten(): { s: WarbandState; uid: number } {
  const taken = takeOverBattle(data, { ...sampleSave(), hired: [], dp: [] } as WarbandState, battle, 'w-me', T);
  const uid = taken.models[0]!.uid;
  return { s: core.addEffect(core.ctxOf(data, taken), { kind: 'model', uid }, { key: 'nurgles-rot' }), uid };
}

function Host({ start, onState }: { start: WarbandState; onState: (s: WarbandState) => void }) {
  const [s, setS] = useState(start);
  const view = aftermathView(data, s, 'b-1')!;
  return (
    <DutiesStep
      a={view}
      acts={{
        ctx: core.ctxOf(data, s),
        edit: (action) => {
          const next = action(core.ctxOf(data, s));
          setS(next);
          onState(next);
        },
      }}
    />
  );
}

describe('the roll for Nurgle’s Rot after a battle', () => {
  it('is a phase of its own for a warband without duties or hirelings', () => {
    const { s } = rotten();
    expect(aftermathView(data, s, 'b-1')!.steps.find((x) => x.key === 'duties')).toMatchObject({
      title: 'Lasting effects',
      summary: '0 of 1 effect rolls made',
    });
  });

  it('takes the D6 from the table, lowers Toughness on a fail and takes it back', async () => {
    const { s, uid } = rotten();
    let last = s;
    render(<Host start={s} onState={(n) => (last = n)} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'D6' }), '5');
    await userEvent.click(screen.getByRole('button', { name: 'Settle it' }));
    const toughness = (state: WarbandState) => {
      const hero = state.models.find((m) => m.uid === uid)!;
      return Number(core.effProfile(core.ctxOf(data, state), hero)!.T);
    };
    expect(toughness(last)).toBe(toughness(s) - 1);
    await userEvent.click(screen.getByRole('button', { name: 'Take it back' }));
    expect(core.effectTestsDue(core.ctxOf(data, last), 1)).toHaveLength(1);
  });
});

describe('the order of the rolls', () => {
  /** A Hero with a drug and an effect, a man of a henchman group and a second Hero, entered the other way round. */
  function many(): WarbandState {
    const save = { ...sampleSave(), hired: [], dp: [] } as unknown as WarbandState;
    const models = save.models.map((m) =>
      m.uid === 2 ? { ...m, eq: { ...m.eq, Alraunenwurzel: 1 } } : m.uid === 4 ? { ...m, qty: 2 } : m,
    );
    let s = takeOverBattle(data, { ...save, models }, battle, 'w-me', T);
    const add = (key: string, uid: number, man?: number) => {
      const target = { kind: 'model' as const, uid, ...(man == null ? {} : { man }) };
      s = core.addEffect(core.ctxOf(data, s), target, { key });
    };
    add('nurgles-rot', 4, 1);
    add('temple-of-skulls', 3);
    add('nurgles-rot', 2);
    return s;
  }
  const who = (s: WarbandState) =>
    effectRollList(data, s, 1).map((r) => {
      const t = (r.due?.target ?? r.done!.target) as core.EffectTarget;
      const uid = t.kind === 'model' ? t.uid : 0;
      return `${r.id.split(':')[0]} ${uid}`;
    });

  it('goes warrior by warrior as on the roster, Heroes first, a drug after his effects', () => {
    expect(who(many())).toEqual(['effect 2', 'drug 2', 'effect 3', 'effect 4']);
  });

  it('keeps a settled roll where it was', () => {
    let s = many();
    const before = who(s);
    const second = effectRollList(data, s, 1)[1]!;
    s = core.resolveEffectRoll(core.ctxOf(data, s), 1, second.id, { no: true });
    expect(who(s)).toEqual(before);
    expect(effectRollList(data, s, 1)[1]!.done).toBeDefined();
  });
});
