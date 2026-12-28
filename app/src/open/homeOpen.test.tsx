/* "Open for you" on Home and what it costs: Home is part of the first load, so the rules it needs for "Advance ready" are asked for only when
   there is a warband to ask about, and Home goes on without them. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FORMAT, ctxOf, writeSave } from '@mordheim/core';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSession, signedIn } from '../account/session.ts';
import { ME as KAI } from '../account/testServer.ts';
import { db } from '../db/db.ts';
import { newId } from '../db/ids.ts';
import { createFakeSync } from '../sync/fakeSync.ts';
import type * as GameData from '../game/gameData.ts';
import { data, sampleSave } from '../test/data.ts';
import { HomeOpen } from './HomeOpen.tsx';

const rules = vi.hoisted(() => ({ fail: false, asked: 0 }));
vi.mock('../game/gameData.ts', async (original) => {
  const real = await original<typeof GameData>();
  return {
    loadGameData: () => {
      rules.asked++;
      return rules.fail ? Promise.reject(new Error('offline')) : real.loadGameData();
    },
  };
});

const clear = async () => {
  await db.warbands.clear();
  await db.meta.clear();
  await db.outbox.clear();
};
beforeEach(async () => {
  rules.fail = false;
  rules.asked = 0;
  await clear();
});
afterEach(async () => {
  cleanup();
  resetSession();
  await clear();
});

/** Kai's sample warband, with advances still to roll, entered in Kai's campaign (or not: `entered`). */
async function world(entered: boolean) {
  const srv = createFakeSync({
    me: { id: KAI.id, username: KAI.username, displayName: KAI.displayName },
    wbName: (wb) => data.WARBANDS[wb]?.name ?? wb,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost/');
      return srv.handle(
        init?.method ?? 'GET',
        url.pathname.replace(/^\/api\/v1/, ''),
        url.searchParams,
        init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
      );
    }),
  );
  signedIn({ stage: 'full', user: KAI });
  const c = srv.addCampaign({ name: 'The Hel Fenn Campaign', others: [] });
  const state = sampleSave();
  const id = newId();
  if (entered)
    await srv
      .handle('POST', `/campaigns/${c.id}/enrolments`, new URLSearchParams(), {
        warbandId: id,
        data: writeSave(ctxOf(data, state)),
      })
      .json();
  const at = '2026-10-05T10:00:00.000Z';
  await db.warbands.add({
    id,
    name: 'The Silver Caravan',
    wb: 'merc',
    wbName: 'Mercenaries',
    state,
    format: FORMAT,
    createdAt: at,
    updatedAt: at,
    syncedAt: at,
    serverRev: 1,
    draftSeq: null,
    ownerId: KAI.id,
    origin: 'save',
    ...(entered ? { campaignId: c.id } : {}),
  });
  render(
    <MemoryRouter>
      <HomeOpen me={KAI.id} />
    </MemoryRouter>,
  );
}

describe('"Open for you" on Home', () => {
  it('takes the rules on demand, not with the first load', () => {
    const source = readFileSync(join(import.meta.dirname, 'HomeOpen.tsx'), 'utf8');
    const atStart = [...source.matchAll(/^import (?!type )[^;]*? from '([^']+)';/gm)].map((m) => m[1]);
    expect(atStart).toContain('./items.ts'); // the pattern reads the imports
    expect(atStart.filter((f) => /aftermath\/|game\/gameData/.test(f!))).toEqual([]);
  });

  it('says “Advance ready” for an entered warband with an advance to roll', async () => {
    await world(true);
    expect(await screen.findByText('Advance ready')).toBeTruthy();
  });

  it('does not ask for the rules where no warband of the player takes part', async () => {
    await world(false);
    expect(await screen.findByText(/^Enter a warband/)).toBeTruthy();
    expect(rules.asked).toBe(0);
  });

  it('goes without it when the rules cannot be loaded', async () => {
    rules.fail = true;
    const failed = vi.fn();
    window.addEventListener('unhandledrejection', failed);
    await world(true);
    await waitFor(() => expect(rules.asked).toBeGreaterThan(0));
    expect(await screen.findByRole('list', { name: 'Open for you' }).catch(() => null)).toBeNull();
    expect(screen.queryByText('Advance ready')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    window.removeEventListener('unhandledrejection', failed);
    expect(failed).not.toHaveBeenCalled();
  });
});
