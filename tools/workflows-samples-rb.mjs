// The samples of tools/workflows.mjs for release-build.yml (RB), split out of tools/workflows-samples.mjs (M8 P7c
// spec §2.5): the same edits, in their order, moved here as they were, with their group comments; that file imports
// RB_SAMPLES and puts them after its own. The names and helpers both files use (WF, CHECKOUT, after, one) live here,
// as tools/notices-world.mjs's do for tools/notices-samples.mjs: importing them back from there would be a cycle.
export const WF = ".github/workflows";
const RB = `${WF}/release-build.yml`;
export const CHECKOUT = "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1";
// check's name line: runtime has the same if (M8 P7c spec §2.12), so check's anchors start at its name
const CHECK_JOB = "    name: check (${{ matrix.arch }})\n";
const RB_MATRIX =
  "        include:\n          - arch: amd64\n            runner: ubuntu-24.04\n          - arch: arm64\n";
// runtime's steps (M8 P7c spec §2.12): the anchors start at a step's name, which carries its job's suffix (re-124 m6)
const AFTER = "!cancelled() && steps.inputs.outcome == 'success'";
const AFTER_INPUTS = `\${{ ${AFTER} }}`;
const E2E = "pnpm --filter @nerve/e2e run test:release-";
const MEASURE_RELEASE_IF = `      - name: Measurement (runtime-release)\n        if: ${AFTER_INPUTS}\n`;
const MEASURE_RELEASE_RUN = `${E2E}measure\n      - name: Benchmarks (runtime-release)\n`;
const BENCHMARKS_END = "          ./internal/modules/webhook/adapter/http/\n      - name: Evidence (runtime)\n";
const INPUTS_STEP =
  '      - name: Release inputs (runtime)\n        id: inputs\n        run: sh deploy/release-inputs.sh dist amd64 "$VERSION"\n';
const MEASURE_STEP = `      - name: Measurement (runtime)\n        if: ${AFTER_INPUTS}\n        env:\n          PLAYWRIGHT_HTML_OUTPUT_DIR: \${{ runner.temp }}/runtime-evidence/report-measure\n        run: pnpm --filter @nerve/e2e run test:release-measure\n`;
const DRILL_IF = `      - name: Drill (runtime)\n        if: ${AFTER_INPUTS}\n`;

export const after = (file, anchor, added) => [file, anchor, anchor + added];
export const one = (name, [file, old, text], want) => ({ name, edits: [[file, old, text]], want: `${file}: ${want}` });

export const RB_SAMPLES = [
  // the drafter's 31
  one(
    "fix2 2 (t13-mut-rb-upload), wb B3: RB's workflow_dispatch gains an upload input",
    [
      RB,
      "        type: string\n        required: false\n  push:",
      "        type: string\n        required: false\n      upload:\n        type: boolean\n        default: true\n  push:",
    ],
    "workflow_dispatch must have no upload input"
  ),
  one(
    "fix2 6, wb B8: RB's push loses its branches",
    [RB, '    branches: ["**"]\n', ""],
    "on.push must have branches and take no tags"
  ),
  one(
    "fix2 7: RB's push takes tags",
    after(RB, '    branches: ["**"]\n', '    tags: ["v*"]\n'),
    "on.push must have branches and take no tags"
  ),
  one(
    "fix2 8, wb B1: RB also on pull_request_target",
    [RB, "\n  push:\n", "\n  pull_request_target:\n  push:\n"],
    "on must be exactly workflow_call"
  ),
  one(
    "fix2 9, wb B9: RB's upload defaults to true",
    [
      RB,
      "        type: boolean\n        required: false\n        default: false\n",
      "        type: boolean\n        required: false\n        default: true\n",
    ],
    "workflow_call's upload must be a boolean defaulting to false"
  ),
  one(
    "fix2 10 (t13-mut-rb-build-if): RB's build loses its if",
    [RB, "    name: build\n    if: ${{ inputs.upload }}\n", "    name: build\n"],
    "job build must run only if"
  ),
  one(
    "fix2 11 (t13-mut-rb-check-upload), wb B4: RB's check uploads dist",
    after(
      RB,
      "      - name: Image\n        run: make image ARCH=${{ matrix.arch }}\n",
      "      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2\n        with:\n          name: check-${{ matrix.arch }}\n          path: dist\n"
    ),
    "job check uploads but does not run only if"
  ),
  one(
    "fix2 12: RB uses a YAML alias",
    [RB, "permissions:\n  contents: read\n\nenv:", "permissions: &p\n  contents: read\nx-p: *p\n\nenv:"],
    "cannot read (it holds a YAML alias"
  ),
  one(
    "fix2 14 (t13-mut-rb-flow-write): RB's check { contents: write }",
    after(RB, `${CHECK_JOB}    if: \${{ !inputs.upload }}\n`, "    permissions: { contents: write }\n"),
    "job check grants more than read"
  ),
  one(
    'fix2 15: RB\'s check "contents": "write"',
    after(RB, `${CHECK_JOB}    if: \${{ !inputs.upload }}\n`, '    permissions:\n      "contents": "write"\n'),
    "job check grants more than read"
  ),
  one(
    "fix2 16: RB's build environment: { name: release }",
    after(RB, "    name: build\n    if: ${{ inputs.upload }}\n", "    environment: { name: release }\n"),
    "job build has an environment"
  ),
  one(
    "fix2 28 (t13-mut-persist): RB's check checkout keeps its credentials",
    [
      RB,
      `      - uses: ${CHECKOUT}\n        with:\n          persist-credentials: false\n      # 版本先经`,
      `      - uses: ${CHECKOUT}\n      # 版本先经`,
    ],
    "job check: a checkout without persist-credentials: false"
  ),
  one(
    "fix2 30: RB's smoke loses its if",
    [RB, "    if: ${{ inputs.upload }}\n    needs: build\n", "    needs: build\n"],
    "job smoke must run only if"
  ),

  // the whole-branch review's that fix2 does not hold
  one(
    "wb A1: RB's top-level permissions deleted",
    [RB, "permissions:\n  contents: read\n\nenv:\n", "env:\n"],
    "top-level permissions must be exactly"
  ),
  one(
    "wb D7: RB's check matrix from an input",
    [
      RB,
      `      matrix:\n${RB_MATRIX}            runner: ubuntu-24.04-arm\n    runs-on: \${{ matrix.runner }}\n    # 起草`,
      "      matrix:\n        include: ${{ fromJSON(inputs.matrix) }}\n    runs-on: ${{ matrix.runner }}\n    # 起草",
    ],
    "job check's strategy must be literal"
  ),

  // the rules the review added, other ways round
  one(
    "fxa: RB with a second top-level permissions",
    after(RB, "permissions:\n  contents: read\n", "permissions:\n  contents: write\n"),
    "cannot read (Map keys must be unique"
  ),

  // on.push.paths is exactly tools/release-build-paths.mjs's list (M8 P7c spec §2.5; re-124 important 1, the owner
  // 2026-12-16: only release-dedicated files start the check run)
  one(
    "paths: RB's paths lose deploy/smoke.sh",
    [RB, "      - deploy/smoke.sh\n", ""],
    "on.push.paths lacks deploy/smoke.sh"
  ),
  one(
    "paths: RB's paths gain README.md",
    after(RB, "      - pnpm-lock.yaml\n", "      - README.md\n"),
    "on.push.paths has README.md"
  ),
  one(
    "paths: RB's paths gain e2e/fixtures/**",
    after(RB, "      - pnpm-lock.yaml\n", "      - e2e/fixtures/**\n"),
    "on.push.paths has e2e/fixtures/**"
  ),
  one(
    "paths: RB's paths list Makefile twice",
    after(RB, "      - pnpm-lock.yaml\n", "      - Makefile\n"),
    "on.push.paths lists Makefile 2 times"
  ),

  // the runtime jobs (M8 P7c spec §2.12; the owner 2026-12-16 (B) and its first condition)
  one(
    "runtime: RB's runtime loses its release inputs step",
    [RB, INPUTS_STEP, ""],
    "job runtime has no step whose run starts with sh deploy/release-inputs.sh"
  ),
  {
    name: "runtime: RB's runtime checks its release inputs after the measurement",
    edits: [
      [RB, INPUTS_STEP, ""],
      [RB, MEASURE_STEP, MEASURE_STEP + INPUTS_STEP],
    ],
    want: `${RB}: job runtime: step "Compose (runtime)" runs before the release inputs`,
  },
  one(
    "runtime: RB's release inputs step has no id inputs",
    [RB, "      - name: Release inputs (runtime)\n        id: inputs\n", "      - name: Release inputs (runtime)\n"],
    'job runtime\'s step "Release inputs (runtime)" must have id inputs'
  ),
  one(
    "runtime: RB's drill step has no if",
    [RB, DRILL_IF, "      - name: Drill (runtime)\n"],
    `job runtime: step "Drill (runtime)" must run if !cancelled() && steps.inputs.outcome == 'success'`
  ),
  one(
    "runtime: RB's drill step runs if success()",
    [RB, DRILL_IF, "      - name: Drill (runtime)\n        if: ${{ success() }}\n"],
    `job runtime: step "Drill (runtime)" must run if !cancelled() && steps.inputs.outcome == 'success'`
  ),
  {
    name: "runtime: RB's measurement before the compose tests",
    edits: [
      [RB, MEASURE_STEP, ""],
      [RB, "      - name: Compose (runtime)\n", `${MEASURE_STEP}      - name: Compose (runtime)\n`],
    ],
    want: `${RB}: job runtime: test:release-compose must run before test:release-measure`,
  },
  one(
    "runtime: RB's runtime-release does not need build",
    [RB, "    name: runtime-release (amd64)\n    needs: build\n", "    name: runtime-release (amd64)\n"],
    "job runtime-release must need build"
  ),
  one(
    "runtime: RB's runtime has no if",
    [RB, "    name: runtime (amd64)\n    if: ${{ !inputs.upload }}\n", "    name: runtime (amd64)\n"],
    "job runtime must run only if"
  ),
  one(
    "runtime: RB loses runtime-release (renamed: the rules read a job by its name)",
    [RB, "\n  runtime-release:\n", "\n  release-runtime:\n"],
    "job runtime-release is missing"
  ),
  one(
    "runtime: RB prints the evidence only if !cancelled()",
    [
      RB,
      "      - name: Evidence (runtime)\n        if: ${{ always() }}\n",
      "      - name: Evidence (runtime)\n        if: ${{ !cancelled() }}\n",
    ],
    'job runtime: step "Evidence (runtime)" prints the evidence, so it must run if ${{ always() }}'
  ),

  // the whole-branch review's M1 1–4 (L/probes/review/wf-loose.mjs; the controller's ruling 2026-12-19, fix round B):
  // each test step's if and run exactly, not by what they contain; the rest are the ruling's other steps the same way
  one(
    "M1 1: RB's measurement (runtime-release) goes on when it fails (|| true)",
    [RB, MEASURE_RELEASE_RUN, MEASURE_RELEASE_RUN.replace("measure\n", "measure || true\n")],
    `job runtime-release: step "Measurement (runtime-release)" must run exactly ${E2E}measure`
  ),
  one(
    "M1 2: RB's measurement (runtime-release) never runs (false && …)",
    [RB, MEASURE_RELEASE_IF, MEASURE_RELEASE_IF.replace("${{ !", "${{ false && !")],
    `job runtime-release: step "Measurement (runtime-release)" must run if ${AFTER}`
  ),
  one(
    "M1 3: RB's measurement (runtime-release) runs only M2's test (-- --grep M2)",
    [RB, MEASURE_RELEASE_RUN, MEASURE_RELEASE_RUN.replace("measure\n", "measure -- --grep M2\n")],
    `job runtime-release: step "Measurement (runtime-release)" must run exactly ${E2E}measure`
  ),
  one(
    "M1 4: RB's drill (runtime) runs when the release inputs failed (||)",
    [RB, DRILL_IF, DRILL_IF.replace("&&", "||")],
    `job runtime: step "Drill (runtime)" must run if ${AFTER}`
  ),
  one(
    "M1: RB's Chromium (runtime) has no if",
    [RB, `      - name: Chromium (runtime)\n        if: ${AFTER_INPUTS}\n`, "      - name: Chromium (runtime)\n"],
    `job runtime: step "Chromium (runtime)" must run if ${AFTER}`
  ),
  one(
    "M1: RB's compose (runtime) goes on when it fails (|| true)",
    [RB, `${E2E}compose\n      - name: Drill (runtime)\n`, `${E2E}compose || true\n      - name: Drill (runtime)\n`],
    `job runtime: step "Compose (runtime)" must run exactly ${E2E}compose`
  ),
  one(
    "M1: RB's drill (runtime-release) runs only K15 (-- --grep K15)",
    [
      RB,
      `${E2E}drill\n      - name: Measurement (runtime-release)\n`,
      `${E2E}drill -- --grep K15\n      - name: Measurement (runtime-release)\n`,
    ],
    `job runtime-release: step "Drill (runtime-release)" must run exactly ${E2E}drill`
  ),
  one(
    "M1: RB's benchmarks (runtime) go on when they fail (|| true)",
    [RB, BENCHMARKS_END, BENCHMARKS_END.replace("http/\n", "http/ || true\n")],
    'job runtime: step "Benchmarks (runtime)" must run exactly go test'
  ),
];
