// The workflows' structure (M8 P7a spec §2.13; whole-branch review I2, which moved it into the repository from the
// ledger's rl-triggers.rb, re-120 o5). The keyword rules of tools/keywords.json match lines; this reads every
// .github/workflows/*.yml (and *.yaml) as data, with the yaml package (YAML 1.2: `on` is a key; flow or block style,
// quoting and key order do not matter), and checks what a line cannot show: what is missing and how jobs are wired. A
// file it cannot read, with a duplicate key, an unresolved tag or a YAML alias fails closed (re-120 o7).
// - Every workflow: top-level permissions exactly {contents: read}; `on` only push, pull_request, workflow_dispatch
//   and workflow_call (not pull_request_target, workflow_run, issue_comment, schedule, repository_dispatch …); every
//   job's strategy literal, no ${{ }} in it (keyword rule workflow-untrusted-inline lets ${{ matrix.* }} into run
//   lines, safe only while the matrix is written in the file); only release.yml's build calls a reusable workflow.
// - Outside release.yml: no job has an environment (a run that names a missing Environment creates it without
//   protection, spec R3) or a permission other than read or none.
// - release.yml: `on` exactly a push of tags ["v*.*.*"] and a workflow_dispatch whose only input is base, required,
//   no default; jobs version, gate, build, publish, rehearse; version checks that the commit is on main's history;
//   gate has exactly actions and contents read, does not need build and runs exactly `node tools/release-gate.mjs`
//   in its one run step, without an if; build calls ./.github/workflows/release-build.yml with upload: true, needs
//   gate and has no if (always() would build after a failed gate); publish (only on push) and rehearse (only on
//   workflow_dispatch) are in environment release and need build, publish with exactly contents, packages, id-token
//   and attestations write, rehearse with exactly contents write and every gh release command a draft prerelease;
//   any other job read only and without an environment.
// - release-build.yml: `on` exactly workflow_call, workflow_dispatch and push; on.push has branches and takes no tags;
//   workflow_dispatch has no upload input; workflow_call's upload is a boolean defaulting to false; build and smoke
//   run only if ${{ inputs.upload }}, check only if ${{ !inputs.upload }}, and every job with an upload-artifact step
//   only if ${{ inputs.upload }} (owner 2026-12-12 Q1 (A′): check uploads nothing).
// - Both release workflows: every actions/checkout has persist-credentials: false; no job or step has
//   continue-on-error.
// The samples (tools/workflows-samples.mjs) are the real workflows broken one way each.
// usage: node tools/workflows.mjs                (the repository's workflows; make lint-web)
//        node tools/workflows.mjs --self-check   (the samples; make lint-web)
import fs from "node:fs";
import path from "node:path";
import { parseDocument, visit } from "yaml";
import { SAMPLES } from "./workflows-samples.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIR = ".github/workflows";
const RL = `${DIR}/release.yml`;
const RB = `${DIR}/release-build.yml`;
const CALL = `./${RB}`;
const UPLOAD_IF = "${{ inputs.upload }}";
const CHECK_IF = "${{ !inputs.upload }}";
const EVENTS = ["push", "pull_request", "workflow_dispatch", "workflow_call"];
const GATE = "node tools/release-gate.mjs";
const ANCESTRY = 'git merge-base --is-ancestor "$GITHUB_SHA" origin/main';
const PUBLISH = { contents: "write", packages: "write", "id-token": "write", attestations: "write" };

const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const byKey = ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0);
// JSON with every mapping's keys sorted: the same value, whatever order it was written in
const canon = (value) =>
  JSON.stringify(value, (_, x) => (isMap(x) ? Object.fromEntries(Object.entries(x).toSorted(byKey)) : x)) ?? "nothing";
const same = (a, b) => canon(a) === canon(b);
const keys = (value) => (isMap(value) ? `{${Object.keys(value).join(", ")}}` : canon(value));
const list = (value) => (Array.isArray(value) ? value : value == null ? [] : [value]);
const readOnly = (perms) =>
  perms == null ||
  perms === "read-all" ||
  (isMap(perms) && Object.values(perms).every((v) => v === "read" || v === "none"));
const jobsOf = (doc) => Object.entries(isMap(doc.jobs) ? doc.jobs : {}).filter(([, job]) => isMap(job));
const stepsOf = (job) => list(job.steps).filter(isMap);
const using = (job, action) =>
  stepsOf(job).filter((s) => typeof s.uses === "string" && s.uses.startsWith(`${action}@`));
const scripts = (job) => stepsOf(job).flatMap((s) => (typeof s.run === "string" ? [s.run] : []));
const lines = (job) => scripts(job).flatMap((script) => script.split("\n"));
// a gh release command that makes a draft prerelease (a rehearsal publishes nothing)
const isDraft = (line) =>
  /\bgh\s+release\s+create\s/.test(line) && /\s--draft(?=\s|$)/.test(line) && /\s--prerelease(?=\s|$)/.test(line);
// the events of `on`, written as one name, a list or a mapping; null when it is none of them
const events = (on) => (typeof on === "string" ? [on] : Array.isArray(on) ? on : isMap(on) ? Object.keys(on) : null);

function load(text) {
  const doc = parseDocument(text);
  const problem = doc.errors[0] ?? doc.warnings[0];
  if (problem) throw new Error(problem.message.split("\n")[0]);
  visit(doc, {
    Alias() {
      throw new Error("it holds a YAML alias");
    },
  });
  const data = doc.toJS();
  if (!isMap(data)) throw new Error("it is not a mapping");
  return data;
}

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
  const { version, gate, build, rehearse } = jobs;
  if (version && !lines(version).some((line) => !line.trim().startsWith("#") && line.includes(ANCESTRY))) {
    flag(`version must check that the commit is on main's history (${ANCESTRY})`);
  }
  if (gate) {
    if (!same(gate.permissions, { actions: "read", contents: "read" })) {
      flag(`gate's permissions must be exactly {actions: read, contents: read} (got ${canon(gate.permissions)})`);
    }
    if (list(gate.needs).includes("build")) flag("gate must not need build (it runs before anything is built)");
    const runs = stepsOf(gate).filter((step) => "run" in step);
    if (runs.length !== 1 || runs[0].run !== GATE || "if" in runs[0]) {
      flag(`gate must run exactly ${GATE} in its one run step, without an if (got ${canon(runs.map((s) => s.run))})`);
    }
  }
  if (build) {
    if (build.uses !== CALL) flag(`build must call ${CALL} (got ${canon(build.uses)})`);
    if (build.with?.upload !== true) flag(`build must pass upload: true (got ${canon(build.with?.upload)})`);
    if (!list(build.needs).includes("gate"))
      flag("build must need gate (nothing is built or uploaded before the gate)");
    if ("if" in build)
      flag(`build must have no if, so that it runs only after the gate passed (got ${canon(build.if)})`);
  }
  if (rehearse) {
    // a command goes on over lines that end in a backslash
    const commands = scripts(rehearse)
      .flatMap((script) => script.replaceAll("\\\n", " ").split("\n"))
      .filter((line) => /\bgh\s+release\b/.test(line));
    if (commands.length === 0 || !commands.every(isDraft)) {
      flag("rehearse's gh release create must carry --draft --prerelease (a rehearsal publishes nothing)");
    }
  }
}

function releaseBuild(doc, flag) {
  const { on } = doc;
  if (!isMap(on) || !same(Object.keys(on).toSorted(), ["push", "workflow_call", "workflow_dispatch"])) {
    flag(`on must be exactly workflow_call, workflow_dispatch and push (got ${keys(on)})`);
  } else {
    const { push } = on;
    if (!(isMap(push) && "branches" in push && !("tags" in push) && !("tags-ignore" in push))) {
      flag(`on.push must have branches and take no tags (got ${keys(push)})`);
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
  ]) {
    if (!jobs[name]) flag(`job ${name} is missing`);
    else if (jobs[name].if !== want) flag(`job ${name} must run only if ${want} (got ${canon(jobs[name].if)})`);
  }
  for (const [name, job] of Object.entries(jobs)) {
    if (using(job, "actions/upload-artifact").length > 0 && job.if !== UPLOAD_IF) {
      flag(`job ${name} uploads but does not run only if ${UPLOAD_IF} (got ${canon(job.if)})`);
    }
  }
}

function bothReleaseWorkflows(doc, flag) {
  for (const [name, job] of jobsOf(doc)) {
    for (const step of using(job, "actions/checkout")) {
      if (step.with?.["persist-credentials"] !== false)
        flag(`job ${name}: a checkout without persist-credentials: false`);
    }
    if ("continue-on-error" in job || stepsOf(job).some((step) => "continue-on-error" in step)) {
      flag(`job ${name}: continue-on-error (a failed step must stop the release)`);
    }
  }
}

// The problems of a set of workflows (path → text), each "<path>: <what>"; none when all hold.
function judge(files) {
  const problems = [];
  if (!files.has(RL) || !files.has(RB)) problems.push(`${DIR}: release.yml or release-build.yml is missing`);
  for (const [file, text] of files) {
    const flag = (message) => problems.push(`${file}: ${message}`);
    let doc;
    try {
      doc = load(text);
    } catch (error) {
      flag(`cannot read (${error.message})`);
      continue;
    }
    everyWorkflow(file, doc, flag);
    if (file === RL) release(doc, flag);
    if (file === RB) releaseBuild(doc, flag);
    if (file === RL || file === RB) bothReleaseWorkflows(doc, flag);
  }
  return problems;
}

function stop(message, code) {
  console.error(`workflows: ${message}`);
  process.exit(code);
}

// The repository's workflows: path → text.
function readWorkflows() {
  const names = fs
    .readdirSync(path.join(ROOT, DIR))
    .filter((name) => /\.ya?ml$/.test(name))
    .toSorted();
  return new Map(names.map((name) => [`${DIR}/${name}`, fs.readFileSync(path.join(ROOT, DIR, name), "utf8")]));
}

// A sample's files: the real ones with its edits. An old text must occur exactly once; null adds a file.
function edited(real, edits) {
  const files = new Map(real);
  for (const [file, old, text] of edits) {
    if (old === null) {
      files.set(file, text);
      continue;
    }
    const current = files.get(file) ?? "";
    const count = current.split(old).length - 1;
    if (count !== 1) throw new Error(`${file}: ${JSON.stringify(old.slice(0, 70))} occurs ${count} times, not once`);
    files.set(
      file,
      current.replace(old, () => text)
    );
  }
  return files;
}

function misjudgedSamples(real) {
  const wrong = [];
  const found = judge(real);
  if (found.length > 0) wrong.push(`the repository's workflows: ${found.join("; ")}`);
  for (const { name, edits, want } of SAMPLES) {
    let problems;
    try {
      problems = judge(edited(real, edits));
    } catch (error) {
      wrong.push(`${name}: ${error.message}`);
      continue;
    }
    if (!problems.some((problem) => problem.startsWith(want))) {
      wrong.push(`${name}: no problem starts with "${want}" (got ${problems.join("; ") || "none"})`);
    }
  }
  return wrong;
}

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--self-check")) {
  stop("usage: node tools/workflows.mjs [--self-check]", 2);
}
let real;
try {
  real = readWorkflows();
} catch (error) {
  stop(`cannot read ${DIR}: ${error.message}`, 2);
}
if (args[0] === "--self-check") {
  const wrong = misjudgedSamples(real);
  if (wrong.length > 0) stop(`judges its samples wrongly:\n${wrong.join("\n")}`, 1);
  console.log(`workflows: the repository's workflows and ${SAMPLES.length} samples judged as expected`);
} else {
  const problems = judge(real);
  for (const problem of problems) console.error(`workflows: ${problem}`);
  if (problems.length > 0) process.exit(1);
  console.log(`workflows: ok (${real.size} workflows)`);
}
