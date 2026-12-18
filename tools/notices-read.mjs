// The third-party notices' reading (M8 P7a spec §2.6; the names and expressions are tools/notices-spdx.mjs, the
// judging tools/notices-judge.mjs, M8 P7c spec §2.3; tools/notices.mjs runs the commands, writes the files and checks
// these functions against tools/notices-samples.mjs first). Pure functions over the commands' output — go version -m,
// go list -deps, pnpm licenses list — and a file system port fsys ({ entries(dir), read(file), real(link) }), so the
// samples run them on a small world in memory. Nothing read keeps an absolute path: a module's license files are
// named relative to its root, a package's relative to its directory (spec §2.6 item 6).
import crypto from "node:crypto";
import { escapeModulePath, isLicenseName } from "./notices-spdx.mjs";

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
// lib-vendor/d3-*/LICENSE), never in a nested node_modules —, the names of those deeper in it (deeper: judge() wants
// web.covers then, M8 P7c spec §2.4 item 1) and its *.LICENSE.txt files, the licenses of code bundled in it.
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
      const deeper = all.filter((rel) => rel.includes("/") && isLicenseName(rel.slice(rel.lastIndexOf("/") + 1)));
      const files = atRoot.length > 0 ? atRoot : deeper;
      const bundled = all.filter((rel) => rel.endsWith(".LICENSE.txt"));
      packages.push({
        name,
        version: versions[n],
        license,
        files: files.map((file) => fileOf(fsys, dir, file)),
        deeper,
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
