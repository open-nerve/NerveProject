// The corresponding source of @makeplane/propel (M8 P7c spec §2.9, R7; B5-1, M8 design §15 E): Nerve ships propel's
// compiled dist/ in its web build, so third_party/makeplane-propel-0.3.0/ carries its source, and this tool holds that
// directory to the package pnpm-lock.yaml locks (web/packages/propel/node_modules/@makeplane/propel, a link into
// node_modules/.pnpm). Three kinds of files, counted apart in the directory's README.md: src/ restored from the
// package's dist/**/*.map (each source's sourcesContent, at its path; a path in several maps must have the same
// content), src/ written by hand (HAND: only src/internal/variant-props.ts, whose map names it without content; its
// .d.ts is all of it), and dist-unmapped/, the package's files without a source map copied as they are (re-123 I1).
// - ① the installed package's name and version are TPP's package.json's; TPP's LICENSE and package.json are the
//   package's, byte for byte (re-124 m5); README.md records pnpm-lock.yaml's integrity of that version.
// - ② each source a map carries is in src/ at its path, byte for byte.
// - ③ every other file in src/ is on HAND, and its sha256 is the one README.md records on the line naming it.
// - ④ no map carries a HAND file's content (then it is restored: take it off HAND).
// - ⑤ dist-unmapped/ holds exactly, byte for byte at the same path below dist/, the package's .js and .css without a
//   .map and its .d.ts whose source (src/<same path>.ts or .tsx) is neither restored nor on HAND.
// - ⑥ TPP's root holds exactly LICENSE, package.json, README.md, src/ and dist-unmapped/ (re-124 m5).
// Exit 1 on a problem, each named (paths relative to TPP); exit 2 when the package, a map or the lock file cannot be
// read. --write rewrites src/'s restored files and dist-unmapped/ from the package (HAND, LICENSE, package.json and
// README.md are written by hand: README.md says how). Node's built-in modules only.
// usage: node tools/propel-source.mjs [--self-check | --write]   (the repository; the samples of
//        tools/propel-source-samples.mjs; make lint-web runs the first two)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { SAMPLES, WORLD } from "./propel-source-samples.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const PACKAGE = "web/packages/propel/node_modules/@makeplane/propel";
const TPP = "third_party/makeplane-propel-0.3.0";
const HAND = ["src/internal/variant-props.ts"];
const ROOT_ENTRIES = ["LICENSE", "package.json", "README.md", "src/", "dist-unmapped/"];
const UNMAPPED = "dist-unmapped/";

const posix = path.posix;
const sha256 = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function filesUnder(files, prefix) {
  return new Map([...files].filter(([f]) => f.startsWith(prefix)).map(([f, bytes]) => [f.slice(prefix.length), bytes]));
}

function jsonOf(bytes, file, fatal) {
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch (error) {
    fatal.push(`${file}: not JSON (${error.message})`);
    return undefined;
  }
}

// The sources the package's maps carry: src/<path> → its bytes and the first map that carries it.
function restoredOf(pkg, fatal, problems) {
  const restored = new Map();
  for (const [file, bytes] of pkg) {
    if (!file.startsWith("dist/") || !file.endsWith(".map")) continue;
    const map = jsonOf(bytes, file, fatal);
    const contents = map?.sourcesContent ?? [];
    for (const [i, source] of (map?.sources ?? []).entries()) {
      if (typeof contents[i] !== "string") continue;
      const at = posix.normalize(posix.join(posix.dirname(file), map.sourceRoot ?? "", source));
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
  return restored;
}

// The package's files without a source map (⑤), by their path in the package.
function unmappedOf(pkg, restored) {
  const dist = [...pkg.keys()].filter((file) => file.startsWith("dist/"));
  const all = new Set(dist);
  const sourced = (dts) => {
    const base = `src/${dts.slice("dist/".length, -".d.ts".length)}`;
    return [`${base}.ts`, `${base}.tsx`].some((source) => restored.has(source) || HAND.includes(source));
  };
  const unmapped = (file) =>
    (/\.(?:js|css)$/.test(file) && !all.has(`${file}.map`)) || (file.endsWith(".d.ts") && !sourced(file));
  return dist.filter(unmapped).toSorted();
}

// The sha256 README.md records for a file: the one 64-hex code span on the lines that name the file in a code span.
function recordedHash(readme, file) {
  const lines = readme.split("\n").filter((line) => line.includes(`\`${file}\``));
  const hashes = new Set(lines.flatMap((line) => [...line.matchAll(/`([0-9a-f]{64})`/g)].map((match) => match[1])));
  return hashes.size === 1 ? [...hashes][0] : undefined;
}

// The judgement of files (a Map of "pkg/<path in the package>", "tpp/<path in TPP>" and "lock" to their bytes).
function judge(files) {
  const fatal = [];
  const problems = [];
  const pkg = filesUnder(files, "pkg/");
  const tpp = filesUnder(files, "tpp/");
  const installed = pkg.has("package.json") ? jsonOf(pkg.get("package.json"), "the package's package.json", fatal) : {};
  const restored = restoredOf(pkg, fatal, problems);
  const unmapped = unmappedOf(pkg, restored);
  const counts = { name: installed?.name, version: installed?.version, restored: restored.size, unmapped, tpp };
  if (fatal.length > 0) return { fatal, problems, counts };
  if (tpp.size === 0) return { fatal, problems: [".: no such directory, or nothing in it"], counts };

  // ①
  const ours = tpp.has("package.json") ? jsonOf(tpp.get("package.json"), "package.json", problems) : undefined;
  for (const field of ["name", "version"]) {
    if (ours && ours[field] !== installed[field]) {
      problems.push(`package.json: ${field} is ${installed[field]} in the installed package, ${ours[field]} here`);
    }
  }
  for (const file of ["LICENSE", "package.json"]) {
    if (tpp.has(file) && !tpp.get(file).equals(pkg.get(file) ?? Buffer.alloc(0))) {
      problems.push(`${file}: not the installed package's, byte for byte`);
    }
  }
  const readme = tpp.get("README.md")?.toString("utf8");
  const resolution = `${installed.name}@${installed.version}`;
  const lock = new RegExp(`^  '${escape(resolution)}':\\n    resolution: \\{integrity: (\\S+)\\}`, "m");
  const integrity = lock.exec(files.get("lock")?.toString("utf8") ?? "")?.[1];
  if (readme !== undefined && integrity === undefined) {
    problems.push(`README.md: pnpm-lock.yaml resolves no ${resolution} to compare with`);
  } else if (readme !== undefined && !readme.includes(`\`${integrity}\``)) {
    problems.push(`README.md: does not record pnpm-lock.yaml's integrity of ${resolution}, ${integrity}`);
  }
  // ②
  for (const [file, { bytes, map }] of restored) {
    if (HAND.includes(file)) continue;
    if (!tpp.has(file)) problems.push(`${file}: missing (${map} carries it)`);
    else if (!tpp.get(file).equals(bytes)) problems.push(`${file}: not the content ${map} carries, byte for byte`);
  }
  // ③, ④
  for (const file of tpp.keys()) {
    if (file.startsWith("src/") && !restored.has(file) && !HAND.includes(file)) {
      problems.push(`${file}: in no source map and not hand-written`);
    }
  }
  for (const file of HAND) {
    if (restored.has(file)) {
      problems.push(`${file}: ${restored.get(file).map} now carries its content: restore it and take it off HAND`);
    }
    const recorded = readme === undefined ? undefined : recordedHash(readme, file);
    if (!tpp.has(file)) problems.push(`${file}: the hand-written file is missing`);
    else if (recorded === undefined) problems.push(`${file}: README.md records no sha256 of it`);
    else if (sha256(tpp.get(file)) !== recorded) {
      problems.push(`${file}: its sha256 ${sha256(tpp.get(file))} is not the one README.md records, ${recorded}`);
    }
  }
  // ⑤
  const copies = new Map(unmapped.map((file) => [UNMAPPED + file.slice("dist/".length), file]));
  for (const [file, from] of copies) {
    if (!tpp.has(file)) problems.push(`${file}: missing (the package's ${from} has no source map)`);
    else if (!tpp.get(file).equals(pkg.get(from))) problems.push(`${file}: not the package's ${from}, byte for byte`);
  }
  for (const file of tpp.keys()) {
    if (file.startsWith(UNMAPPED) && !copies.has(file)) {
      problems.push(`${file}: not a file of the package without a source map`);
    }
  }
  // ⑥
  const entries = new Set([...tpp.keys()].map((file) => (file.includes("/") ? `${file.split("/")[0]}/` : file)));
  for (const entry of entries) {
    if (!ROOT_ENTRIES.includes(entry)) problems.push(`${entry}: the root holds only ${ROOT_ENTRIES.join(", ")}`);
  }
  for (const entry of ROOT_ENTRIES) if (!entries.has(entry)) problems.push(`${entry}: missing at the root`);
  return { fatal, problems, counts };
}

// Every file below dir, into files as prefix + its path relative to dir ("/"-separated); a missing dir adds none.
function readTree(dir, prefix, files) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const at = path.join(dir, entry.name);
    if (entry.isDirectory()) readTree(at, `${prefix}${entry.name}/`, files);
    else files.set(`${prefix}${entry.name}`, fs.readFileSync(at));
  }
}

function readRepository() {
  const files = new Map();
  const pkg = fs.realpathSync(path.join(ROOT, PACKAGE));
  for (const file of ["package.json", "LICENSE"]) files.set(`pkg/${file}`, fs.readFileSync(path.join(pkg, file)));
  if (!fs.statSync(path.join(pkg, "dist")).isDirectory()) throw new Error(`${PACKAGE}/dist is not a directory`);
  readTree(path.join(pkg, "dist"), "pkg/dist/", files);
  files.set("lock", fs.readFileSync(path.join(ROOT, "pnpm-lock.yaml")));
  readTree(path.join(ROOT, TPP), "tpp/", files);
  return files;
}

// Removes the directories below dir (not dir) that hold no file.
function prune(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const at = path.join(dir, entry.name);
    prune(at);
    if (fs.readdirSync(at).length === 0) fs.rmdirSync(at);
  }
}

// --write: src/'s restored files and dist-unmapped/ from the package; the hand-written files stay.
function write(files) {
  const fatal = [];
  const problems = [];
  const pkg = filesUnder(files, "pkg/");
  const restored = restoredOf(pkg, fatal, problems);
  if (fatal.length > 0) stop(fatal.join("\n"), 2);
  if (problems.length > 0) stop(`writes nothing:\n${problems.join("\n")}`, 1);
  const root = path.join(ROOT, TPP);
  const put = (file, bytes) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), bytes);
  };
  for (const file of filesUnder(files, "tpp/src/").keys()) {
    if (!HAND.includes(`src/${file}`)) fs.rmSync(path.join(root, "src", file));
  }
  if (fs.existsSync(path.join(root, "src"))) prune(path.join(root, "src"));
  fs.rmSync(path.join(root, UNMAPPED), { recursive: true, force: true });
  const written = [...restored].filter(([file]) => !HAND.includes(file));
  for (const [file, { bytes }] of written) put(file, bytes);
  const unmapped = unmappedOf(pkg, restored);
  for (const file of unmapped) put(UNMAPPED + file.slice("dist/".length), pkg.get(file));
  console.log(
    `propel-source: wrote ${written.length} restored files to ${TPP}/src and ${unmapped.length} to ${TPP}/${UNMAPPED}` +
      ` (${HAND.join(", ")}, LICENSE, package.json and README.md are written by hand: see its README.md)`
  );
}

function stop(message, code) {
  console.error(`propel-source: ${message}`);
  process.exit(code);
}

// A sample's files: WORLD with its edits; an old text must occur exactly once.
function edited(edits) {
  const files = new Map(Object.entries(WORLD).map(([file, text]) => [file, Buffer.from(text)]));
  for (const edit of edits) {
    if (edit.drop) files.delete(edit.file);
    else if (edit.old === undefined) files.set(edit.file, Buffer.from(edit.text));
    else {
      const text = files.get(edit.file)?.toString() ?? "";
      const count = text.split(edit.old).length - 1;
      if (count !== 1) throw new Error(`${edit.file}: ${JSON.stringify(edit.old)} occurs ${count} times, not once`);
      files.set(edit.file, Buffer.from(text.replace(edit.old, () => edit.text)));
    }
  }
  return files;
}

function misjudgedSamples() {
  const wrong = [];
  for (const { name, edits, want } of [{ name: "the samples' world", edits: [], want: null }, ...SAMPLES]) {
    let found;
    try {
      const { fatal, problems } = judge(edited(edits));
      found = [...fatal, ...problems];
    } catch (error) {
      wrong.push(`${name}: ${error.message}`);
      continue;
    }
    if (want === null ? found.length > 0 : !found.some((problem) => problem.startsWith(want))) {
      wrong.push(`${name}: want ${want === null ? "none" : `"${want}"`}, got ${found.join("; ") || "none"}`);
    }
  }
  return wrong;
}

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && !["--self-check", "--write"].includes(args[0]))) {
  stop("usage: node tools/propel-source.mjs [--self-check | --write]", 2);
}
if (args[0] === "--self-check") {
  const wrong = misjudgedSamples();
  if (wrong.length > 0) stop(`judges ${wrong.length} samples wrongly:\n${wrong.join("\n")}`, 1);
  console.log(`propel-source: the samples' world and ${SAMPLES.length} samples judged as expected`);
} else {
  let files;
  try {
    files = readRepository();
  } catch (error) {
    stop(`cannot read: ${error.message}`, 2);
  }
  if (args[0] === "--write") write(files);
  else {
    const { fatal, problems, counts } = judge(files);
    if (fatal.length > 0) stop(`cannot read:\n${fatal.join("\n")}`, 2);
    if (problems.length > 0) stop(`${problems.length} problems in ${TPP}/:\n${problems.join("\n")}`, 1);
    console.log(
      `propel-source: ok (${counts.name} ${counts.version}: ${counts.restored} restored from source maps,` +
        ` ${HAND.length} hand-written, ${counts.unmapped.length} without a source map in ${UNMAPPED};` +
        ` ${counts.tpp.size} files in ${TPP}/)`
    );
  }
}
