// Keyword guard (docs/v0/M1-frontend-trim/M1-design.md 7.4): fails when a file hits a rule in tools/keywords.json that
// no exception covers, when an exception no longer matches anything, when its hits do not number exactly its "count"
// (default 1), or when it has expired. An exception's "until" is a phase, and it expires once that is at or before the
// file's top-level "phase"; an "until" of "M<n>/closeout" falls due as that M's closeout starts. One that is to stay
// says "never", and its "reason" why.
// A rule names what new code that has nothing to do with it does not: a symbol, a package, a key, an address or a path
// of what was removed, or the one way of doing something that is to be done in one place. A common word is none.
// The files are those git lists (tracked, plus untracked ones that are not ignored) as they are in the working tree. A
// path rule tests each path; a content rule tests the text of its files (binary ones are skipped): those its "files"
// pattern selects, or the set of them it names (the top-level "files"), without the ones its "but" lists: a file, or a
// folder ending in /. Patterns are JavaScript regular expressions with explicit flags, and every rule and set is first
// checked against its own samples. A problem with the rules file, a pattern, git or reading a file exits with 2, so an
// error is never taken for "no hits".
// usage: node tools/keywords.mjs   (from anywhere)
import fs from "node:fs";
import path from "node:path";
import { PHASE_RE, comparePhase, parsePhase } from "./phase.mjs";
import { ROOT, failing, gitFiles } from "./repo.mjs";

const RULES_FILE = "tools/keywords.json";
const isStrings = (value) => Array.isArray(value) && value.length > 0 && value.every((one) => typeof one === "string");

function compile(what, spec) {
  if (typeof spec?.source !== "string" || typeof spec.flags !== "string") {
    throw new Error(`${what} needs a "source" string and a "flags" string`);
  }
  if (!/^(?!.*(.).*\1)[imsu]*$/.test(spec.flags)) throw new Error(`the flags of ${what} may only be i, m, s, u`);
  try {
    return new RegExp(spec.source, spec.flags);
  } catch (error) {
    throw new Error(`${what} is not a valid regular expression: ${error.message}`, { cause: error });
  }
}

/** A pattern, which must match each of its samples to hit and none of those to miss, and have at least one of both. */
function checked(what, spec, samples) {
  const pattern = compile(what, spec);
  if (!isStrings(samples?.hit) || !isStrings(samples.miss)) {
    throw new Error(`${what} needs samples: at least one "hit" and one "miss"`);
  }
  for (const text of samples.hit) {
    if (!pattern.test(text)) throw new Error(`${what} does not match its hit sample ${JSON.stringify(text)}`);
  }
  for (const text of samples.miss) {
    if (pattern.test(text)) throw new Error(`${what} matches its miss sample ${JSON.stringify(text)}`);
  }
  return pattern;
}

/** The rules file with its patterns compiled. Throws at what is wrong in it. */
export function compileRules(config) {
  if (!Array.isArray(config.rules) || !Array.isArray(config.exceptions)) {
    throw new Error('it needs "rules" and "exceptions" arrays');
  }
  if (!PHASE_RE.test(config.phase ?? "")) throw new Error('it needs a "phase" such as "M3", "M1/P4" or "M1/closeout"');
  const sets = new Map();
  for (const [name, set] of Object.entries(config.files ?? {})) {
    if (typeof set.why !== "string" || set.why === "") throw new Error(`the files "${name}" need a "why"`);
    sets.set(name, checked(`the files "${name}"`, set, set.samples));
  }
  const ids = new Set();
  const rules = config.rules.map((rule) => {
    const { id, but = [] } = rule;
    if (typeof id !== "string" || !/^[a-z0-9-]+$/.test(id) || ids.has(id)) {
      throw new Error(`every rule needs a unique id of a-z, 0-9 and - (got ${JSON.stringify(id)})`);
    }
    ids.add(id);
    if (typeof rule.phase !== "string" || typeof rule.why !== "string" || rule.why === "") {
      throw new Error(`rule ${id} needs "phase" and "why"`);
    }
    if ("path" in rule === ("files" in rule || "content" in rule)) {
      throw new Error(`rule ${id} needs either "path", or "files" and "content"`);
    }
    if ("path" in rule) return { id, path: checked(`rule ${id}'s "path"`, rule.path, rule.samples) };
    if ("but" in rule && !isStrings(but)) throw new Error(`rule ${id}'s "but" is not a list of paths`);
    if (typeof rule.files === "string" && !sets.has(rule.files)) {
      throw new Error(`rule ${id} names the files "${rule.files}", which there are none of`);
    }
    // its own pattern of files needs samples too: narrowed down to nothing, it would still pass those of the content
    const files = sets.get(rule.files) ?? checked(`rule ${id}'s "files"`, rule.files, rule.samples?.files);
    return { id, files, but, content: checked(`rule ${id}'s "content"`, rule.content, rule.samples) };
  });
  const seen = new Set();
  for (const e of config.exceptions) {
    const what = `exception ${JSON.stringify(e)}`;
    if (!ids.has(e.rule) || typeof e.path !== "string" || typeof e.match !== "string") {
      throw new Error(`${what} needs an existing "rule", a "path" and a "match"`);
    }
    if (typeof e.reason !== "string" || e.reason === "") throw new Error(`${what} needs a "reason"`);
    if (e.until !== "never" && !PHASE_RE.test(e.until ?? "")) {
      throw new Error(`${what} needs an "until": a phase such as "M3", "M1/P4" or "M1/closeout", or "never"`);
    }
    if (e.count !== undefined && (!Number.isInteger(e.count) || e.count < 1)) {
      throw new Error(`${what} needs "count" to be an integer of at least 1`);
    }
    if (seen.has(keyOf(e))) throw new Error(`${what} is there twice (the same "rule", "path" and "match")`);
    seen.add(keyOf(e));
  }
  return { rules, exceptions: config.exceptions, phase: parsePhase(config.phase) };
}

const isUnder = (file, entry) => (entry.endsWith("/") ? file.startsWith(entry) : file === entry);
/** The content rules that read a file. */
const readersOf = (rules, file) =>
  rules.filter((rule) => rule.files?.test(file) && !rule.but.some((entry) => isUnder(file, entry)));

// hits are grouped by rule, path and match, and an exception covers its group
const keyOf = ({ rule, path: file, match }) => `${rule}\u0000${file}\u0000${match}`;
const shown = ({ rule, path: file, line, match }) =>
  `${rule}  ${file}${line ? `:${line}` : ""}  ${JSON.stringify(match)}`;

/**
 * What is wrong in the files, a line or more each. A file is read only for a rule that reads it: read(file) gives its
 * text, or undefined when it has none.
 */
export function judge({ rules, exceptions, phase }, files, read) {
  const hits = [];
  for (const file of files) {
    for (const rule of rules) if (rule.path?.test(file)) hits.push({ rule: rule.id, path: file, match: file });
    const readers = readersOf(rules, file);
    const text = readers.length > 0 ? read(file) : undefined;
    if (text === undefined) continue;
    for (const { id, content } of readers) {
      for (const { 0: match, index } of text.matchAll(new RegExp(content.source, `${content.flags}g`))) {
        if (match === "") throw new Error(`rule ${id} matches an empty string in ${file}`);
        hits.push({ rule: id, path: file, line: text.slice(0, index).split("\n").length, match });
      }
    }
  }
  const covered = new Set(exceptions.map(keyOf));
  const problems = hits.filter((hit) => !covered.has(keyOf(hit))).map(shown);
  for (const e of exceptions) {
    const group = hits.filter((hit) => keyOf(hit) === keyOf(e));
    const count = e.count ?? 1;
    if (group.length === 0) problems.push(`stale exception: ${shown(e)} matches nothing now; delete it`);
    else if (group.length !== count) {
      const places = group.map((hit) => `\n  ${shown(hit)}`).join("");
      problems.push(`exception count: ${shown(e)} covers ${group.length} hits, "count" says ${count}${places}`);
    }
    if (e.until !== "never" && comparePhase(parsePhase(e.until), phase) <= 0) {
      problems.push(`expired exception: ${shown(e)} is until ${e.until}, which has come; delete it`);
    }
  }
  for (const { id, but = [] } of rules) {
    for (const entry of but.filter((one) => !files.some((file) => isUnder(file, one)))) {
      problems.push(`rule ${id} leaves out ${entry}, which is not there; rename or remove it`);
    }
  }
  return problems;
}

/** A file's text; undefined for a binary one (a NUL byte in the first 8000, as git decides). A link's is its target. */
function textOf(file) {
  const at = path.join(ROOT, file);
  const data = fs.lstatSync(at).isSymbolicLink() ? Buffer.from(fs.readlinkSync(at)) : fs.readFileSync(at);
  return data.subarray(0, 8000).includes(0) ? undefined : data.toString("utf8");
}

function main() {
  const fail = failing("keywords");
  try {
    const compiled = compileRules(JSON.parse(fs.readFileSync(path.join(ROOT, RULES_FILE), "utf8")));
    const problems = judge(compiled, gitFiles(), textOf);
    if (problems.length > 0) {
      console.error(problems.join("\n"));
      fail(`${problems.length} problem${problems.length === 1 ? "" : "s"} (${RULES_FILE}).`);
    }
    console.log(`keywords: ${compiled.rules.length} rules, ${compiled.exceptions.length} exceptions, no hits.`);
  } catch (error) {
    fail(`${RULES_FILE}, git or a file cannot be read: ${error.message}`, 2);
  }
}

if (import.meta.main) main();
