// The third-party notices' samples (M8 P7a spec §2.6), checked before anything else and kept apart from the tool
// (as tools/parity-samples.mjs): the SPDX judgment (ten), the license file names (four: the controller's ruling ③
// after T2, a docs page such as website/docs/license.mdx is none), the module cache's escaping (two), and a small world
// — a toolchain, four Go modules (one with a nested license file, two whose Apache-2.0 is a header only), four web
// packages (a fallback, a deeper license file, RapiDoc's two bundled lists) and one by hand, with absolute paths as a
// runner and a Mac give them — read and judged clean, then changed one way at a time: the registry's ten and
// go version -m's two (spec §2.6), the RapiDoc flow build left unregistered (ruling ①), a license id no printed text
// covers (victory-vendor's MIT half, a header-only Apache-2.0 without its pointer) and a "covers" naming a file not
// printed (the controller's ruling after T6, spec §2.6 item 5). Its output holds no absolute path, the full Apache-2.0
// text once, for the two modules that point to it (ruling ②), and each fallback's copyright line once.
import crypto from "node:crypto";

const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");

// A file system port over { absolute path: text } (and { link: target } for real), as tools/notices-read.mjs reads one.
export function memoryFs(files, links) {
  return {
    entries(dir) {
      const kinds = new Map();
      for (const file of Object.keys(files)) {
        if (!file.startsWith(`${dir}/`)) continue;
        const [head, ...rest] = file.slice(dir.length + 1).split("/");
        kinds.set(head, rest.length > 0 ? "dir" : "file");
      }
      if (kinds.size === 0) throw new Error(`no directory ${dir}`);
      return [...kinds].toSorted(([a], [b]) => (a < b ? -1 : 1)).map(([name, kind]) => ({ name, kind }));
    },
    read(file) {
      if (!Object.hasOwn(files, file)) throw new Error(`no file ${file}`);
      return Buffer.from(files[file]);
    },
    real: (link) => links[link] ?? link,
  };
}

const CACHE = "/home/runner/go/pkg/mod";
const GOROOT = "/home/runner/go/sdk";
const REPO = "/Users/someone/nerve";
const PROGRAM = "dist/nerve_0.0.0_linux_amd64/nerve";
const at = (name, version) => `${REPO}/node_modules/.pnpm/${name.replace("/", "+")}@${version}/node_modules/${name}`;
const manifest = (name, version, license) => JSON.stringify({ name, version, license });
const TEXT = {
  go: "the Go standard library: BSD-3-Clause\n",
  a: "a: MIT\n",
  b: "b: Apache-2.0, in full\n",
  bSync: "b's internal/sync: BSD-3-Clause\n",
  h: "h: Licensed under the Apache License, Version 2.0 (a header)\n",
  y: "y: MIT, and the Apache-2.0 header\n",
  leftPad: "left-pad: MIT\n",
  rapidoc: "rapidoc: MIT\n",
  min: "rapidoc-min.js bundles lit 3.3.3 (BSD-3-Clause)\n",
  flow: "rapidoc-flow-min.js bundles lit 3.3.3 (BSD-3-Clause) and js-yaml 5.5.0 (MIT)\n",
  d3: "d3-a: ISC\n",
  typography: "typography: MIT\n",
};
const APACHE = "THE FULL TEXT OF APACHE-2.0\n";
const WORKSPACE = `${REPO}/web/apps/web/package.json`;

const WORLD = {
  goversion: "go1.27.1",
  goroot: GOROOT,
  modcache: CACHE,
  repo: REPO,
  programs: [
    {
      name: PROGRAM,
      versionM: [
        `${REPO}/${PROGRAM}: go1.27.1`,
        "\tpath\tgithub.com/n/server/cmd/nerve",
        "\tmod\tgithub.com/n/server\t(devel)\t",
        "\tdep\tgithub.com/Up/h\tv0.1.0\th1:h=",
        "\tdep\tgithub.com/x/a\tv1.0.0\th1:a=",
        "\tdep\tgithub.com/x/b\tv1.1.0\th1:b=",
        "\tdep\tgo.yaml.in/y\tv3.0.5\th1:y=",
        "\tbuild\t-trimpath=true",
        "\tbuild\tGOOS=linux",
        "\tbuild\tGOARCH=amd64",
        "",
      ].join("\n"),
      list: [
        `${GOROOT}/src/fmt\t`,
        `${CACHE}/github.com/!up/h@v0.1.0\tgithub.com/Up/h`,
        `${CACHE}/github.com/x/a@v1.0.0\tgithub.com/x/a`,
        `${CACHE}/github.com/x/a@v1.0.0/sub\tgithub.com/x/a`,
        `${CACHE}/github.com/x/b@v1.1.0/internal/sync\tgithub.com/x/b`,
        `${CACHE}/go.yaml.in/y@v3.0.5\tgo.yaml.in/y`,
        `${REPO}/server/cmd/nerve\tgithub.com/n/server`,
        "",
      ].join("\n"),
    },
  ],
  pnpm: {
    MIT: [
      { name: "@tiptap/core", versions: ["2.0.0"], paths: [at("@tiptap/core", "2.0.0")], license: "MIT" },
      { name: "left-pad", versions: ["1.3.0"], paths: [at("left-pad", "1.3.0")], license: "MIT" },
      { name: "rapidoc", versions: ["15.0.0"], paths: [at("rapidoc", "15.0.0")], license: "MIT" },
    ],
    "MIT AND ISC": [
      { name: "victory-vendor", versions: ["36.9.2"], paths: [at("victory-vendor", "36.9.2")], license: "MIT AND ISC" },
    ],
  },
  files: {
    [`${GOROOT}/LICENSE`]: TEXT.go,
    [`${CACHE}/github.com/!up/h@v0.1.0/LICENSE`]: TEXT.h,
    [`${CACHE}/github.com/x/a@v1.0.0/LICENSE`]: TEXT.a,
    [`${CACHE}/github.com/x/a@v1.0.0/a.go`]: "package a\n",
    [`${CACHE}/github.com/x/a@v1.0.0/sub/sub.go`]: "package sub\n",
    // a directory nothing is compiled from: its license file is not read
    [`${CACHE}/github.com/x/a@v1.0.0/docs/LICENSE.md`]: "a's docs\n",
    [`${CACHE}/github.com/x/b@v1.1.0/LICENSE.txt`]: TEXT.b,
    [`${CACHE}/github.com/x/b@v1.1.0/internal/sync/LICENSE`]: TEXT.bSync,
    [`${CACHE}/go.yaml.in/y@v3.0.5/LICENSE`]: TEXT.y,
    [`${at("@tiptap/core", "2.0.0")}/package.json`]: manifest("@tiptap/core", "2.0.0", "MIT"),
    [`${at("@tiptap/core", "2.0.0")}/dist/index.js`]: "export {};\n",
    [`${at("left-pad", "1.3.0")}/package.json`]: manifest("left-pad", "1.3.0", "MIT"),
    [`${at("left-pad", "1.3.0")}/LICENSE-MIT.txt`]: TEXT.leftPad,
    [`${at("left-pad", "1.3.0")}/website/docs/license.mdx`]: "a page about the license\n",
    [`${at("rapidoc", "15.0.0")}/package.json`]: manifest("rapidoc", "15.0.0", "MIT"),
    [`${at("rapidoc", "15.0.0")}/LICENSE.txt`]: TEXT.rapidoc,
    [`${at("rapidoc", "15.0.0")}/dist/rapidoc-min.js.LICENSE.txt`]: TEXT.min,
    [`${at("rapidoc", "15.0.0")}/dist/rapidoc-flow-min.js.LICENSE.txt`]: TEXT.flow,
    [`${at("victory-vendor", "36.9.2")}/package.json`]: manifest("victory-vendor", "36.9.2", "MIT AND ISC"),
    [`${at("victory-vendor", "36.9.2")}/lib-vendor/d3-a/LICENSE`]: TEXT.d3,
    [`${at("victory-vendor", "36.9.2")}/node_modules/d3-b/LICENSE`]: "a nested node_modules: not read\n",
    [WORKSPACE]: JSON.stringify({ devDependencies: { "@tailwindcss/typography": "catalog:" } }),
    [`${at("@tailwindcss/typography", "0.5.19")}/package.json`]: manifest("@tailwindcss/typography", "0.5.19", "MIT"),
    [`${at("@tailwindcss/typography", "0.5.19")}/LICENSE`]: TEXT.typography,
  },
  links: { [`${REPO}/web/apps/web/node_modules/@tailwindcss/typography`]: at("@tailwindcss/typography", "0.5.19") },
  texts: { "Apache-2.0": APACHE, MIT: "MIT License\n\n<copyright>\n\nthe MIT terms\n" },
  registry: {
    allowed: { "Apache-2.0": "a", "BSD-3-Clause": "b", ISC: "c", MIT: "d" },
    std: { license: "BSD-3-Clause", files: { LICENSE: sha(TEXT.go) } },
    go: {
      "github.com/Up/h": { license: "Apache-2.0", files: { LICENSE: sha(TEXT.h) }, texts: ["Apache-2.0"] },
      "github.com/x/a": { license: "MIT", files: { LICENSE: sha(TEXT.a) } },
      "github.com/x/b": {
        license: "Apache-2.0 AND BSD-3-Clause",
        files: { "LICENSE.txt": sha(TEXT.b), "internal/sync/LICENSE": sha(TEXT.bSync) },
        covers: { "Apache-2.0": ["LICENSE.txt"], "BSD-3-Clause": ["internal/sync/LICENSE"] },
      },
      "go.yaml.in/y": {
        license: "MIT AND Apache-2.0",
        files: { LICENSE: sha(TEXT.y) },
        texts: ["Apache-2.0"],
        covers: { MIT: ["LICENSE"] },
      },
    },
    web: {
      fallback: { "@tiptap/*": "Copyright (c) the sample's authors", "victory-vendor": "Copyright (c) the vendor" },
      covers: { "victory-vendor": { ISC: ["lib-vendor/d3-a/LICENSE"], MIT: ["fallback"] } },
      bundled: [
        {
          host: "rapidoc",
          file: "dist/rapidoc-min.js.LICENSE.txt",
          sha256: sha(TEXT.min),
          packages: [{ name: "lit", version: "3.3.3", license: "BSD-3-Clause" }],
          source: "the build the site imports",
        },
        {
          host: "rapidoc",
          file: "dist/rapidoc-flow-min.js.LICENSE.txt",
          sha256: sha(TEXT.flow),
          packages: [],
          source: "the site does not import the flow build",
        },
        {
          host: "@tailwindcss/typography",
          from: "web/apps/web devDependencies",
          file: "LICENSE",
          sha256: sha(TEXT.typography),
          source: "its styles are in the built CSS",
        },
      ],
    },
  },
};

const PAD = at("left-pad", "1.3.0");
export const SAMPLES = {
  // [expression, allowed by WORLD.registry.allowed]
  spdx: [
    ["MIT", true],
    ["GPL-3.0-only", false],
    ["GPL-3.0-only OR MIT", true],
    ["MIT AND GPL-3.0-only", false],
    ["(MIT OR GPL-3.0-only) AND ISC", true],
    ["MIT OR GPL-3.0-only AND GPL-2.0-only", true],
    ["Apache-2.0 WITH LLVM-exception", false],
    ["", false],
    ["Foo-1.0", false],
    ["(MIT OR ISC", false],
  ],
  // [file name, a license file]: SPDX-like suffixes count, other extensions do not (ruling ③)
  names: [
    ["LICENSE-MIT.txt", true],
    ["LICENSE.APACHE2", true],
    ["license.mdx", false],
    ["LICENSE.html", false],
  ],
  // [module path, its spelling in the module cache]
  escape: [
    ["github.com/BurntSushi/toml", "github.com/!burnt!sushi/toml"],
    ["github.com/a!b/c", null],
  ],
  world: WORLD,
  // [what, the change, the problems it makes]
  cases: [
    [
      "a module without an entry",
      (w) => delete w.registry.go["github.com/x/a"],
      ["go: github.com/x/a v1.0.0 has no entry in tools/notices.json"],
    ],
    [
      "a license text changed",
      (w) => (w.files[`${CACHE}/github.com/x/a@v1.0.0/LICENSE`] = "a: MIT, changed\n"),
      [`go: github.com/x/a v1.0.0: LICENSE has sha256 ${sha("a: MIT, changed\n")}, registered ${sha(TEXT.a)}`],
    ],
    [
      "a license file more than registered",
      (w) => (w.files[`${CACHE}/github.com/x/a@v1.0.0/NOTICE`] = "a: notice\n"),
      [`go: github.com/x/a v1.0.0: NOTICE (sha256 ${sha("a: notice\n")}) is not registered`],
    ],
    [
      "the license file of a compiled package directory not registered",
      (w) => delete w.registry.go["github.com/x/b"].files["internal/sync/LICENSE"],
      [`go: github.com/x/b v1.1.0: internal/sync/LICENSE (sha256 ${sha(TEXT.bSync)}) is not registered`],
    ],
    [
      "a Go entry no program compiles in",
      (w) => (w.registry.go["github.com/x/gone"] = { license: "MIT", files: {} }),
      ["go: github.com/x/gone is registered but compiled into none of the programs (stale)"],
    ],
    [
      "a package without a license file or a fallback",
      (w) => delete w.registry.web.fallback["@tiptap/*"],
      ["web: @tiptap/core 2.0.0 has no license file and no fallback in tools/notices.json"],
    ],
    [
      "a fallback for an expression",
      (w) => (w.pnpm.MIT[0].license = "MIT OR ISC"),
      ['web: @tiptap/core 2.0.0: a fallback takes one SPDX id, not "MIT OR ISC"'],
    ],
    [
      "a bundled entry whose host is gone",
      (w) =>
        w.registry.web.bundled.push({ host: "gone", file: "a.LICENSE.txt", sha256: "0", packages: [], source: "s" }),
      ["web.bundled: gone is in none of the production dependencies (stale)"],
    ],
    [
      "a .LICENSE.txt not registered",
      (w) => (w.files[`${PAD}/umd/pad.min.js.LICENSE.txt`] = "pad.min.js bundles nothing\n"),
      [
        `web.bundled: left-pad 1.3.0: umd/pad.min.js.LICENSE.txt (sha256 ${sha("pad.min.js bundles nothing\n")}) is not registered`,
      ],
    ],
    [
      "an entry by hand its workspace no longer lists",
      (w) => (w.files[WORKSPACE] = JSON.stringify({ devDependencies: {} })),
      ["web.bundled: @tailwindcss/typography is no longer in web/apps/web devDependencies (stale)"],
    ],
    [
      "a replaced module (=>)",
      (w) => {
        const [program] = w.programs;
        program.versionM = program.versionM.replace("h1:a=\n", "h1:a=\n\t=>\tgithub.com/fork/a\tv1.0.1\th1:f=\n");
      },
      [`${PROGRAM}: github.com/x/a is replaced (=> github.com/fork/a v1.0.1); notices reads the module cache only`],
    ],
    [
      "a toolchain other than go env GOVERSION",
      (w) => (w.goversion = "go1.27.2"),
      [`${PROGRAM}: built by go1.27.1, but go env GOVERSION is go1.27.2`],
    ],
    [
      "an expression with one id uncovered: victory-vendor's MIT half",
      (w) => {
        delete w.registry.web.covers["victory-vendor"].MIT;
        delete w.registry.web.fallback["victory-vendor"];
      },
      ['web: victory-vendor 36.9.2: no printed text covers MIT of "MIT AND ISC"'],
    ],
    [
      "an expression with one id uncovered: a header-only Apache-2.0 without its pointer",
      (w) => delete w.registry.go["go.yaml.in/y"].texts,
      ['go: go.yaml.in/y v3.0.5: no printed text covers Apache-2.0 of "MIT AND Apache-2.0"'],
    ],
    [
      "covers naming a file not printed",
      (w) => (w.registry.go["github.com/x/b"].covers["BSD-3-Clause"] = ["internal/gone/LICENSE"]),
      ["go: github.com/x/b v1.1.0: BSD-3-Clause is to be covered by internal/gone/LICENSE, which is not printed"],
    ],
    [
      "RapiDoc's flow build left unregistered (ruling ①)",
      (w) => w.registry.web.bundled.splice(1, 1),
      [
        `web.bundled: rapidoc 15.0.0: dist/rapidoc-flow-min.js.LICENSE.txt (sha256 ${sha(TEXT.flow)}) is not registered`,
      ],
    ],
  ],
  // the clean world's output: none of these (spec §2.6 item 6), and each text the times given (ruling ②; the fallbacks)
  output: {
    absent: ["/Users/", "/home/", CACHE, GOROOT, REPO],
    counts: [
      [APACHE, 1],
      ['The full text of Apache-2.0 is under "Standard license texts" at the end.', 2],
      ["Copyright (c) the sample's authors", 1],
      ["Copyright (c) the vendor", 1],
    ],
  },
};
