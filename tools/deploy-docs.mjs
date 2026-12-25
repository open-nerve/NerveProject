// README's 部署 section against the files it describes (M8 P7b spec §2.4, R3). Its reading is tools/deploy-docs-read.mjs:
// README.md, server/configs/config.yaml, deploy/compose.yaml (yaml, with merge keys for `<<: *nerve`) and
// deploy/Dockerfile; the commands are the lines of fenced code blocks between a pair of README markers, those starting
// with # left out. The rules are here, but D4 (what opens with a version: the release notes, spec §2.12, and compose's
// default image) is in tools/deploy-docs-notes.mjs:
// - D1: between the config-reference markers one table; its first column names each section of config.yaml once, its
//   second exactly the section's leaves (nested as jwt.private_key_file; a group's name stands for <group>.per_minute
//   and <group>.burst only where config.yaml's group is exactly those two keys).
// - D2: in the install markers' code, the first occurrence of each step below in that order (re-122 m1, 重要 2; the
//   probe L/probes/d2-first.mjs); the line that writes .env holds every name compose requires (${X:?…}) and otherwise
//   only names it defaults (${X:-…}); every docker compose up has -d --wait; nothing sets the key to a mode but 600.
// - D3: each README“<name>” in compose's and the Dockerfile's comments is a bold item "- **<name>**" or a heading.
// - D5 (spec §2.10, re-122 重要 1): in the compose-backup markers' code, docker run asks compose for db's image, so that
//   only compose.yaml writes the reference, and uses --volumes-from, no -v, --volume or --mount; every up has -d --wait;
//   before pg_restore, up -d --wait db alone; a line writes nerve's deliveries off into compose.override.yaml before the
//   first up after it (review M4).
// - D6 (re-122 m7): each code block of the four step sections (both installs, 升级, 备份与恢复) lies between a pair of
//   markers RUNNERS names, or right after <!-- unrun: <name> --> (no test runs it; the release notes name it, D4);
//   unrun names are distinct; each runner's code (comments left out) names its marker, as a string or <!-- <name>:.
// Exit 2 on a file it cannot read, a marker missing, twice or out of order, a code block left open; exit 1 on a rule.
// usage: node tools/deploy-docs.mjs [--self-check]   (the repository's files, or the samples of
//        tools/deploy-docs-samples.mjs; make lint-web runs both)
import { d4, notesOf, notesPaths } from "./deploy-docs-notes.mjs";
import { DOCKERFILE, README, SERVICE, at, composeBackupOf, isMap, read, readRepository } from "./deploy-docs-read.mjs";
import { SAMPLES, WORLD } from "./deploy-docs-samples.mjs";

const CREATE = `${SERVICE} users create --email`;
const GROUP = ["per_minute", "burst"];
const END = "(?=\\s|$)";
const WRITES_ENV = /(?:^|\s)>>?\s*\.env(?=\s|$)/;
const UP = new RegExp(`\\bdocker compose up -d --wait${END}`);
const DB_IMAGE = '"$(docker compose config --images db)"';
const TITLE = /^(?:- \*\*(.+?)\*\*|#{1,6}\s+(.+?)\s*$)/;
const NOT_OFF = "no line before it writes NERVE_WEBHOOK__DELIVERY_ENABLED false into compose.override.yaml";
const STEPS = ["安装（示例 compose）", "安装（单个程序）", "升级", "备份与恢复"];
// D6's table: who runs each marker pair's commands (the drill only checks the order of six of them, M8 P7b T9).
const RUNNERS = [
  ["install", "e2e/fixtures/compose.ts", "runs its commands in order"],
  ["compose-backup", "e2e/fixtures/compose.ts", "runs its commands as written"],
  ["single-backup", "e2e/fixtures/drill.ts", "checks the order of its six database commands"],
];
const RUNNER_FILES = [...new Set(RUNNERS.map(([, file]) => file))];
const PAIRS = RUNNERS.map(([name]) => name).join(", ");

const isGroup = (value) => isMap(value) && Object.keys(value).toSorted().join() === GROUP.toSorted().join();
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const quoted = (text) => [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1]);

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
function d3({ outline, comments }) {
  const heads = outline.filter(({ line, opens }) => !opens && TITLE.test(line));
  const titles = new Set(heads.map(({ line }) => line.match(TITLE).slice(1).find(Boolean)));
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

// D5: the compose backup block's commands.
function d5({ blocks }) {
  const { begin, code } = blocks["compose-backup"];
  const { runs, restore, ups } = composeBackupOf(code);
  const problems = [];
  const report = (line, message) => problems.push(`${at(README, line)}: D5 ${message}`);
  if (runs.length === 0) report(begin, "the compose-backup block's code has no docker run");
  for (const { n, text, image, mounts, volumesFrom } of runs) {
    if (image !== DB_IMAGE) report(n, `docker run's image is ${image}, not ${DB_IMAGE}`);
    for (const mount of mounts) report(n, `docker run ${mount}: the files go through --volumes-from, no volume named`);
    if (!volumesFrom) report(n, `docker run without --volumes-from: ${text}`);
  }
  if (restore < 0) report(begin, "the compose-backup block's code has no pg_restore");
  for (const { k, n, text, db } of ups) {
    if (!UP.test(text)) report(n, `docker compose up without -d --wait: ${text}`);
    else if (k < restore && !db) report(n, `${text} comes before pg_restore: db alone first`);
  }
  const dbFirst = ups.some(({ k, db }) => db && k < restore);
  if (restore >= 0 && !dbFirst) report(code[restore].n, "pg_restore comes before docker compose up -d --wait db");
  const start = ups.find(({ k, text, db }) => k > restore && UP.test(text) && !db);
  if (start && !start.off) report(start.n, `${start.text} starts nerve, yet ${NOT_OFF}`);
  return { problems, count: `compose backup: ${runs.length} docker run on db's image` };
}

// D6: who runs each code block of the step sections.
function d6({ blocks, outline, sources }) {
  const problems = [];
  const report = (line, message) => problems.push(`${at(README, line)}: D6 ${message}`);
  const marked = (n) => RUNNERS.some(([name]) => blocks[name].begin < n && n < blocks[name].end);
  const headings = new Map(STEPS.map((step) => [step, 0]));
  const names = new Map();
  let section = null;
  outline.forEach(({ n, text, opens, unrun }, k) => {
    const heading = text.match(/^#{1,3}\s+(.+)$/)?.[1];
    if (heading !== undefined) section = headings.has(heading) ? heading : null;
    if (heading !== undefined && section !== null) headings.set(section, headings.get(section) + 1);
    const unrunBefore = outline[k - 1]?.n === n - 1 && outline[k - 1].unrun !== undefined;
    const lacks = opens && section !== null && !marked(n) && !unrunBefore;
    if (lacks) report(n, `a code block of ${section} is in no marker pair (${PAIRS}) nor right after an unrun line`);
    if (!text.startsWith("<!-- unrun:")) return;
    if (unrun === undefined) report(n, `${text}: write <!-- unrun: <name> -->, the name of a-z, 0-9 and -`);
    else if (!outline[k + 1]?.opens) report(n, `${text} is not right before a code block`);
    else if (names.has(unrun)) report(n, `${text} twice (${at(README, names.get(unrun))})`);
    names.set(unrun, names.get(unrun) ?? n);
  });
  for (const [step, times] of headings) if (times !== 1) report(0, `README has ${times} headings ### ${step}, not one`);
  for (const [name, file, how] of RUNNERS) {
    const named = new RegExp(`(["'\`])${escape(name)}\\1|<!-- ${escape(name)}:`);
    const where = `${file}: D6 runs README's ${name} block (${how}, RUNNERS)`;
    if (!named.test(sources[file])) problems.push(`${where}, yet its code names no ${name}`);
  }
  return { problems, count: `who runs: ${RUNNERS.length} runners, ${names.size} unrun code blocks` };
}

function judge(files) {
  const { fatal, world } = read(files, RUNNER_FILES);
  const notes = notesOf(files, fatal);
  if (fatal.length > 0) return { fatal, problems: [], counts: null };
  const results = [d1, d2, d3, d4, d5, d6].map((rule) => rule({ ...world, notes }));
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
    files = readRepository([...RUNNER_FILES, ...notesPaths()]);
  } catch (error) {
    stop(`cannot read: ${error.message}`, 2);
  }
  const { fatal, problems, counts } = judge(files);
  if (fatal.length > 0) stop(fatal.join("\n"), 2);
  if (problems.length > 0) stop(problems.join("\n"), 1);
  console.log(`deploy-docs: ok (${counts})`);
}
