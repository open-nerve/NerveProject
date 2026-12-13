// README's 部署 section against the files it describes (M8 P7b spec §2.4, R3). It reads README.md,
// server/configs/config.yaml, deploy/compose.yaml (yaml, with merge keys for `<<: *nerve`) and deploy/Dockerfile; the
// commands are the lines of fenced code blocks between a pair of README markers, those starting with # left out.
// - D1: between the config-reference markers one table; its first column names each section of config.yaml once, its
//   second exactly the section's leaves (nested as jwt.private_key_file; a group's name stands for <group>.per_minute
//   and <group>.burst only where config.yaml's group is exactly those two keys).
// - D2: in the install markers' code, the first occurrence of each step below in that order (re-122 m1, 重要 2; the
//   probe L/probes/d2-first.mjs); the line that writes .env holds every name compose requires (${X:?…}) and otherwise
//   only names it defaults (${X:-…}); every docker compose up has -d --wait; nothing sets the key to a mode but 600.
// - D3: each README“<name>” in compose's and the Dockerfile's comments is a bold item "- **<name>**" or a heading.
// Exit 2 on a file it cannot read, a marker missing, twice or out of order, a code block left open; exit 1 on a rule.
// usage: node tools/deploy-docs.mjs [--self-check]   (the repository's files, or the samples of
//        tools/deploy-docs-samples.mjs; make lint-web runs both)
import fs from "node:fs";
import path from "node:path";
import { parseDocument } from "yaml";
import { SAMPLES, WORLD } from "./deploy-docs-samples.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const README = "README.md";
const CONFIG = "server/configs/config.yaml";
const COMPOSE = "deploy/compose.yaml";
const DOCKERFILE = "deploy/Dockerfile";
const FILES = [README, CONFIG, COMPOSE, DOCKERFILE];
const MARKERS = ["install", "config-reference"];
const SERVICE = "nerve";
const CREATE = `${SERVICE} users create --email`;
const KEY_SECRET = "nerve-signing-key";
const GROUP = ["per_minute", "burst"];
const END = "(?=\\s|$)";
const WRITES_ENV = /(?:^|\s)>>?\s*\.env(?=\s|$)/;
const UP = new RegExp(`\\bdocker compose up -d --wait${END}`);
const TITLE = /^(?:- \*\*(.+?)\*\*|#{1,6}\s+(.+?)\s*$)/;

const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isGroup = (value) => isMap(value) && Object.keys(value).toSorted().join() === GROUP.toSorted().join();
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const at = (file, line) => (line ? `${file}:${line}` : file);
const quoted = (text) => [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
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
  return { begin: begin + 1, code, prose };
}

function read(files) {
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

function leaves(node, prefix = "") {
  if (!isMap(node)) return [];
  return Object.entries(node).flatMap(([k, v]) => (isMap(v) ? leaves(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
}
const lookup = (node, name) =>
  name.split(".").reduce((value, key) => (isMap(value) && Object.hasOwn(value, key) ? value[key] : undefined), node);

// One row's names against its section's leaves; the number of leaves listed.
function row(section, node, names, report) {
  const listed = new Map();
  const list = (leaf) => listed.set(leaf, (listed.get(leaf) ?? 0) + 1);
  for (const name of names) {
    const value = lookup(node, name);
    if (value === undefined) report(`${section}.${name} is in the table, not in config.yaml`);
    else if (!isMap(value)) list(name);
    else if (isGroup(value)) for (const key of GROUP) list(`${name}.${key}`);
    else {
      const held = Object.keys(value).toSorted().join(", ");
      report(`${section}.${name} holds ${held}: a group's name stands for exactly ${GROUP.join(" and ")}`);
    }
  }
  const want = leaves(node);
  for (const leaf of want) if (!listed.has(leaf)) report(`${section}.${leaf} is in config.yaml, not in the table`);
  for (const [leaf, count] of listed) if (count > 1) report(`${section}.${leaf} is listed ${count} times`);
  return want.filter((leaf) => listed.has(leaf)).length;
}

// D1: the configuration reference's table against config.yaml.
function d1({ config, blocks }) {
  const ref = blocks["config-reference"];
  const problems = [];
  const report = (line, message) => problems.push(`${at(README, line)}: D1 ${message}`);
  const tables = [];
  for (const { n, text } of ref.prose) {
    if (!text.startsWith("|")) continue;
    if (tables.at(-1)?.at(-1).n !== n - 1) tables.push([]);
    tables.at(-1).push({ n, cells: text.replace(/^\||\|$/g, "").split("|") });
  }
  if (tables.length !== 1) {
    report(ref.begin, `the config reference holds ${tables.length} tables, not one`);
    return { problems, count: "config reference unread" };
  }
  const rows = new Map();
  let keys = 0;
  for (const { n, cells } of tables[0].slice(2)) {
    const names = quoted(cells[0] ?? "");
    const [section] = names;
    if (names.length !== 1) report(n, `a row's first cell names ${names.length} sections, not one`);
    else if (!Object.hasOwn(config, section)) report(n, `section ${section} is not in config.yaml`);
    else keys += row(section, config[section], quoted(cells[1] ?? ""), (message) => report(n, message));
    if (names.length === 1) rows.set(section, (rows.get(section) ?? 0) + 1);
  }
  for (const section of Object.keys(config)) {
    if (!rows.has(section)) report(ref.begin, `section ${section} of config.yaml has no row`);
  }
  for (const [section, count] of rows) if (count > 1) report(ref.begin, `section ${section} has ${count} rows`);
  return { problems, count: `config reference: ${rows.size} sections, ${keys} keys` };
}

// D2: the install block's commands against compose and the Dockerfile.
function d2({ blocks, compose, key, user }) {
  const { begin, code } = blocks.install;
  const problems = [];
  const report = (line, message) => problems.push(`${at(README, line)}: D2 ${message}`);
  const f = escape(key);
  const steps = [
    [`openssl genpkey -algorithm ed25519 -out ${key}`, `\\bopenssl genpkey -algorithm ed25519 -out ${f}${END}`],
    [`chmod 600 ${key}`, `\\bchmod 600 ${f}${END}`],
    [`chown ${user} ${key}`, `\\bchown ${escape(user)} ${f}${END}`, ` (${DOCKERFILE}'s USER ${user})`],
    ["the line that writes .env", WRITES_ENV.source],
    ["chmod 600 .env", `\\bchmod 600 \\.env${END}`],
    ["docker compose up -d --wait", UP.source],
    [`docker compose run --rm … ${CREATE}`, `\\bdocker compose run --rm\\b.*\\b${CREATE}\\b`],
    ["psql reading pg_database's datctype", "\\bpsql\\b.*\\bdatctype\\b.*\\bpg_database\\b"],
    ["curl …/readyz", "\\bcurl\\b.*/readyz\\b"],
    [`docker compose logs ${SERVICE}`, `\\bdocker compose logs ${SERVICE}${END}`],
  ];
  // each command's first occurrence, by line and column
  const found = [];
  for (const [name, source, why = ""] of steps) {
    const re = new RegExp(source);
    const line = code.find(({ text }) => re.test(text));
    if (line) found.push({ name, n: line.n, column: line.text.search(re) });
    else report(begin, `the install block's code has no ${name}${why}`);
  }
  found.forEach((now, k) => {
    const before = found[k - 1];
    if (before && (now.n < before.n || (now.n === before.n && now.column < before.column))) {
      report(now.n, `${now.name} comes before ${before.name}: the steps run in order, each by its first occurrence`);
    }
  });
  // the names compose substitutes, in any of its strings: ${X:?…} (required) and ${X:-…} (defaulted)
  const named = (kind) =>
    new Set([...JSON.stringify(compose).matchAll(/\$\{(\w+):([?-])/g)].flatMap((m) => (m[2] === kind ? [m[1]] : [])));
  const [required, defaulted] = [named("?"), named("-")];
  code
    .filter(({ text }) => WRITES_ENV.test(text))
    .forEach(({ n, text }, k) => {
      const set = [...text.matchAll(/(?<![A-Z0-9_])([A-Z][A-Z0-9_]*)=/g)].map((match) => match[1]);
      for (const lacked of [...required].filter((name) => k === 0 && !set.includes(name))) {
        report(n, `the line that writes .env lacks ${lacked}, which compose requires (\${${lacked}:?…})`);
      }
      for (const extra of set.filter((name) => !required.has(name) && !defaulted.has(name))) {
        report(n, `the line that writes .env sets ${extra}, which compose neither requires (:?) nor defaults (:-)`);
      }
    });
  for (const { n, text } of code) {
    if (/\bdocker compose up\b/.test(text) && !UP.test(text)) report(n, `docker compose up without -d --wait: ${text}`);
    const chmod = text.match(/\bchmod\s+(?:-\S+\s+)*(\S+)\s+(.+)$/);
    if (chmod && chmod[2].split(/\s+/).includes(key) && !/^0?600$/.test(chmod[1])) {
      report(n, `${text.slice(chmod.index)}: the key's mode is 600 only`);
    }
  }
  return { problems, count: `install: ${found.length} of ${steps.length} commands` };
}

// D3: README“<name>” in compose's and the Dockerfile's comments against README's bold items and headings.
function d3({ readme, comments }) {
  const titles = new Set();
  let fence = null;
  for (const line of readme) {
    if (fence !== null) fence = closes(line, fence) ? null : fence;
    else if (fenceOf(line)) fence = fenceOf(line);
    else if (TITLE.test(line)) titles.add(line.match(TITLE).slice(1).find(Boolean));
  }
  const problems = [];
  let count = 0;
  for (const [file, lines] of comments) {
    lines.forEach((line, n) => {
      for (const [, name] of (line.match(/(?:^|\s)#(.*)$/)?.[1] ?? "").matchAll(/README“([^”]+)”/g)) {
        count++;
        const where = `${at(file, n + 1)}: D3 README“${name}”`;
        if (!titles.has(name))
          problems.push(`${where} is neither a bold item (- **${name}**) nor a heading of ${README}`);
      }
    });
  }
  return { problems, count: `${count} README names in comments` };
}

function judge(files) {
  const { fatal, world } = read(files);
  if (fatal.length > 0) return { fatal, problems: [], counts: null };
  const results = [d1, d2, d3].map((rule) => rule(world));
  return { fatal, problems: results.flatMap((r) => r.problems), counts: results.map((r) => r.count).join("; ") };
}

// A sample's files: WORLD with its edits; an old text must occur exactly once.
function edited(edits) {
  const files = new Map(Object.entries(WORLD));
  for (const [file, old, text] of edits) {
    const count = (files.get(file) ?? "").split(old).length - 1;
    if (count !== 1) throw new Error(`${file}: ${JSON.stringify(old.slice(0, 70))} occurs ${count} times, not once`);
    files.set(
      file,
      files.get(file).replace(old, () => text)
    );
  }
  return files;
}

function misjudgedSamples() {
  const wrong = [];
  for (const { name, edits, want } of [{ name: "the samples' world", edits: [], want: null }, ...SAMPLES]) {
    let found;
    try {
      const { fatal, problems } = judge(edited(edits));
      // a problem as a sample names it: after its "<file>:<line>: "
      found = [...fatal, ...problems].map((problem) => problem.replace(/^[^:\s]+(?::\d+)?: /, ""));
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

function stop(message, code) {
  console.error(`deploy-docs: ${message}`);
  process.exit(code);
}

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--self-check")) {
  stop("usage: node tools/deploy-docs.mjs [--self-check]", 2);
}
if (args[0] === "--self-check") {
  const wrong = misjudgedSamples();
  if (wrong.length > 0) stop(`judges ${wrong.length} samples wrongly:\n${wrong.join("\n")}`, 1);
  console.log(`deploy-docs: the samples' world and ${SAMPLES.length} samples judged as expected`);
} else {
  let files;
  try {
    files = new Map(FILES.map((file) => [file, fs.readFileSync(path.join(ROOT, file), "utf8")]));
  } catch (error) {
    stop(`cannot read: ${error.message}`, 2);
  }
  const { fatal, problems, counts } = judge(files);
  if (fatal.length > 0) stop(fatal.join("\n"), 2);
  if (problems.length > 0) stop(problems.join("\n"), 1);
  console.log(`deploy-docs: ok (${counts})`);
}
