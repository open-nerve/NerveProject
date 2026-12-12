// The parity check's reading (M8 P6 spec §2.5, rules 1–3; tools/parity.mjs is the entry and holds rules 4–7). Like
// tools/i18n-keys.mjs, the reading is first checked against its own SAMPLES (rule 1; in tools/parity-samples.mjs).
// - The denominator (rule 2): in each docs/v0/M<n>-*/M<n>-design.md, the one section "## 2. 用户故事…", the first cell
//   of each table row that is a story number ([A-Z]\d+). At least seven designs have numbers (M2–M8), no number is in
//   two designs, and a second-level heading that names 用户故事 outside §2 fails unless NOT_STORIES names it.
// - The story titles (rule 3) of the files in e2e/{stories,acceptance,drills} Playwright runs (SPEC_FILE), comments
//   dropped. A read call is one of READ, bare or with one of MODIFIERS; the string and template literals of its first
//   argument (a ternary gives two, of one kind) that start with [A-Z]\d+ must parse as "<numbers>[ (<label>)]: …", the
//   numbers "X1" or "X1–X3" joined by ", " ("S3 fixture: " aside: the S3 fixture's own tests), else "a story title it
//   cannot parse" (a). Any other literal shaped like a title's head (numbers with an en dash, hyphen or em dash range
//   or a ", " list, an optional "(label)", then ": ") is "a story title outside a test the tool reads" (b). A test that
//   does not run is no version: a title with a modifier, a test object's .only, a group's .skip or .fixme, and any
//   other .skip( or .fixme( that SKIPS does not know fail.
//   Every test object a fixture exports (export const X = ….extend in e2e/fixtures/*.ts) must be in READ.
// - The imports (for rule 6): the functions a spec file imports as values from e2e/fixtures/assert/<module> and uses
//   beyond the import, by their local names, as "<module>:<name>" (an "import type" and an inline "type" bring none).
// Anything it cannot read (an unclosed literal, comment or first argument; a test whose title is no literal) fails.
import fs from "node:fs";
import path from "node:path";
import { SAMPLES } from "./parity-samples.mjs";

const READ = new Set(["test", "s3Test", "clockTest", "deploymentTest", "pageFileStory", "fileStory"]);
const MODIFIERS = new Set(["only", "skip", "fixme", "fail"]);
const SPEC_DIRS = ["e2e/stories", "e2e/acceptance", "e2e/drills"];
// the files Playwright's default testMatch takes: e2e/playwright.config.ts sets testDir "stories" and no testMatch, the
// drills and acceptance configs keep it (M8 P6 whole-branch review M2); the other configs narrow it to .spec.ts
const SPEC_FILE = /\.(?:spec|test)\.[cm]?[jt]sx?$/;
// The .skip( and .fixme( calls that are no titled test and may stay, each found exactly once, with its reason (M8 P6
// whole-branch review I2); any other fails, so that a version that may not run is never counted as one.
const SKIPS = [
  {
    file: "e2e/stories/collaboration/h8-intake-close-page.spec.ts",
    call: 'test.skip(browserName === "webkit"',
    why: "H8 (page) holds the editor's chunk; in WebKit a page.route then makes it fetch its preloads again and warn ~3 s later, so its console cannot stay quiet; the close rule with the editor built is the next test's, in WebKit too",
  },
];
const FIXTURES = "e2e/fixtures";
const ASSERT = /^e2e\/fixtures\/assert\/([\w-]+)$/;
const DESIGNS = 7;
// second-level headings that name 用户故事 outside §2 and hold no denominator (M8 P6 spec R2)
const NOT_STORIES = ["## 9. 用户故事（M0 冒烟）"];
const SECTION = /^## 2\. 用户故事/;
const ROW = /^\| ([A-Z]\d+) \|/;
const ID = "[A-Z]\\d+(?:–[A-Z]\\d+)?";
const TITLE = new RegExp(`^(${ID}(?:, ${ID})*)(?: \\(([^)]*)\\))?: `);
const HEAD = /^[A-Z]\d+(?:\s*[–—-]\s*[A-Z]\d+)?(?:,\s*[A-Z]\d+(?:\s*[–—-]\s*[A-Z]\d+)?)*(?: \([^)]*\))?:(?: |$)/;
const WORD = /[\w$]+/y;
const KEYWORDS = new Set("return typeof case in of void delete throw new await yield else".split(" "));

const lineOf = (src, at) => src.slice(0, at).split("\n").length;
const shown = (literal) => JSON.stringify(literal.text.slice(0, 80));
const sameCall = (a) => (b) => a.file === b.file && a.call === b.call;

// The tokens of a TypeScript source, comments dropped: words, punctuation, regular expressions and literals ("str": a
// string, or a template whose substitutions read "${…}", their own tokens following it between "{" and "}"). A "/"
// starts a regular expression where no division can: first, after a keyword, or after punctuation but ")", "]", "}".
function lex(src) {
  const tokens = [];
  const unclosed = (what, at) => {
    throw new Error(`an unclosed ${what} at line ${lineOf(src, at)}`);
  };
  const endOfLine = (i) => (src.includes("\n", i) ? src.indexOf("\n", i) : src.length);
  const regexMayStart = (prev) =>
    !prev || (prev.kind === "punct" ? !")]}".includes(prev.text) : prev.kind === "word" && KEYWORDS.has(prev.text));
  const quoted = (start) => {
    const token = { kind: "str", text: "", at: start };
    let i = start + 1;
    while (src[i] !== src[start]) {
      if (i >= src.length || src[i] === "\n") unclosed("string", start);
      token.text += src[i] === "\\" ? src[++i] : src[i];
      i++;
    }
    tokens.push(token);
    return i + 1;
  };
  const template = (start) => {
    const token = { kind: "str", text: "", at: start };
    tokens.push(token);
    let i = start + 1;
    while (src[i] !== "`") {
      if (i >= src.length) unclosed("template", start);
      if (src.startsWith("${", i)) {
        token.text += "${…}";
        tokens.push({ kind: "punct", text: "{", at: i + 1 });
        i = scan(i + 2, true);
        tokens.push({ kind: "punct", text: "}", at: i - 1 });
      } else {
        token.text += src[i] === "\\" ? src[++i] : src[i];
        i++;
      }
    }
    return i + 1;
  };
  const regex = (start) => {
    let i = start + 1;
    for (let inClass = false; src[i] !== "/" || inClass; i++) {
      if (i >= src.length || src[i] === "\n") unclosed("regular expression", start);
      if (src[i] === "\\") i++;
      else if (src[i] === "[" || src[i] === "]") inClass = src[i] === "[";
    }
    tokens.push({ kind: "regex", text: src.slice(start, i + 1), at: start });
    i++;
    while (/[a-z]/.test(src[i] ?? "")) i++;
    return i;
  };
  // tokens from i on: to the end, or (in a substitution) past the "}" that closes it
  function scan(i, substitution) {
    for (let depth = 0; i < src.length; ) {
      const c = src[i];
      if (/\s/.test(c)) i++;
      else if (src.startsWith("//", i)) i = endOfLine(i);
      else if (src.startsWith("/*", i))
        i = src.includes("*/", i + 2) ? src.indexOf("*/", i + 2) + 2 : unclosed("comment", i);
      else if (c === '"' || c === "'") i = quoted(i);
      else if (c === "`") i = template(i);
      else if (c === "/" && regexMayStart(tokens.at(-1))) i = regex(i);
      else if (/[\w$]/.test(c)) {
        WORD.lastIndex = i;
        const [word] = WORD.exec(src);
        tokens.push({ kind: "word", text: word, at: i });
        i += word.length;
      } else {
        if (substitution && c === "}" && depth === 0) return i + 1;
        if (c === "{") depth++;
        else if (c === "}") depth--;
        tokens.push({ kind: "punct", text: c, at: i });
        i++;
      }
    }
    return substitution ? unclosed("template substitution", i) : i;
  }
  scan(0, false);
  return tokens;
}

// A first argument that starts at tokens[start]: its literals and the index of its "," or the call's ")"; null if it
// never ends.
function firstArgument(tokens, start) {
  const literals = [];
  for (let j = start, depth = 0; j < tokens.length; j++) {
    const { kind, text } = tokens[j];
    if (kind === "str") literals.push(tokens[j]);
    else if (kind !== "punct") continue;
    else if ("([{".includes(text)) depth++;
    else if (")]}".includes(text) && depth-- === 0) return { literals, end: j };
    else if (text === "," && depth === 0) return { literals, end: j };
  }
  return null;
}

// The numbers of a list such as "X1–X3, X5" (a title's, or tools/parity.json's "before"), or null if it is none.
export function parseIds(list) {
  const ids = [];
  for (const part of list.split(", ")) {
    const match = /^([A-Z])(\d+)(?:–([A-Z])(\d+))?$/.exec(part);
    const [, letter, from, end = letter, to = from] = match ?? [];
    if (!match || end !== letter || Number(to) < Number(from)) return null;
    for (let n = Number(from); n <= Number(to); n++) ids.push(`${letter}${n}`);
  }
  return ids;
}

// The numbers of a story title and its kind (a label that starts with "page" or "API"), or null if it does not parse.
function parseTitle(text) {
  const match = TITLE.exec(text);
  const ids = match && parseIds(match[1]);
  if (!ids) return null;
  const label = match[2] ?? "";
  return { ids, kind: /^page\b/.test(label) ? "page" : /^API\b/.test(label) ? "API" : "other" };
}

// One spec file: its story titles ({ file, ids, kind }), the problems of rule 3 ("<file>:<line>: <sentence> <text>"),
// the "<module>:<name>" of the assertion functions it imports as values and uses, and its untitled skips.
function specOf(src, file) {
  const tokens = lex(src);
  const titles = [];
  const problems = [];
  const where = (token) => `${file}:${lineOf(src, token.at)}:`;
  const firstArguments = new Set();
  tokens.forEach((token, k) => {
    if (token.kind !== "word" || !READ.has(token.text) || tokens[k - 1]?.text === ".") return;
    const modifier = tokens[k + 1]?.text === "." && MODIFIERS.has(tokens[k + 2]?.text) ? tokens[k + 2].text : "";
    const open = k + (modifier ? 3 : 1);
    if (tokens[open]?.kind !== "punct" || tokens[open].text !== "(") return;
    const { literals = [], end } = firstArgument(tokens, open + 1) ?? {};
    if (end === undefined || (literals.length === 0 && !modifier)) {
      problems.push(`${where(token)} a test whose title the tool cannot read ${JSON.stringify(token.text)}`);
    }
    const parsed = [];
    for (const literal of literals) {
      firstArguments.add(literal);
      if (!/^[A-Z]\d+/.test(literal.text) || literal.text.startsWith("S3 fixture: ")) continue;
      const title = parseTitle(literal.text);
      if (!title) problems.push(`${where(literal)} a story title it cannot parse ${shown(literal)}`);
      else if (modifier) problems.push(`${where(literal)} a story title in a test that does not run ${shown(literal)}`);
      else parsed.push([literal, title]);
    }
    // one test is one kind of version, whichever title a ternary gives it (M8 P6 whole-branch review M2)
    if (new Set(parsed.map(([, { kind }]) => kind)).size > 1) {
      const texts = parsed.map(([literal]) => shown(literal)).join(" / ");
      problems.push(`${where(parsed[0][0])} one test titled as two kinds of version ${texts}`);
    } else for (const [, title] of parsed) titles.push({ file, ...title });
  });
  // tests that do not run (M8 P6 whole-branch review I2): a test object's .only, a group's .skip or .fixme, and every
  // other .skip( or .fixme( that is no titled test (a condition, none, a TestInfo's), which SKIPS must know
  const skips = [];
  tokens.forEach((token, k) => {
    const named = token.kind === "word" && ["only", "skip", "fixme"].includes(token.text);
    if (!named || tokens[k - 1]?.text !== "." || tokens[k + 1]?.text !== "(") return;
    const chain = [token.text];
    let j = k - 1;
    for (; tokens[j]?.text === "." && tokens[j - 1]?.kind === "word"; j -= 2) chain.unshift(tokens[j - 1].text);
    const ofTest = chain.length > 1 && READ.has(chain[0]) && tokens[j]?.text !== ".";
    const { end = tokens.length - 1 } = firstArgument(tokens, k + 2) ?? {};
    const argument = src
      .slice(tokens[k + 2]?.at, tokens[end]?.at)
      .replace(/\s+/g, " ")
      .trim();
    const call = `${chain.join(".")}(${argument}`;
    if (token.text === "only") {
      if (ofTest) problems.push(`${where(token)} a .only, which runs only what it marks ${JSON.stringify(call)}`);
    } else if (ofTest && chain.includes("describe")) {
      problems.push(`${where(token)} a group of tests that does not run ${JSON.stringify(call)}`);
    } else if (!(ofTest && chain.length === 2 && tokens[k + 2]?.kind === "str")) {
      skips.push({ file, call, where: where(token) });
    }
  });
  for (const token of tokens) {
    if (token.kind === "str" && !firstArguments.has(token) && HEAD.test(token.text)) {
      problems.push(`${where(token)} a story title outside a test the tool reads ${shown(token)}`);
    }
  }
  return { titles, problems, uses: assertUses(tokens, file), skips };
}

// Rule 3's untitled skips (specOf's) against the ones the tool knows: each unknown one, each known one not found once.
function unknownSkips(skips, known) {
  const problems = skips
    .filter((skip) => !known.some(sameCall(skip)))
    .map(
      ({ call, where }) =>
        `${where} a .skip or .fixme the tool does not know ${JSON.stringify(call)} (a known one goes in SKIPS with its reason)`
    );
  for (const entry of known) {
    const n = skips.filter(sameCall(entry)).length;
    if (n !== 1) {
      problems.push(
        `tools/parity-read.mjs: SKIPS has ${JSON.stringify(`${entry.file}: ${entry.call}`)}, which the tool finds ${n} times, not once`
      );
    }
  }
  return problems;
}

// The imports of a spec file's tokens, for rule 6 (see the head of this file).
function assertUses(tokens, file) {
  const imported = new Map();
  const inImport = new Set();
  tokens.forEach((token, k) => {
    if (token.kind !== "word" || token.text !== "import") return;
    const typeOnly = tokens[k + 1]?.text === "type";
    const open = k + (typeOnly ? 2 : 1);
    if (tokens[open]?.text !== "{") return;
    let close = open + 1;
    while (close < tokens.length && tokens[close].kind !== "str" && tokens[close].text !== "}") close++;
    const from = tokens[close + 2];
    if (tokens[close + 1]?.text !== "from" || from?.kind !== "str") return;
    for (let n = k; n <= close + 2; n++) inImport.add(n);
    const module = ASSERT.exec(path.posix.join(path.posix.dirname(file), from.text).replace(/\.[jt]s$/, ""))?.[1];
    let names = [];
    for (const { text } of [...tokens.slice(open + 1, close), { text: "," }]) {
      if (text !== ",") {
        names.push(text);
        continue;
      }
      const type = names.length > 1 && names[0] === "type";
      const [name, , local = name] = type ? names.slice(1) : names;
      if (module && name && !typeOnly && !type) imported.set(local, `${module}:${name}`);
      names = [];
    }
  });
  const uses = new Set();
  tokens.forEach((token, k) => {
    if (token.kind === "word" && imported.has(token.text) && !inImport.has(k) && tokens[k - 1]?.text !== ".") {
      uses.add(imported.get(token.text));
    }
  });
  return uses;
}

// A design's table numbers ([id, line]), its §2 sections and its other second-level headings that name 用户故事.
function designIds(text, notStories) {
  const ids = [];
  const strays = [];
  let sections = 0;
  let inside = false;
  text.split("\n").forEach((line, i) => {
    if (line.startsWith("## ")) {
      inside = SECTION.test(line);
      if (inside) sections++;
      else if (line.includes("用户故事") && !notStories.includes(line.trim())) strays.push(`${i + 1}: ${line}`);
    }
    const row = inside && ROW.exec(line);
    if (row) ids.push([row[1], i + 1]);
  });
  return { ids, strays, sections };
}

// Rule 1: what reading SAMPLES gives where it differs from SAMPLES.want, one line per kind of reading.
export function misreadSamples() {
  const design = designIds(SAMPLES.design.join("\n"), SAMPLES.named);
  const spec = specOf(SAMPLES.spec.join("\n"), SAMPLES.file);
  const got = {
    design: [...design.ids.map(([id]) => id), ...design.strays],
    titles: spec.titles.map(({ ids, kind }) => `${ids.join(",")} ${kind}`),
    problems: [...spec.problems, ...unknownSkips(spec.skips, SAMPLES.skips)]
      .map((problem) => problem.replace(/^\S+ /, ""))
      .toSorted(),
    uses: [...spec.uses].toSorted(),
    files: SAMPLES.files.filter((name) => SPEC_FILE.test(name)),
  };
  return Object.keys(got)
    .filter((kind) => JSON.stringify(got[kind]) !== JSON.stringify(SAMPLES.want[kind]))
    .map((kind) => `${kind}: ${JSON.stringify(got[kind])}, want ${JSON.stringify(SAMPLES.want[kind])}`);
}

// Rule 2: { ids: Map<id, "<design>:<line>">, perDesign: Map<"M<n>", count>, problems }.
export function readDesigns(root) {
  const ids = new Map();
  const perDesign = new Map();
  const problems = [];
  const dirs = fs.readdirSync(path.join(root, "docs/v0")).filter((dir) => /^M\d+-/.test(dir));
  for (const dir of dirs.toSorted((a, b) => Number.parseInt(a.slice(1)) - Number.parseInt(b.slice(1)))) {
    const m = dir.split("-")[0];
    const file = `docs/v0/${dir}/${m}-design.md`;
    if (!fs.existsSync(path.join(root, file))) continue;
    const design = designIds(fs.readFileSync(path.join(root, file), "utf8"), NOT_STORIES);
    if (design.sections > 1) problems.push(`${file}: ${design.sections} sections "## 2. 用户故事", at most one`);
    for (const stray of design.strays) {
      problems.push(`${file}:${stray}: a section of user stories the tool does not read (only §2, and NOT_STORIES)`);
    }
    for (const [id, line] of design.ids) {
      if (ids.has(id)) problems.push(`${id} is in two designs' tables: ${ids.get(id)} and ${file}:${line}`);
      else ids.set(id, `${file}:${line}`);
    }
    if (design.ids.length > 0) perDesign.set(m, design.ids.length);
  }
  if (perDesign.size < DESIGNS) {
    problems.push(
      `numbers come from ${perDesign.size} designs (${[...perDesign.keys()].join(", ")}), fewer than ${DESIGNS}`
    );
  }
  return { ids, perDesign, problems };
}

// Rule 3, and the imports for rule 6: { titles: [{ file, ids, kind }], uses: Map<file, Set>, problems }.
export function readSpecs(root) {
  const titles = [];
  const uses = new Map();
  const problems = [];
  const skips = [];
  for (const dir of SPEC_DIRS) {
    const names = fs.readdirSync(path.join(root, dir), { recursive: true }).filter((name) => SPEC_FILE.test(name));
    for (const name of names.toSorted()) {
      const file = `${dir}/${name.split(path.sep).join("/")}`;
      try {
        const spec = specOf(fs.readFileSync(path.join(root, file), "utf8"), file);
        titles.push(...spec.titles);
        problems.push(...spec.problems);
        uses.set(file, spec.uses);
        skips.push(...spec.skips);
      } catch (error) {
        problems.push(`${file}: the tool cannot read it: ${error.message}`);
      }
    }
  }
  for (const name of fs.readdirSync(path.join(root, FIXTURES)).filter((n) => n.endsWith(".ts"))) {
    const src = fs.readFileSync(path.join(root, FIXTURES, name), "utf8");
    for (const [, object] of src.matchAll(/export const (\w+)\s*=\s*[\w$.\s]*?\.extend\b/g)) {
      if (!READ.has(object)) {
        problems.push(
          `${FIXTURES}/${name}: ${object} (….extend) is a test object the tool does not read: add it to READ`
        );
      }
    }
  }
  problems.push(...unknownSkips(skips, SKIPS));
  return { titles, uses, problems };
}
