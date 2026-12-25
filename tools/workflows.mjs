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
//   any other job read only and without an environment. M8 P7c spec §2.5 (R10: a step's run line by line, not shell):
//   G1, publish's gh release view step, before any push or release, exits 1 in each case arm (a line ending ;;) but
//   "release not found", and from the gh release view line to its fi (v$VERSION is released) exits 1 and no other
//   way; G2, each docker push step first reads the tag (imagetools inspect --raw) and exits 1 when its digest is not
//   $id; G3, version runs test -f on the release notes as the line test -f "…" || { …; exit 1; }, and gate needs
//   version. G1's released branch and G3's whole line are the whole-branch review's M1 (the controller's ruling
//   2026-12-19): an exit 0 in that branch, and a trailing || true on that line, went through. The steps holding G1
//   and G3 have no if and no exit but exit 1 anywhere (the limited re-review's N1, the controller's ruling 2026-12-21);
//   an exit is one at a line's start or after ;, &&, ||, {, then or else, not the word in an echo's text (its O1).
// - release-build.yml: tools/workflows-rb.mjs (split out of this file, M8 P7c spec §2.12), with its runtime jobs.
// - Both release workflows: every actions/checkout has persist-credentials: false; no job or step has
//   continue-on-error.
// The samples (tools/workflows-samples.mjs and the -rb, -guards and -runtime ones it imports) are the real workflows
// broken one way each, and a few changed one way that must give no problem.
// usage: node tools/workflows.mjs                (the repository's workflows; make lint-web)
//        node tools/workflows.mjs --self-check   (the samples; make lint-web)
import fs from "node:fs";
import path from "node:path";
import { parseDocument, visit } from "yaml";
import { canon, isMap, jobsOf, keys, list, releaseBuild, runOf, same, stepsOf, using } from "./workflows-rb.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIR = ".github/workflows";
const RL = `${DIR}/release.yml`;
const RB = `${DIR}/release-build.yml`;
const CALL = `./${RB}`;
const EVENTS = ["push", "pull_request", "workflow_dispatch", "workflow_call"];
const GATE = "node tools/release-gate.mjs";
const ANCESTRY = 'git merge-base --is-ancestor "$GITHUB_SHA" origin/main';
const PUBLISH = { contents: "write", packages: "write", "id-token": "write", attestations: "write" };
const VIEW = 'gh release view "v$VERSION"';
const NOT_FOUND = '*"release not found"*)';
const INSPECT = 'docker buildx imagetools inspect --raw "$ref"';
const NOTES = 'test -f "docs/release-notes/v$BASE.md"';
const DOCKER_PUSH = /\bdocker\s+(?:image\s+)?push\b/;
const PUBLISHES = /\bdocker\s+(?:image\s+)?push\b|\bgh\s+release\s+create\b/;

const readOnly = (perms) =>
  perms == null ||
  perms === "read-all" ||
  (isMap(perms) && Object.values(perms).every((v) => v === "read" || v === "none"));
const scripts = (job) => stepsOf(job).flatMap((s) => (typeof s.run === "string" ? [s.run] : []));
const lines = (job) => scripts(job).flatMap((script) => script.split("\n"));
const EXIT = /\bexit 1\b/;
// an exit as a command, at a line's start or after ;, &&, ||, {, then or else (the limited re-review's O1: the word in
// an echo's text is none): exit 1, and any other exit (exit 0, a bare exit after an echo) that ends a step successfully
const AT_COMMAND = String.raw`(?:^|[;{]|&&|\|\||\b(?:then|else)\b)\s*`;
const EXIT_1 = new RegExp(String.raw`${AT_COMMAND}exit 1\b`);
const OTHER_EXIT = new RegExp(String.raw`${AT_COMMAND}exit\b(?!\s+1\b)`);
// the line that ends an if's branch (G1, G2)
const ENDS_BRANCH = /^\s*(?:fi|else|elif)\b/;
// G3's line: the release notes' test, then the block that fails, and nothing after it
const NOTES_LINE = (l) => l.trim().startsWith(`${NOTES} || {`) && l.trimEnd().endsWith("exit 1; }");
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
  const { version, gate, build, publish, rehearse } = jobs;
  if (version && !lines(version).some((line) => !line.trim().startsWith("#") && line.includes(ANCESTRY))) {
    flag(`version must check that the commit is on main's history (${ANCESTRY})`);
  }
  if (version) {
    const G3 = "version must fail when its release notes are missing (G3)";
    const notes = stepsOf(version).filter((step) => runOf(step).some(NOTES_LINE));
    if (notes.length === 0) flag(`${G3}: no step runs ${NOTES} || { …; exit 1; } as a line`);
    for (const step of notes) onlyExit1(G3, step, runOf(step), flag);
  }
  if (gate) {
    if (!same(gate.permissions, { actions: "read", contents: "read" })) {
      flag(`gate's permissions must be exactly {actions: read, contents: read} (got ${canon(gate.permissions)})`);
    }
    if (list(gate.needs).includes("build")) flag("gate must not need build (it runs before anything is built)");
    if (!list(gate.needs).includes("version")) flag("gate must need version (G3: the release notes are checked first)");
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
  if (publish) notReleasedFirst(publish, flag);
  if (publish) readBeforePush(publish, flag);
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

// G1: publish goes on only when gh release view answers "release not found", before it pushes or creates anything
function notReleasedFirst(publish, flag) {
  const G1 = "publish must stop unless v$VERSION is not released yet (G1)";
  const steps = stepsOf(publish);
  const at = steps.findIndex((step) => runOf(step).some((l) => l.includes(VIEW)));
  if (at < 0) return flag(`${G1}: no step runs ${VIEW}`);
  const run = runOf(steps[at]);
  const [name, arms] = [canon(steps[at].name), run.filter((l) => /;;\s*$/.test(l))];
  if (!arms.some((l) => l.trim().startsWith(NOT_FOUND))) flag(`${G1}: step ${name} has no case arm ${NOT_FOUND}`);
  for (const arm of arms.filter((l) => !l.trim().startsWith(NOT_FOUND) && !EXIT.test(l))) {
    flag(`${G1}: step ${name} goes on at ${canon(arm.trim())} (every case arm but ${NOT_FOUND} must exit 1)`);
  }
  // gh release view succeeds when v$VERSION is released: from its line to the fi, exit 1 and no other exit (the
  // whole-branch review's M1, the controller's ruling 2026-12-19: an exit 0 there went on to publish)
  const view = run.findIndex((l) => l.includes(VIEW));
  const fi = run.findIndex((l, k) => k > view && ENDS_BRANCH.test(l));
  const end = fi < 0 ? run.length : fi;
  const released = run.slice(view, end);
  if (!released.some((l) => EXIT_1.test(l)) || released.some((l) => OTHER_EXIT.test(l))) {
    flag(`${G1}: step ${name} goes on when v$VERSION is released (from ${VIEW} to its fi: exit 1, and no other exit)`);
  }
  // the rest of the step stops only by exit 1 too, and no if skips it (the limited re-review's N1 3)
  onlyExit1(G1, steps[at], [...run.slice(0, view), ...run.slice(end)], flag);
  const first = steps.findIndex((step) => runOf(step).some((l) => PUBLISHES.test(l)));
  if (first >= 0 && first <= at) flag(`${G1}: step ${name} runs after ${canon(steps[first].name)}, which publishes`);
}

// The step holding G1 or G3 runs whenever its job does and stops only by exit 1 (the limited re-review's N1 3, 4; the
// controller's ruling 2026-12-21): an if may skip it, and any other exit in its lines ends it successfully.
function onlyExit1(rule, step, runLines, flag) {
  const name = canon(step.name);
  if ("if" in step) flag(`${rule}: step ${name} must have no if (got ${canon(step.if)})`);
  const other = runLines.find((l) => OTHER_EXIT.test(l));
  if (other !== undefined) flag(`${rule}: step ${name} has an exit other than exit 1 (got ${canon(other.trim())})`);
}

// G2: before each docker push, publish reads the remote tag and stops when its config digest is another build's
function readBeforePush(publish, flag) {
  const G2 = "publish must read each remote tag before it pushes (G2)";
  for (const step of stepsOf(publish)) {
    const [name, run] = [canon(step.name), runOf(step)];
    const push = run.findIndex((l) => DOCKER_PUSH.test(l));
    if (push < 0) continue;
    const read = run.findIndex((l) => l.includes(INSPECT));
    if (read < 0 || read > push) flag(`${G2}: step ${name} has no ${INSPECT} before its docker push`);
    // the comparison with this build's $id, then an exit 1 before its if ends
    const compare = run.findIndex((l) => l.includes("!=") && l.includes('"$id"'));
    const fi = run.findIndex((l, k) => k > compare && ENDS_BRANCH.test(l));
    if (compare < 0 || compare > push || !run.slice(compare + 1, fi < 0 ? push : fi).some((l) => EXIT.test(l))) {
      flag(`${G2}: step ${name} does not exit 1 when the remote tag's config digest is not "$id"`);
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

// A job's lines in a workflow's text: its key and all that is indented under it.
const jobLines = (text, job) => new RegExp(`^ {2}${job}:\\n(?: {4}.*\\n|\\n)*`, "m").exec(text)?.[0] ?? "";

// A sample's files: the real ones with its edits. An old text must occur exactly once, in the file or, when the edit
// names a job, in that job; null adds a file.
function edited(real, edits) {
  const files = new Map(real);
  for (const [file, old, text, job] of edits) {
    if (old === null) {
      files.set(file, text);
      continue;
    }
    const current = files.get(file) ?? "";
    const scope = job === undefined ? current : jobLines(current, job);
    const count = scope.split(old).length - 1;
    if (count !== 1) {
      const where = job === undefined ? file : `${file}, job ${job}`;
      throw new Error(`${where}: ${JSON.stringify(old.slice(0, 70))} occurs ${count} times, not once`);
    }
    files.set(
      file,
      current.replace(scope, () => scope.replace(old, () => text))
    );
  }
  return files;
}

function misjudgedSamples(real, samples) {
  const wrong = [];
  const found = judge(real);
  if (found.length > 0) wrong.push(`the repository's workflows: ${found.join("; ")}`);
  for (const { name, edits, want } of samples) {
    let problems;
    try {
      problems = judge(edited(real, edits));
    } catch (error) {
      wrong.push(`${name}: ${error.message}`);
      continue;
    }
    if (want === null ? problems.length > 0 : !problems.some((problem) => problem.startsWith(want))) {
      const what = want === null ? "want no problem" : `no problem starts with "${want}"`;
      wrong.push(`${name}: ${what} (got ${problems.join("; ") || "none"})`);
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
  // loaded only here: the samples read the workflows themselves, and a missing one is judge's to report
  const { SAMPLES } = await import("./workflows-samples.mjs");
  const wrong = misjudgedSamples(real, SAMPLES);
  if (wrong.length > 0) stop(`judges its samples wrongly:\n${wrong.join("\n")}`, 1);
  console.log(`workflows: the repository's workflows and ${SAMPLES.length} samples judged as expected`);
} else {
  const problems = judge(real);
  for (const problem of problems) console.error(`workflows: ${problem}`);
  if (problems.length > 0) process.exit(1);
  console.log(`workflows: ok (${real.size} workflows)`);
}
