// What the tools share of the repository: its root, the files git lists in it, and how a tool gives up.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// The tools do their work only where import.meta.main says so. A Node that does not know it would do none of it and
// leave with 0, the release gate too.
if (import.meta.main === undefined) {
  throw new Error(`Node ${process.version} does not know import.meta.main; take the version .node-version names`);
}

export const ROOT = path.resolve(import.meta.dirname, "..");

/** The files git lists under a directory of the repository, by their paths in it: those not added yet too, but for the deleted ones. */
export function gitFiles(directory = ".") {
  const cwd = path.join(ROOT, directory);
  const args = ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate"];
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 })
    .split("\0")
    .filter((file) => file !== "" && fs.lstatSync(path.join(cwd, file), { throwIfNoEntry: false }));
}

/** How a tool says what is wrong, under its name, and exits: 1 for what it refuses, 2 for what keeps it from judging. */
export const failing =
  (tool) =>
  (message, code = 1) => {
    console.error(`${tool}: ${message}`);
    process.exit(code);
  };
