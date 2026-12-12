// The parity check's samples, checked before anything else and kept apart from the tool (M8 P6 whole-branch review
// M12): SAMPLES for its reading (tools/parity-read.mjs, M8 P6 spec §2.5 rule 1), JUDGED for rules 4–7
// (tools/parity.mjs, review M4).
// SAMPLES: a small design and a spec file with what reading them must give; each way of reading has a sample that
// fails once the tool reads it otherwise (the wrapper, the ", " list, the ternary, the comment, the title's head, the
// type import; a test that does not run, a ternary of two kinds, the files read: whole-branch review I2, M2).
const FILE = "e2e/stories/sample/x1-sample.spec.ts";
export const SAMPLES = {
  design: [
    "## 1. 范围",
    "| X90 | a table before §2 |",
    "## 2. 用户故事（示例）",
    "| 编号 | 故事 |",
    "|---|---|",
    "| X1 | the first story |",
    "| X2 | the second story |",
    "| X3–X4 | a range is no row |",
    "## 3. 别的",
    "| X91 | another section's table |",
    "## 9. 用户故事（示例的冒烟）",
    "| X92 | a named section whose stories are no denominator |",
  ],
  named: ["## 9. 用户故事（示例的冒烟）"],
  bare: ["# a design without stories", "## 1. 范围", "| X93 | a table outside §2 |"],
  file: FILE,
  spec: [
    "import {",
    "  assetRows,",
    "  imageHTML,",
    '} from "../../fixtures/assert/storage";',
    'import type { CycleRow } from "../../fixtures/assert/planning";',
    'import { type PlanRow, expectCycles } from "../../fixtures/assert/planning";',
    'import { chooseAttachment as choose, expectStoredAsset } from "../../fixtures/assert/storage";',
    'test("X1 (page): one", async ({ db, browserName }) => {',
    '  test.fixme(browserName === "webkit", "not in WebKit");',
    '  test.skip(browserName === "firefox", "a reason the tool knows");',
    "  testInfo.skip();",
    "  const rows: CycleRow[] = await assetRows(db, []);",
    "  const plan: PlanRow = expectCycles(imageHTML(rows), choose);",
    '  w.item("W1", plan);',
    '  await page.keyboard.press("F6");',
    '  await testInfo.attach("K11 (page)", { body: "S2 visible only with a grant" });',
    "});",
    "pageFileStory(",
    '  "X2 (page): on the next line",',
    "  async () => {}",
    ");",
    'test("X3, X4 (API): merged", async () => {});',
    'test("X5–X7 (page): a range", async () => {});',
    "for (const kind of kinds) test(`X8 (page, ${kind}): a template`, async () => {});",
    "test(wide ? `X9 (API): wide` : `X10 (API): narrow`, async () => {});",
    'test.describe("a group", () => {});',
    'test.describe("X11 (page): a described title", () => {});',
    's3Test("S3 fixture: the fixture\'s own test", async () => {});',
    'test.skip("X12 (page): skipped", async () => {});',
    '// test("X13 (page): commented out", async () => {});',
    '/* clockTest("X14 (API): commented out", async () => {}); */',
    'test("X15-X16 (API): a hyphen", async () => {});',
    "test(title, async () => {});",
    'test.describe.skip("parked", () => {});',
    'test.describe.only("a focused group", () => {});',
    'test.only("a focused test", async () => {});',
    'test(fast ? "X17 (page): fast" : "X17 (API): slow", async () => {});',
  ],
  skips: [
    { file: FILE, call: 'test.skip(browserName === "firefox"', why: "a skip the tool knows" },
    { file: FILE, call: "test.skip(true", why: "a known skip found nowhere" },
  ],
  files: ["a.spec.ts", "b.test.ts", "c.spec.mjs", "d.test.js", "e.ts", "f.spec.ts.snap", "g.spec.tsx", "h.test.cjs"],
  want: {
    design: [
      "X1",
      "X2",
      'M2:8: a line of a §2 table that is no story row ("| X12 | …"), header or separator: | X3–X4 | a range is no row |',
      'M9 gives no story number: a design\'s stories are the rows of its "## 2. 用户故事" (only M0 and M1 have none)',
    ],
    titles: ["X1 page", "X2 page", "X3,X4 API", "X5,X6,X7 page", "X8 page", "X9 API", "X10 API"],
    problems: [
      'SKIPS has "e2e/stories/sample/x1-sample.spec.ts: test.skip(true", which the tool finds 0 times, not once',
      'a .only, which runs only what it marks "test.describe.only(\\"a focused group\\""',
      'a .only, which runs only what it marks "test.only(\\"a focused test\\""',
      'a .skip or .fixme the tool does not know "test.fixme(browserName === \\"webkit\\"" (a known one goes in SKIPS with its reason)',
      'a .skip or .fixme the tool does not know "testInfo.skip(" (a known one goes in SKIPS with its reason)',
      'a group of tests that does not run "test.describe.skip(\\"parked\\""',
      'a story title in a test that does not run "X12 (page): skipped"',
      'a story title it cannot parse "X15-X16 (API): a hyphen"',
      'a story title outside a test the tool reads "X11 (page): a described title"',
      'a test whose title the tool cannot read "test"',
      'one test titled as two kinds of version "X17 (page): fast" / "X17 (API): slow"',
    ],
    uses: ["planning:expectCycles", "storage:assetRows", "storage:chooseAttachment", "storage:imageHTML"],
    files: ["a.spec.ts", "b.test.ts", "c.spec.mjs", "d.test.js", "g.spec.tsx", "h.test.cjs"],
  },
};

// Rules 4–7 (M8 P6 whole-branch review M4): a small world that judges clean — its designs' numbers, its story titles
// ([file, number, kind]), the assertions each file imports and uses, a registry and a phase — and changes to it, each
// with every problem it must give. The closed lists are the tool's own.
const reason = (world, id) => world.registry.reasons.find((entry) => entry.id === id);
const CLOSED_BY = "(owner 2026-12-12)";
export const JUDGED = {
  world: {
    designs: ["A1", "F1", "A14", "G20", "H21", "K17", "K19", "H19", "K13"],
    titles: [
      ["e2e/stories/a1.spec.ts", "A1", "API"],
      ["e2e/stories/a1-page.spec.ts", "A1", "page"],
      ["e2e/stories/f1.spec.ts", "F1", "API"],
      ["e2e/stories/f1-page.spec.ts", "F1", "page"],
      ["e2e/stories/a14.spec.ts", "A14", "other"],
      ["e2e/stories/s6.spec.ts", "S6", "page"],
    ],
    uses: { "e2e/stories/f1.spec.ts": ["storage:f"], "e2e/stories/f1-page.spec.ts": ["storage:f"] },
    registry: {
      pairs: [{ id: "F1", assert: "storage:f" }],
      before: ["A1"],
      reasons: [
        { id: "A14", class: "task", lacks: ["API", "page"], why: "a" },
        ...["G20", "H21", "K17", "K19"].map((id) => ({ id, class: "closeout", lacks: ["API", "page"], why: "c" })),
        { id: "H19", class: "crosscut", lacks: ["API", "page"], why: "x" },
        { id: "K13", lacks: ["API", "page"], until: "M8/P8", why: "u" },
      ],
      outside: [{ id: "S6", class: "ui", source: "s", why: "o" }],
    },
    phase: "M8/P6",
  },
  cases: [
    [
      "a pair in neither list",
      (w) => (w.registry.before = []),
      ['A1 has both versions but is in neither "pairs" nor "before": a new pair goes into "pairs"'],
    ],
    [
      "before gains a number",
      (w) => {
        w.registry.before.push("F1");
        w.registry.pairs = [];
      },
      ['F1 is in "before", which only shrinks: it takes only the 92 paired before P6'],
    ],
    [
      "before keeps a number that lost a version",
      (w) => (w.titles = w.titles.filter(([file]) => !file.endsWith("/a1-page.spec.ts"))),
      ['A1 is in "before" but lacks page versions', "A1 lacks page versions and has no reason in tools/parity.json"],
    ],
    [
      "before twice",
      (w) => w.registry.before.push("A1"),
      ["A1 is in tools/parity.json twice (before, before): once at most"],
    ],
    [
      "before not a range",
      (w) => w.registry.before.push("A2-A3"),
      ['"A2-A3" in "before" is not a number or a range such as "A1–A12"'],
    ],
    [
      "outside widened",
      (w) => {
        w.titles.push(["e2e/stories/s9.spec.ts", "S9", "page"]);
        w.registry.outside.push({ id: "S9", class: "ui", source: "s", why: "o" });
      },
      [`S9 is in "outside", which takes only the 17 numbers of OUTSIDE: a story is a design's row`],
    ],
    [
      "an until past the milestone",
      (w) => (reason(w, "K13").until = "M9"),
      ["K13: its until M9 is later than M8/closeout, the closeout of the phase's milestone"],
    ],
    ["an until at the closeout", (w) => (reason(w, "K13").until = "M8/closeout"), []],
    [
      "a class named after no class",
      (w) => (reason(w, "A14").class = "constructor"),
      ["A14: its class is none of command, task, ui, closeout, crosscut"],
    ],
    [
      "a class in a list",
      (w) => (reason(w, "A14").class = ["closeout"]),
      ["A14: its class is none of command, task, ui, closeout, crosscut"],
    ],
    [
      "an assert in a list",
      (w) => (w.registry.pairs[0].assert = ["storage:f"]),
      [
        'F1: its assert is not "<module>:<name>" (a function of e2e/fixtures/assert/<module>)',
        "F1: no API version's file imports f from e2e/fixtures/assert/storage as a value and uses it",
        "F1: no page version's file imports f from e2e/fixtures/assert/storage as a value and uses it",
      ],
    ],
    [
      "an until in a list",
      (w) => (reason(w, "K13").until = ["M8/P8"]),
      ['K13: its until is not a phase such as "M8/P7"'],
    ],
    [
      "closeout taken by another",
      (w) => (reason(w, "A14").class = "closeout"),
      [`A14 is closeout, a closed class only G20, H21, K17, K19 may take ${CLOSED_BY}`],
    ],
    [
      "closeout not taken by G20",
      (w) => (reason(w, "G20").class = "task"),
      [`G20 is not closeout, a closed class it takes ${CLOSED_BY}`],
    ],
    [
      "crosscut taken by another",
      (w) => (reason(w, "A14").class = "crosscut"),
      [`A14 is crosscut, a closed class only H19 may take ${CLOSED_BY}`],
    ],
    [
      "crosscut not taken by H19",
      (w) => (reason(w, "H19").class = "task"),
      [`H19 is not crosscut, a closed class it takes ${CLOSED_BY}`],
    ],
    [
      "an until come due",
      (w) => (reason(w, "K13").until = "M8/P6"),
      ["K13: its reason is until M8/P6, no later than the phase M8/P6: it has expired"],
    ],
  ],
};
