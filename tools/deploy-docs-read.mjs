// The reading of tools/deploy-docs.mjs (M8 P7b spec §2.4): the repository's files it judges, as texts by their paths,
// and what its rules take from them. README.md is read by lines, its markers each enclosing a region whose code is the
// lines of its fenced code blocks (trimmed, those starting with # left out) and whose prose is the lines outside them;
// server/configs/config.yaml and deploy/compose.yaml with yaml (compose with merge keys, for `<<: *nerve`);
// deploy/Dockerfile by lines. What it cannot read is fatal (exit 2 in the tool): a file missing or not a mapping,
// compose without the key's secret or the nerve service, a Dockerfile without USER, a marker missing, twice or out of
// order, a code block not closed before its region ends.
import fs from "node:fs";
import path from "node:path";
import { parseDocument } from "yaml";

const ROOT = path.resolve(import.meta.dirname, "..");
export const README = "README.md";
const CONFIG = "server/configs/config.yaml";
const COMPOSE = "deploy/compose.yaml";
export const DOCKERFILE = "deploy/Dockerfile";
const FILES = [README, CONFIG, COMPOSE, DOCKERFILE];
const MARKERS = ["install", "config-reference"];
export const SERVICE = "nerve";
const KEY_SECRET = "nerve-signing-key";

export const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
export const at = (file, line) => (line ? `${file}:${line}` : file);
export const fenceOf = (line) => line.match(/^\s*(`{3,}|~{3,})/)?.[1];
export const closes = (line, fence) =>
  line.trim().length >= fence.length && [...line.trim()].every((c) => c === fence[0]);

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
  return { begin: begin + 1, code, prose };
}

/** The world the rules judge, read from files (a Map of path to text), and what could not be read. */
export function read(files) {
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
  const user = [...text(DOCKERFILE).matchAll(/^\s*USER\s+(\S+)/gm)].at(-1)?.[1];
  if (user === undefined) fatal.push(`${DOCKERFILE}: no USER line`);
  const blocks = Object.fromEntries(MARKERS.map((name) => [name, region(readme, name, fatal)]));
  const key = typeof keyFile === "string" ? path.posix.basename(keyFile) : "";
  const comments = [COMPOSE, DOCKERFILE].map((file) => [file, text(file).split("\n")]);
  return { fatal, world: { readme, config, compose, comments, key, user, blocks } };
}

/** The repository's files the rules judge, by their paths; throws when one cannot be read. */
export function readRepository() {
  return new Map(FILES.map((file) => [file, fs.readFileSync(path.join(ROOT, file), "utf8")]));
}
