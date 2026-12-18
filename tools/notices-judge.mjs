// The third-party notices' judging (M8 P7a spec §2.6; split out of tools/notices-read.mjs, M8 P7c spec §2.3): what
// tools/notices-read.mjs read, against the registry tools/notices.json and the standard texts of tools/notices-texts/.
// A pure function; tools/notices.mjs checks it against tools/notices-samples.mjs first.
import { coversOf, disallowed, fallbackIds, fallbackKey, licenseIds } from "./notices-spdx.mjs";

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
      } else if (texts.get(id).includes("<copyright>")) {
        // M8 P7c spec §2.4 item 2: printed as it is, a placeholder would stay a placeholder
        problems.push(`${who}: its standard text tools/notices-texts/${id}.txt holds <copyright>, which nothing fills`);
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
      if (!texts.has(id)) {
        problems.push(`${who}: its fallback has no text tools/notices-texts/${id}.txt`);
        continue;
      }
      // M8 P7c spec §2.4 item 2: the copyright line goes where the text holds <copyright>, once
      const times = texts.get(id).split("<copyright>").length - 1;
      if (times !== 1) {
        problems.push(
          `${who}: its fallback text tools/notices-texts/${id}.txt holds <copyright> ${times} times, not once`
        );
      }
    }
    // M8 P7c spec §2.4 item 1: the files printed cover a package's one id by themselves only when a license file other
    // than NOTICE is at its root and none lies deeper (a bundled component's); otherwise web.covers names what covers it
    const ids = [...new Set(licenseIds(p.license))];
    const atRootOnly = p.files.some((f) => !f.file.includes("/") && !/^NOTICE/i.test(f.file)) && p.deeper.length === 0;
    if (covers === undefined && ids.length === 1 && p.files.length > 0 && !atRootOnly) {
      problems.push(
        `${who}: its license files are not at its root (or only NOTICE is): web.covers must name what covers ${ids[0]}`
      );
      continue;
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
  // M8 P7c spec §2.4 item 4 (R9): what the build copies in (web.inputs) is printed, as a production dependency or an
  // entry by hand; checked, not printed again
  for (const name of registry.web.inputs) {
    const byHand = registry.web.bundled.some((entry) => entry.from !== undefined && entry.host === name);
    if (!byHand && !read.web.packages.some((p) => p.name === name)) {
      problems.push(`web.inputs: ${name} is a build input but in neither the production dependencies nor web.bundled`);
    }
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
