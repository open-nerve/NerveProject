// The exceptions to .oxlintrc.json's rules, which oxlint takes without a word. Its overrides:
// - a pattern of "files" that names no file: one renamed out of its list would be held to other rules;
// - a rule turned off for a pattern of files, but for those of tests (TESTS): it is turned off for a file by its name;
// - a rule that is off for more or fewer such files than LEFT says, or for more or fewer places in them. LEFT is what
//   there was when the rule was turned on for all files. Its numbers are only ever lowered: a file or a place that is
//   there no more takes them down in the same commit.
// And a line's own, a disabling comment by the code: it says why, after "--". UNEXPLAINED of those there were when that
// was asked for do not, a number that is only ever lowered too.
// usage: node tools/oxlint-files.mjs   (from anywhere)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT, failing, gitFiles } from "./repo.mjs";

const LEFT = { "typescript/no-non-null-assertion": { files: 49, places: 111 } };
const UNEXPLAINED = 52;
const TESTS = new Set([
  "**/*.test.{ts,tsx,mjs}",
  "**/fake-*",
  "**/*.fixture.ts",
  "**/editor-test-fixture.ts",
  "**/vitest.config.ts",
  "e2e/**",
]);

const plain = (pattern) => pattern.replace(/\\([[\]])/g, "$1");
const isOff = (setting) => ["off", "allow", 0].includes(Array.isArray(setting) ? setting[0] : setting);

/**
 * What is wrong with the overrides, given the files there are. placesIn(rule, files) gives the places in each of the
 * files that a rule has something against, as a Map.
 */
export function judge(overrides, left, files, placesIn) {
  const problems = [];
  const known = new Set(files);
  const excused = new Map(Object.keys(left).map((rule) => [rule, new Set()]));
  // a pattern escapes the brackets of a route's folder ("\\[projectId\\]"), which matchesGlob takes in a class alone
  const isThere = (pattern) =>
    known.has(plain(pattern)) || files.some((file) => path.matchesGlob(file, pattern.replace(/\\([[\]])/g, "[$1]")));
  for (const { files: patterns, rules } of overrides) {
    for (const pattern of patterns) {
      if (!isThere(pattern)) problems.push(`${pattern} names no file; rename or remove it`);
      else if (!TESTS.has(pattern)) {
        for (const rule of Object.keys(rules).filter((one) => isOff(rules[one]))) {
          if (!known.has(plain(pattern))) problems.push(`${rule} is off for the pattern ${pattern}; name the files`);
          else excused.set(rule, (excused.get(rule) ?? new Set()).add(plain(pattern)));
        }
      }
    }
  }
  for (const [rule, named] of excused) {
    const places = named.size > 0 ? placesIn(rule, [...named]) : new Map();
    for (const file of named)
      if (!places.has(file)) problems.push(`${rule} is off for ${file}, which needs it no more`);
    const now = { files: named.size, places: [...places.values()].reduce((sum, count) => sum + count, 0) };
    for (const what of ["files", "places"]) {
      const cap = left[rule]?.[what] ?? 0;
      if (now[what] > cap) problems.push(`${rule} is off for ${now[what]} ${what}, not ${cap}: none may be added`);
      if (now[what] < cap) problems.push(`${rule} is off for ${now[what]} ${what}, not ${cap}: lower LEFT to that`);
    }
  }
  return problems;
}

/** The places in each of the files, by their paths in a folder, that a rule set so has something against. */
export function placesOf(rule, setting, plugins, files, folder = ROOT) {
  const config = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "oxlint-files-")), "oxlintrc.json");
  try {
    const rules = { [rule]: setting };
    fs.writeFileSync(config, JSON.stringify({ plugins, categories: { correctness: "off" }, rules }));
    const args = ["-c", config, "--format=json", ...files];
    const oxlint = path.join(ROOT, "node_modules/.bin/oxlint");
    const { stdout } = spawnSync(oxlint, args, { cwd: folder, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const places = new Map();
    for (const { filename } of JSON.parse(stdout).diagnostics) places.set(filename, (places.get(filename) ?? 0) + 1);
    return places;
  } finally {
    fs.rmSync(path.dirname(config), { recursive: true });
  }
}

/** Whether a file is one whose exceptions are counted: tools/ has none, but for those its tests quote. */
export const isCounted = (file) => /^(?:web|e2e)\/.*\.[cm]?[jt]sx?$/.test(file);

/** How many exceptions the comments of a text make without saying why. */
export const unexplainedIn = (text) =>
  text.match(/(?:\/\/|\/\*)[ \t]*(?:oxlint|eslint)-disable(?!.*[ \t]--[ \t]+(?!\*\/)\S)/g)?.length ?? 0;

/** What is wrong with the exceptions that do not say why, given how many there are and may be. */
export function judgeUnexplained(now, cap) {
  const said = `${now} lines are excused from a rule without saying why after "--", not ${cap}`;
  if (now > cap) return [`${said}: none may be added`];
  return now < cap ? [`${said}: lower UNEXPLAINED to that`] : [];
}

function main() {
  const { overrides, plugins, rules } = JSON.parse(fs.readFileSync(path.join(ROOT, ".oxlintrc.json"), "utf8"));
  const problems = judge(overrides, LEFT, gitFiles(), (rule, files) => placesOf(rule, rules[rule], plugins, files));
  const unexplained = gitFiles()
    .filter(isCounted)
    .map((file) => unexplainedIn(fs.readFileSync(path.join(ROOT, file), "utf8")));
  problems.push(
    ...judgeUnexplained(
      unexplained.reduce((sum, count) => sum + count, 0),
      UNEXPLAINED
    )
  );
  if (problems.length > 0) failing("oxlint-files")(`exceptions to .oxlintrc.json:\n${problems.join("\n")}`);
  const kept = Object.entries(LEFT).map(
    ([rule, { files, places }]) => `${rule} is off for ${files} files, ${places} places`
  );
  console.log(`oxlint-files: ${overrides.length} overrides; ${kept.join("; ")}; ${UNEXPLAINED} lines do not say why.`);
}

if (import.meta.main) main();
