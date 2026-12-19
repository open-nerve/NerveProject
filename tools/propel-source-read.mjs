// The reading of tools/propel-source.mjs (M8 P7c spec §2.9, R7), split from it before fix round C changed ⑤ (the
// whole-branch review's M4): a directory tree's files, a JSON file, what the package's source maps carry and the
// sha256 README.md records for a file. Pure functions over bytes, but for the tree's files, read from the file
// system; the tool keeps where things are (the package, the directory, HAND), the judgement, --write and --self-check.
// Node's built-in modules only.
import fs from "node:fs";
import path from "node:path";

const posix = path.posix;

export function jsonOf(bytes, file, fatal) {
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch (error) {
    fatal.push(`${file}: not JSON (${error.message})`);
    return undefined;
  }
}

// What the package's maps carry: restored, src/<path> → its bytes and the first map that carries it; complete, the
// maps that carry the content of every source they name (at least one); bare, each source a map names without its
// content → the first such map (fix round C, the whole-branch review's M4).
export function mapsOf(pkg, fatal, problems) {
  const restored = new Map();
  const complete = new Set();
  const bare = new Map();
  for (const [file, bytes] of pkg) {
    if (!file.startsWith("dist/") || !file.endsWith(".map")) continue;
    const map = jsonOf(bytes, file, fatal);
    const contents = map?.sourcesContent ?? [];
    const sources = map?.sources ?? [];
    if (sources.length > 0 && sources.every((_, i) => typeof contents[i] === "string")) complete.add(file);
    for (const [i, source] of sources.entries()) {
      if (typeof source !== "string") {
        fatal.push(`${file}: source ${i} is not a string`);
        continue;
      }
      const at = posix.normalize(posix.join(posix.dirname(file), map.sourceRoot ?? "", source));
      if (typeof contents[i] !== "string") {
        if (!bare.has(at)) bare.set(at, file);
        continue;
      }
      if (!at.startsWith("src/")) {
        problems.push(`src/: ${file} carries ${source}, outside src/`);
        continue;
      }
      const content = Buffer.from(contents[i], "utf8");
      const seen = restored.get(at);
      if (!seen) restored.set(at, { bytes: content, map: file });
      else if (!seen.bytes.equals(content)) {
        problems.push(`${at}: two source maps carry different contents (${seen.map}, ${file})`);
      }
    }
  }
  return { restored, complete, bare };
}

// The sha256 README.md records for a file: the one 64-hex code span on the lines that name the file in a code span.
export function recordedHash(readme, file) {
  const lines = readme.split("\n").filter((line) => line.includes(`\`${file}\``));
  const hashes = new Set(lines.flatMap((line) => [...line.matchAll(/`([0-9a-f]{64})`/g)].map((match) => match[1])));
  return hashes.size === 1 ? [...hashes][0] : undefined;
}

// Every file below dir, into files as prefix + its path relative to dir ("/"-separated); a missing dir adds none.
export function readTree(dir, prefix, files) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const at = path.join(dir, entry.name);
    if (entry.isDirectory()) readTree(at, `${prefix}${entry.name}/`, files);
    else files.set(`${prefix}${entry.name}`, fs.readFileSync(at));
  }
}
