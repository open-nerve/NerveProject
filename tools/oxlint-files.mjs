// What oxlint would leave out without a word, of the overrides of .oxlintrc.json:
// - a pattern of "files" that names no file: one renamed out of its list would be held to other rules;
// - a file for which a rule is off, by its name, that has nothing against the rule any more. Such a list holds what was
//   there before the rule was, and only gets shorter: no file is added to it.
// usage: node tools/oxlint-files.mjs   (from anywhere)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT, failing, gitFiles } from "./repo.mjs";

/** The patterns that name none of the files. */
export function unnamed(patterns, files) {
  const known = new Set(files);
  // a pattern escapes the brackets of a route's folder ("\\[projectId\\]"), which matchesGlob takes in a class alone
  const names = (pattern) =>
    known.has(plain(pattern)) || files.some((file) => path.matchesGlob(file, pattern.replace(/\\([[\]])/g, "[$1]")));
  return patterns.filter((pattern) => !names(pattern));
}
const plain = (pattern) => pattern.replace(/\\([[\]])/g, "$1");

/** Each rule that is off for files by their names, and those files. */
export function excused(overrides, files) {
  const known = new Set(files);
  const byRule = new Map();
  for (const { files: patterns, rules } of overrides) {
    const named = patterns.map(plain).filter((pattern) => known.has(pattern));
    for (const [rule, level] of Object.entries(rules)) {
      if (level === "off" && named.length > 0) byRule.set(rule, [...(byRule.get(rule) ?? []), ...named]);
    }
  }
  return byRule;
}

/** The files, by their paths in a folder, that have nothing against a rule. */
export function blameless(rule, setting, plugins, files, folder = ROOT) {
  const config = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "oxlint-files-")), "oxlintrc.json");
  try {
    fs.writeFileSync(
      config,
      JSON.stringify({ plugins, categories: { correctness: "off" }, rules: { [rule]: setting } })
    );
    const args = ["-c", config, "--format=json", ...files];
    const oxlint = path.join(ROOT, "node_modules/.bin/oxlint");
    const { stdout } = spawnSync(oxlint, args, { cwd: folder, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const blamed = new Set(JSON.parse(stdout).diagnostics.map(({ filename }) => filename));
    return files.filter((file) => !blamed.has(file));
  } finally {
    fs.rmSync(path.dirname(config), { recursive: true });
  }
}

function main() {
  const fail = failing("oxlint-files");
  const { overrides, plugins, rules } = JSON.parse(fs.readFileSync(path.join(ROOT, ".oxlintrc.json"), "utf8"));
  const patterns = overrides.flatMap(({ files }) => files);
  const files = gitFiles();
  const gone = unnamed(patterns, files);
  if (gone.length > 0)
    fail(`.oxlintrc.json lists files that are not there; rename or remove them:\n${gone.join("\n")}`);
  let count = 0;
  for (const [rule, named] of excused(overrides, files)) {
    const clean = blameless(rule, rules[rule], plugins, named);
    if (clean.length > 0)
      fail(`${rule} is off for files that have nothing against it; remove them:\n${clean.join("\n")}`);
    count += named.length;
  }
  console.log(
    `oxlint-files: ${patterns.length} patterns, each of a file that is there; ${count} files a rule is off for.`
  );
}

if (import.meta.main) main();
