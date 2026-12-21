// The third-party notices' samples (M8 P7a spec §2.6), checked before anything else and kept apart from the tool
// (as tools/parity-samples.mjs): the SPDX judgment (ten), the license file names (four: the controller's ruling ③
// after T2, a docs page such as website/docs/license.mdx is none), the module cache's escaping (two), and the small
// world of tools/notices-world.mjs read and judged clean, then changed one way at a time: the registry's ten and
// go version -m's two (spec §2.6), the RapiDoc flow build left unregistered (ruling ①), a license id no printed text
// covers (victory-vendor's MIT half, a header-only Apache-2.0 without its pointer) and a "covers" naming a file not
// printed (the controller's ruling after T6, spec §2.6 item 5); and, after the whole-branch review (I3), a license
// outside the table at each of the five places judge() applies it (a web package, a Go module, the standard library, a
// package a bundled file lists, the entry by hand) and each other check of what was read that no sample held (a file
// registered but not found, a module without license files, the two stale web entries, pnpm's name and version against
// the package's own, go list and go version -m against each other, the standard texts, fallback texts and covers); and,
// after P7a's limited re-review (R4; M8 P7c spec §2.3), the five places no sample reached: the cover() of the entry by
// hand and of the standard library, go version -m without GOOS, a standard text not in tools/notices-texts/ and a
// "fallback" in covers for a package without a fallback; and the four gaps of M8 P7c spec §2.4: one id covered by files
// not (only) at the root, the <copyright> placeholder, the registry's shape (registryProblems) and the build inputs.
// Its output holds no absolute path, the full Apache-2.0 text once, for the two modules that point to it (ruling ②),
// and each fallback's copyright line once.
import { APACHE, CACHE, GOROOT, PROGRAM, REPO, TEXT, WORKSPACE, WORLD, at, manifest, sha } from "./notices-world.mjs";

const PAD = at("left-pad", "1.3.0");
const TYPOGRAPHY = at("@tailwindcss/typography", "0.5.19");
// a license outside WORLD.registry.allowed, and the problem judge() names for it (spec §2.6 item 5)
const OUT = "GPL-3.0-only";
const notAllowed = (who) => `${who}: "${OUT}" is not allowed (${OUT} not in the table)`;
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
    // the whole-branch review's I3: a license outside the table at each place judge() applies it
    ["a web package's license not allowed", (w) => (w.pnpm.MIT[1].license = OUT), [notAllowed("web: left-pad 1.3.0")]],
    [
      "a Go module's license not allowed",
      (w) => (w.registry.go["github.com/x/a"].license = OUT),
      [notAllowed("go: github.com/x/a v1.0.0")],
    ],
    [
      "the standard library's license not allowed",
      (w) => (w.registry.std.license = OUT),
      [notAllowed("go: the standard library go1.27.1")],
    ],
    [
      "a license not allowed in a bundled file's list",
      (w) => (w.registry.web.bundled[0].packages[0].license = OUT),
      [notAllowed("web.bundled: lit 3.3.3 (in rapidoc)")],
    ],
    [
      "the entry by hand's license not allowed",
      (w) => (w.files[`${TYPOGRAPHY}/package.json`] = manifest("@tailwindcss/typography", "0.5.19", OUT)),
      [notAllowed("web.bundled: @tailwindcss/typography 0.5.19")],
    ],
    // ... and each other check of what was read
    [
      "a license file registered but not found",
      (w) => (w.registry.go["github.com/x/a"].files.COPYING = sha("a: copying\n")),
      ["go: github.com/x/a v1.0.0: COPYING is registered but not found"],
    ],
    [
      "the standard library's license text changed",
      (w) => (w.files[`${GOROOT}/LICENSE`] = "the Go standard library, changed\n"),
      [
        `go: the standard library go1.27.1: LICENSE has sha256 ${sha("the Go standard library, changed\n")}, registered ${sha(TEXT.go)}`,
      ],
    ],
    [
      "a module without license files",
      (w) => delete w.files[`${CACHE}/github.com/x/a@v1.0.0/LICENSE`],
      [
        "go: github.com/x/a v1.0.0 has no license file",
        "go: github.com/x/a v1.0.0: LICENSE is registered but not found",
        'go: github.com/x/a v1.0.0: no printed text covers MIT of "MIT"',
      ],
    ],
    [
      "a standard text outside the module's license",
      (w) => (w.registry.go["github.com/x/a"].texts = ["Apache-2.0"]),
      ["go: github.com/x/a v1.0.0: its standard text Apache-2.0 is not in tools/notices-texts/ or not in its license"],
    ],
    [
      "a fallback without its standard text",
      (w) => (w.pnpm.MIT[0].license = "ISC"),
      ["web: @tiptap/core 2.0.0: its fallback has no text tools/notices-texts/ISC.txt"],
    ],
    [
      "a fallback that serves no package",
      (w) => (w.registry.web.fallback["gone-pad"] = "Copyright (c) nobody"),
      ["web.fallback: gone-pad serves no package (stale)"],
    ],
    [
      "covers for a package that is not a production dependency",
      (w) => (w.registry.web.covers["gone-pad"] = { MIT: ["LICENSE"] }),
      ["web.covers: gone-pad is in none of the production dependencies (stale)"],
    ],
    [
      "covers naming a license outside the expression",
      (w) => (w.registry.go["github.com/x/b"].covers.MIT = ["LICENSE.txt"]),
      ['go: github.com/x/b v1.1.0: covers names MIT, which "Apache-2.0 AND BSD-3-Clause" does not hold'],
    ],
    [
      "a bundled file listing a package of two licenses, which it covers by no registered text",
      (w) => (w.registry.web.bundled[0].packages[0].license = "MIT AND BSD-3-Clause"),
      [
        'web.bundled: lit 3.3.3 (in rapidoc): no printed text covers MIT of "MIT AND BSD-3-Clause"',
        'web.bundled: lit 3.3.3 (in rapidoc): no printed text covers BSD-3-Clause of "MIT AND BSD-3-Clause"',
      ],
    ],
    [
      "the entry by hand's license text changed",
      (w) => (w.files[`${TYPOGRAPHY}/LICENSE`] = "typography: MIT, changed\n"),
      [
        `web.bundled: @tailwindcss/typography 0.5.19: LICENSE has sha256 ${sha("typography: MIT, changed\n")}, registered ${sha(TEXT.typography)}`,
      ],
    ],
    [
      "pnpm's version not the package's own",
      (w) => (w.pnpm.MIT[1].versions = ["1.3.1"]),
      ["web: pnpm lists left-pad 1.3.1 where left-pad 1.3.0 is"],
    ],
    [
      "pnpm's name not the package's own",
      (w) => (w.files[`${PAD}/package.json`] = manifest("right-pad", "1.3.0", "MIT")),
      ["web: pnpm lists left-pad 1.3.0 where right-pad 1.3.0 is"],
    ],
    [
      "go list compiling in a module go version -m does not list",
      (w) => (w.programs[0].list += `${CACHE}/github.com/x/c@v1.0.0\tgithub.com/x/c\n`),
      [`${PROGRAM}: go list compiles in github.com/x/c, which go version -m does not list`],
    ],
    [
      "a package outside its module's root in the module cache",
      (w) => (w.programs[0].list += `${REPO}/vendor/github.com/x/a\tgithub.com/x/a\n`),
      [`${PROGRAM}: a package of github.com/x/a v1.0.0 is not in the module cache`],
    ],
    [
      "go version -m listing a module go list compiles none of",
      (w) => (w.programs[0].list = w.programs[0].list.replace(`${CACHE}/go.yaml.in/y@v3.0.5\tgo.yaml.in/y\n`, "")),
      [
        `${PROGRAM}: go version -m lists go.yaml.in/y, but go list compiles in none of its packages`,
        "go: go.yaml.in/y is registered but compiled into none of the programs (stale)",
      ],
    ],
    [
      "go version -m without GOARCH",
      (w) => (w.programs[0].versionM = w.programs[0].versionM.replace("\tbuild\tGOARCH=amd64\n", "")),
      [`${PROGRAM}: no GOOS or GOARCH`],
    ],
    // M8 P7c spec §2.3 (P7a's limited re-review R4): the five places of judge() no sample above reaches
    [
      "the entry by hand of two licenses with one license file",
      (w) => (w.files[`${TYPOGRAPHY}/package.json`] = manifest("@tailwindcss/typography", "0.5.19", "MIT AND ISC")),
      [
        'web.bundled: @tailwindcss/typography 0.5.19: no printed text covers MIT of "MIT AND ISC"',
        'web.bundled: @tailwindcss/typography 0.5.19: no printed text covers ISC of "MIT AND ISC"',
      ],
    ],
    [
      "the standard library's license of two ids with one license file",
      (w) => (w.registry.std.license = "BSD-3-Clause AND MIT"),
      [
        'go: the standard library go1.27.1: no printed text covers BSD-3-Clause of "BSD-3-Clause AND MIT"',
        'go: the standard library go1.27.1: no printed text covers MIT of "BSD-3-Clause AND MIT"',
      ],
    ],
    [
      "go version -m without GOOS",
      (w) => (w.programs[0].versionM = w.programs[0].versionM.replace("\tbuild\tGOOS=linux\n", "")),
      [`${PROGRAM}: no GOOS or GOARCH`],
    ],
    [
      "a Go entry's standard text missing from tools/notices-texts/",
      (w) => delete w.texts["Apache-2.0"],
      [
        "go: github.com/Up/h v0.1.0: its standard text Apache-2.0 is not in tools/notices-texts/ or not in its license",
        "go: go.yaml.in/y v3.0.5: its standard text Apache-2.0 is not in tools/notices-texts/ or not in its license",
      ],
    ],
    [
      'covers giving an id to "fallback" for a package without a fallback',
      (w) => delete w.registry.web.fallback["victory-vendor"],
      ["web: victory-vendor 36.9.2: MIT is to be covered by fallback, which is not printed"],
    ],
    // M8 P7c spec §2.4 item 1: one id whose files printed are only NOTICE, only deeper ones, or the root's while another
    // lies deeper — covered only by what web.covers names (the clean world registers the three)
    ...[
      ["only-notice", "only NOTICE at its root", "Apache-2.0"],
      ["deep-only", "license files only deeper", "MIT"],
      ["with-vendor", "a root license and another deeper", "MIT"],
    ].map(([name, what, id]) => [
      `a package with ${what}, not in web.covers`,
      (w) => delete w.registry.web.covers[name],
      [
        `web: ${name} 1.0.0: its license files are not at its root (or only NOTICE is): web.covers must name what covers ${id}`,
      ],
    ]),
    // ... item 2: a fallback's text holds <copyright> once; a Go entry's standard text none
    [
      "a fallback whose text has no <copyright>",
      (w) => (w.pnpm.MIT[0].license = "Apache-2.0"),
      [
        "web: @tiptap/core 2.0.0: its fallback text tools/notices-texts/Apache-2.0.txt holds <copyright> 0 times, not once",
      ],
    ],
    [
      "a Go entry's standard text with <copyright>",
      (w) => (w.registry.go["github.com/x/a"].texts = ["MIT"]),
      [
        "go: github.com/x/a v1.0.0: its standard text tools/notices-texts/MIT.txt holds <copyright>, which nothing fills",
      ],
    ],
    // ... item 4: a build input is printed
    [
      "a build input in neither the production dependencies nor web.bundled",
      (w) => w.pnpm.MIT.splice(1, 1),
      ["web.inputs: left-pad is a build input but in neither the production dependencies nor web.bundled"],
    ],
  ],
  // [what, the change, the problems registryProblems() names]: the registry's shape (M8 P7c spec §2.4 item 3)
  registry: [
    [
      "a fallback's copyright line empty",
      (w) => (w.registry.web.fallback["@tiptap/*"] = ""),
      ["web.fallback.@tiptap/*"],
    ],
    ...["name", "version", "license"].map((key) => [
      `a package a bundled file lists without its ${key}`,
      (w) => delete w.registry.web.bundled[0].packages[0][key],
      ["web.bundled rapidoc dist/rapidoc-min.js.LICENSE.txt packages[0]"],
    ]),
    ["web.inputs not a list of names", (w) => (w.registry.web.inputs = "left-pad"), ["web.inputs"]],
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
