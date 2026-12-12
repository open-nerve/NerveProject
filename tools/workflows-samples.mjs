// The samples of tools/workflows.mjs, kept apart from the tool as tools/parity-samples.mjs is: each one is the
// repository's real workflows with one edit and the problem it must give (the start of one of the tool's lines). An
// edit is [file, old, new]: the old text must occur exactly once in that file, so a sample whose anchor has moved fails
// loudly instead of judging the real file; [file, null, text] adds a new file. They are the drafter's 31 edits
// (L/probes/fix2-wf/run.sh, rewritten for the real files; "fix2 <n>"), the whole-branch review's A1, A2b, B1–B10,
// C1–C6 and D7 ("wb", L/probes/wb/keywords/run.mjs; B1, B3, B4, B6–B10 are the same edits as fix2's) and a few for the
// rules the review added ("fxa"). The real files themselves must give no problem.
const WF = ".github/workflows";
const RL = `${WF}/release.yml`;
const RB = `${WF}/release-build.yml`;
const CI = `${WF}/ci.yml`;
const CHECKOUT = "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1";
const RB_MATRIX =
  "        include:\n          - arch: amd64\n            runner: ubuntu-24.04\n          - arch: arm64\n";
const CI_ON = "on:\n  push:\n  pull_request:\n";

const after = (file, anchor, added) => [file, anchor, anchor + added];
const one = (name, [file, old, text], want) => ({ name, edits: [[file, old, text]], want: `${file}: ${want}` });

export const SAMPLES = [
  // the drafter's 31
  one(
    "fix2 1 (t13-mut-rl-branch): RL's push also takes branches",
    after(RL, '    tags: ["v*.*.*"]\n', "    branches: [main]\n"),
    "on.push must be exactly"
  ),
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
    "fix2 3: RL also on workflow_call",
    [RL, "        required: true\n\npermissions:", "        required: true\n  workflow_call:\n\npermissions:"],
    "on must be exactly push and workflow_dispatch"
  ),
  one("fix2 4: RL's tag pattern v*", [RL, '["v*.*.*"]', '["v*"]'], "on.push must be exactly"),
  one(
    "fix2 5: RL's base gets a default",
    after(RL, "        required: true\n", "        default: 0.1.0\n"),
    "workflow_dispatch must have exactly one input"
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
    "fix2 13 (t13-mut-rl-rehearse-perm), wb B10: rehearse also packages: write",
    [RL, "      contents: write\n    env:", "      contents: write\n      packages: write\n    env:"],
    "rehearse's permissions must be exactly"
  ),
  one(
    "fix2 14 (t13-mut-rb-flow-write): RB's check { contents: write }",
    after(RB, "    if: ${{ !inputs.upload }}\n", "    permissions: { contents: write }\n"),
    "job check grants more than read"
  ),
  one(
    'fix2 15: RB\'s check "contents": "write"',
    after(RB, "    if: ${{ !inputs.upload }}\n", '    permissions:\n      "contents": "write"\n'),
    "job check grants more than read"
  ),
  one(
    "fix2 16: RB's build environment: { name: release }",
    after(RB, "    name: build\n    if: ${{ inputs.upload }}\n", "    environment: { name: release }\n"),
    "job build has an environment"
  ),
  one(
    "fix2 17: ci.yml's server environment: release",
    after(CI, "\n  server:\n", "    environment: release\n"),
    "job server has an environment"
  ),
  one(
    "fix2 18: ci.yml's top level write-all",
    [CI, "permissions:\n  contents: read\n", "permissions: write-all\n"],
    "top-level permissions must be exactly"
  ),
  one(
    "fix2 19: RL's top level contents: write",
    [RL, "permissions:\n  contents: read\n\njobs:", "permissions:\n  contents: write\n\njobs:"],
    "top-level permissions must be exactly"
  ),
  one(
    "fix2 20: RL's gate contents: write",
    [RL, "      actions: read\n      contents: read\n", "      actions: read\n      contents: write\n"],
    "gate's permissions must be exactly"
  ),
  one(
    "fix2 21: RL's version environment: release",
    after(RL, "  version:\n", "    environment: release\n"),
    "job version has an environment"
  ),
  one(
    "fix2 22: RL's publish loses its environment",
    [RL, "    timeout-minutes: 20\n    environment: release\n", "    timeout-minutes: 20\n"],
    "publish must be in environment release"
  ),
  one(
    "fix2 23: RL's rehearse write-all",
    [RL, "    permissions:\n      contents: write\n    env:", "    permissions: write-all\n    env:"],
    "rehearse's permissions must be exactly"
  ),
  one(
    "fix2 24: RL's build packages: write",
    [
      RL,
      "    uses: ./.github/workflows/release-build.yml\n",
      "    permissions: { contents: read, packages: write }\n    uses: ./.github/workflows/release-build.yml\n",
    ],
    "job build grants more than read"
  ),
  one(
    "fix2 25, wb B7: RL's publish loses its if",
    [RL, "    if: ${{ github.event_name == 'push' }}\n", ""],
    "publish must run only on push"
  ),
  one(
    "fix2 26 (t13-mut-rl-gate-order), wb B6: RL's build needs only version",
    [RL, "    needs: [version, gate]\n", "    needs: version\n"],
    "build must need gate"
  ),
  one(
    "fix2 27: RL's gate needs build",
    [RL, "  gate:\n    needs: version\n", "  gate:\n    needs: [version, build]\n"],
    "gate must not need build"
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
    "fix2 29: RL's version checkout persist-credentials: true",
    [
      RL,
      "          fetch-depth: 0\n          persist-credentials: false\n",
      "          fetch-depth: 0\n          persist-credentials: true\n",
    ],
    "job version: a checkout without persist-credentials: false"
  ),
  one(
    "fix2 30: RB's smoke loses its if",
    [RB, "    if: ${{ inputs.upload }}\n    needs: build\n", "    needs: build\n"],
    "job smoke must run only if"
  ),
  one(
    "fix2 31: RL's build upload: false",
    [RL, "      upload: true\n", "      upload: false\n"],
    "build must pass upload: true"
  ),

  // the whole-branch review's that fix2 does not hold
  one(
    "wb A1: RB's top-level permissions deleted",
    [RB, "permissions:\n  contents: read\n\nenv:\n", "env:\n"],
    "top-level permissions must be exactly"
  ),
  one(
    "wb A2b: a new workflow on pull_request_target with contents: read and the pnpm cache",
    [
      `${WF}/triage.yml`,
      null,
      `name: triage\non:\n  pull_request_target:\npermissions:\n  contents: read\njobs:\n  lint:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: ${CHECKOUT}\n        with:\n          ref: \${{ github.event.pull_request.head.sha }}\n      - uses: actions/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9 # v6.1.0\n        with:\n          path: ~/.local/share/pnpm/store\n          key: pnpm-store-\${{ runner.os }}-\${{ hashFiles('pnpm-lock.yaml') }}\n      - run: make lint-web\n`,
    ],
    "on may hold only"
  ),
  one("wb B2: RL also on schedule", after(RL, "\non:\n", '  schedule:\n    - cron: "0 3 * * *"\n'), "on may hold only"),
  one(
    "wb B5: RL's publish checkout keeps its credentials",
    [
      RL,
      `          esac\n      - uses: ${CHECKOUT}\n        with:\n          persist-credentials: false\n`,
      `          esac\n      - uses: ${CHECKOUT}\n`,
    ],
    "job publish: a checkout without persist-credentials: false"
  ),
  one(
    "wb C1: RL's build if: always()",
    after(RL, "  build:\n    needs: [version, gate]\n", "    if: ${{ always() }}\n"),
    "build must have no if"
  ),
  one(
    "wb C2: RL's gate continue-on-error: true",
    after(RL, "  gate:\n    needs: version\n", "    continue-on-error: true\n"),
    "job gate: continue-on-error"
  ),
  one(
    "wb C3: the gate step judges only its samples",
    [RL, "        run: node tools/release-gate.mjs\n", "        run: node tools/release-gate.mjs --self-check\n"],
    "gate must run exactly node tools/release-gate.mjs"
  ),
  one(
    "wb C4: another RL job calls RB with upload: true, needing no gate",
    [
      RL,
      "  # 真发布：",
      "  prebuild:\n    needs: version\n    uses: ./.github/workflows/release-build.yml\n    with:\n      version: ${{ needs.version.outputs.version }}\n      upload: true\n\n  # 真发布：",
    ],
    "job prebuild calls a reusable workflow"
  ),
  one(
    "wb C5: rehearse without --draft --prerelease",
    [RL, 'gh release create "v$VERSION" --draft --prerelease --target', 'gh release create "v$VERSION" --target'],
    "rehearse's gh release create must carry --draft --prerelease"
  ),
  one(
    "wb C6: version's ancestry check deleted",
    [
      RL,
      '              git merge-base --is-ancestor "$GITHUB_SHA" origin/main || { echo "release: $REF_NAME ($GITHUB_SHA) is not on main\'s history" >&2; exit 1; }\n',
      "",
    ],
    "version must check"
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
    "fxa: ci.yml also on workflow_run",
    after(CI, CI_ON, "  workflow_run:\n    workflows: [CI]\n"),
    "on may hold only"
  ),
  one(
    "fxa: ci.yml's on as a list with repository_dispatch",
    [CI, CI_ON, "on: [push, pull_request, repository_dispatch]\n"],
    "on may hold only"
  ),
  one(
    "fxa: a new workflow on issue_comment, as a string",
    [
      `${WF}/bot.yml`,
      null,
      'on: issue_comment\npermissions:\n  contents: read\njobs:\n  x:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: "true"\n',
    ],
    "on may hold only"
  ),
  one(
    "fxa: ci.yml's matrix from an input",
    [CI, "        shard: [0, 1, 2]\n", "        shard: ${{ fromJSON(inputs.shards) }}\n"],
    "job server's strategy must be literal"
  ),
  one(
    "fxa (wb P06): a new workflow calls RB with upload: true",
    [
      `${WF}/nightly.yml`,
      null,
      "name: nightly\non:\n  push:\npermissions:\n  contents: read\njobs:\n  build:\n    uses: ./.github/workflows/release-build.yml\n    with:\n      version: 0.0.0-nightly.1\n      upload: true\n",
    ],
    "job build calls a reusable workflow"
  ),
  one(
    "fxa: the gate step skipped by an if",
    after(RL, "      - name: Gate\n", "        if: ${{ false }}\n"),
    "gate must run exactly node tools/release-gate.mjs"
  ),
  one(
    "fxa: the gate step continue-on-error",
    after(RL, "      - name: Gate\n", "        continue-on-error: true\n"),
    "job gate: continue-on-error"
  ),
  one(
    "fxa: version's ancestry check commented out",
    [RL, "              git merge-base --is-ancestor", "              # git merge-base --is-ancestor"],
    "version must check"
  ),
  one(
    "fxa: rehearse with --draft=false",
    [RL, "--draft --prerelease --target", "--draft=false --prerelease --target"],
    "rehearse's gh release create must carry --draft --prerelease"
  ),
  one(
    "fxa: RB with a second top-level permissions",
    after(RB, "permissions:\n  contents: read\n", "permissions:\n  contents: write\n"),
    "cannot read (Map keys must be unique"
  ),
];
