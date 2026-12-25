/* The rules index's texts. They are Games Workshop's, so they are not in the repository (it is public): the file
   rulebook.json lies in the server's data folder and goes only to somebody signed in (docs/operations.md,
   "Regelverzeichnis"). Without the file the index is empty. */
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';

export const RULEBOOK_FILE = 'rulebook.json';

export function registerRulebookRoutes(app: FastifyInstance, deps: { dataDir: string | null }): void {
  let cache: { at: number; entries: unknown[] } | null = null;

  app.get('/api/v1/rulebook', { config: { action: 'rulebook.read' } }, async (req) => {
    if (!deps.dataDir) return { ENTRIES: [] };
    const path = join(deps.dataDir, RULEBOOK_FILE);
    try {
      const at = (await stat(path)).mtimeMs;
      if (cache?.at !== at) {
        const doc = JSON.parse(await readFile(path, 'utf8')) as { ENTRIES?: unknown };
        cache = { at, entries: Array.isArray(doc.ENTRIES) ? doc.ENTRIES : [] };
      }
      return { ENTRIES: cache.entries };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT')
        req.log.warn({ err: (e as Error).name }, 'rulebook.json is not readable');
      return { ENTRIES: [] };
    }
  });
}
