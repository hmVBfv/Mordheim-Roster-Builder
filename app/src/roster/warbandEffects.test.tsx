/* What lies on the whole warband (Rob, 27.12.2026): its curses and standing advantages stand under the figures of the roster's head; an
   advantage that is one Hero's stands on his card too. */
import * as core from '@mordheim/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/App.tsx';
import { db } from '../db/db.ts';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { advantageViews } from './advantages.ts';
import { Detail } from './Detail.tsx';
import { rosterView } from './view.ts';

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
beforeEach(() => db.warbands.clear());
afterEach(cleanup);

const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
const captain = (s: core.WarbandState) => rosterView(data, s).heroes[0]!;
const curse = (s: core.WarbandState) => core.addEffect(ctx(s), { kind: 'warband' }, { key: 'gingerbread-curse' });
const withPerks = (s: core.WarbandState, ...perks: Partial<core.Perk>[]): core.WarbandState => ({
  ...s,
  campaign: {
    ...s.campaign,
    perks: perks.map((p) => ({ id: 'catacombs-entrance', text: 'Re-roll one die.', round: 2, key: '6 6 6 6 6', ...p })),
  },
});
const MANUAL = { id: 'combat-manual', text: 'He may choose Combat skills.', round: 3, key: '5 5 5 5 5 5' };
const STRAGGLER = { id: 'straggler', text: 'Roll one die more.', round: 1, key: '4 4' };

async function open(s: core.WarbandState) {
  const NOW = '2026-12-28T10:00:00.000Z';
  await db.warbands.add({
    id: 'w1',
    name: s.name ?? '',
    wb: s.wb as string,
    wbName: data.WARBANDS[s.wb as string]!.name,
    state: s,
    format: core.FORMAT,
    createdAt: NOW,
    updatedAt: NOW,
  });
  render(
    <MemoryRouter initialEntries={['/warbands/w1']}>
      <AppRoutes />
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { level: 1, name: s.name });
}
const marks = () => screen.getByLabelText('Warband effects and advantages');
const chips = () => [...marks().querySelectorAll('summary > span > span')].map((e) => e.textContent);
const card = () => screen.queryByText('Warband effects', { selector: 'summary' });

describe('the head of the roster', () => {
  it('names a curse and the advantages before the first warrior, those used up last', async () => {
    const s = curse(sampleSave());
    await open(withPerks(s, { ...STRAGGLER, used: true }, {}));
    expect(chips()).toEqual(['Curse of the hag', 'Entrance to the Catacombs', "The straggler's insight (used)"]);
    const heroes = screen.getByRole('heading', { level: 2, name: 'Heroes' });
    expect(marks().compareDocumentPosition(heroes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card()).toBeNull();
  });

  it('opens their words with a tap: rule, where it comes from and whose it is', async () => {
    const s = curse(sampleSave());
    const hero = captain(s);
    await open(withPerks(s, { ...MANUAL, uid: hero.uid }));
    expect(marks().hasAttribute('open')).toBe(false);
    await userEvent.click(marks().querySelector('summary')!);
    expect(marks().hasAttribute('open')).toBe(true);
    const row = within(within(marks()).getByRole('list', { name: 'Standing advantages' })).getByRole('listitem');
    expect(row.textContent).toContain('He may choose Combat skills.');
    expect(row.textContent).toContain(`${hero.name} · Fighting arena, battle 3`);
    // how an advantage goes is the business of the steps after a battle
    expect(within(row).queryByRole('button')).toBeNull();
  });

  it('takes a curse off, with Undo; the last one brings back the card at the end', async () => {
    const s = curse(sampleSave());
    await open(s);
    await userEvent.click(within(marks()).getByRole('button', { name: 'Remove Curse of the hag', hidden: true }));
    await waitFor(() => expect(screen.queryByLabelText('Warband effects and advantages')).toBeNull());
    expect(card()).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(chips()).toEqual(['Curse of the hag']));
  });

  it('is as it was for a warband with neither: only the folded card at the end', async () => {
    await open(sampleSave());
    expect(screen.queryByLabelText('Warband effects and advantages')).toBeNull();
    expect(card()!.closest('details')!.hasAttribute('open')).toBe(false);
  });

  it('says the same thing twice once, with its number', async () => {
    await open(withPerks(sampleSave(), { ...STRAGGLER, used: true }, { ...STRAGGLER, round: 4, used: true }));
    expect(chips()).toEqual(["The straggler's insight (used) ×2"]);
  });
});

describe('an advantage of one Hero', () => {
  const show = (s: core.WarbandState, i: number, tab: 'overview' | 'skills') =>
    render(
      <MemoryRouter>
        <Detail u={rosterView(data, s).heroes[i]!} tab={tab} />
      </MemoryRouter>,
    );
  const his = () => {
    const s = sampleSave();
    return withPerks(s, { ...MANUAL, uid: captain(s).uid }, {});
  };

  it.each(['overview', 'skills'] as const)('stands on his card, to be read (%s)', async (tab) => {
    show(his(), 0, tab);
    const list = screen.getByRole('list', { name: /^Standing advantages of/ });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    await userEvent.click(within(list).getByRole('button', { name: 'Combat manual' }));
    expect(screen.getByRole('tooltip').textContent).toContain('He may choose Combat skills.');
    expect(within(list).getAllByRole('button')).toHaveLength(1);
  });

  it('does not stand on the card of another', () => {
    show(his(), 1, 'skills');
    expect(screen.queryByRole('list', { name: /^Standing advantages of/ })).toBeNull();
  });

  it('says so when its Hero has left the warband', () => {
    const [a] = advantageViews(ctx(withPerks(sampleSave(), { ...MANUAL, uid: 999999 })));
    expect(a).toMatchObject({ hero: null, heroGone: true });
  });
});

describe('the name of an advantage', () => {
  it('is not said again as the place it comes from', () => {
    const [a, b] = advantageViews(ctx(withPerks(sampleSave(), {}, MANUAL)));
    expect(a!.from).toBe('Battle 2');
    expect(b!.from).toBe('Fighting arena, battle 3');
  });

  it('is known for every one the places can give', () => {
    const ids = new Set<string>();
    const walk = (x: unknown): void => {
      if (Array.isArray(x)) x.forEach(walk);
      else if (x && typeof x === 'object') {
        if ('perk' in x) ids.add(String(x.perk));
        Object.values(x).forEach(walk);
      }
    };
    walk(data.PB_LOCATION_RULES);
    expect(ids.size).toBe(9);
    const named = advantageViews(ctx(withPerks(sampleSave(), ...[...ids].map((id) => ({ id, key: 'none' })))));
    expect(named.map((a) => a.name)).not.toContain('Standing advantage');
    expect(new Set(named.map((a) => a.name)).size).toBe(9);
  });

  it('falls back to the place it was found at', () => {
    const [a] = advantageViews(ctx(withPerks(sampleSave(), { id: 'new-one', key: '6 6 6 6' })));
    expect(a!.name).toBe('Catacombs');
  });
});
