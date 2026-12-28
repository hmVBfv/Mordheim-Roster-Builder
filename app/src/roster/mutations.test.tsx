/* Reports #279 and #280: what a warrior's mutations are stands in his closed row and on the Overview tab, and what they change for good
   stands in his profile, green where it is better and red where it is worse. */
import * as core from '@mordheim/core';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { data } from '../test/data.ts';
import { Detail } from './Detail.tsx';
import { createWarband, rosterView, unitRow } from './view.ts';

const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
afterEach(cleanup);

function warrior(wb: string, unit: string, mut: string[]) {
  let s = createWarband(data, wb, null, '');
  s = core.addUnit(ctx(s), unit);
  for (const nm of new Set(mut))
    s = core.setMutationCount(ctx(s), s.models[0]!.uid, nm, mut.filter((x) => x === nm).length);
  return rosterView(data, s).heroes[0]!;
}
const cell = (u: ReturnType<typeof warrior>, key: string) => u.stats.find((c) => c.key === key)!;

describe('a warrior with mutations', () => {
  it('has what they give in his profile: green where better, red where worse', () => {
    const m = warrior('possessed', 'mut', ['Große Klaue', 'Gespaltene Hufe']);
    expect(cell(m, 'M')).toMatchObject({ value: '5', tone: 'better' });
    expect(cell(m, 'A')).toMatchObject({ value: '1+1', tone: 'better' });
    expect(cell(m, 'T').tone).toBeUndefined();
    const t = warrior('carnival', 'tainted', ['Aufgeblähte Fäulnis']);
    expect(cell(t, 'M')).toMatchObject({ value: '3', tone: 'worse' });
    expect(cell(t, 'T')).toMatchObject({ value: '4', tone: 'better' });
    expect(cell(t, 'W')).toMatchObject({ value: '2', tone: 'better' });
  });

  it('names them first on the closed row', () => {
    const u = warrior('possessed', 'mut', ['Große Klaue', 'Gespaltene Hufe', 'Gespaltene Hufe']);
    expect(unitRow(u).carries.startsWith('Great Claw · Cloven Hooves ×2 · ')).toBe(true);
  });

  it('shows them on the Overview tab of a phone, and only once where every section is open', () => {
    const u = warrior('possessed', 'mut', ['Große Klaue']);
    const show = (tab?: 'overview') =>
      render(
        <MemoryRouter>
          <Detail u={u} tab={tab} />
        </MemoryRouter>,
      );
    show('overview');
    const sec = screen.getByRole('heading', { name: 'Mutations' }).parentElement!;
    expect(within(sec).getByText('Great Claw')).toBeTruthy();
    cleanup();
    show();
    expect(screen.getAllByRole('heading', { name: 'Mutations' })).toHaveLength(1);
  });

  it('calls a Tainted One’s gifts Blessings of Nurgle', () => {
    const u = warrior('carnival', 'tainted', ['Mal des Nurgle']);
    render(
      <MemoryRouter>
        <Detail u={u} tab="overview" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Blessings of Nurgle' })).toBeTruthy();
  });

  it('shows the Mark’s gift to the Chieftain the same way', () => {
    let s = createWarband(data, 'maraudersofchaos', null, '');
    s = core.addUnit(ctx(s), 'chieftain');
    s = core.setMark(ctx(s), 'crow');
    s = core.setCaster(ctx(s), s.models[0]!.uid, true);
    const u = rosterView(data, s).heroes[0]!;
    expect(cell(u, 'T').tone).toBe('better');
    expect(unitRow(u).carries).toContain('Blessing of Onogal');
    render(
      <MemoryRouter>
        <Detail u={u} tab="overview" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Mark of Chaos' })).toBeTruthy();
  });
});

describe('a district that gives the leader Leadership', () => {
  it('shows his Ld better and names the statue, for him alone', () => {
    let s = createWarband(data, 'merc', null, '');
    for (const u of ['capt', 'champ']) s = core.addUnit(ctx(s), u);
    s = { ...s, campaign: { on: true, round: 0, districts: { statuegotthard: 'control' } } };
    const [leader, other] = rosterView(data, s).heroes;
    expect(leader!.leader).toBe(true);
    expect(cell(leader!, 'Ld').tone).toBe('better');
    expect(leader!.giftChanges).toEqual([{ label: 'Statue of Count Gotthard', change: 'Ld +1' }]);
    expect(cell(other!, 'Ld').tone).toBeUndefined();
    expect(other!.giftChanges).toEqual([]);
  });
});
