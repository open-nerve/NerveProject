// The samples of tools/parity.mjs. Its reading (tools/parity-read.mjs, M8 P6 spec §2.5 rules 1–3): a small design and a
// spec file, with what reading them must give; each way of reading has a sample that fails once the tool reads it
// otherwise. Its rules 4–7: a small world that judges clean, and changes to it, each with every problem it must give.
import assert from "node:assert/strict";
import test from "node:test";
import { SPEC_FILE, designIds, designProblems, specOf, unknownSkips } from "./parity-read.mjs";
import { judge } from "./parity.mjs";
import { testSamples } from "./samples.mjs";

const FILE = "e2e/stories/sample/x1-sample.spec.ts";
const SAMPLES = {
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
    '  test.skip("chromium" === info.project.name, "parked");',
    '  test.fixme(`${info.project.name}` === "chromium", "parked");',
    '  test.skip("CI" in process.env, "parked");',
    '  test.fixme("parked: flaky");',
    "  test.fail();",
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
    'test.skip("not a story", async () => {});',
    "test.skip(`X9 (page): parked ${why}`, async () => {});",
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
      'a .skip, .fixme or .fail the tool does not know "test.fail(" (a known one goes in SKIPS with its reason)',
      'a .skip, .fixme or .fail the tool does not know "test.fixme(\\"parked: flaky\\"" (a known one goes in SKIPS with its reason)',
      'a .skip, .fixme or .fail the tool does not know "test.fixme(`${info.project.name}` === \\"chromium\\"" (a known one goes in SKIPS with its reason)',
      'a .skip, .fixme or .fail the tool does not know "test.fixme(browserName === \\"webkit\\"" (a known one goes in SKIPS with its reason)',
      'a .skip, .fixme or .fail the tool does not know "test.skip(\\"CI\\" in process.env" (a known one goes in SKIPS with its reason)',
      'a .skip, .fixme or .fail the tool does not know "test.skip(\\"chromium\\" === info.project.name" (a known one goes in SKIPS with its reason)',
      'a .skip, .fixme or .fail the tool does not know "testInfo.skip(" (a known one goes in SKIPS with its reason)',
      'a group of tests that does not run "test.describe.skip(\\"parked\\""',
      'a story title in a test that does not run "X12 (page): skipped"',
      'a story title in a test that does not run "X9 (page): parked ${…}"',
      'a story title it cannot parse "X15-X16 (API): a hyphen"',
      'a story title outside a test the tool reads "X11 (page): a described title"',
      'a test whose title the tool cannot read "test"',
      'one test titled as two kinds of version "X17 (page): fast" / "X17 (API): slow"',
    ],
    uses: ["planning:expectCycles", "storage:assetRows", "storage:chooseAttachment", "storage:imageHTML"],
    files: ["a.spec.ts", "b.test.ts", "c.spec.mjs", "d.test.js", "g.spec.tsx", "h.test.cjs"],
  },
};

const { want } = SAMPLES;
test("the numbers of a design, and what is wrong with it", () => {
  const design = designIds(SAMPLES.design.join("\n"), SAMPLES.named);
  const bare = designIds(SAMPLES.bare.join("\n"), SAMPLES.named);
  const problems = [
    ["M2", design],
    ["M1", bare],
    ["M9", bare],
  ].flatMap(([m, read]) => designProblems(m, m, read));
  assert.deepEqual([...design.ids.map(([id]) => id), ...problems], want.design);
});
const spec = specOf(SAMPLES.spec.join("\n"), SAMPLES.file);
test("the titles of a spec file", () =>
  assert.deepEqual(
    spec.titles.map(({ ids, kind }) => `${ids.join(",")} ${kind}`),
    want.titles
  ));
test("what is wrong in a spec file", () => {
  const problems = [...spec.problems, ...unknownSkips(spec.skips, SAMPLES.skips)];
  assert.deepEqual(problems.map((problem) => problem.replace(/^\S+ /, "")).toSorted(), want.problems);
});
test("the assertions a spec file uses", () => assert.deepEqual([...spec.uses].toSorted(), want.uses));
test("which files are spec files", () =>
  assert.deepEqual(
    SAMPLES.files.filter((name) => SPEC_FILE.test(name)),
    want.files
  ));

// Rules 4–7: a world is its designs' numbers, its story titles ([file, number, kind]), the assertions each file imports
// and uses, a registry and a phase. The closed lists are the tool's own.
const reason = (world, id) => world.registry.reasons.find((entry) => entry.id === id);
const CLOSED_BY = "(owner 2026-12-12)";
const JUDGED = {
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
    [
      "a stray title and an outside number in a design",
      (w) => {
        w.titles.push(["e2e/stories/z9.spec.ts", "Z9", "page"]);
        w.designs.push("S6");
      },
      [
        `Z9 has a story title but is in no design's §2 table and not in "outside" of tools/parity.json`,
        `S6 is in "outside" but in a design's §2 table`,
        "S6 lacks API versions and has no reason in tools/parity.json",
      ],
    ],
    [
      "outside loses its title",
      (w) => (w.titles = w.titles.filter(([, id]) => id !== "S6")),
      [
        'S6 is in "outside" but has no story title',
        'S6 in "outside" lacks API and page versions: no class (only one kind of version takes one)',
      ],
    ],
    [
      "outside without a class",
      (w) => delete w.registry.outside[0].class,
      ['S6 in "outside" lacks API versions only and has no class'],
    ],
    [
      "ui without a page version",
      (w) => (reason(w, "A14").class = "ui"),
      ["A14 is ui, which needs a page version and no API version; it lacks API and page versions"],
    ],
    [
      "a reason with both versions",
      (w) =>
        w.titles.push(["e2e/stories/a14-api.spec.ts", "A14", "API"], ["e2e/stories/a14-page.spec.ts", "A14", "page"]),
      [
        "A14 has both versions: its reason is stale; delete it",
        "A14 is task, which needs no page version; it has one",
        'A14 has both versions but is in neither "pairs" nor "before": a new pair goes into "pairs"',
      ],
    ],
    [
      "a reason outside the denominator",
      (w) => (w.designs = w.designs.filter((id) => id !== "K13")),
      ["K13 has a reason but is in no design's §2 table"],
    ],
    [
      "a pair that lost a version",
      (w) => (w.titles = w.titles.filter(([file]) => !file.endsWith("/f1-page.spec.ts"))),
      ["F1 lacks page versions and has no reason in tools/parity.json", 'F1 is in "pairs" but lacks page versions'],
    ],
    [
      "a pair in one file",
      (w) => (w.titles = w.titles.map(([file, id, kind]) => [id === "F1" ? "e2e/stories/f1.spec.ts" : file, id, kind])),
      [
        "F1: its API and page versions that use storage:f are in one file, e2e/stories/f1.spec.ts; a pair's are in two (M8 P6 spec R7)",
      ],
    ],
    [
      "an empty lacks",
      (w) => (reason(w, "K13").lacks = []),
      ['K13: its lacks is not a list of "API" and "page"', 'K13: its lacks is [], but it lacks ["API","page"]'],
    ],
    [
      "an untidy registry",
      (w) => {
        w.registry.reasons.push({ ...reason(w, "H19") });
        reason(w, "K13").note = "x";
        delete reason(w, "K13").until;
        reason(w, "A14").why = " ";
        w.registry.outside[0].source = "";
      },
      [
        "H19 is in tools/parity.json twice (reasons, reasons): once at most",
        "K13: an entry of reasons takes no note",
        "K13: a reason needs a class or an until",
        "A14: its why is empty",
        "S6: its source is empty",
      ],
    ],
    ["a version outside e2e/stories", (w) => w.titles.push(["e2e/acceptance/a14-page.spec.ts", "A14", "page"]), []],
  ],
};

testSamples({
  world: JUDGED.world,
  judge: (world) => {
    const designs = { ids: new Map(world.designs.map((id, n) => [id, `sample:${n + 1}`])) };
    const titles = world.titles.map(([file, id, kind]) => ({ file, ids: [id], kind }));
    const uses = new Map(Object.entries(world.uses).map(([file, names]) => [file, new Set(names)]));
    return judge(world.registry, designs, { titles, uses }, world.phase).problems;
  },
  samples: JUDGED.cases,
});
