import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';

/* Intended difference from the legacy app (docs/behaviour-changes.md, "Wer nie Leader sein darf", report #267): core reads every wording of "may never be
   the leader" in a unit's rules, legacy only four phrases. The legacy app is frozen, so the parity suites read it with that one test, and only that one,
   replaced by core's. Anchored and self-verifying: the run stops if the anchor is not found exactly once. */
const LEGACY_LEADER_TEST =
  '/never become the warband leader|may not be the leader|cannot be the leader|never be the warband leader/i';
const CORE_LEADER_TEST = String.raw`/(?:never|may not|cannot|can't)\s+(?:be|become)\s+(?:the\s+|a\s+)?(?:warband\s+)?leader\b/i`;
const legacyLeaderWording = {
  name: 'legacy-leader-wording',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (!/[\\/]js[\\/]app\.js$/.test(id)) return null;
    if (code.split(LEGACY_LEADER_TEST).length !== 2)
      throw new Error('legacy-leader-wording: anchor not found exactly once in js/app.js');
    return { code: code.replace(LEGACY_LEADER_TEST, () => CORE_LEADER_TEST), map: null };
  },
};

/* Intended difference from the legacy app (docs/behaviour-changes.md, "Rüstung, die eine Regel nur nennt"): in a unit's or hireling's special
   rules a piece of armour that is only named gives no save, what a unit starts with counts from its gear. The parity suites read legacy's two
   places with that, and only that, changed. Anchored and self-verifying, as above. */
const ARMOUR_NAMES = String.raw`/(?:gromril|chaos|ithilmar|heavy|light)\s*armour|toughened\s*leathers|hardened\s*leathers/gi`;
const LEGACY_ARMOUR: [string, string][] = [
  [
    'const innate=svFromText(def&&def.sp);',
    `const worn=svFromText(((def&&def.gear)||[]).join(', ')); if(worn!=null&&(eqSv==null||worn<eqSv)) eqSv=worn; const innate=svFromText(String((def&&def.sp)||'').replace(${ARMOUR_NAMES},''));`,
  ],
  ['const t=svFromText(e&&e.sp);', `const t=svFromText(String((e&&e.sp)||'').replace(${ARMOUR_NAMES},''));`],
];
const legacyNamedArmour = {
  name: 'legacy-named-armour',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (!/[\\/]js[\\/]engine\.js$/.test(id)) return null;
    let out = code;
    for (const [anchor, core] of LEGACY_ARMOUR) {
      if (out.split(anchor).length !== 2)
        throw new Error(`legacy-named-armour: anchor not found exactly once in js/engine.js: ${anchor}`);
      out = out.replace(anchor, () => core);
    }
    return { code: out, map: null };
  },
};

export default defineConfig({
  plugins: [legacyLeaderWording, legacyNamedArmour],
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
