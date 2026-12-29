/* What is rolled before the next battle, on the roster (Rob, 28.12.2026). */
import * as core from '@mordheim/core';
import type { WarbandState } from '@mordheim/core';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { data } from '../test/data.ts';
import { BeforeBattle } from './BeforeBattle.tsx';

afterEach(cleanup);
const ctx = (s: WarbandState) => core.ctxOf(data, s);

/** A Captain (Johann) with an Old Battle Wound and Nurgle's Rot, in a campaign before its first battle. */
function sick(): { s: WarbandState; uid: number } {
  let s = core.newWarband(data, 'merc');
  s = core.addUnit(ctx(s), 'capt');
  s = core.setCampaignOn(ctx(s), true);
  const uid = s.models[0]!.uid;
  s = core.setModelName(ctx(s), uid, 'Johann');
  s = core.addEffect(ctx(s), { kind: 'model', uid }, { key: 'nurgles-rot' });
  s = structuredClone(s) as WarbandState;
  s.models[0]!.inj = [{ code: '32', name: 'Old Battle Wound' }];
  return { s, uid };
}

function Host({ start, free, onState }: { start: WarbandState; free: boolean; onState?: (s: WarbandState) => void }) {
  const [s, setS] = useState(start);
  return (
    <BeforeBattle
      free={free}
      acts={{
        ctx: ctx(s),
        edit: (action) => {
          const next = action(ctx(s));
          setS(next);
          onState?.(next);
        },
      }}
    />
  );
}

const titles = () => [...document.querySelectorAll('legend')].map((l) => l.textContent);

describe('before the next battle', () => {
  it('asks for the test that can take him first, then for the wound, and keeps him out on a 1', async () => {
    const { s } = sick();
    let last = s;
    render(<Host start={s} free={false} onState={(n) => (last = n)} />);
    expect(screen.getByText(/Before the next battle · 2 rolls/)).toBeTruthy();
    expect(titles()).toEqual(["Nurgle's Rot: Johann", 'Old Battle Wound: Johann']);
    const dice = screen.getAllByRole('textbox', { name: 'D6' });
    await userEvent.type(dice[1]!, '1');
    await userEvent.click(screen.getAllByRole('button', { name: 'Settle it' })[1]!);
    expect(last.models[0]!.miss).toBe(1);
    expect(screen.getByText(/rolled 1: Johann cannot fight/)).toBeTruthy();
    expect(titles()).toEqual(["Nurgle's Rot: Johann"]);
    await userEvent.click(screen.getByRole('button', { name: 'Take it back' }));
    expect(last.models[0]!.miss).toBe(0);
  });

  it('rolls once without a campaign, and again after "Next battle" (#296)', async () => {
    const { s } = sick();
    let last = s;
    render(<Host start={s} free onState={(n) => (last = n)} />);
    expect(screen.queryByRole('button', { name: 'Next battle – roll again' })).toBeNull();
    await userEvent.type(screen.getAllByRole('textbox', { name: 'D6' })[1]!, '1');
    await userEvent.click(screen.getAllByRole('button', { name: 'Settle it' })[1]!);
    expect(titles()).toEqual(["Nurgle's Rot: Johann"]);
    expect(screen.getByText(/rolled 1: Johann cannot fight/)).toBeTruthy();
    expect(last.models[0]!.miss).toBe(1);
    await userEvent.type(screen.getByRole('textbox', { name: 'D6' }), '1');
    await userEvent.click(screen.getByRole('button', { name: 'Settle it' }));
    expect(titles()).toEqual([]);
    expect(screen.getByText('Before a battle · ✓ rolled for this battle')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Next battle – roll again' }));
    expect(titles()).toEqual(["Nurgle's Rot: Johann", 'Old Battle Wound: Johann']);
    expect(last.models[0]!.miss).toBe(0);
    expect(screen.queryByText(/rolled 1: Johann/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next battle – roll again' })).toBeNull();
  });

  it('is not there for a warband with nothing to roll', () => {
    const s = core.addUnit(ctx(core.newWarband(data, 'merc')), 'capt');
    const { container } = render(<Host start={s} free={false} />);
    expect(container.childElementCount).toBe(0);
  });
});
