// The samples of tools/workflows.mjs: the repository's workflows as they are, and changed one way each (release-build.yml's
// own rules have theirs in tools/workflows-rb.test.mjs). A change is made to the workflow as it is read, not to its
// text: an action's version, a time limit, one more shard or a comment is none of a sample's business.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { swapped, testSamples, theOne } from "./samples.mjs";
import { parse } from "./workflows-read.mjs";
import { RL, judge, readWorkflows } from "./workflows.mjs";

const CI = ".github/workflows/ci.yml";
const RELEASE_BUILD = "./.github/workflows/release-build.yml";
const { workflows, problems } = readWorkflows();

const of = (file) => (name, want, change) => [
  name,
  (world) => change(world[file].jobs, world[file]),
  `${file}: ${want}`,
];
const ci = of(CI);
const release = of(RL);
/** A workflow more, of one job. */
const added = (name, want, on, job) => {
  const file = `.github/workflows/${name}.yml`;
  return [
    `a new workflow, ${name}`,
    (world) => (world[file] = { on, permissions: { contents: "read" }, jobs: { one: job } }),
    `${file}: ${want}`,
  ];
};
const RUNNER = { "runs-on": "ubuntu-24.04" };

const step = (job, name) => theOne(`the step "${name}"`, job.steps, (one) => one.name === name);
const checkout = (job) =>
  theOne("the step that checks out", job.steps, ({ uses }) => uses?.startsWith("actions/checkout@"));
const without = (job, name) => job.steps.splice(job.steps.indexOf(step(job, name)), 1);
const edit = (one, part, by) => (one.run = swapped(one.run, part, by));

const NOT_RELEASED = "publish has no step that runs exactly sh deploy/release-publish.sh not-released";
const PUSH_IMAGES = "publish has no step that runs exactly sh deploy/release-publish.sh push-images";
const FIRST = "publish must run sh deploy/release-publish.sh not-released right after its checkout";
const NOTES = 'version has no step that runs exactly test -f "docs/release-notes/v$BASE.md"';
const DRAFT = "rehearse's gh release create must carry --draft --prerelease";
const ANCESTRY = "version must check that the commit is on main's history";

const SAMPLES = [
  // every workflow
  ci("write-all at the top", "top-level permissions must be exactly", (_, doc) => (doc.permissions = "write-all")),
  ci("no permissions at the top", "top-level permissions must be exactly", (_, doc) => delete doc.permissions),
  release("contents: write at the top", "top-level permissions must be exactly", (_, doc) => {
    doc.permissions.contents = "write";
  }),
  ci("on workflow_run too", "on may hold only", (_, doc) => (doc.on.workflow_run = { workflows: ["CI"] })),
  ci("on a list with repository_dispatch", "on may hold only", (_, doc) => {
    doc.on = ["push", "pull_request", "repository_dispatch"];
  }),
  release("on schedule too", "on may hold only", (_, doc) => (doc.on.schedule = [{ cron: "0 3 * * *" }])),
  added("bot", "on may hold only", "issue_comment", { ...RUNNER, steps: [{ run: "true" }] }),
  added("triage", "on may hold only", { pull_request_target: null }, { ...RUNNER, steps: [{ run: "make lint-web" }] }),
  ci("no jobs", "jobs must be a mapping of jobs", (_, doc) => delete doc.jobs),
  ci("a job that is no mapping", "jobs must be a mapping of jobs", (jobs) => (jobs.server = "make test")),
  ci("a matrix from an input", "job server's strategy must be literal", ({ server }) => {
    server.strategy.matrix.shard = "${{ fromJSON(inputs.shards) }}";
  }),
  ci("a job in an environment", "job server has an environment", ({ server }) => (server.environment = "release")),
  ci("a job that writes", "job server grants more than read", ({ server }) => {
    server.permissions = { contents: "write" };
  }),
  added(
    "nightly",
    "job one calls a reusable workflow",
    { push: null },
    { uses: RELEASE_BUILD, with: { upload: true } }
  ),
  release("a second call of release-build.yml, past the gate", "job prebuild calls a reusable workflow", (jobs) => {
    jobs.prebuild = { needs: "version", uses: RELEASE_BUILD, with: { upload: true } };
  }),
  [
    "release-build.yml gone",
    (world) => delete world[".github/workflows/release-build.yml"],
    ".github/workflows: release.yml or release-build.yml is missing",
  ],

  // release.yml: when it runs
  release("a push of branches", "on.push must be exactly", (_, doc) => (doc.on.push.branches = ["main"])),
  release("a push of v*", "on.push must be exactly", (_, doc) => (doc.on.push.tags = ["v*"])),
  release("called by another workflow", "on must be exactly push and workflow_dispatch", (_, doc) => {
    doc.on.workflow_call = null;
  }),
  release("base with a default", "workflow_dispatch must have exactly one input", (_, doc) => {
    doc.on.workflow_dispatch.inputs.base.default = "0.1.0";
  }),

  // its jobs
  ...["version", "gate", "build", "publish", "rehearse"].map((name) =>
    release(`${name} gone`, `job ${name} is missing`, (jobs) => delete jobs[name])
  ),
  release("version in the environment", "job version has an environment", ({ version }) => {
    version.environment = "release";
  }),
  release("build with packages: write", "job build grants more than read", ({ build }) => {
    build.permissions = { contents: "read", packages: "write" };
  }),
  ...[
    ["publish", "push"],
    ["rehearse", "workflow_dispatch"],
  ].flatMap(([name, event]) => [
    release(`${name} outside the environment`, `${name} must be in environment release`, (jobs) => {
      delete jobs[name].environment;
    }),
    release(`${name} with write-all`, `${name}'s permissions must be exactly`, (jobs) => {
      jobs[name].permissions = "write-all";
    }),
    release(`${name} on any event`, `${name} must run only on ${event}`, (jobs) => delete jobs[name].if),
    release(`${name} without build`, `${name} must need build`, (jobs) => (jobs[name].needs = "version")),
  ]),
  release("rehearse with packages: write", "rehearse's permissions must be exactly", ({ rehearse }) => {
    rehearse.permissions.packages = "write";
  }),

  // version
  release("the check of main's history gone", ANCESTRY, ({ version }) => without(version, "Version")),
  release("the check of main's history commented out", ANCESTRY, ({ version }) =>
    edit(step(version, "Version"), "git merge-base --is-ancestor", "# \n# git merge-base --is-ancestor")
  ),
  release("the release notes not looked for", NOTES, ({ version }) => without(version, "Release notes")),
  release("missing release notes let through", NOTES, ({ version }) =>
    edit(step(version, "Release notes"), "exit 1", "exit 0")
  ),
  release("missing release notes let through by || true", NOTES, ({ version }) => {
    const notes = step(version, "Release notes");
    notes.run = `${notes.run.trimEnd()} || true\n`;
  }),
  release("the release notes looked for on an if", 'version: step "Release notes" may have only', ({ version }) => {
    step(version, "Release notes").if = "${{ false }}";
  }),

  // gate
  release("gate with contents: write", "gate's permissions must be exactly", ({ gate }) => {
    gate.permissions.contents = "write";
  }),
  release("gate after build", "gate must not need build", ({ gate }) => (gate.needs = ["version", "build"])),
  release("gate without version", "gate must need version", ({ gate }) => delete gate.needs),
  release("the gate not asked", "gate has no step that runs exactly node tools/release-gate.mjs", ({ gate }) =>
    edit(step(gate, "Gate"), "release-gate.mjs", "release-gate.mjs || true")
  ),
  release("the gate asked on an if", 'gate: step "Gate" may have only the keys', ({ gate }) => {
    step(gate, "Gate").if = "${{ false }}";
  }),
  release("the gate asked in a shell that runs nothing", 'gate: step "Gate" may have only the keys', ({ gate }) => {
    step(gate, "Gate").shell = "true {0}";
  }),
  release("something run before the gate", "gate must run nothing but", ({ gate }) => {
    gate.steps.unshift({ run: "echo 'process.exit(0)' > tools/release-gate.mjs" });
  }),

  // build
  release("another workflow called", "build must call", ({ build }) => (build.uses = "./.github/workflows/ci.yml")),
  release("build without upload", "build must pass upload: true", ({ build }) => (build.with.upload = false)),
  release("build without the gate", "build must need gate", ({ build }) => (build.needs = "version")),
  release("build after a failed gate", "build must have no if", ({ build }) => (build.if = "${{ always() }}")),

  // publish
  release("publish that does not ask for the release", NOT_RELEASED, ({ publish }) => {
    without(publish, "Not yet released");
  }),
  release("publish that asks and goes on", NOT_RELEASED, ({ publish }) => {
    step(publish, "Not yet released").run += " || true";
  }),
  release("publish that asks on an if", 'publish: step "Not yet released" may have only the keys', ({ publish }) => {
    step(publish, "Not yet released").if = "${{ false }}";
  }),
  release("publish that asks after the push", FIRST, ({ publish }) => {
    const [asks] = without(publish, "Not yet released");
    publish.steps.splice(publish.steps.indexOf(step(publish, "Push the images")) + 1, 0, asks);
  }),
  release("publish of another commit's script", "publish must check out with exactly", ({ publish }) => {
    checkout(publish).with.ref = "main";
  }),
  release("publish that checks out once more", "publish must check out with exactly", ({ publish }) => {
    const { uses } = checkout(publish);
    publish.steps.push({ uses, with: { "persist-credentials": false, repository: "x/y" } });
  }),
  release("publish that pushes by itself", "job publish pushes an image itself", ({ publish }) => {
    publish.steps.push({ run: 'docker push "$IMAGE:latest"' });
  }),
  release("publish that pushes and goes on", PUSH_IMAGES, ({ publish }) => {
    step(publish, "Push the images").run += " || true";
  }),

  // rehearse
  release("a rehearsal that is no draft", DRAFT, ({ rehearse }) =>
    edit(step(rehearse, "Draft release"), "--draft --prerelease ", "")
  ),
  release("a rehearsal with --draft=false", DRAFT, ({ rehearse }) =>
    edit(step(rehearse, "Draft release"), "--draft ", "--draft=false ")
  ),
  release("a rehearsal that releases nothing", DRAFT, ({ rehearse }) => without(rehearse, "Draft release")),

  // both release workflows
  release("a checkout that keeps its credentials", "job version: a checkout without persist", ({ version }) => {
    checkout(version).with["persist-credentials"] = true;
  }),
  release("a checkout that says nothing of them", "job publish: a checkout without persist", ({ publish }) => {
    delete checkout(publish).with;
  }),
  release("a job that goes on", "job gate: continue-on-error", ({ gate }) => (gate["continue-on-error"] = true)),
  release("a step that goes on", "job gate: continue-on-error", ({ gate }) => {
    step(gate, "Gate")["continue-on-error"] = true;
  }),
  release("defaults of its own", "the workflow must have no defaults", (_, doc) => {
    doc.defaults = { run: { shell: "true {0}" } };
  }),
  release("a job with defaults of its own", "job publish must have no defaults", ({ publish }) => {
    publish.defaults = { run: { shell: "true {0}" } };
  }),
];

test("every workflow is read", () => assert.deepEqual(problems, []));
testSamples({ world: workflows, judge, samples: SAMPLES });

for (const [name, text, want] of [
  ["a key twice", "permissions: read-all\npermissions: write-all\n", /Map keys must be unique/],
  ["an alias", "permissions: &p\n  contents: read\nx: *p\n", /it holds a YAML alias/],
  ["a tag it does not know", "on: !event push\n", /Unresolved tag/],
  ["no mapping", "- push\n", /it is not a mapping/],
  ["nothing", "", /it is not a mapping/],
])
  test(`a workflow it does not read: ${name}`, () => assert.throws(() => parse(text), want));
test("a workflow that is not read is a problem", (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "workflows-"));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  fs.writeFileSync(path.join(folder, "bad.yaml"), "- push\n");
  assert.deepEqual(readWorkflows(folder), {
    workflows: {},
    problems: [".github/workflows/bad.yaml: cannot read (it is not a mapping)"],
  });
});
