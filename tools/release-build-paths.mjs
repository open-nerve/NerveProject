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
];
