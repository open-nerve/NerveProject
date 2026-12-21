// The samples of tools/workflows.mjs for release-build.yml's runtime jobs (M8 P7c spec §2.12; the owner 2026-12-16
// (B) and its first condition) and the whole-branch review's M1 1–4 on them, split out of
// tools/workflows-samples-rb.mjs as they were (fix round E, the limited re-review's N1): tools/workflows-samples.mjs
// spreads RUNTIME_SAMPLES right after RB_SAMPLES, where they were. RB and the helpers come from
// tools/workflows-samples-rb.mjs, where the names the sample files share live. Fix round E adds the limited
// re-review's N1 1, 2 at the end.
import { RB, after, one } from "./workflows-samples-rb.mjs";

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
// fix round E: the inputs step's id line, a shell that runs nothing and the end of runtime-release's evidence upload
const INPUTS_ID = "        id: inputs\n";
const NO_OP = '"true {0}"';
const EVIDENCE_UPLOAD =
  "          path: ${{ runner.temp }}/runtime-evidence\n          retention-days: ${{ inputs.retention-days }}\n" +
  "          if-no-files-found: error\n";

export const RUNTIME_SAMPLES = [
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

  // the limited re-review's N1 1, 2 (L/probes/rereview/wf-more.mjs A4, A2, B1 and A5; the controller's ruling 2026-12-21
  // ①, fix round E): the release inputs step on no if and exactly its run; it and each test step with only the keys
  // name, id, if, env, run and working-directory; no defaults; runtime-release's upload red without the evidence
  one(
    "N1 A4: RB's release inputs (runtime) on if: ${{ false }} (every test step skipped, the job green)",
    [RB, INPUTS_STEP, INPUTS_STEP.replace(INPUTS_ID, `${INPUTS_ID}        if: \${{ false }}\n`)],
    `job runtime's step "Release inputs (runtime)" must have no if`
  ),
  one(
    "N1 A2: RB's release inputs (runtime) go on when they fail (|| true)",
    [RB, INPUTS_STEP, INPUTS_STEP.replace('"$VERSION"\n', '"$VERSION" || true\n')],
    `job runtime's step "Release inputs (runtime)" must run exactly sh deploy/release-inputs.sh dist amd64 "$VERSION"`
  ),
  one(
    "N1 B1: RB's measurement (runtime-release) on a shell that runs nothing",
    [RB, MEASURE_RELEASE_IF, `${MEASURE_RELEASE_IF}        shell: ${NO_OP}\n`],
    'job runtime-release: step "Measurement (runtime-release)" may have only the keys name, id, if, env, run'
  ),
  one(
    "N1: RB's release inputs (runtime) on a shell that runs nothing",
    [RB, INPUTS_STEP, INPUTS_STEP.replace(INPUTS_ID, `${INPUTS_ID}        shell: ${NO_OP}\n`)],
    'job runtime: step "Release inputs (runtime)" may have only the keys name, id, if, env, run'
  ),
  one(
    "N1 A5: RB's runtime defaults to a shell that runs nothing",
    after(RB, "    name: runtime (amd64)\n", `    defaults:\n      run:\n        shell: ${NO_OP}\n`),
    "job runtime must have no defaults"
  ),
  one(
    "N1: RB's top level defaults to a shell that runs nothing",
    after(RB, "permissions:\n  contents: read\n", `defaults:\n  run:\n    shell: ${NO_OP}\n`),
    "the workflow must have no defaults"
  ),
  one(
    "N1: RB's runtime-release uploads its evidence with if-no-files-found: warn",
    [RB, EVIDENCE_UPLOAD, EVIDENCE_UPLOAD.replace(": error", ": warn")],
    'job runtime-release: step "Upload the evidence (runtime-release)" must upload with if-no-files-found: error'
  ),
];
