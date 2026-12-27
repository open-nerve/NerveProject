// What oxlint would leave out without a word:
// - a pattern of an override's "files" in .oxlintrc.json that names no file: one renamed out of its list would be held to
//   its rules no more;
// - a cycle of imports through an alias (@/), which import/no-cycle sees only as lint-cap.mjs runs it: two files that
//   import each other so are linted by it, and are to be refused.
// usage: node tools/oxlint-files.mjs   (from anywhere)
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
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

/** What lint-cap.mjs says of a package of two files, each of which imports the other: one of them by an alias. */
function cycleThroughAlias() {
  const sample = fs.mkdtempSync(path.join(os.tmpdir(), "oxlint-files-"));
  const write = (file, text) => fs.writeFileSync(path.join(sample, file), text);
  try {
    fs.copyFileSync(path.join(ROOT, ".oxlintrc.json"), path.join(sample, ".oxlintrc.json"));
    write("package.json", '{ "name": "cycle" }');
    write("tsconfig.json", '{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }');
    write("one.ts", 'import { two } from "@/two";\nexport const one = () => two;\n');
    write("two.ts", 'import { one } from "./one";\nexport const two = () => one;\n');
    const PATH = `${path.join(ROOT, "node_modules/.bin")}${path.delimiter}${process.env.PATH}`;
    const lint = spawnSync(process.execPath, [path.join(ROOT, "tools/lint-cap.mjs"), "0"], {
      cwd: sample,
      encoding: "utf8",
      env: { ...process.env, PATH },
    });
    return `${lint.stdout}${lint.stderr}`;
  } finally {
    fs.rmSync(sample, { recursive: true });
  }
}
const said = cycleThroughAlias();
if ((said.match(/^(?:one|two)\.ts:.*no-cycle/gm) ?? []).length !== 2) {
  console.error(`oxlint-files: tools/lint-cap.mjs lets a cycle of imports through an alias pass; it said:\n${said}`);
  process.exit(1);
}
console.log(
  `oxlint-files: ${patterns.length} patterns, each of a file that is there; a cycle through an alias is refused.`
);
