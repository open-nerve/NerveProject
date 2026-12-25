// The samples of tools/workflows.mjs for release-build.yml (RB), split out of tools/workflows-samples.mjs (M8 P7c
// spec §2.5): the same edits, in their order, moved here as they were, with their group comments; that file imports
// RB_SAMPLES and puts them after its own. The names and helpers both files use (WF, CHECKOUT, after, one) live here,
// as tools/notices-world.mjs's do for tools/notices-samples.mjs: importing them back from there would be a cycle.
// RL and RB are here too, with "export ", for tools/workflows-samples-guards.mjs and -runtime.mjs (fix round E): the
// runtime jobs' samples moved to the latter, spread right after RB_SAMPLES.
import fs from "node:fs";
import path from "node:path";

export const WF = ".github/workflows";
export const RB = `${WF}/release-build.yml`;
export const RL = `${WF}/release.yml`;
const read = (file) => fs.readFileSync(path.resolve(import.meta.dirname, "..", file), "utf8");
// Read from the workflows, not copied: the tool judges neither an action's commit and version nor a comment, so a
// change to either must leave the samples as they are. CHECKOUT is release.yml's actions/checkout as it is pinned.
// CHECK is the whole check job, for edits to lines that other jobs repeat: only comments stand next to them.
export const CHECKOUT = /actions\/checkout@.*/.exec(read(RL))[0];
const CHECK = /^ {2}check:\n(?: {4}.*\n|\n)*/m.exec(read(RB))[0];
// check's name line: runtime has the same if (M8 P7c spec §2.12), so check's anchors start at its name
const CHECK_JOB = "    name: check (${{ matrix.arch }})\n";
const RB_MATRIX =
  "        include:\n          - arch: amd64\n            runner: ubuntu-24.04\n          - arch: arm64\n            runner: ubuntu-24.04-arm\n";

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
    [RB, CHECK, CHECK.replace("        with:\n          persist-credentials: false\n", "")],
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
    [RB, CHECK, CHECK.replace(RB_MATRIX, "        include: ${{ fromJSON(inputs.matrix) }}\n")],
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
];
