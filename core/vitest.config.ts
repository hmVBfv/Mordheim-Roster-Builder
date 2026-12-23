import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';

/* Intended difference from the legacy app (docs/behaviour-changes.md, "Wer nie Leader sein darf", report #267): core reads every wording of "may never be
   the leader" in a unit's rules, legacy only four phrases. The legacy app is frozen, so the parity suites read it with that one test, and only that one,
   replaced by core's. Anchored and self-verifying: the run stops if the anchor is not found exactly once. */
const LEGACY_LEADER_TEST = '/never become the warband leader|may not be the leader|cannot be the leader|never be the warband leader/i';
const CORE_LEADER_TEST = String.raw`/(?:never|may not|cannot|can't)\s+(?:be|become)\s+(?:the\s+|a\s+)?(?:warband\s+)?leader\b/i`;
const legacyLeaderWording = {
  name: 'legacy-leader-wording',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (!/[\\/]js[\\/]app\.js$/.test(id)) return null;
    if (code.split(LEGACY_LEADER_TEST).length !== 2) throw new Error('legacy-leader-wording: anchor not found exactly once in js/app.js');
    return { code: code.replace(LEGACY_LEADER_TEST, () => CORE_LEADER_TEST), map: null };
  },
};

export default defineConfig({
  plugins: [legacyLeaderWording],
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    // The parity suites load the legacy app, which keeps its state in module
    // singletons. Every test file gets its own module graph.
    isolate: true,
    testTimeout: 180_000,
    // The action parity walks are split over several files so the slow
    // legacy side runs in parallel; use every core for them.
    maxWorkers: Math.max(2, availableParallelism()),
  },
  server: {
    fs: { allow: ['..'] },
  },
});
