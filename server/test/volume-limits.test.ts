/* How much text one account or one campaign may keep in the lists the server
   answers in one piece: a count of entries alone does not bound the answer.
   Each test was written to fail before its fix. */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadMigrations, migrate } from '../src/migrations.ts';
import { openDb } from '../src/db.ts';
import { startAccounts } from './accounts-helpers.ts';
import { clock } from './helpers.ts';

const SAVE = JSON.parse(
  readFileSync(new URL('../../app/e2e/fixtures/silver-caravan.json', import.meta.url), 'utf8'),
) as Record<string, unknown>;
const LONG = 'a'.repeat(2000);
const skills = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `s${i}`, text: LONG }));
/** About 2.4 MB of opponent profiles. */
const profiles = (n = 30) =>
  Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, name: 'x', profile: {}, skills: skills(n) }));
/** About 2.4 MB of scenario NPCs. */
const npcs = () =>
  Array.from({ length: 30 }, (_, i) => ({ id: randomUUID(), name: `n${i}`, profile: {}, skills: skills(40) }));

async function world() {
  const s = await startAccounts();
  const u = { anna: await s.user('anna', { totp: true }), kai: await s.user('kai') };
  const as = (x: { session: () => string }) => {
    const token = x.session();
    return (method: 'GET' | 'PUT' | 'POST' | 'DELETE', url: string, body?: unknown) =>
      s.call({ method, url: `/api/v1${url}`, body: body ?? (method === 'GET' ? undefined : {}), token });
  };
  const anna = as(u.anna),
    kai = as(u.kai);
  const cid = ((await anna('POST', '/campaigns', { name: 'The Long Campaign' })).json() as { campaign: { id: string } })
    .campaign.id;
  await anna('PUT', `/campaigns/${cid}/members/${u.kai.id}`, { role: 'player' });
  return { s, u, anna, kai, cid };
}

/** Writes entries until one is refused; how many went in, and the refusal. */
async function fill(write: (i: number) => Promise<{ statusCode: number; json: () => unknown }>, most: number) {
  for (let i = 0; i < most; i++) {
    const r = await write(i);
    if (r.statusCode >= 400)
      return { written: i, status: r.statusCode, body: r.json() as { error: string; problem?: string } };
  }
  return { written: most, status: 200, body: { error: '' } };
}
const full = { status: 400, body: { error: 'invalid', problem: expect.stringMatching(/MB/) } };

describe('the Library of one account', () => {
  const group = () => ({ kind: 'group', name: 'g', body: { profiles: profiles() } });

  it('holds 16 MB, however few entries that is; a smaller rewrite of one still goes in', async () => {
    const { kai } = await world();
    const ids: string[] = [];
    const r = await fill((i) => kai('PUT', `/library/${(ids[i] = randomUUID())}`, group()), 12);
    expect(r).toMatchObject(full);
    expect(r.written).toBe(6);
    const item = ((await kai('GET', '/library')).json() as { items: { id: string; seq: number }[] }).items.find(
      (x) => x.id === ids[0],
    )!;
    expect(
      (
        await kai('PUT', `/library/${item.id}`, {
          kind: 'group',
          name: 'g',
          body: { note: 'short', profiles: [] },
          baseSeq: item.seq,
        })
      ).statusCode,
    ).toBe(200);
  }, 60_000);

  it('a removed entry keeps no content and frees its room', async () => {
    const { kai, s } = await world();
    for (let i = 0; i < 8; i++) {
      const id = randomUUID();
      expect((await kai('PUT', `/library/${id}`, group())).statusCode).toBe(201);
      await kai('DELETE', `/library/${id}`);
    }
    expect((await kai('GET', '/library')).body.length).toBeLessThan(10_000);
    expect(s.db.prepare('SELECT max(length(body)) AS n FROM library_items').get()).toEqual({ n: 2 });
  }, 60_000);

  it('entries removed before this rule lose their content with the migration', () => {
    const db = openDb(':memory:');
    const all = loadMigrations();
    migrate(
      db,
      all.filter((m) => m.version < 49),
      clock().now,
    );
    db.prepare(
      "INSERT INTO users (id, username, display_name, pw_hash, created_at) VALUES ('u', 'u', 'u', 'x', '')",
    ).run();
    const put = db.prepare(
      "INSERT INTO library_items (id, owner_id, kind, name, body, created_at, updated_at, deleted_at, seq) VALUES (?, 'u', 'idea', 'n', '{\"text\":\"x\"}', '', '', ?, ?)",
    );
    put.run('gone', '2026-01-01', 1);
    put.run('kept', null, 2);
    migrate(db, all, clock().now);
    expect(db.prepare('SELECT id, body FROM library_items ORDER BY id').all()).toEqual([
      { id: 'gone', body: '{}' },
      { id: 'kept', body: '{"text":"x"}' },
    ]);
  });
});

describe('the lists of one campaign', () => {
  it('opponent groups hold 8 MB', async () => {
    const { anna, cid } = await world();
    const r = await fill(
      (i) =>
        anna('PUT', `/campaigns/${cid}/opponents/groups/${randomUUID()}`, { name: `g${i}`, profiles: profiles(12) }),
      12,
    );
    expect(r).toMatchObject(full);
    expect(r.written).toBe(8);
  }, 60_000);

  it('scenarios hold 8 MB', async () => {
    const { anna, cid } = await world();
    const r = await fill(
      (i) => anna('PUT', `/campaigns/${cid}/scenarios/${randomUUID()}`, { title: `t${i}`, npcs: npcs() }),
      8,
    );
    expect(r).toMatchObject(full);
    expect(r.written).toBe(3);
  }, 60_000);

  it('the NPCs of the world hold 8 MB', async () => {
    const { anna, cid } = await world();
    const profile = {
      profile: {},
      skills: skills(40),
      equipmentTips: Array.from({ length: 40 }, (_, i) => ({ name: `t${i}`, text: LONG })),
    };
    const r = await fill(
      (i) => anna('PUT', `/campaigns/${cid}/world/npcs/${randomUUID()}`, { nameEn: `npc ${i}`, profile }),
      80,
    );
    expect(r).toMatchObject(full);
    expect(r.written).toBeGreaterThan(40);
  }, 60_000);

  it('the chapters hold 8 MB', async () => {
    const { anna, cid } = await world();
    const lang = { title: 't', text: 'a'.repeat(200_000) };
    const r = await fill(
      (i) =>
        anna('PUT', `/campaigns/${cid}/chapters/${randomUUID()}`, {
          refKey: `c${i}`,
          kind: 'chapter',
          de: lang,
          en: lang,
          place: { segment: 'pre', pos: `${i}1` },
        }),
      30,
    );
    expect(r).toMatchObject(full);
    expect(r.written).toBe(20);
  }, 60_000);

  it('one member’s notes hold 4 MB; the others still write', async () => {
    const { anna, kai, cid } = await world();
    const note = () => ({ text: 'a'.repeat(20_000), visibility: 'public' });
    const r = await fill(() => kai('PUT', `/campaigns/${cid}/notes/${randomUUID()}`, note()), 220);
    expect(r).toMatchObject(full);
    expect(r.written).toBe(209);
    expect((await anna('PUT', `/campaigns/${cid}/notes/${randomUUID()}`, note())).statusCode).toBe(200);
  }, 60_000);
});

describe('open shares of one account', () => {
  it('are at most 50; taking one back frees a place', async () => {
    const { kai } = await world();
    const ids: string[] = [];
    const r = await fill(async () => {
      const x = await kai('POST', '/shares', { data: SAVE });
      if (x.statusCode < 400) ids.push((x.json() as { id: string }).id);
      return x;
    }, 60);
    expect(r).toMatchObject({ status: 400, body: { error: 'invalid', problem: expect.stringMatching(/open/) } });
    expect(r.written).toBe(50);
    await kai('DELETE', `/shares/${ids[0]}`);
    expect((await kai('POST', '/shares', { data: SAVE })).statusCode).toBe(201);
  });

  it('hold 16 MB', async () => {
    const { kai } = await world();
    const data = { ...SAVE, notes: 'a'.repeat(1_900_000) };
    const r = await fill(() => kai('POST', '/shares', { data }), 12);
    expect(r).toMatchObject(full);
    expect(r.written).toBe(8);
  }, 60_000);
});
