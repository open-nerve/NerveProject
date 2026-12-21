// release-build.yml's rules of tools/workflows.mjs (RB), split out of it as they were (M8 P7c spec §2.12; the
// controller's ruling 2026-12-19: tools/workflows.mjs, 367 lines, would pass 400 with T12's rules): releaseBuild and the
// names only it uses. The YAML helpers both files use (isMap, canon, same, keys, list, jobsOf, stepsOf, using, runOf)
// live here, as tools/workflows-samples-rb.mjs's names do for tools/workflows-samples.mjs: importing them back from
// tools/workflows.mjs would be a cycle.
// - release-build.yml: `on` exactly workflow_call, workflow_dispatch and push; on.push has branches and takes no tags;
//   workflow_dispatch has no upload input; workflow_call's upload is a boolean defaulting to false; build and smoke
//   run only if ${{ inputs.upload }}, check only if ${{ !inputs.upload }}, and every job with an upload-artifact step
//   only if ${{ inputs.upload }} (owner 2026-12-12 Q1 (A′): check uploads nothing). on.push.paths is exactly
//   tools/release-build-paths.mjs's list, each entry once (M8 P7c spec §2.5; the owner 2026-12-16).
// - Its runtime jobs (M8 P7c spec §2.12; the owner 2026-12-16 (B)): runtime only if ${{ !inputs.upload }},
//   runtime-release only if ${{ inputs.upload }} and needing build (the release's whole path keeps the measurement);
//   each has a step with id inputs whose run starts with sh deploy/release-inputs.sh; every test step (its run has
//   playwright install, test:release- or go test … -bench: the spec's steps 2–6) comes after it and its if is exactly
//   ${{ !cancelled() && steps.inputs.outcome == 'success' }}, and the compose tests', the drill's, the measurement's
//   and the benchmarks' runs are exactly their commands (the whole-branch review's M1, the controller's ruling
//   2026-12-19: an if or a run judged by what it contains let `false &&`, `||`, a trailing `|| true` or `-- --grep`
//   through); test:release-compose and test:release-drill come before test:release-measure; the step that prints the
//   evidence (its run reads $NERVE_MEASURE_EVIDENCE) runs only if ${{ always() }}. The limited re-review's N1 (the
//   controller's ruling 2026-12-21): the inputs step has no if and runs exactly sh deploy/release-inputs.sh dist amd64
//   "$VERSION"; it and every test step have only the keys name, id, if, env, run and working-directory (a shell of
//   their own may run nothing); neither runtime job nor the workflow has defaults; runtime-release uploads with
//   if-no-files-found: error.
import { RELEASE_BUILD_PATHS } from "./release-build-paths.mjs";

const UPLOAD_IF = "${{ inputs.upload }}";
const CHECK_IF = "${{ !inputs.upload }}";
const LIST = "tools/release-build-paths.mjs";
const INPUTS = "sh deploy/release-inputs.sh";
const INPUTS_RUN = `${INPUTS} dist amd64 "$VERSION"`;
// the keys the inputs step and a test step may have: a shell, defaults or a timeout of their own change what runs
const STEP_KEYS = ["name", "id", "if", "env", "run", "working-directory"];
const AFTER = "!cancelled() && steps.inputs.outcome == 'success'";
const AFTER_INPUTS = `\${{ ${AFTER} }}`;
const BENCHMARKS = /\bgo test\b.*\s-bench\b/;
// a test step: the spec's steps 2–6, the tests' browser, the tests and the benchmarks
const RUNTIME_TEST = new RegExp(String.raw`\bplaywright install\b|test:release-|${BENCHMARKS.source}`);
// a test step's run, exactly, found by what it runs (the folded scalar >- joins the benchmarks' three lines into one)
const E2E = (script) => [script, `pnpm --filter @nerve/e2e run ${script}`];
const EXACT_RUNS = [
  E2E("test:release-compose"),
  E2E("test:release-drill"),
  E2E("test:release-measure"),
  [
    BENCHMARKS,
    "go test -run '^$' -bench . -benchmem -count 5 ./internal/modules/identity/domain/ " +
      "./internal/modules/identity/adapter/argon2/ ./internal/modules/issue/adapter/http/ " +
      "./internal/modules/webhook/adapter/http/",
  ],
];
const ALWAYS_IF = "${{ always() }}";
const EVIDENCE = "$NERVE_MEASURE_EVIDENCE";

export const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const byKey = ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0);
// JSON with every mapping's keys sorted: the same value, whatever order it was written in
export const canon = (value) =>
  JSON.stringify(value, (_, x) => (isMap(x) ? Object.fromEntries(Object.entries(x).toSorted(byKey)) : x)) ?? "nothing";
export const same = (a, b) => canon(a) === canon(b);
export const keys = (value) => (isMap(value) ? `{${Object.keys(value).join(", ")}}` : canon(value));
export const list = (value) => (Array.isArray(value) ? value : value == null ? [] : [value]);
export const jobsOf = (doc) => Object.entries(isMap(doc.jobs) ? doc.jobs : {}).filter(([, job]) => isMap(job));
export const stepsOf = (job) => list(job.steps).filter(isMap);
export const using = (job, action) =>
  stepsOf(job).filter((s) => typeof s.uses === "string" && s.uses.startsWith(`${action}@`));
// a step's run, line by line, without comment lines (G1–G3, the runtime jobs' steps)
export const runOf = (step) =>
  (typeof step.run === "string" ? step.run.split("\n") : []).filter((l) => !/^\s*#/.test(l));

export function releaseBuild(doc, flag) {
  const { on } = doc;
  if ("defaults" in doc) flag(`the workflow must have no defaults (got ${canon(doc.defaults)})`);
  if (!isMap(on) || !same(Object.keys(on).toSorted(), ["push", "workflow_call", "workflow_dispatch"])) {
    flag(`on must be exactly workflow_call, workflow_dispatch and push (got ${keys(on)})`);
  } else {
    const { push } = on;
    if (!(isMap(push) && "branches" in push && !("tags" in push) && !("tags-ignore" in push))) {
      flag(`on.push must have branches and take no tags (got ${keys(push)})`);
    }
    // only release-dedicated files start the check run (M8 P7c spec §2.5; the owner 2026-12-16)
    const paths = list(isMap(push) ? push.paths : undefined).map((p) => (typeof p === "string" ? p : canon(p)));
    for (const p of RELEASE_BUILD_PATHS) if (!paths.includes(p)) flag(`on.push.paths lacks ${p}, which ${LIST} lists`);
    for (const p of new Set(paths)) {
      const times = paths.filter((q) => q === p).length;
      if (!RELEASE_BUILD_PATHS.includes(p)) flag(`on.push.paths has ${p}, which ${LIST} does not list`);
      else if (times > 1) flag(`on.push.paths lists ${p} ${times} times`);
    }
    const dispatch = on.workflow_dispatch?.inputs;
    if (isMap(dispatch) && "upload" in dispatch) flag("workflow_dispatch must have no upload input");
    const upload = on.workflow_call?.inputs?.upload;
    if (!(isMap(upload) && upload.type === "boolean" && upload.default === false)) {
      flag(`workflow_call's upload must be a boolean defaulting to false (got ${canon(upload)})`);
    }
  }
  const jobs = Object.fromEntries(jobsOf(doc));
  for (const [name, want] of [
    ["check", CHECK_IF],
    ["build", UPLOAD_IF],
    ["smoke", UPLOAD_IF],
    ["runtime", CHECK_IF],
    ["runtime-release", UPLOAD_IF],
  ]) {
    if (!jobs[name]) flag(`job ${name} is missing`);
    else if (jobs[name].if !== want) flag(`job ${name} must run only if ${want} (got ${canon(jobs[name].if)})`);
  }
  for (const [name, job] of Object.entries(jobs)) {
    if (using(job, "actions/upload-artifact").length > 0 && job.if !== UPLOAD_IF) {
      flag(`job ${name} uploads but does not run only if ${UPLOAD_IF} (got ${canon(job.if)})`);
    }
  }
  if (jobs["runtime-release"] && !list(jobs["runtime-release"].needs).includes("build")) {
    flag("job runtime-release must need build (the release's whole path tests the release build uploads)");
  }
  // the release's whole path keeps its evidence: without any, its upload is red (the limited re-review's N1 1)
  const release = jobs["runtime-release"];
  for (const step of release ? using(release, "actions/upload-artifact") : []) {
    const ifNone = step.with?.["if-no-files-found"];
    if (ifNone !== "error") {
      flag(
        `job runtime-release: step ${canon(step.name)} must upload with if-no-files-found: error (got ${canon(ifNone)})`
      );
    }
  }
  for (const name of ["runtime", "runtime-release"]) if (jobs[name]) runtimeSteps(name, jobs[name], flag);
}

// A runtime job's steps (M8 P7c spec §2.12; the owner's first condition, 2026-12-16): the release inputs first; each
// test step after them on exactly its own if, so that one red step hides no other, and running exactly its command
// (the whole-branch review's M1); compose and the drill before the measurement; the evidence printed always() (a job
// past its timeout counts as cancelled, re-124 o8).
function runtimeSteps(name, job, flag) {
  const steps = stepsOf(job);
  const runs = (step, text) => runOf(step).some((l) => (typeof text === "string" ? l.includes(text) : text.test(l)));
  if ("defaults" in job) flag(`job ${name} must have no defaults (got ${canon(job.defaults)})`);
  const keysOnly = (step) => {
    const extra = Object.keys(step).filter((key) => !STEP_KEYS.includes(key));
    if (extra.length > 0) {
      flag(
        `job ${name}: step ${canon(step.name)} may have only the keys ${STEP_KEYS.join(", ")} (got ${extra.join(", ")})`
      );
    }
  };
  const at = steps.findIndex((step) => typeof step.run === "string" && step.run.startsWith(INPUTS));
  if (at < 0) return flag(`job ${name} has no step whose run starts with ${INPUTS}`);
  const inputs = `job ${name}'s step ${canon(steps[at].name)}`;
  if (steps[at].id !== "inputs") flag(`${inputs} must have id inputs (got ${canon(steps[at].id)})`);
  // every test step's if reads this step's outcome: no if of its own, exactly its script (the limited re-review's N1)
  if ("if" in steps[at]) flag(`${inputs} must have no if (got ${canon(steps[at].if)})`);
  if (steps[at].run !== INPUTS_RUN) flag(`${inputs} must run exactly ${INPUTS_RUN} (got ${canon(steps[at].run)})`);
  keysOnly(steps[at]);
  steps.forEach((step, k) => {
    if (!runs(step, RUNTIME_TEST)) return;
    const what = `job ${name}: step ${canon(step.name)}`;
    if (k < at) flag(`${what} runs before the release inputs`);
    if (step.if !== AFTER_INPUTS)
      flag(`${what} must run if ${AFTER}, its if exactly ${AFTER_INPUTS} (got ${canon(step.if)})`);
    const exact = EXACT_RUNS.find(([part]) => runs(step, part))?.[1];
    if (exact && step.run !== exact) flag(`${what} must run exactly ${exact} (got ${canon(step.run)})`);
    keysOnly(step);
  });
  const measure = steps.findIndex((step) => runs(step, "test:release-measure"));
  if (measure < 0) flag(`job ${name} runs no test:release-measure`);
  for (const script of ["test:release-compose", "test:release-drill"]) {
    const k = steps.findIndex((step) => runs(step, script));
    if (k < 0) flag(`job ${name} runs no ${script}`);
    else if (measure >= 0 && k > measure) flag(`job ${name}: ${script} must run before test:release-measure`);
  }
  const prints = steps.filter((step) => !runs(step, RUNTIME_TEST) && runs(step, EVIDENCE));
  if (prints.length === 0) flag(`job ${name} prints no evidence (no step reads ${EVIDENCE})`);
  for (const step of prints.filter((s) => s.if !== ALWAYS_IF)) {
    flag(
      `job ${name}: step ${canon(step.name)} prints the evidence, so it must run if ${ALWAYS_IF} (got ${canon(step.if)})`
    );
  }
}
