// The samples of tools/workflows.mjs, kept apart from the tool as tools/parity-samples.mjs is: each one is the
// repository's real workflows with one edit and the problem it must give (the start of one of the tool's lines). An
// edit is [file, old, new]: the old text must occur exactly once in that file, so a sample whose anchor has moved fails
// loudly instead of judging the real file; [file, null, text] adds a new file. They are the drafter's 31 edits
// (L/probes/fix2-wf/run.sh, rewritten for the real files; "fix2 <n>"), the whole-branch review's A1, A2b, B1–B10,
// C1–C6 and D7 ("wb", L/probes/wb/keywords/run.mjs; B1, B3, B4, B6–B10 are the same edits as fix2's) and a few for the
// rules the review added ("fxa"), then release.yml's two guards and its release notes (G1–G3, M8 P7c spec §2.5). The
// real files themselves must give no problem. release-build.yml's are in tools/workflows-samples-rb.mjs (split out, M8
// P7c spec §2.5), after all of these.
import { CHECKOUT, RB_SAMPLES, WF, after, one } from "./workflows-samples-rb.mjs";

const RL = `${WF}/release.yml`;
const CI = `${WF}/ci.yml`;
const CI_ON = "on:\n  push:\n  pull_request:\n";

// release.yml's whole "Not yet released" step, which G1's samples delete and move
const NOT_YET_RELEASED = `      - name: Not yet released\n        run: |\n          if out=$(gh release view "v$VERSION" --repo "$GITHUB_REPOSITORY" 2>&1); then\n            echo "release: v$VERSION is already released" >&2\n            exit 1\n          fi\n          case "$out" in\n            *"release not found"*) echo "release: v$VERSION is not released yet" ;;\n            *) echo "release: cannot tell whether v$VERSION is released: $out" >&2; exit 1 ;;\n          esac\n`;
const G1 = "publish must stop unless v$VERSION is not released yet (G1)";
const G2 = "publish must read each remote tag before it pushes (G2)";
const G3 = "version must fail when its release notes are missing (G3)";
// the "Not yet released" step's branch for a released v$VERSION (the whole-branch review's M1 5)
const RELEASED = 'is already released" >&2\n            exit 1\n';
const G1_RELEASED = `${G1}: step "Not yet released" goes on when v$VERSION is released`;

export const SAMPLES = [
  // the drafter's 31
  one(
    "fix2 1 (t13-mut-rl-branch): RL's push also takes branches",
    after(RL, '    tags: ["v*.*.*"]\n', "    branches: [main]\n"),
    "on.push must be exactly"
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
    "fix2 13 (t13-mut-rl-rehearse-perm), wb B10: rehearse also packages: write",
    [RL, "      contents: write\n    env:", "      contents: write\n      packages: write\n    env:"],
    "rehearse's permissions must be exactly"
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
    "fix2 29: RL's version checkout persist-credentials: true",
    [
      RL,
      "          fetch-depth: 0\n          persist-credentials: false\n",
      "          fetch-depth: 0\n          persist-credentials: true\n",
    ],
    "job version: a checkout without persist-credentials: false"
  ),
  one(
    "fix2 31: RL's build upload: false",
    [RL, "      upload: true\n", "      upload: false\n"],
    "build must pass upload: true"
  ),

  // the whole-branch review's that fix2 does not hold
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

  // release.yml's two guards and its release notes (G1–G3, M8 P7c spec §2.5; P7a's limited recheck R2)
  one("G1: publish without its Not yet released step", [RL, NOT_YET_RELEASED, ""], `${G1}: no step runs`),
  {
    name: "G1: the Not yet released step moved after Push the images",
    edits: [
      [RL, NOT_YET_RELEASED, ""],
      [
        RL,
        "      - name: Provenance of the packages\n",
        `${NOT_YET_RELEASED}      - name: Provenance of the packages\n`,
      ],
    ],
    want: `${RL}: ${G1}: step "Not yet released" runs after`,
  },
  one(
    "G1: a case arm before the others that goes on",
    after(RL, '          case "$out" in\n', '            *) echo "release: v$VERSION may be released: $out" ;;\n'),
    `${G1}: step "Not yet released" goes on at`
  ),
  one(
    "G2: the push step does not read the remote tag",
    [RL, '            if raw=$(docker buildx imagetools inspect --raw "$ref" 2>/dev/null); then\n', ""],
    `${G2}: step "Push the images" has no docker buildx imagetools inspect`
  ),
  one(
    "G2: another build's tag does not stop the push",
    [RL, 'never all jobs" >&2\n                exit 1\n', 'never all jobs" >&2\n                true\n'],
    `${G2}: step "Push the images" does not exit 1`
  ),
  one(
    "G3: version without its Release notes step",
    [
      RL,
      '      - name: Release notes\n        env:\n          BASE: ${{ steps.version.outputs.base }}\n        run: |\n          test -f "docs/release-notes/v$BASE.md" || { echo "release: docs/release-notes/v$BASE.md is missing" >&2; exit 1; }\n',
      "",
    ],
    G3
  ),
  one("G3: missing release notes exit 0", [RL, 'is missing" >&2; exit 1; }', 'is missing" >&2; exit 0; }'], G3),
  one(
    "G3: the gate does not need version",
    [RL, "  gate:\n    needs: version\n", "  gate:\n"],
    "gate must need version (G3"
  ),

  // the whole-branch review's M1 5 and 6 (L/probes/review/wf-g1.mjs; the controller's ruling 2026-12-19, fix round B):
  // the released branch exits 1 and no other way; the release notes' line is test -f … || { …; exit 1; }
  one("M1 5: the released branch exits 0", [RL, RELEASED, RELEASED.replace("exit 1", "exit 0")], G1_RELEASED),
  one(
    "M1: the released branch exits 0 first",
    after(RL, 'already released" >&2\n', "            exit 0\n"),
    G1_RELEASED
  ),
  one("M1: the released branch has no exit", [RL, RELEASED, 'is already released" >&2\n'], G1_RELEASED),
  one(
    "M1 6: the notes' line ends || true",
    [RL, 'is missing" >&2; exit 1; }', 'is missing" >&2; exit 1; } || true'],
    G3
  ),
  one("M1: the notes' line goes on first", [RL, '.md" || {', '.md" || true || {'], G3),

  // release-build.yml's (tools/workflows-samples-rb.mjs)
  ...RB_SAMPLES,
];
