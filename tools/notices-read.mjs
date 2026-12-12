// The third-party notices' reading and judging (M8 P7a spec §2.6; tools/notices.mjs runs the commands, writes the
// files and checks these functions against tools/notices-samples.mjs first). Pure functions over the commands' output
// — go version -m, go list -deps, pnpm licenses list — and a file system port fsys ({ entries(dir), read(file),
// real(link) }), so the samples run them on a small world in memory. Nothing read keeps an absolute path: a module's
// license files are named relative to its root, a package's relative to its directory (spec §2.6 item 6).
import crypto from "node:crypto";

// spec §2.6 item 1 as the controller narrowed it after T2 (ruling ③): LICENSE, LICENCE, COPYING, NOTICE or UNLICENSE,
// bare or with an SPDX-like suffix that names a license family (-MIT, .APACHE2, -BSD-3-Clause, -APACHE-2.0), then bare
// or .txt or .md (LICENSE-MIT.txt); any other extension is a page about a license, not its text (website/docs/
// license.mdx, LICENSE.html). Case-insensitive.
const LICENSE_NAME =
  /^(?:LICEN[CS]E|COPYING|NOTICE|UNLICENSE)(?:[-.](?:0BSD|AGPL|APACHE|BSD|CC0|GPL|ISC|LGPL|MIT|MPL|OFL|PYTHON|UNLICENSE|ZLIB)\d*(?:-[0-9A-Z]+|\.\d+)*)?(?:\.(?:md|txt))?$/i;
export const isLicenseName = (name) => LICENSE_NAME.test(name);

// A module path or version as the module cache spells it (golang.org/x/mod/module's EscapePath): each upper-case
// letter becomes "!" and its lower case; a text that already holds "!" has no spelling (null).
export function escapeModulePath(text) {
  return text.includes("!") ? null : text.replace(/[A-Z]/g, (letter) => `!${letter.toLowerCase()}`);
}

const OPERATORS = new Set(["AND", "OR", "WITH", "(", ")"]);
const tokensOf = (expression) => (typeof expression === "string" ? expression.match(/[()]|[^\s()]+/g) : null) ?? [];
const licenseIds = (expression) => tokensOf(expression).filter((token) => !OPERATORS.has(token));

// Why an SPDX expression is not allowed by the table, or null when it is (spec §2.6 item 5): OR needs one allowed
// branch and AND every branch, AND binds before OR, parentheses as written; an exception (WITH) is never allowed, nor
// anything that is no expression.
export function disallowed(expression, allowed) {
  const tokens = tokensOf(expression);
  if (tokens.length === 0) return "no license";
  if (tokens.includes("WITH")) return "an exception (WITH), which the table never takes";
  const outside = [];
  let at = 0;
  function atom() {
    const token = tokens[at++];
    if (token === "(") {
      const value = either();
      if (tokens[at++] !== ")") throw new Error("a parenthesis left open");
      return value;
    }
    if (token === undefined || OPERATORS.has(token)) throw new Error(`${token ?? "the end"} where a license should be`);
    if (Object.hasOwn(allowed, token)) return true;
    outside.push(token);
    return false;
  }
  function both() {
    let value = atom();
    while (tokens[at] === "AND") {
      at++;
      value = atom() && value;
    }
    return value;
  }
  function either() {
    let value = both();
    while (tokens[at] === "OR") {
      at++;
      value = both() || value;
    }
    return value;
  }
  try {
    const value = either();
    if (at < tokens.length) return `${tokens[at]} where the expression should end`;
    return value ? null : `${outside.join(", ")} not in the table`;
  } catch (error) {
    return error.message;
  }
}

// The fallback entry a package takes its copyright line from: its name's, else its scope's ("@tiptap/*").
export function fallbackKey(name, fallback) {
  const keys = name.startsWith("@") ? [name, `${name.split("/")[0]}/*`] : [name];
  return keys.find((key) => Object.hasOwn(fallback, key));
}

// A package's registered "covers" (TN.web.covers), if any, and the license ids it takes from its fallback: those its
// "covers" gives to "fallback"; without "covers", its whole license when it holds no license file (one id, judge checks).
const coversOf = (name, covers) => (Object.hasOwn(covers, name) ? covers[name] : undefined);
export function fallbackIds(p, allCovers) {
  const covers = coversOf(p.name, allCovers);
  if (covers !== undefined) return Object.keys(covers).filter((id) => covers[id].includes("fallback"));
  return p.files.length === 0 ? [p.license] : [];
}

// go version -m's report of a program (spec §2.6 item 2): the toolchain (its first line ends ": go1.x.y"), the main
// module ("mod"), the modules compiled in ("dep") and the build settings ("build"). A replacement ("=>") is a problem —
// the module cache would not hold what was built — and so is a toolchain other than go env GOVERSION, whose standard
// library's license the notices carry.
export function readVersionM(text, goversion, program) {
  const [first, ...lines] = text.split("\n");
  const toolchain = first.slice(first.lastIndexOf(": ") + 2).trim();
  const found = { toolchain, main: null, deps: new Map(), settings: new Map(), problems: [] };
  if (toolchain !== goversion)
    found.problems.push(`${program}: built by ${toolchain}, but go env GOVERSION is ${goversion}`);
  let last = null;
  for (const line of lines) {
    const [kind, name, version] = line.split("\t").slice(1);
    if (kind === "mod") found.main = name;
    else if (kind === "dep") found.deps.set((last = name), version);
    else if (kind === "=>") {
      found.problems.push(
        `${program}: ${last} is replaced (=> ${name} ${version}); notices reads the module cache only`
      );
    } else if (kind === "build" && name.includes("=")) {
      found.settings.set(name.slice(0, name.indexOf("=")), name.slice(name.indexOf("=") + 1));
    }
  }
  if (!found.settings.has("GOOS") || !found.settings.has("GOARCH"))
    found.problems.push(`${program}: no GOOS or GOARCH`);
  return found;
}

const sha256 = (data) => crypto.createHash("sha256").update(data).digest("hex");
const byFile = (a, b) => (a.file < b.file ? -1 : 1);
const order = (p) => `${p.name}\0${p.version}`;
function fileOf(fsys, dir, file) {
  const data = fsys.read(`${dir}/${file}`);
  return { file, sha256: sha256(data), text: data.toString("utf8") };
}
// the license files directly in root/rel, named relative to root
function licenseFiles(fsys, root, rel) {
  return fsys
    .entries(rel ? `${root}/${rel}` : root)
    .filter((entry) => entry.kind === "file" && isLicenseName(entry.name))
    .map((entry) => fileOf(fsys, root, rel ? `${rel}/${entry.name}` : entry.name));
}
// every file under dir, relative to it, not into a node_modules
function walk(fsys, dir, rel = "") {
  return fsys.entries(rel ? `${dir}/${rel}` : dir).flatMap(({ name, kind }) => {
    const sub = rel ? `${rel}/${name}` : name;
    if (kind === "file") return [sub];
    return name === "node_modules" ? [] : walk(fsys, dir, sub);
  });
}

// The modules a program compiles in (spec §2.6 item 2): go list -deps gives each package's directory and module
// ("<dir>\t<module>"; none for the standard library). A module's license files are those of its root in the module
// cache and of its compiled package directories, by path relative to the root (aws-sdk-go-v2's
// internal/sync/singleflight/LICENSE). go list and go version -m must name the same modules, and every package
// directory must lie in its module's root, <module cache>/<escaped path>@<escaped version>.
function goModules(found, list, modcache, fsys, program) {
  const problems = [];
  const rootOf = (module) => `${modcache}/${escapeModulePath(module)}@${escapeModulePath(found.deps.get(module))}`;
  const dirs = new Map();
  for (const line of list.split("\n").filter(Boolean)) {
    const [dir, module] = line.split("\t");
    if (!module || module === found.main) continue;
    if (!found.deps.has(module)) {
      problems.push(`${program}: go list compiles in ${module}, which go version -m does not list`);
      continue;
    }
    const root = rootOf(module);
    if (dir !== root && !dir.startsWith(`${root}/`)) {
      problems.push(`${program}: a package of ${module} ${found.deps.get(module)} is not in the module cache`);
      continue;
    }
    if (!dirs.has(module)) dirs.set(module, new Set([""]));
    dirs.get(module).add(dir.slice(root.length + 1));
  }
  const modules = new Map();
  for (const module of [...found.deps.keys()].toSorted()) {
    if (!dirs.has(module)) {
      problems.push(`${program}: go version -m lists ${module}, but go list compiles in none of its packages`);
      continue;
    }
    const files = [...dirs.get(module)].flatMap((rel) => licenseFiles(fsys, rootOf(module), rel));
    modules.set(module, { version: found.deps.get(module), files: files.toSorted(byFile) });
  }
  return { modules, problems };
}

// The web half (spec §2.6 items 3, 4): each package pnpm licenses list --prod --json names ({ <license>: [{ name,
// versions, paths, license }] }), with its license files — at its root, else deeper in it (victory-vendor's
// lib-vendor/d3-*/LICENSE), never in a nested node_modules — and its *.LICENSE.txt files, the licenses of code bundled
// in it.
function webPackages(list, fsys) {
  const packages = [];
  const problems = [];
  for (const { name, versions, paths, license } of Object.values(list).flat()) {
    paths.forEach((dir, n) => {
      const own = JSON.parse(fsys.read(`${dir}/package.json`).toString("utf8"));
      if (own.name !== name || own.version !== versions[n]) {
        problems.push(`web: pnpm lists ${name} ${versions[n]} where ${own.name} ${own.version} is`);
      }
      const all = walk(fsys, dir);
      const atRoot = all.filter((rel) => !rel.includes("/") && isLicenseName(rel));
      const files =
        atRoot.length > 0 ? atRoot : all.filter((rel) => isLicenseName(rel.slice(rel.lastIndexOf("/") + 1)));
      const bundled = all.filter((rel) => rel.endsWith(".LICENSE.txt"));
      packages.push({
        name,
        version: versions[n],
        license,
        files: files.map((file) => fileOf(fsys, dir, file)),
        bundled: bundled.map((file) => fileOf(fsys, dir, file)),
      });
    });
  }
  return { packages: packages.toSorted((a, b) => (order(a) < order(b) ? -1 : 1)), problems };
}

// The bundled entries marked "from": "<workspace> devDependencies" (@tailwindcss/typography, whose styles the built
// CSS holds; spec §2.6 item 4, re-120 m10) are no production dependency: each is resolved from that workspace's
// node_modules, its license files those at its root; found is null once the workspace no longer lists it.
function handPackages(bundled, repo, fsys) {
  return bundled
    .filter((entry) => entry.from !== undefined)
    .map((entry) => {
      const [workspace, field] = entry.from.split(" ");
      const manifest = JSON.parse(fsys.read(`${repo}/${workspace}/package.json`).toString("utf8"));
      if (field !== "devDependencies" || !Object.hasOwn(manifest.devDependencies ?? {}, entry.host)) {
        return { entry, found: null };
      }
      const dir = fsys.real(`${repo}/${workspace}/node_modules/${entry.host}`);
      const own = JSON.parse(fsys.read(`${dir}/package.json`).toString("utf8"));
      const files = licenseFiles(fsys, dir, "").toSorted(byFile);
      return { entry, found: { name: entry.host, version: own.version, license: own.license, files } };
    });
}

// Everything the notices are made of, read: input is { goversion, goroot, modcache, repo, programs: [{ name, versionM,
// list }], pnpm, bundled } — the commands' output (pnpm's parsed), the root and the registry's bundled entries.
export function readAll(input, fsys) {
  const problems = [];
  const programs = input.programs.map(({ name, versionM, list }) => {
    const found = readVersionM(versionM, input.goversion, name);
    const { modules, problems: listed } = goModules(found, list, input.modcache, fsys, name);
    problems.push(...found.problems, ...listed);
    return { name, platform: `${found.settings.get("GOOS")}/${found.settings.get("GOARCH")}`, modules };
  });
  const web = webPackages(input.pnpm, fsys);
  problems.push(...web.problems);
  return {
    programs,
    std: { version: input.goversion, files: [fileOf(fsys, input.goroot, "LICENSE")] },
    web: { packages: web.packages, hand: handPackages(input.bundled, input.repo, fsys) },
    problems,
  };
}

// Every problem of what was read against the registry (spec §2.6 items 2–5): a license not allowed or a module not
// registered; a license file not registered, changed (its sha256) or gone; a package without license files and without
// a fallback of one SPDX id with a standard text; a license id that no printed text covers; an entry that serves
// nothing (stale).
export function judge(read, registry, texts) {
  const problems = [...read.problems];
  const allow = (who, expression) => {
    const why = disallowed(expression, registry.allowed);
    if (why !== null) problems.push(`${who}: ${JSON.stringify(expression)} is not allowed (${why})`);
  };
  const compare = (who, found, registered) => {
    for (const f of found) {
      if (!Object.hasOwn(registered, f.file)) problems.push(`${who}: ${f.file} (sha256 ${f.sha256}) is not registered`);
      else if (registered[f.file] !== f.sha256) {
        problems.push(`${who}: ${f.file} has sha256 ${f.sha256}, registered ${registered[f.file]}`);
      }
    }
    for (const file of Object.keys(registered)) {
      if (!found.some((f) => f.file === file)) problems.push(`${who}: ${file} is registered but not found`);
    }
  };
  // spec §2.6 item 5 (the controller's ruling after T6): each license id of an expression is covered by a printed
  // text. With one id, the files printed for it cover it (the registered expression, or the package's own, says what
  // they are); with more, only what "covers" names — id → printed files, or "fallback" — and the standard texts or
  // fallback ids given (extra). A text does not cover by its words: d3-voronoi's MIT is not victory-vendor's.
  const cover = (who, expression, printed, covers, extra) => {
    const ids = [...new Set(licenseIds(expression))];
    const covered = new Set(extra);
    if (covers === undefined && ids.length === 1 && printed.length > 0) covered.add(ids[0]);
    for (const [id, sources] of Object.entries(covers ?? {})) {
      if (!ids.includes(id))
        problems.push(`${who}: covers names ${id}, which ${JSON.stringify(expression)} does not hold`);
      const missing = sources.filter((s) => (s === "fallback" ? !extra.includes(id) : !printed.includes(s)));
      if (missing.length > 0)
        problems.push(`${who}: ${id} is to be covered by ${missing.join(", ")}, which is not printed`);
      else covered.add(id);
    }
    for (const id of ids) {
      if (!covered.has(id) && !Object.hasOwn(covers ?? {}, id)) {
        problems.push(`${who}: no printed text covers ${id} of ${JSON.stringify(expression)}`);
      }
    }
  };

  // Go: the standard library, and the modules of all the programs given (an entry none compiles in is stale)
  const std = `go: the standard library ${read.std.version}`;
  allow(std, registry.std.license);
  compare(std, read.std.files, registry.std.files);
  cover(
    std,
    registry.std.license,
    read.std.files.map((f) => f.file),
    undefined,
    []
  );
  const modules = new Map();
  for (const program of read.programs) {
    for (const [module, { version, files }] of program.modules) {
      const seen = modules.get(module) ?? { version, files: new Map() };
      for (const f of files) seen.files.set(f.file, f);
      modules.set(module, seen);
    }
  }
  for (const [module, { version, files }] of modules) {
    const who = `go: ${module} ${version}`;
    const entry = Object.hasOwn(registry.go, module) ? registry.go[module] : undefined;
    if (entry === undefined) {
      problems.push(`${who} has no entry in tools/notices.json`);
      continue;
    }
    if (files.size === 0) problems.push(`${who} has no license file`);
    allow(who, entry.license);
    compare(who, [...files.values()], entry.files);
    for (const id of entry.texts ?? []) {
      if (!texts.has(id) || !licenseIds(entry.license).includes(id)) {
        problems.push(`${who}: its standard text ${id} is not in tools/notices-texts/ or not in its license`);
      }
    }
    cover(who, entry.license, [...files.keys()], entry.covers, entry.texts ?? []);
  }
  for (const module of Object.keys(registry.go)) {
    if (!modules.has(module))
      problems.push(`go: ${module} is registered but compiled into none of the programs (stale)`);
  }

  // web: each production dependency's license, its fallback (for a package without license files, or for the ids its
  // "covers" gives to it) and the coverage of each id
  const served = new Set();
  for (const p of read.web.packages) {
    const who = `web: ${p.name} ${p.version}`;
    allow(who, p.license);
    const covers = coversOf(p.name, registry.web.covers);
    const wanted = fallbackIds(p, registry.web.covers);
    const key = wanted.length > 0 ? fallbackKey(p.name, registry.web.fallback) : undefined;
    if (key !== undefined) served.add(key);
    if (wanted.length > 0 && key === undefined && p.files.length === 0) {
      problems.push(`${who} has no license file and no fallback in tools/notices.json`);
      continue;
    }
    if (key !== undefined && covers === undefined && !/^[\w.+-]+$/.test(p.license)) {
      problems.push(`${who}: a fallback takes one SPDX id, not ${JSON.stringify(p.license)}`);
      continue;
    }
    for (const id of key === undefined ? [] : wanted) {
      if (!texts.has(id)) problems.push(`${who}: its fallback has no text tools/notices-texts/${id}.txt`);
    }
    cover(
      who,
      p.license,
      p.files.map((f) => f.file),
      covers,
      key === undefined ? [] : wanted
    );
  }
  for (const key of Object.keys(registry.web.fallback)) {
    if (!served.has(key)) problems.push(`web.fallback: ${key} serves no package (stale)`);
  }
  for (const name of Object.keys(registry.web.covers)) {
    if (!read.web.packages.some((p) => p.name === name))
      problems.push(`web.covers: ${name} is in none of the production dependencies (stale)`);
  }

  // bundled: every *.LICENSE.txt of a production dependency is registered; every entry has its host and allowed packages
  const listed = registry.web.bundled.filter((entry) => entry.from === undefined);
  for (const p of read.web.packages) {
    const registered = Object.fromEntries(listed.filter((e) => e.host === p.name).map((e) => [e.file, e.sha256]));
    compare(`web.bundled: ${p.name} ${p.version}`, p.bundled, registered);
  }
  for (const entry of listed) {
    if (!read.web.packages.some((p) => p.name === entry.host)) {
      problems.push(`web.bundled: ${entry.host} is in none of the production dependencies (stale)`);
    }
    for (const b of entry.packages) {
      const who = `web.bundled: ${b.name} ${b.version} (in ${entry.host})`;
      allow(who, b.license);
      cover(who, b.license, [entry.file], undefined, []);
    }
  }
  for (const { entry, found } of read.web.hand) {
    if (found === null) {
      problems.push(`web.bundled: ${entry.host} is no longer in ${entry.from} (stale)`);
      continue;
    }
    const who = `web.bundled: ${found.name} ${found.version}`;
    allow(who, found.license);
    compare(who, found.files, { [entry.file]: entry.sha256 });
    cover(
      who,
      found.license,
      found.files.map((f) => f.file),
      undefined,
      []
    );
  }
  return problems;
}
