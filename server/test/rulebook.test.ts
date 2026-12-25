/* The rules index's texts come from a file in the data folder, to signed-in users only (who may ask: leak-matrix.ts). */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RULEBOOK_FILE, registerRulebookRoutes } from '../src/routes-rulebook.ts';

let dir = '';
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'rulebook-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function ask() {
  const app = Fastify();
  registerRulebookRoutes(app, { dataDir: dir });
  const res = await app.inject({ method: 'GET', url: '/api/v1/rulebook' });
  await app.close();
  return res;
}

describe('GET /api/v1/rulebook', () => {
  it('is empty without the file', async () => {
    expect((await ask()).json()).toEqual({ ENTRIES: [] });
  });

  it('serves the entries of the file, and nothing else it holds', async () => {
    await writeFile(join(dir, RULEBOOK_FILE), JSON.stringify({ '//': 'note', ENTRIES: [{ id: 'a' }] }));
    expect((await ask()).json()).toEqual({ ENTRIES: [{ id: 'a' }] });
  });

  it('stays up with a broken file', async () => {
    await writeFile(join(dir, RULEBOOK_FILE), '{');
    const res = await ask();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ENTRIES: [] });
  });
});
