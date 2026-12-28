// The workflows' structure (M8 P7a spec §2.13; whole-branch review I2). The keyword rules of tools/keywords.json match
// lines; this reads every .github/workflows/*.yml (and *.yaml) as data (tools/workflows-read.mjs) and checks what a line
// cannot show: what is missing and how jobs are wired. A file it cannot read fails closed (re-120 o7).
// - Every workflow: top-level permissions exactly {contents: read}; `on` only push, pull_request, workflow_dispatch
//   and workflow_call (not pull_request_target, workflow_run, issue_comment, schedule, repository_dispatch …); every
//   job's strategy literal, no ${{ }} in it (keyword rule workflow-untrusted-inline lets ${{ matrix.* }} into run
//   lines, safe only while the matrix is written in the file); only release.yml's build calls a reusable workflow.
// - Outside release.yml: no job has an environment (a run that names a missing Environment creates it without
//   protection, spec R3) or a permission other than read or none.
// - release.yml: `on` exactly a push of tags ["v*.*.*"] and a workflow_dispatch whose only input is base, required,
//   no default; jobs version, gate, build, publish, rehearse. version checks that the commit is on main's history and
//   that the release notes are there. gate has exactly actions and contents read, needs version and not build, and runs
//   `node tools/release-gate.mjs` and nothing else. build calls ./.github/workflows/release-build.yml with upload: true,
//   needs gate and has no if (always() would build after a failed gate). publish (only on push) and rehearse (only on
//   workflow_dispatch) are in environment release and need build, publish with exactly contents, packages, id-token and
//   attestations write, rehearse with exactly contents write and every gh release command a draft prerelease; any other
//   job is read only and without an environment. publish asks deploy/release-publish.sh whether the version is released
//   right after its checkout, and the same script pushes the images, which nothing else does: how it goes about both is
//   tools/release-publish.test.mjs's. The script is the released commit's own: publish checks out with nothing but
//   persist-credentials: false, so no ref, repository or path of another.
// - release-build.yml: tools/workflows-rb.mjs.
// - Both release workflows: every actions/checkout has persist-credentials: false; no job or step has
//   continue-on-error; neither they nor their jobs have defaults (a shell of their own may run nothing).
// The samples, tools/workflows.test.mjs and tools/workflows-rb.test.mjs, are the real workflows changed one way each.
// usage: node tools/workflows.mjs   (make lint-web)
import fs from "node:fs";
import path from "node:path";
import { ROOT, failing } from "./repo.mjs";
import { releaseBuild } from "./workflows-rb.mjs";
import {
  canon,
  isMap,
  jobsOf,
  keys,
  list,
  parse,
  runOf,
  same,
  stepRunning,
  stepsOf,
  using,
} from "./workflows-read.mjs";

const DIR = ".github/workflows";
export const RL = `${DIR}/release.yml`;
export const RB = `${DIR}/release-build.yml`;
const CALL = `./${RB}`;
const EVENTS = ["push", "pull_request", "workflow_dispatch", "workflow_call"];
const GATE = "node tools/release-gate.mjs";
const ANCESTRY = 'git merge-base --is-ancestor "$GITHUB_SHA" origin/main';
const NOTES =
  'test -f "docs/release-notes/v$BASE.md" || { echo "release: docs/release-notes/v$BASE.md is missing" >&2; exit 1; }';
const PUBLISH = { contents: "write", packages: "write", "id-token": "write", attestations: "write" };
const NOT_RELEASED = "sh deploy/release-publish.sh not-released";
const PUSH_IMAGES = "sh deploy/release-publish.sh push-images";
const CHECKOUT = { "persist-credentials": false };
const PUSHES = /\bdocker\s+(?:image\s+)?push\b|--push\b|\bimagetools\s+create\b/;

const readOnly = (perms) =>
  perms == null ||
  perms === "read-all" ||
  (isMap(perms) && Object.values(perms).every((v) => v === "read" || v === "none"));
// a gh release command that makes a draft prerelease (a rehearsal publishes nothing)
const isDraft = (line) =>
  /\bgh\s+release\s+create\s/.test(line) && /\s--draft(?=\s|$)/.test(line) && /\s--prerelease(?=\s|$)/.test(line);
// the events of `on`, written as one name, a list or a mapping; null when it is none of them
const events = (on) => (typeof on === "string" ? [on] : Array.isArray(on) ? on : isMap(on) ? Object.keys(on) : null);

function everyWorkflow(file, doc, flag) {
  if (!same(doc.permissions, { contents: "read" })) {
    flag(`top-level permissions must be exactly {contents: read} (got ${canon(doc.permissions)})`);
  }
  const on = events(doc.on);
  if (!on?.length || !on.every((event) => EVENTS.includes(event))) {
    flag(`on may hold only ${EVENTS.join(", ")} (got ${on ? on.join(", ") : canon(doc.on)})`);
  }
  if (!isMap(doc.jobs) || Object.values(doc.jobs).some((job) => !isMap(job))) flag("jobs must be a mapping of jobs");
  for (const [name, job] of jobsOf(doc)) {
    if ("strategy" in job && canon(job.strategy).includes("${{")) {
      flag(`job ${name}'s strategy must be literal, no \${{ }} (got ${canon(job.strategy)})`);
    }
    if ("uses" in job && !(file === RL && name === "build")) {
      flag(`job ${name} calls a reusable workflow (only release.yml's build may, and only ${CALL})`);
    }
    if (file === RL) continue;
    if ("environment" in job) flag(`job ${name} has an environment (only release.yml's publish and rehearse may)`);
    if (!readOnly(job.permissions)) flag(`job ${name} grants more than read (got ${canon(job.permissions)})`);
  }
}

function release(doc, flag) {
  const { on } = doc;
  if (!isMap(on) || !same(Object.keys(on).toSorted(), ["push", "workflow_dispatch"])) {
    flag(`on must be exactly push and workflow_dispatch (got ${keys(on)})`);
  } else {
    if (!same(on.push, { tags: ["v*.*.*"] })) flag(`on.push must be exactly tags: ["v*.*.*"] (got ${canon(on.push)})`);
    const inputs = on.workflow_dispatch?.inputs;
    const base = isMap(inputs) ? inputs.base : undefined;
    if (!(same(Object.keys(inputs ?? {}), ["base"]) && isMap(base) && base.required === true && !("default" in base))) {
      flag(`workflow_dispatch must have exactly one input, base, required, no default (got ${canon(inputs)})`);
    }
  }
  const jobs = Object.fromEntries(jobsOf(doc));
  for (const name of ["version", "gate", "build", "publish", "rehearse"])
    if (!jobs[name]) flag(`job ${name} is missing`);
  for (const [name, job] of Object.entries(jobs)) {
    if (name === "publish" || name === "rehearse") {
      const [want, event] = name === "publish" ? [PUBLISH, "push"] : [{ contents: "write" }, "workflow_dispatch"];
      if (job.environment !== "release") flag(`${name} must be in environment release (got ${canon(job.environment)})`);
      if (!same(job.permissions, want)) {
        flag(`${name}'s permissions must be exactly ${canon(want)} (got ${canon(job.permissions)})`);
      }
      if (job.if !== `\${{ github.event_name == '${event}' }}`)
        flag(`${name} must run only on ${event} (got if ${canon(job.if)})`);
      if (!list(job.needs).includes("build")) flag(`${name} must need build`);
    } else {
      if ("environment" in job) flag(`job ${name} has an environment (only publish and rehearse may)`);
      if (!readOnly(job.permissions)) flag(`job ${name} grants more than read (got ${canon(job.permissions)})`);
    }
  }
  const { version, gate, build, publish, rehearse } = jobs;
  if (version) {
    if (!stepsOf(version).some((step) => runOf(step).some((line) => line.includes(ANCESTRY)))) {
      flag(`version must check that the commit is on main's history (${ANCESTRY})`);
    }
    stepRunning(NOTES, "version", version, flag);
  }
  if (gate) {
    if (!same(gate.permissions, { actions: "read", contents: "read" })) {
      flag(`gate's permissions must be exactly {actions: read, contents: read} (got ${canon(gate.permissions)})`);
    }
    if (list(gate.needs).includes("build")) flag("gate must not need build (it runs before anything is built)");
    if (!list(gate.needs).includes("version")) flag("gate must need version (the release notes are checked first)");
    stepRunning(GATE, "gate", gate, flag);
    if (stepsOf(gate).filter((step) => "run" in step).length > 1) flag(`gate must run nothing but ${GATE}`);
  }
  if (build) {
    if (build.uses !== CALL) flag(`build must call ${CALL} (got ${canon(build.uses)})`);
    if (build.with?.upload !== true) flag(`build must pass upload: true (got ${canon(build.with?.upload)})`);
    if (!list(build.needs).includes("gate"))
      flag("build must need gate (nothing is built or uploaded before the gate)");
    if ("if" in build)
      flag(`build must have no if, so that it runs only after the gate passed (got ${canon(build.if)})`);
  }
  if (publish) {
    const at = stepRunning(NOT_RELEASED, "publish", publish, flag);
    const before = stepsOf(publish).slice(0, Math.max(at, 0));
    if (before.length !== using({ steps: before }, "actions/checkout").length) {
      flag(`publish must run ${NOT_RELEASED} right after its checkout, before anything else`);
    }
    stepRunning(PUSH_IMAGES, "publish", publish, flag);
    for (const { with: how } of using(publish, "actions/checkout")) {
      if (!same(how, CHECKOUT)) flag(`publish must check out with exactly ${canon(CHECKOUT)} (got ${canon(how)})`);
    }
  }
  for (const [name, job] of Object.entries(jobs)) {
    const push = stepsOf(job)
      .flatMap(runOf)
      .find((line) => PUSHES.test(line));
    if (push !== undefined)
      flag(`job ${name} pushes an image itself, not by ${PUSH_IMAGES} (got ${canon(push.trim())})`);
  }
  if (rehearse) {
    // a command goes on over lines that end in a backslash
    const commands = stepsOf(rehearse)
      .flatMap((step) => (typeof step.run === "string" ? step.run.replaceAll("\\\n", " ").split("\n") : []))
      .filter((line) => /\bgh\s+release\b/.test(line));
    if (commands.length === 0 || !commands.every(isDraft)) {
      flag("rehearse's gh release create must carry --draft --prerelease (a rehearsal publishes nothing)");
    }
  }
}

function bothReleaseWorkflows(doc, flag) {
  if ("defaults" in doc) flag(`the workflow must have no defaults (got ${canon(doc.defaults)})`);
  for (const [name, job] of jobsOf(doc)) {
    if ("defaults" in job) flag(`job ${name} must have no defaults (got ${canon(job.defaults)})`);
    for (const step of using(job, "actions/checkout")) {
      if (step.with?.["persist-credentials"] !== false)
        flag(`job ${name}: a checkout without persist-credentials: false`);
    }
    if ("continue-on-error" in job || stepsOf(job).some((step) => "continue-on-error" in step)) {
      flag(`job ${name}: continue-on-error (a failed step must stop the release)`);
    }
  }
}

/** The problems of the workflows, as data by their paths; each "<path>: <what>". */
export function judge(workflows) {
  const problems = [];
  if (!workflows[RL] || !workflows[RB]) problems.push(`${DIR}: release.yml or release-build.yml is missing`);
  for (const [file, doc] of Object.entries(workflows)) {
    const flag = (message) => problems.push(`${file}: ${message}`);
    everyWorkflow(file, doc, flag);
    if (file === RL) release(doc, flag);
    if (file === RB) releaseBuild(doc, flag);
    if (file === RL || file === RB) bothReleaseWorkflows(doc, flag);
  }
  return problems;
}

/** The workflows of a folder, the repository's, as data by their paths, and why one could not be read. */
export function readWorkflows(folder = path.join(ROOT, DIR)) {
  const workflows = {};
  const problems = [];
  for (const name of fs.readdirSync(folder).toSorted()) {
    if (!/\.ya?ml$/.test(name)) continue;
    try {
      workflows[`${DIR}/${name}`] = parse(fs.readFileSync(path.join(folder, name), "utf8"));
    } catch (error) {
      problems.push(`${DIR}/${name}: cannot read (${error.message})`);
    }
  }
  return { workflows, problems };
}

if (import.meta.main) {
  const { workflows, problems } = readWorkflows();
  problems.push(...judge(workflows));
  if (problems.length > 0) failing("workflows")(problems.join("\n"));
  console.log(`workflows: ok (${Object.keys(workflows).length} workflows)`);
}
