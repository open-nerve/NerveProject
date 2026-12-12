// The third-party notices samples' small world (M8 P7a spec §2.6): a toolchain, four Go modules (one with a nested
// license file, two whose Apache-2.0 is a header only), four web packages (a fallback, a deeper license file, RapiDoc's
// two bundled lists) and one by hand, with absolute paths as a runner and a Mac give them, and the file system port
// tools/notices-read.mjs reads it through. tools/notices-samples.mjs changes it one way at a time; the two were one file
// until the whole-branch review's world cases (I3) took it past 400 lines.
import crypto from "node:crypto";

export const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");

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

export const CACHE = "/home/runner/go/pkg/mod";
export const GOROOT = "/home/runner/go/sdk";
export const REPO = "/Users/someone/nerve";
export const PROGRAM = "dist/nerve_0.0.0_linux_amd64/nerve";
export const at = (name, version) =>
  `${REPO}/node_modules/.pnpm/${name.replace("/", "+")}@${version}/node_modules/${name}`;
export const manifest = (name, version, license) => JSON.stringify({ name, version, license });
export const TEXT = {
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
export const APACHE = "THE FULL TEXT OF APACHE-2.0\n";
export const WORKSPACE = `${REPO}/web/apps/web/package.json`;

export const WORLD = {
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
