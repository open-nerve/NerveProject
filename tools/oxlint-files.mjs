// The oxlint files check: every pattern of an override's "files" in .oxlintrc.json names a file of the repository.
// oxlint says nothing of one that names none, so a file renamed out of its list would silently be held to its rules
// no more.
// usage: node tools/oxlint-files.mjs   (from anywhere)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const { overrides } = JSON.parse(fs.readFileSync(path.join(ROOT, ".oxlintrc.json"), "utf8"));
const patterns = overrides.flatMap(({ files }) => files);
// the files git lists, those not added yet too, but for the deleted ones
const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
  cwd: ROOT,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
})
  .split("\0")
  .filter((file) => file !== "" && fs.existsSync(path.join(ROOT, file)));
const known = new Set(files);

// a pattern escapes the brackets of a route's folder ("\\[projectId\\]"), which matchesGlob takes in a class alone
const named = (pattern) =>
  known.has(pattern.replace(/\\([[\]])/g, "$1")) ||
  files.some((file) => path.matchesGlob(file, pattern.replace(/\\([[\]])/g, "[$1]")));

const stale = patterns.filter((pattern) => !named(pattern));
if (stale.length > 0) {
  console.error(
    `oxlint-files: .oxlintrc.json lists files that are not there; rename or remove them:\n${stale.join("\n")}`
  );
  process.exit(1);
}
console.log(`oxlint-files: ${patterns.length} patterns, each of a file that is there.`);
