// The paths of .github/workflows/release-build.yml's push trigger: a push whose diff changes one of them starts its
// check run (M8 P7c spec §2.5, §2.12; re-124 important 1, the owner 2026-12-16: only release-dedicated files).
// tools/workflows.mjs checks that on.push.paths is exactly this list, each entry once, so the two cannot drift: a
// change that adds a release-dedicated file (a fixture or test only the release workflows run) adds it here and to
// on.push.paths in the same commit. Not in it: tools/workflows*.mjs and this file (ci.yml's make lint-web guards
// them), shared e2e fixtures (the default e2e runs them), README.md (deploy-docs checks it in every CI) and product
// code; before a release, runtime-release runs everything anyway. Patterns as GitHub reads them: ** any characters,
// * any but /.
export const RELEASE_BUILD_PATHS = [
  // P7a (M8 P7a spec §2.12, re-119 m18): the two release workflows; what builds, packs and smoke-tests the release
  // (the image, the example compose file, the smoke script, the notices and packing tools, NOTICE and LICENSE);
  // and what it is built with (the Makefile, the toolchains' versions, the dependencies)
  ".github/workflows/release-build.yml",
  ".github/workflows/release.yml",
  "deploy/Dockerfile",
  "deploy/compose.yaml",
  "deploy/smoke.sh",
  "tools/notices*",
  "tools/notices-texts/**",
  "tools/pack-release.py",
  "NOTICE",
  "LICENSE",
  "Makefile",
  ".node-version",
  "package.json",
  "server/go.mod",
  "server/go.sum",
  "pnpm-lock.yaml",
  // P7c (M8 P7c spec §2.11, §2.12): the memory measurement's fixture and drill (test:release-measure)
  "e2e/fixtures/measure.ts",
  "e2e/drills/k16-memory.spec.ts",
  // P7c (M8 P7c spec §2.12, the owner's answer (B)): what the runtime jobs run before and beside the measurement — the
  // script that checks the release inputs; the grants the drill runs as they are (fixtures/drill.ts); the default config,
  // which the three release configs spread, and the release configs; the compose tests (composeStories, not K13 or the
  // tour, which the default e2e runs), the drills (not e2e/drills/**: F1 there is m5-slow's, re-124 m4) and the
  // fixtures only they import
  "deploy/release-inputs.sh",
  "deploy/runtime-grants.sql",
  "e2e/playwright.config.ts",
  "e2e/playwright.release-*.config.ts",
  "e2e/stories/release/k14-*.spec.ts",
  "e2e/stories/release/compose-*.spec.ts",
  "e2e/drills/k15-*.spec.ts",
  "e2e/drills/deployment-checks.spec.ts",
  "e2e/fixtures/compose.ts",
  "e2e/fixtures/compose-project.ts",
  "e2e/fixtures/drill.ts",
  "e2e/fixtures/drill-postgres.ts",
  "e2e/fixtures/readme.ts",
  "e2e/fixtures/assert/deployment.ts",
  "e2e/fixtures/assert/backup.ts",
];
