// How oxlint is run: every package's check:lint is the one command below, under the one .oxlintrc.json, whose rules are
// errors.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { ROOT, gitFiles } from "./repo.mjs";

// The tsconfig is named, though it has the usual name: without it oxlint follows no alias (@/), and import/no-cycle
// says nothing of a cycle through one. A rule made a warning would else let through what it finds.
const LINT = "oxlint --deny-warnings --tsconfig=tsconfig.json .";
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));

/** What the command says of a package of these files, under the repository's rules, and these after them. */
function lint(files, rules = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "lint-"));
  try {
    const config = readJson(".oxlintrc.json");
    config.overrides.push({ files: ["**"], rules });
    const all = { ...files, ".oxlintrc.json": JSON.stringify(config) };
    for (const [file, text] of Object.entries(all)) fs.writeFileSync(path.join(folder, file), text);
    const [oxlint, ...args] = LINT.split(" ");
    const options = { cwd: folder, encoding: "utf8" };
    return spawnSync(path.join(ROOT, "node_modules/.bin", oxlint), ["--format=unix", ...args], options);
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
}

test("every package that has a tsconfig is linted by the same command", () => {
  const packages = gitFiles().filter((file) => /^(?:e2e|web\/(?:apps|packages)\/[^/]+)\/tsconfig\.json$/.test(file));
  assert.ok(packages.includes("web/apps/web/tsconfig.json"));
  for (const file of packages) {
    const { name, scripts } = readJson(path.join(path.dirname(file), "package.json"));
    assert.equal(scripts["check:lint"], LINT, name);
  }
  assert.equal(readJson("package.json").scripts["check:lint"], "oxlint --deny-warnings tools");
});

// oxlint takes the nearest one alone for a file, not the repository's with it
test("the repository has one configuration of oxlint", () => {
  const configs = gitFiles().filter((file) => /(?:^|\/)(?:\.oxlintrc\.jsonc?|oxlint\.config\.\w+)$/.test(file));
  assert.deepEqual(configs, [".oxlintrc.json"]);
});

test("a cycle of imports through an alias is an error", () => {
  const { status, stdout } = lint({
    "tsconfig.json": '{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }',
    "one.ts": 'import { two } from "@/two";\nexport const one = () => two;\n',
    "two.ts": 'import { one } from "./one";\nexport const two = () => one;\n',
  });
  assert.equal(status, 1);
  assert.equal(stdout.match(/^(?:one|two)\.ts:.*no-cycle/gm)?.length, 2, stdout);
});

for (const [category, rule, text] of [
  ["correctness", "no-debugger", "debugger;\n"],
  ["correctness, set by itself", "no-unused-vars", "const unused = 1;\nexport {};\n"],
  ["suspicious", "no-extend-native", "Array.prototype.last = 1;\n"],
  ["perf", "no-await-in-loop", "export async function all(list) {\n  for (const one of list) await one();\n}\n"],
]) {
  test(`what a rule of a category finds is an error: ${category}`, () => {
    const { status, stdout } = lint({ "tsconfig.json": "{}", "one.js": text });
    assert.equal(status, 1, stdout);
    assert.match(stdout, new RegExp(`^one\\.js:.*\\[Error/.*${rule}`, "m"));
  });
}

test("what a rule made a warning finds fails too", () => {
  const { status, stdout } = lint({ "tsconfig.json": "{}", "one.js": "debugger;\n" }, { "no-debugger": "warn" });
  assert.match(stdout, /^one\.js:.*\[Warning\/.*no-debugger/m);
  assert.equal(status, 1);
});
