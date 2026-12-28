// What oxlint would leave out without a word: a pattern of an override's "files" in .oxlintrc.json that names no file.
// One renamed out of its list would be held to its rules no more.
// usage: node tools/oxlint-files.mjs   (from anywhere)
import fs from "node:fs";
import path from "node:path";
import { ROOT, failing, gitFiles } from "./repo.mjs";

const { overrides } = JSON.parse(fs.readFileSync(path.join(ROOT, ".oxlintrc.json"), "utf8"));
const patterns = overrides.flatMap(({ files }) => files);
const files = gitFiles();
const known = new Set(files);

// a pattern escapes the brackets of a route's folder ("\\[projectId\\]"), which matchesGlob takes in a class alone
const named = (pattern) =>
  known.has(pattern.replace(/\\([[\]])/g, "$1")) ||
  files.some((file) => path.matchesGlob(file, pattern.replace(/\\([[\]])/g, "[$1]")));

const stale = patterns.filter((pattern) => !named(pattern));
if (stale.length > 0)
  failing("oxlint-files")(`.oxlintrc.json lists files that are not there; rename or remove them:\n${stale.join("\n")}`);
console.log(`oxlint-files: ${patterns.length} patterns, each of a file that is there.`);
