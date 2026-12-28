// The samples of tools/workflows-rb.mjs: the repository's release-build.yml changed one way each, as those of
// tools/workflows.test.mjs are.
import { RELEASE_BUILD_PATHS } from "./release-build-paths.mjs";
import { testSamples, theOne } from "./samples.mjs";
import { RB, judge, readWorkflows } from "./workflows.mjs";

const { workflows } = readWorkflows();
const sample = (name, want, change) => [name, (world) => change(world[RB].jobs, world[RB]), `${RB}: ${want}`];
const both = (rule) => ["runtime", "runtime-release"].flatMap(rule);

const step = (job, name) => theOne(`the step "${name}"`, job.steps, (one) => one.name === name);
const without = (job, name) => job.steps.splice(job.steps.indexOf(step(job, name)), 1);
const UPLOAD = { uses: "actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9", with: { path: "dist" } };
const AFTER = "!cancelled() && steps.inputs.outcome == 'success'";
const INPUTS = 'sh deploy/release-inputs.sh dist amd64 "$VERSION"';
const [PATH] = RELEASE_BUILD_PATHS;

const SAMPLES = [
  // when it runs
  sample("on pull_request_target too", "on must be exactly workflow_call", (_, doc) => {
    doc.on.pull_request_target = null;
  }),
  sample("a push of anything", "on.push must have branches and take no tags", (_, doc) => delete doc.on.push.branches),
  sample("a push of tags", "on.push must have branches and take no tags", (_, doc) => (doc.on.push.tags = ["v*"])),
  sample("a push of all tags but some", "on.push must have branches and take no tags", (_, doc) => {
    doc.on.push["tags-ignore"] = ["w*"];
  }),
  sample("a path gone", `on.push.paths lacks ${PATH}`, (_, { on }) => {
    on.push.paths = on.push.paths.filter((path) => path !== PATH);
  }),
  sample("a path more", "on.push.paths has README.md", (_, { on }) => on.push.paths.push("README.md")),
  sample("a path twice", `on.push.paths lists ${PATH} 2 times`, (_, { on }) => on.push.paths.push(PATH)),
  sample("an upload asked for by hand", "workflow_dispatch must have no upload input", (_, { on }) => {
    on.workflow_dispatch.inputs.upload = { type: "boolean", default: true };
  }),
  sample(
    "an upload unless told not to",
    "workflow_call's upload must be a boolean defaulting to false",
    (_, { on }) => {
      on.workflow_call.inputs.upload.default = true;
    }
  ),

  // its jobs
  ...["check", "build", "smoke", "runtime", "runtime-release"].flatMap((name) => [
    sample(`${name} gone`, `job ${name} is missing`, (jobs) => delete jobs[name]),
    sample(`${name} at any time`, `job ${name} must run only if`, (jobs) => delete jobs[name].if),
  ]),
  sample("check with an upload", "job check uploads but does not run only if", ({ check }) => check.steps.push(UPLOAD)),
  sample("check that writes", "job check grants more than read", ({ check }) => {
    check.permissions = { contents: "write" };
  }),
  sample("check with a matrix from an input", "job check's strategy must be literal", ({ check }) => {
    check.strategy.matrix.include = "${{ fromJSON(inputs.matrix) }}";
  }),
  sample("build in the environment", "job build has an environment", ({ build }) => {
    build.environment = { name: "release" };
  }),
  sample("a checkout that keeps its credentials", "job check: a checkout without persist", ({ check }) => {
    delete theOne("the step that checks out", check.steps, ({ uses }) => uses?.startsWith("actions/checkout@")).with;
  }),
  sample("runtime-release without build", "job runtime-release must need build", (jobs) => {
    delete jobs["runtime-release"].needs;
  }),
  sample(
    "the release's evidence missed without a word",
    'job runtime-release: step "Upload the evidence (runtime-release)" must upload with if-no-files-found: error',
    (jobs) => {
      step(jobs["runtime-release"], "Upload the evidence (runtime-release)").with["if-no-files-found"] = "warn";
    }
  ),

  // the two runtime jobs' steps
  ...both((name) => {
    const the = (what) => `${what} (${name})`;
    const says = (what) => `job ${name}: step "${the(what)}"`;
    const on = (what, want, change) => sample(`${name}: ${what}`, want, (jobs) => change(jobs[name]));
    const exactly = (what, script) =>
      ["|| true", "-- --grep K15"].map((more) =>
        on(`${what} with ${more}`, `${says(what)} must run exactly ${script}`, (job) => {
          step(job, the(what)).run += ` ${more}`;
        })
      );
    return [
      on("no release inputs", `job ${name} has no step that runs exactly ${INPUTS}`, (job) =>
        without(job, the("Release inputs"))
      ),
      on("the release inputs let through", `job ${name} has no step that runs exactly ${INPUTS}`, (job) => {
        step(job, the("Release inputs")).run += " || true";
      }),
      on("the release inputs on an if", `${says("Release inputs")} may have only the keys`, (job) => {
        step(job, the("Release inputs")).if = "${{ false }}";
      }),
      on("the release inputs under another id", `${says("Release inputs")} must have id inputs`, (job) => {
        step(job, the("Release inputs")).id = "release";
      }),
      on("the release inputs after the tests", `${says("Compose")} runs before the release inputs`, (job) =>
        job.steps.push(...without(job, the("Release inputs")))
      ),
      ...["Chromium", "Compose", "Drill", "Measurement", "Benchmarks"].flatMap((what) => [
        on(`${what} at any time`, `${says(what)} must run if ${AFTER}`, (job) => delete step(job, the(what)).if),
        on(`${what} never`, `${says(what)} must run if ${AFTER}`, (job) => {
          step(job, the(what)).if = `\${{ false && ${AFTER} }}`;
        }),
        on(`${what} in a shell that runs nothing`, `${says(what)} may have only the keys`, (job) => {
          step(job, the(what)).shell = "true {0}";
        }),
      ]),
      ...exactly("Compose", "pnpm --filter @nerve/e2e run test:release-compose"),
      ...exactly("Drill", "pnpm --filter @nerve/e2e run test:release-drill"),
      ...exactly("Measurement", "pnpm --filter @nerve/e2e run test:release-measure"),
      ...exactly("Benchmarks", "go test"),
      ...["compose", "drill", "measure"].map((script) =>
        on(`no test:release-${script}`, `job ${name} runs no test:release-${script}`, (job) => {
          job.steps = job.steps.filter(({ run }) => !run?.includes(`test:release-${script}`));
        })
      ),
      ...["Compose", "Drill"].map((what) =>
        on(
          `${what} after the measurement`,
          `job ${name}: test:release-${what.toLowerCase()} must run before test:release-measure`,
          (job) => job.steps.push(...without(job, the(what)))
        )
      ),
      on("no evidence printed", `job ${name} prints no evidence`, (job) => without(job, the("Evidence"))),
      on("the evidence of a job past its time not printed", `${says("Evidence")} prints the evidence`, (job) => {
        step(job, the("Evidence")).if = "${{ !cancelled() }}";
      }),
    ];
  }),
];

testSamples({ world: workflows, judge, samples: SAMPLES });
