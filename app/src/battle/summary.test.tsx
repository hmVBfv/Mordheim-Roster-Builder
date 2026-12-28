/* The campaign's list of battles gained where, what, outcomes, casualties,
   numbers and day (server/src/battles.ts BattleSummary). A server from
   before, or a view kept on the device, sends none of them: the overview
   shows the battles all the same. */
import { ctxOf, stageTotals, writeSave } from '@mordheim/core';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { resetSession, signedIn } from '../account/session.ts';
import { ME as KAI } from '../account/testServer.ts';
import { AppRoutes } from '../app/App.tsx';
import { db } from '../db/db.ts';
import { readSave } from '../sync/engine.ts';
import { createFakeSync } from '../sync/fakeSync.ts';
import { stopSync } from '../sync/runner.ts';
import { data, sampleSave } from '../test/data.ts';
import { polyfillDialog } from '../test/dialog.ts';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
beforeEach(async () => {
  await db.meta.clear();
});
afterEach(async () => {
  cleanup();
  stopSync();
  resetSession();
  localStorage.clear();
  await db.meta.clear();
});

const NEW_FIELDS = ['district', 'scenario', 'outcomes', 'casualties', 'totals', 'playedAt'];

it('shows the battles of an answer without the new fields', async () => {
  const srv = createFakeSync({
    me: { id: KAI.id, username: KAI.username, displayName: KAI.displayName },
    totals: (save) => stageTotals(ctxOf(data, readSave(data, save)!)),
  });
  let stripped = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost/');
      const path = url.pathname.replace(/^\/api\/v1/, '');
      if (path === '/auth/me')
        return new Response(JSON.stringify({ user: KAI, pending: false }), {
          headers: { 'content-type': 'application/json' },
        });
      const res = await srv.handle(
        init?.method ?? 'GET',
        path,
        url.searchParams,
        init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
      );
      const answer = (await res.clone().json()) as { battles?: Record<string, unknown>[] };
      if (!answer.battles?.length) return res;
      for (const b of answer.battles) for (const f of NEW_FIELDS) delete b[f];
      stripped += answer.battles.length;
      return new Response(JSON.stringify(answer), { status: res.status, headers: res.headers });
    }),
  );
  signedIn({ stage: 'full', user: KAI });
  const c = srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    role: 'player',
    others: [{ player: 'Anna', data: writeSave(ctxOf(data, sampleSave())) }],
  });
  srv.addBattle(c.id, { title: 'Hel Fenn ferry' });
  srv.addBattle(c.id, { title: 'The mill' }).status = 'closed';

  render(
    <MemoryRouter initialEntries={[`/campaign/${c.id}`]}>
      <AppRoutes />
    </MemoryRouter>,
  );

  expect(await screen.findByText('Battle 1 · Hel Fenn ferry')).toBeTruthy();
  expect(screen.getByText('Battle 1 · The mill')).toBeTruthy();
  expect(stripped).toBeGreaterThan(0);
});
