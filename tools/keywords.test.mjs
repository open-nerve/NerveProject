import assert from "node:assert/strict";
import test from "node:test";
import { compileRules, judge } from "./keywords.mjs";
import { testSamples } from "./samples.mjs";

const re = (source) => ({ source, flags: "" });
// A small rules file and the files it is held to, which it finds nothing wrong with.
const WORLD = {
  config: {
    phase: "M3/P2",
    files: { code: { ...re("\\.ts$"), why: "code", samples: { hit: ["a.ts"], miss: ["a.md"] } } },
    rules: [
      {
        id: "old-name",
        phase: "M1",
        why: "gone",
        files: "code",
        but: ["src/kept.ts", "src/old/"],
        content: re("OldName|\\bold\\("),
        samples: { hit: ["new OldName()"], miss: ["NewName"] },
      },
      {
        id: "notes",
        phase: "M1",
        why: "no notes",
        files: re("\\.md$"),
        content: re("TODO"),
        samples: { hit: ["TODO"], miss: ["done"], files: { hit: ["a.md"], miss: ["a.ts"] } },
      },
      { id: "old-files", phase: "M1", why: "gone", path: re("^gone/"), samples: { hit: ["gone/a"], miss: ["a"] } },
    ],
    exceptions: [
      { rule: "old-name", path: "src/a.ts", match: "OldName", count: 2, reason: "later", until: "M3/closeout" },
      { rule: "notes", path: "a.md", match: "TODO", reason: "the word itself is what it is about", until: "never" },
    ],
  },
  files: {
    "src/a.ts": "OldName\nOldName",
    "src/b.ts": "NewName",
    "src/kept.ts": "OldName",
    "src/old/c.ts": "old()",
    "a.md": "TODO",
  },
};
const [IN_A] = WORLD.config.exceptions;
const exception = ({ config }, rule) => config.exceptions.find((one) => one.rule === rule);

testSamples({
  world: WORLD,
  judge: ({ config, files }) => judge(compileRules(config), Object.keys(files), (file) => files[file]),
  samples: [
    ["a hit", (w) => (w.files["src/b.ts"] = "x\nold(1)"), ['old-name  src/b.ts:2  "old("']],
    ["a hit in the files of a rule's own pattern", (w) => (w.files["b.md"] = "TODO"), ['notes  b.md:1  "TODO"']],
    ["a path", (w) => (w.files["gone/a.png"] = undefined), ['old-files  gone/a.png  "gone/a.png"']],
    [
      "another match where one is excepted",
      (w) => (w.files["src/a.ts"] += "\nold()"),
      ['old-name  src/a.ts:3  "old("'],
    ],
    [
      "an exception with nothing left",
      (w) => (w.files["src/a.ts"] = ""),
      ['stale exception: old-name  src/a.ts  "OldName" matches nothing now; delete it'],
    ],
    [
      "one hit more than is excepted",
      (w) => (w.files["src/a.ts"] += "\nOldName"),
      "exception count: old-name  src/a.ts",
    ],
    ["one hit fewer than is excepted", (w) => (w.files["src/a.ts"] = "OldName"), "exception count: old-name  src/a.ts"],
    ["an exception come due", (w) => (w.config.phase = "M3/closeout"), "expired exception: old-name  src/a.ts"],
    [
      "one that is to stay, long after",
      (w) => {
        w.config.phase = "M99";
        w.config.exceptions = [exception(w, "notes")];
        w.files["src/a.ts"] = "";
      },
      [],
    ],
    [
      "a file left out that is there no more",
      (w) => delete w.files["src/kept.ts"],
      ["rule old-name leaves out src/kept.ts, which is not there; rename or remove it"],
    ],
    [
      "a folder left out that is there no more",
      (w) => delete w.files["src/old/c.ts"],
      ["rule old-name leaves out src/old/, which is not there; rename or remove it"],
    ],
  ],
});

for (const [name, change, want] of [
  ["a hit sample it misses", ({ rules }) => rules[0].samples.hit.push("NewName"), /does not match its hit sample/],
  ["a miss sample it hits", ({ rules }) => rules[0].samples.miss.push("OldName"), /matches its miss sample/],
  ["no sample", ({ rules }) => (rules[2].samples.miss = []), /needs samples/],
  ["a pattern of files without samples", ({ rules }) => delete rules[1].samples.files, /"files" needs samples/],
  ["a set of files narrowed to nothing", ({ files }) => (files.code.source = "\\.tsx$"), /files "code" does not match/],
  ["a set of files there is none of", ({ rules }) => (rules[0].files = "cod"), /names the files "cod"/],
  ["no regular expression", ({ rules }) => (rules[0].content.source = "("), /not a valid regular expression/],
  ["another flag", ({ rules }) => (rules[0].content.flags = "g"), /may only be i, m, s, u/],
  ["a rule of a path and of a content", ({ rules }) => (rules[0].path = re("a")), /needs either "path"/],
  ["a rule twice", ({ rules }) => rules.push(rules[0]), /unique id/],
  ["a rule without a reason", ({ rules }) => (rules[0].why = ""), /needs "phase" and "why"/],
  ["a phase that is none", (config) => (config.phase = "v1"), /needs a "phase"/],
  ["an exception to no rule", ({ exceptions }) => (exceptions[0].rule = "x"), /needs an existing "rule"/],
  ["an exception without a reason", ({ exceptions }) => (exceptions[1].reason = ""), /needs a "reason"/],
  ["an exception that does not say until when", ({ exceptions }) => delete exceptions[1].until, /needs an "until"/],
  ["an exception of no hit", ({ exceptions }) => (exceptions[0].count = 0), /an integer of at least 1/],
  ["an exception twice", ({ exceptions }) => exceptions.push({ ...IN_A, reason: "again" }), /is there twice/],
])
  test(`a rules file it does not take: ${name}`, () => {
    const config = structuredClone(WORLD.config);
    change(config);
    assert.throws(() => compileRules(config), want);
  });

test("a rule that matches an empty string", () => {
  const config = structuredClone(WORLD.config);
  config.rules[0].content.source = "OldName|(?=x)";
  assert.throws(() => judge(compileRules(config), ["src/b.ts"], () => "x"), /matches an empty string/);
});
