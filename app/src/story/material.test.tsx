/* "Story material" (C6) as a player without a leader's rights gets it: a file made on the device of what the save tells and what everybody of
   the campaign reads – nothing sealed, nothing of the leaders. Against the stand-in server (sync/fakeSync.ts). */
import * as core from '@mordheim/core';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

const E1 = '11111111-1111-4111-8111-111111111111';
const ctx = (s: core.WarbandState) => core.ctxOf(data, s);

beforeAll(loadScreens, SCREENS_MS);
beforeAll(polyfillDialog);
beforeAll(async () => {
  await import('./Story.tsx');
  await import('./material.ts');
}, SCREENS_MS);
const clear = async () => {
  await db.warbands.clear();
  await db.meta.clear();
  await db.outbox.clear();
};
beforeEach(clear);
afterEach(async () => {
  cleanup();
  stopSync();
  resetSession();
  localStorage.clear();
  vi.restoreAllMocks();
  await clear();
});

/** Kai's Penitents after one battle against Ben's Skrittle: Otto fell, Ulrich has a profile. Kai is a player. */
async function played() {
  let st: core.WarbandState = { ...sampleSave(), name: 'Penitents' };
  st = { ...st, campaign: { ...st.campaign, on: true, round: 1, districts: {} } };
  const [ulrich, otto] = st.models.map((m) => m.uid) as [number, number];
  st = core.setModelName(ctx(st), ulrich, 'Ulrich');
  st = core.setModelName(ctx(st), otto, 'Otto');
  st = core.setProfile(ctx(st), ulrich, { name_de: 'Ulrich der Graue', voice: 'few words' });
  st = core.addBattle(ctx(st), { round: 1, outcome: 'Victory' });
  st = core.addCasualty(ctx(st), {
    victim: { uid: otto, name: 'Otto' },
    attacker: { name: 'Skritch', wb: 'skaven' },
    battleId: (st.campaign!.battles as { id: number }[])[0]!.id,
  } as core.CasualtyInput);
  const fell = st.campaign!.casualties!.at(-1)!.id;
  st = core.addCasualty(ctx(st), {
    victim: { uid: null, name: 'Grot', wb: 'skaven' },
    attacker: { uid: ulrich, name: 'Ulrich' },
    battleId: (st.campaign!.battles as { id: number }[])[0]!.id,
  } as core.CasualtyInput);
  st = core.injure(ctx(st), otto, { hero: { code: '11-15' } }, { casualtyId: fell });

  const me = { ...KAI, totp: false };
  const srv = createFakeSync({
    me: { id: KAI.id, username: KAI.username, displayName: KAI.displayName },
    totals: (save) => core.stageTotals(ctx(readSave(data, save)!)),
    wbName: (wb) => data.WARBANDS[wb]?.name ?? wb,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (srv.state.down) throw new TypeError('Failed to fetch');
      const url = new URL(String(input), 'http://localhost/');
      const path = url.pathname.replace(/^\/api\/v1/, '');
      if (path === '/auth/me')
        return new Response(JSON.stringify({ user: me, pending: false }), {
          headers: { 'content-type': 'application/json' },
        });
      return srv.handle(
        init?.method ?? 'GET',
        path,
        url.searchParams,
        init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
      );
    }),
  );
  signedIn({ stage: 'full', user: me });
  const c = srv.addCampaign({
    name: 'The Hel Fenn Campaign',
    role: 'player',
    others: [
      { player: 'Anna', data: core.writeSave(ctx(st)) },
      { player: 'Ben', data: core.writeSave(ctx({ ...sampleSave(), name: 'Skrittle' })) },
    ],
  });
  const b = srv.addBattle(c.id, { title: 'The ferry' });
  const [own, other] = b.participants.map((p) => p.warbandId) as [string, string];
  c.enrolments.find((e) => e.warbandId === own)!.playerId = KAI.id;
  srv.entryElsewhere(b.id, { id: E1, turn: 3, kind: 'event', author: 'Ben', payload: { text: 'The gate falls.' } });
  b.status = 'closed';
  b.closedAt = '2026-10-04T13:00:00.000Z';
  const next = srv.addBattle(c.id, { title: 'The mill', round: 2 });
  const him = [{ warbandId: own, uid: ulrich, name: 'Ulrich' }];
  const note = (n: Partial<Parameters<typeof srv.noteFrom>[1]> & { author: string; text: string; for?: string }) => {
    const { for: warbandId, ...rest } = n;
    return Object.assign(srv.noteFrom(c.id, { battleId: b.id, mentions: him, ...rest }), warbandId && { warbandId });
  };
  note({ author: 'Kai', text: 'Warrior of the battle: Ulrich.', tag: 'mvp', for: own, kind: 'scene' });
  Object.assign(
    note({ author: 'Kai', text: 'The moment to remember: The gate falls.', tag: 'memory', for: own, mentions: [] }),
    { protocolEntryId: E1 },
  );
  note({ author: 'Ben', text: 'Mood in camp: ANOTHER-CAMP.', tag: 'mood', for: other, mentions: [] });
  note({ author: 'Ben', text: 'Ulrich spat in the river.', kind: 'scene', turn: 2 });
  note({ author: 'Ben', text: 'NOT-ABOUT-US.', mentions: [] });
  note({ author: 'Ben', text: 'SEALED-BY-BEN: we go for Ulrich.', battleId: next.id, visibility: 'sealed' });
  Object.assign(
    note({ author: 'Kai', text: 'MY-OWN-SEALED: Ulrich waits at the mill.', battleId: next.id, visibility: 'sealed' }),
    { authorId: KAI.id },
  );
  note({ author: 'Anna', text: 'LEADER-ONLY: Ulrich will be betrayed.', visibility: 'leader' });
  const now = '2026-10-05T10:00:00.000Z';
  const keep = (campaignId?: string) =>
    db.warbands.add({
      id: own,
      name: 'Penitents',
      wb: st.wb as string,
      wbName: data.WARBANDS[st.wb as string]!.name,
      state: st,
      format: core.FORMAT,
      createdAt: now,
      updatedAt: now,
      ...(campaignId ? { campaignId } : {}),
    });
  return { srv, c, own, keep };
}

/** Opens the story page, taps the button and reads the file it saves. */
async function download(own: string) {
  const files: { name: string; blob: Blob }[] = [];
  let last: Blob;
  URL.createObjectURL = (b: Blob | MediaSource) => {
    last = b as Blob;
    return 'blob:material';
  };
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    files.push({ name: this.download, blob: last });
  });
  render(
    <MemoryRouter initialEntries={[`/warbands/${own}/story`]}>
      <AppRoutes />
    </MemoryRouter>,
  );
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Story material (.md)' }));
  const said = (await screen.findByText(/^Saved as a \.md file\./)).textContent;
  expect(files.map((f) => f.name)).toEqual(['penitents-story-material.md']);
  return { md: await files[0]!.blob.text(), said };
}

describe('story material', () => {
  it('a player gets the lives of his warriors, the dead, his debriefs, the public notes about them and the profiles', async () => {
    const t = await played();
    await t.keep(t.c.id);
    const { md, said } = await download(t.own);
    expect(said).toBe('Saved as a .md file.');
    expect([...md.matchAll(/^## (.+)$/gm)].map((m) => m[1])).toEqual([
      'The warband',
      'Their lives',
      'The fallen',
      'After the battles',
      'Notes that name them',
      'Profiles',
    ]);
    expect(md).toContain('in the campaign “The Hel Fenn Campaign”, after battle 1.');
    expect(md).toMatch(/\*\*Ulrich\*\*\n\n- Battle 1: .*Grot/);
    expect(md).toMatch(/- Otto \(.+\) fell.* Slain by Skritch\./);
    expect(md).toContain(
      '### Battle 1 · The ferry\n\n- Warrior of the battle: Ulrich\n- The moment to remember: turn 3 – The gate falls\n',
    );
    expect(md).toContain('- Scene (Battle 1, Ben) (with Ulrich): Ulrich spat in the river.');
    expect(md).toContain('**Ulrich**\n\n- Name (German): Ulrich der Graue\n- How he speaks: few words');
  });

  it('nothing sealed, nothing of the leaders, nothing that is not about his warband', async () => {
    const t = await played();
    await t.keep(t.c.id);
    const { md } = await download(t.own);
    for (const out of ['SEALED-BY-BEN', 'MY-OWN-SEALED', 'LEADER-ONLY', 'ANOTHER-CAMP', 'NOT-ABOUT-US'])
      expect(md).not.toContain(out);
  });

  it('without a connection it is made of what the device has, and says so', async () => {
    const t = await played();
    await t.keep(t.c.id);
    t.srv.state.down = true;
    const { md, said } = await download(t.own);
    expect(said).toContain('The campaign could not be reached');
    expect(md).toMatch(/- Otto \(.+\) fell/);
    expect(md).not.toContain('After the battles');
  });

  it('a warband of no campaign has it too', async () => {
    const t = await played();
    await t.keep();
    const { md, said } = await download(t.own);
    expect(said).toBe('Saved as a .md file.');
    expect(md).not.toContain('in the campaign');
    expect(md).toContain('## Their lives');
  });
});
