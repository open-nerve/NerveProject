// The samples of tools/workflows.mjs for release.yml's guards (G1, G2: publish stops when v$VERSION is released and
// reads each remote tag before it pushes; G3: version fails without its release notes; M8 P7c spec §2.5) and the
// whole-branch review's M1 5 and 6 on them, split out of tools/workflows-samples.mjs as they were (fix round E, the
// limited re-review's N1): that file spreads GUARD_SAMPLES where they were, before RB_SAMPLES. RL and the helpers
// come from tools/workflows-samples-rb.mjs, where the names the sample files share live. Fix round E adds the limited
// re-review's N1 3, 4 and O1 at the end, one of them a sample that must give no problem (its want is null).
import { RL, after, one } from "./workflows-samples-rb.mjs";

// release.yml's whole "Not yet released" step, which G1's samples delete and move
const NOT_YET_RELEASED = `      - name: Not yet released\n        run: |\n          if out=$(gh release view "v$VERSION" --repo "$GITHUB_REPOSITORY" 2>&1); then\n            echo "release: v$VERSION is already released" >&2\n            exit 1\n          fi\n          case "$out" in\n            *"release not found"*) echo "release: v$VERSION is not released yet" ;;\n            *) echo "release: cannot tell whether v$VERSION is released: $out" >&2; exit 1 ;;\n          esac\n`;
const G1 = "publish must stop unless v$VERSION is not released yet (G1)";
const G2 = "publish must read each remote tag before it pushes (G2)";
const G3 = "version must fail when its release notes are missing (G3)";
// the "Not yet released" step's branch for a released v$VERSION (the whole-branch review's M1 5)
const RELEASED = 'is already released" >&2\n            exit 1\n';
const G1_RELEASED = `${G1}: step "Not yet released" goes on when v$VERSION is released`;
// the name lines of the steps that hold G1 and G3 (fix round E)
const NOT_YET = "      - name: Not yet released\n";
const NOTES_STEP = "      - name: Release notes\n";
// a sample that must give no problem
const pass = (name, [file, old, text]) => ({ name, edits: [[file, old, text]], want: null });

export const GUARD_SAMPLES = [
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

  // the limited re-review's N1 3, 4 and O1 (L/probes/rereview/wf-more.mjs C1, C2, C7, C4, C5 and D3; the controller's
  // ruling 2026-12-21 ①, fix round E): the steps holding G1 and G3 have no if and no exit but exit 1, an exit being one
  // at a line's start or after ;, &&, ||, {, then or else (the word in an echo's text is none)
  one(
    "N1 C1: the Not yet released step on if: ${{ false }}",
    after(RL, NOT_YET, "        if: ${{ false }}\n"),
    `${G1}: step "Not yet released" must have no if`
  ),
  one(
    "N1 C2: the Not yet released step exits 0 first, before gh release view",
    after(RL, `${NOT_YET}        run: |\n`, "          exit 0\n"),
    `${G1}: step "Not yet released" has an exit other than exit 1`
  ),
  one(
    "N1 C7: the Not yet released step exits 0 between its fi and its case (an error goes on)",
    after(RL, `${RELEASED}          fi\n`, "          exit 0\n"),
    `${G1}: step "Not yet released" has an exit other than exit 1`
  ),
  one(
    "N1 C4: the Release notes step on if: ${{ false }}",
    after(RL, NOTES_STEP, "        if: ${{ false }}\n"),
    `${G3}: step "Release notes" must have no if`
  ),
  one(
    "N1 C5: the Release notes step exits 0 before the test",
    [RL, '          test -f "docs/release-notes/', '          exit 0\n          test -f "docs/release-notes/'],
    `${G3}: step "Release notes" has an exit other than exit 1`
  ),
  one(
    "O1: the released branch's exit 1 only in an echo's text",
    [RL, RELEASED, 'is already released" >&2\n            echo "exit 1"\n'],
    G1_RELEASED
  ),
  pass("O1 D3: the released branch's echo has the word exit in its text", [
    RL,
    'is already released" >&2\n',
    'is already released, exit" >&2\n',
  ]),
];
