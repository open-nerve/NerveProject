import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { isCounted, judge, judgeUnexplained, placesOf, unexplainedIn } from "./oxlint-files.mjs";
import { testSamples } from "./samples.mjs";

const RULE = "typescript/no-non-null-assertion";
const off = `${RULE} is off for`;

// two files a rule is off for, with three places between them, and the tests
testSamples({
  world: {
    overrides: [
      { files: ["**/*.test.{ts,tsx,mjs}"], rules: { [RULE]: "off" } },
      { files: ["app/\\[id\\]/page.tsx", "lib/a.ts"], rules: { [RULE]: "off" } },
      { files: ["app/\\[id\\]/**"], rules: { "no-shadow": "warn" } },
    ],
    left: { [RULE]: { files: 2, places: 3 } },
    places: { "app/[id]/page.tsx": 1, "lib/a.ts": 2, "lib/b.ts": 1, "lib/a.test.ts": 9 },
  },
  judge: ({ overrides, left, places }) =>
    judge(
      overrides,
      left,
      Object.keys(places),
      (_, files) => new Map(files.filter((file) => places[file] > 0).map((file) => [file, places[file]]))
    ),
  samples: [
    [
      "a file added",
      ({ overrides }) => overrides[1].files.push("lib/b.ts"),
      [`${off} 3 files, not 2: none may be added`, `${off} 4 places, not 3: none may be added`],
    ],
    ["a file in another's place", ({ overrides }) => (overrides[1].files[1] = "lib/b.ts"), `${off} 2 places, not 3`],
    [
      "a folder added",
      ({ overrides }) => overrides[1].files.push("lib/**"),
      [`${off} the pattern lib/**; name the files`],
    ],
    [
      "a folder, by another word for off",
      ({ overrides }) => overrides.push({ files: ["lib/*.ts"], rules: { [RULE]: ["allow"] } }),
      [`${off} the pattern lib/*.ts; name the files`],
    ],
    ["a place added", ({ places }) => places["lib/a.ts"]++, [`${off} 4 places, not 3: none may be added`]],
    ["a place gone", ({ places }) => places["lib/a.ts"]--, [`${off} 2 places, not 3: lower LEFT to that`]],
    ["a file gone from the list", ({ overrides }) => overrides[1].files.pop(), `${off} 1 files, not 2: lower LEFT`],
    [
      "a file that needs it no more",
      ({ places }) => (places["lib/a.ts"] = 0),
      `${off} lib/a.ts, which needs it no more`,
    ],
    ["the list gone, its numbers not", ({ overrides }) => overrides.splice(1, 1), `${off} 0 files, not 2: lower LEFT`],
    [
      "another rule off for a file",
      ({ overrides }) => overrides.push({ files: ["lib/b.ts"], rules: { "no-shadow": "off" } }),
      "no-shadow is off for 1 files, not 0: none may be added",
    ],
    [
      "a file renamed out of its list",
      ({ overrides }) => (overrides[2].files = ["app/\\[slug\\]/**"]),
      ["app/\\[slug\\]/** names no file; rename or remove it"],
    ],
  ],
});

test("the places in files that a rule has something against", (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "oxlint-files-test-"));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  fs.writeFileSync(path.join(folder, "none.ts"), "export const one = (a?: number) => a ?? 1;\n");
  fs.writeFileSync(path.join(folder, "two.ts"), "export const one = (a?: number, b?: number) => a! + b!;\n");
  const places = placesOf(RULE, "error", ["typescript"], ["none.ts", "two.ts"], folder);
  assert.deepEqual([...places], [["two.ts", 2]]);
});

test("the exceptions by the code that do not say why", () => {
  const files = ["web/a.ts", "web/b.test.tsx", "web/c.mjs", "e2e/d.cjs", "web/e.json", "tools/f.mjs"];
  assert.deepEqual(files.filter(isCounted), files.slice(0, 4));
  for (const [text, count] of [
    ["// oxlint-disable-next-line no-shadow\nlet a; // eslint-disable-line no-shadow", 2],
    ["{/* oxlint-disable-next-line no-shadow */}\n/* oxlint-disable no-shadow -- */", 2],
    ["// oxlint-disable-next-line no-shadow -- the same one\n/* oxlint-disable no-shadow -- as above */", 0],
    ["/* oxlint-enable no-shadow */\nconst said = 'oxlint-disable';", 0],
  ])
    assert.equal(unexplainedIn(text), count, text);
  assert.deepEqual(judgeUnexplained(3, 3), []);
  assert.match(judgeUnexplained(4, 3).join(), /^4 lines .*, not 3: none may be added$/);
  assert.match(judgeUnexplained(2, 3).join(), /^2 lines .*, not 3: lower UNEXPLAINED to that$/);
});
