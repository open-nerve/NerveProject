// The reading of tools/deploy-docs.mjs (M8 P7b spec §2.4, §2.10): the repository's files it judges, as texts by their
// paths, and what its rules take from them. README.md is read by lines, its markers each enclosing a region whose code
// is the lines of its fenced code blocks (trimmed, those starting with # left out) and whose prose is the lines outside
// them, and as an outline: its lines outside code blocks and each block's opening line, an unrun line with its name
// (<!-- unrun: <name> -->: D6, and D4 in tools/deploy-docs-notes.mjs); server/configs/config.yaml and
// deploy/compose.yaml with yaml (compose with merge keys, for `<<: *nerve`); deploy/Dockerfile by lines; the fixtures
// that run README's blocks as code, their comments left out. What it cannot read is fatal (exit 2 in the tool): a file
// missing or not a mapping, compose without the key's secret, the nerve service or db's image (which README's commands
// ask it for), a Dockerfile without USER, a marker missing, twice or out of order, a code block not closed before its
// region ends.
import fs from "node:fs";
import path from "node:path";
import { parseDocument } from "yaml";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const README = "README.md";
const CONFIG = "server/configs/config.yaml";
export const COMPOSE = "deploy/compose.yaml";
export const DOCKERFILE = "deploy/Dockerfile";
const FILES = [README, CONFIG, COMPOSE, DOCKERFILE];
const MARKERS = ["install", "config-reference", "compose-backup", "single-backup", "compose-proxy"];
export const SERVICE = "nerve";
const KEY_SECRET = "nerve-signing-key";
const UNRUN = /^<!-- unrun: ([a-z0-9-]+) -->$/;

export const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
export const at = (file, line) => (line ? `${file}:${line}` : file);
const fenceOf = (line) => line.match(/^\s*(`{3,}|~{3,})/)?.[1];
const closes = (line, fence) => line.trim().length >= fence.length && [...line.trim()].every((c) => c === fence[0]);

// The lines between a pair of markers: the code (1-based line, trimmed text) and the prose.
function region(lines, name, fatal) {
  const [begin, end] = ["begin", "end"].map((side) => {
    const mark = `<!-- ${name}:${side} -->`;
    const hits = lines.flatMap((line, n) => (line.trim() === mark ? [n] : []));
    if (hits.length !== 1) fatal.push(`${README}: ${mark} occurs ${hits.length} times, not once`);
    return hits.length === 1 ? hits[0] : undefined;
  });
  if (end < begin) fatal.push(`${at(README, end + 1)}: <!-- ${name}:end --> comes before <!-- ${name}:begin -->`);
  if (begin === undefined || end === undefined || end < begin) return null;
  const [code, prose] = [[], []];
  let fence = null;
  for (let n = begin + 1; n < end; n++) {
    const [line, text] = [lines[n], lines[n].trim()];
    if (fence === null && fenceOf(line)) fence = { mark: fenceOf(line), n: n + 1 };
    else if (fence === null) prose.push({ n: n + 1, text });
    else if (closes(line, fence.mark)) fence = null;
    else if (!text.startsWith("#")) code.push({ n: n + 1, text });
  }
  if (fence !== null) fatal.push(`${at(README, fence.n)}: a code block is not closed before <!-- ${name}:end -->`);
  return { begin: begin + 1, end: end + 1, code, prose };
}

// A Markdown text's lines outside its code blocks and each block's opening line (opens): 1-based line, the line,
// trimmed, and an unrun line's name (unrun; undefined on any other line, a malformed unrun line too).
export function outlineOf(lines) {
  const outline = [];
  let fence = null;
  lines.forEach((line, n) => {
    if (fence !== null) fence = closes(line, fence) ? null : fence;
    else {
      const text = line.trim();
      fence = fenceOf(line) ?? null;
      outline.push({ n: n + 1, line, text, opens: fence !== null, unrun: text.match(UNRUN)?.[1] });
    }
  });
  return outline;
}

// A source's code: its /* */ comments and its // comments that start a line or follow a space left out.
const codeOf = (source) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

// docker run's options that take a value as the next word; the others are flags. The mounts are -v, --volume, --mount.
const VALUED = /^(?:--volumes-from|-v|--volume|--mount|-e|--env|--env-file|-w|--workdir|-u|--user|--name|--network)$/;
/** A docker run line's image (its first word that is no option or option's value), mounts and --volumes-from. */
function dockerRunOf(text) {
  const words = text.slice(text.search(/\bdocker run\b/) + "docker run".length).match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
  const run = { image: undefined, mounts: [], volumesFrom: false };
  for (let k = 0; k < words.length && run.image === undefined; k++) {
    if (!words[k].startsWith("-")) run.image = words[k];
    else {
      const [option, inline] = words[k].split(/=(.*)/s);
      const value = inline ?? (VALUED.test(option) ? words[++k] : undefined);
      if (/^(?:-v|--volume|--mount)$/.test(option)) run.mounts.push(`${option} ${value}`);
      if (option === "--volumes-from") run.volumesFrom = true;
    }
  }
  return run;
}

// The compose-backup block's lines that turn nerve's webhook deliveries off where Compose reads them beside
// compose.yaml, and that start db alone.
const DELIVERIES_OFF = /\bNERVE_WEBHOOK__DELIVERY_ENABLED\b\W+false\b.*>\s*compose\.override\.yaml$/;
const DB_UP = /\bdocker compose up -d --wait db$/;
/**
 * The compose-backup block's code as D5 reads it: its docker run lines, each with what dockerRunOf reads; the index of
 * its first pg_restore (-1 when none); its docker compose up lines, each with its index k, whether it starts db alone
 * and whether a line before it writes NERVE_WEBHOOK__DELIVERY_ENABLED false into compose.override.yaml (off; M8 P7b fix
 * round B, the whole-branch review's M4).
 */
export function composeBackupOf(code) {
  const off = code.findIndex(({ text }) => DELIVERIES_OFF.test(text));
  return {
    runs: code
      .filter(({ text }) => /\bdocker run\b/.test(text))
      .map(({ n, text }) => Object.assign(dockerRunOf(text), { n, text })),
    restore: code.findIndex(({ text }) => /\bpg_restore\b/.test(text)),
    ups: code.flatMap(({ n, text }, k) =>
      /\bdocker compose up\b/.test(text) ? [{ k, n, text, db: DB_UP.test(text), off: off >= 0 && off < k }] : []
    ),
  };
}

/**
 * The world the rules judge, read from files (a Map of path to text, the runners' fixtures among them), and what could
 * not be read.
 */
export function read(files, runners) {
  const fatal = [];
  const text = (file) => {
    if (!files.has(file)) fatal.push(`${file}: missing`);
    return files.get(file) ?? "";
  };
  const yaml = (file, options) => {
    const doc = parseDocument(text(file), options);
    const data = doc.errors.length === 0 ? doc.toJS() : null;
    if (isMap(data)) return data;
    fatal.push(`${file}: cannot read: ${doc.errors[0]?.message.split("\n")[0] ?? "not a mapping"}`);
    return null;
  };
  const readme = text(README).split("\n");
  const config = yaml(CONFIG);
  const compose = yaml(COMPOSE, { merge: true });
  const keyFile = compose?.secrets?.[KEY_SECRET]?.file;
  if (compose && typeof keyFile !== "string") fatal.push(`${COMPOSE}: no secrets.${KEY_SECRET}.file`);
  if (compose && !isMap(compose.services?.[SERVICE])) fatal.push(`${COMPOSE}: no service ${SERVICE}`);
  if (compose && typeof compose.services?.db?.image !== "string") fatal.push(`${COMPOSE}: no services.db.image`);
  const user = [...text(DOCKERFILE).matchAll(/^\s*USER\s+(\S+)/gm)].at(-1)?.[1];
  if (user === undefined) fatal.push(`${DOCKERFILE}: no USER line`);
  const blocks = Object.fromEntries(MARKERS.map((name) => [name, region(readme, name, fatal)]));
  const key = typeof keyFile === "string" ? path.posix.basename(keyFile) : "";
  const comments = [COMPOSE, DOCKERFILE].map((file) => [file, text(file).split("\n")]);
  const outline = outlineOf(readme);
  const sources = Object.fromEntries(runners.map((file) => [file, codeOf(text(file))]));
  return { fatal, world: { config, compose, comments, key, user, blocks, outline, sources } };
}

/**
 * The repository's files the rules judge and the others they name (the runners' fixtures, D4's Makefile and release
 * notes), by their paths; throws when one cannot be read.
 */
export function readRepository(others) {
  return new Map([...FILES, ...others].map((file) => [file, fs.readFileSync(path.join(ROOT, file), "utf8")]));
}
