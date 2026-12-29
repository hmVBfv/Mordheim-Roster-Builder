/* What the aftermath shows of what the save holds: the dice as they were rolled, the origin of a find in words, and the chance of a rare item
   with what the warband adds to the roll. */
import * as core from '@mordheim/core';
import type { WarbandState } from '@mordheim/core';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { BattleView } from '../battle/api.ts';
import { rareItems } from '../roster/equipment.ts';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { BalanceTables } from './BalanceStep.tsx';
import { EquipmentStep, RareStep } from './BuyingSteps.tsx';
import { Steps } from './Steps.tsx';
import { takeOverBattle } from './takeover.ts';
import { aftermathView, rollHireCasualty } from './view.ts';

beforeAll(polyfillDialog);
afterEach(() => cleanup());

const ME = 'w-me',
  T = '2026-10-05T20:00:00.000Z';
const battle = (): BattleView =>
  ({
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
        warbandId: ME,
        name: 'Us',
        wbType: 'merc',
        wbName: 'Mercenaries',
        playerId: 'u1',
        player: 'Kai',
        outcome: 'victory',
        revBefore: 1,
      },
    ],
  }) as BattleView;
const ctxOf = (s: WarbandState) => core.ctxOf(data, s);
const base = () => core.openLedger(ctxOf(takeOverBattle(data, sampleSave(), battle(), ME, '2026-10-05')));
const view = (s: WarbandState) => aftermathView(data, s, 'b-1')!;
const casualty = (s: WarbandState, uid: number | null, name: string, hireUid?: string): WarbandState =>
  core.addCasualty(ctxOf(s), {
    battleId: view(s).local.id,
    victim: { uid, name, wb: s.wb ?? '', ...(hireUid ? { hireUid } : {}) },
  });

describe('the casualty table shows what was rolled', () => {
  const table = (s: WarbandState) =>
    render(
      <MemoryRouter>
        <Steps
          a={view(s)}
          data={data}
          wid={ME}
          acts={{ ctx: ctxOf(s), underdog: null, edit: () => undefined, roll: () => undefined }}
          opened={null}
          onOpen={() => undefined}
        />
      </MemoryRouter>,
    );
  const cells = (name: string) =>
    within(screen.getByRole('table', { name: 'Your casualties' }))
      .getByText(name, { exact: false, selector: 'th' })
      .closest('tr')!
      .querySelectorAll('td');

  it('the D66 of a Hero, the D6 of a Henchman and of a Hired Sword – not the row of the chart', () => {
    let s = base();
    const hero = s.models.find((m) => core.isHeroModel(ctxOf(s), m))!;
    const hench = s.models.find((m) => !core.isHeroModel(ctxOf(s), m))!;
    s = core.hireHS(ctxOf(s), 'halfling', 'hs1');
    const hire = s.hired!.at(-1)!;
    s = casualty(s, hero.uid, 'Hero');
    s = casualty(s, hench.uid, 'Hench');
    s = casualty(s, null, 'Scout', hire.uid);
    s = core.injure(ctxOf(s), hero.uid, { hero: { code: '41-55', dice: 44 } });
    s = core.injure(ctxOf(s), hench.uid, { d6: 2, member: 0 });
    const hired = s.campaign!.casualties!.find((c) => c.victim.hireUid === hire.uid)!;
    s = rollHireCasualty(data, ctxOf(s), hired.id, 5);
    table(s);
    const [heroName, henchName] = view(s).casualties.map((c) => c.name);
    expect(cells(heroName!)[0]!.textContent).toBe('44');
    expect(cells(henchName!)[0]!.textContent).toBe('2');
    expect(cells('Scout')[0]!.textContent).toBe('5');
    // "Dead" once: the meaning is left out where it only says the result again
    expect(cells(henchName!)[1]!.textContent).toBe('Dead');
  });

  it('a record from before the dice were kept shows the row of the chart', () => {
    let s = base();
    const hero = s.models.find((m) => core.isHeroModel(ctxOf(s), m))!;
    s = casualty(s, hero.uid, 'Hero');
    s = core.injure(ctxOf(s), hero.uid, { hero: { code: '41-55' } });
    table(s);
    expect(cells(view(s).casualties[0]!.name)[0]!.textContent).toBe('41-55');
  });
});

describe('where a find came from, in words', () => {
  // every origin core writes on a find or on an item of the stash (grep `source` in core/src/campaign)
  const ORIGINS: [string, string][] = [
    ['explore', 'Exploration'],
    ['wyrdstone', 'Wyrdstone sale'],
    ['upkeep', 'Upkeep'],
    ['gatefee', 'Gate fee'],
    ['scenario', 'Scenario'],
    ['captive', 'Captive'],
    ['district:marketsquare', 'Market Square'],
    ['location:3 3', 'Place: '],
    ['duty:anything', 'Warband duty'],
    ['effect-roll:x', 'Lasting effect'],
    ['effect-end:1', 'Lasting effect'],
    ['something-new:1', 'Other'],
  ];

  it('in the balance of the round', () => {
    const summary = core.postBattleSummary(ctxOf(base()), 1);
    render(
      <BalanceTables
        data={data}
        r={{
          ...summary,
          finds: ORIGINS.map(([source], i) => ({ id: i + 1, kind: 'note' as const, source, text: `find ${i}` })),
        }}
      />,
    );
    const t = screen.getByRole('table', { name: 'What the round brought, with its origin' });
    ORIGINS.forEach(([source, words], i) => {
      const cell = within(t).getByText(`find ${i}`).closest('tr')!.querySelectorAll('td')[1]!;
      expect(cell.textContent, source).toContain(words);
      expect(cell.textContent, source).not.toContain(source);
    });
  });

  it('in the stash', () => {
    const s = {
      ...base(),
      stash: {
        wyrd: 0,
        gold: null,
        items: ORIGINS.map(([source]) => ({ name: 'Dolch', qty: 1, source })),
      },
    } as WarbandState;
    render(
      <MemoryRouter>
        <EquipmentStep ctx={ctxOf(s)} rosterLink="/r" tradeLink="/t" />
      </MemoryRouter>,
    );
    const rows = within(screen.getByRole('table', { name: 'In the stash' }))
      .getAllByRole('row')
      .slice(1);
    ORIGINS.forEach(([source, words], i) => expect(rows[i]!.textContent, source).toContain(words));
  });
});

describe('the list of rare items counts what the warband adds to the roll', () => {
  function Harness({ s0 }: { s0: WarbandState }) {
    const [s] = useState(s0);
    return (
      <MemoryRouter>
        <RareStep a={view(s)} ctx={ctxOf(s)} tradeLink="/t" edit={() => undefined} />
      </MemoryRouter>
    );
  }

  it('the Market Square and "Other modifiers" change every chance in the list, not only the one of the chosen item', async () => {
    const user = userEvent.setup();
    const s = { ...base(), campaign: { ...base().campaign, districts: { marketsquare: 'control' } } } as WarbandState;
    render(<Harness s0={s} />);
    await user.click(screen.getByRole('button', { name: 'Search for a rare item' }));
    const dlg = screen.getByRole('dialog', { hidden: true });
    const items = rareItems(ctxOf(s));
    const check = (bonus: number) => {
      const rows = within(dlg)
        .getAllByRole('button', { hidden: true })
        .filter((b) => b.className.includes('rareRow'));
      expect(rows.length).toBeGreaterThan(10);
      for (const row of rows) {
        const it = items.find(
          (x) => row.textContent!.startsWith(x.name) && row.textContent!.includes(`Rare ${x.rarity}`),
        )!;
        expect(row.textContent, it.name).toContain(`${Math.round(core.chance2d6(it.rarity - bonus) * 100)} %`);
      }
    };
    check(2);
    await user.type(within(dlg).getByLabelText(/Other modifiers/), '1');
    check(3);
  });
});
