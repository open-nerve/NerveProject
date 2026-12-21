// The samples of tools/propel-source.mjs (M8 P7c spec §2.9, re-123 I1, re-124 m5), kept apart from the tool as
// tools/deploy-docs-samples.mjs is. They are in-memory files, not the repository's: WORLD is a small installed package
// ("pkg/": package.json, LICENSE and dist/ with a mapped module, two maps sharing a source, an entry module and its
// types without a map, a .d.ts re-export without a .js, the hand-written file's declaration and two Tailwind source
// CSS files), the third_party directory restored from it ("tpp/") and the lock file's entry ("lock"), which the tool
// must judge clean. Each sample is WORLD with edits and the problem it must give (the start of one of the tool's
// lines), or null for none. An edit is change(file, old, new) with the old text exactly once in that file (a moved
// anchor fails loudly), put(file, text) for a new file, or drop(file). Spec §2.9's eleven are here, with one failing
// sample for each other clause (④, the integrity, two maps that differ, a source outside src/, a root entry missing)
// and one more that passes. Fix round C (the whole-branch review's M4: ⑤ collects by default) adds seven that fail
// (a .mjs, a font and a JSON file without a map, a .js whose map lacks a source's content or names none, a source no
// map carries: the review's two shapes; a source that is not a string) and one that passes (a .mjs, its map complete).
// Fix round E (the limited re-review's O4) adds one: a .map whose file is not in dist/ is a file like any other.
import crypto from "node:crypto";

const map = (file, sources, contents) => JSON.stringify({ version: 3, file, sources, sourcesContent: contents });
const sha256 = (text) => crypto.createHash("sha256").update(text).digest("hex");

const PACKAGE = '{\n  "name": "@makeplane/propel",\n  "version": "0.3.0",\n  "license": "AGPL-3.0-only"\n}\n';
const LICENSE = "GNU AFFERO GENERAL PUBLIC LICENSE\nVersion 3, 19 November 2007\n";
const INTEGRITY = "sha512-c2FtcGxlcyBvZiB0b29scy9wcm9wZWwtc291cmNlLm1qcw==";
const BUTTON = 'import { cn } from "../../internal/cn";\n\nexport function Button() {\n  return cn("a", "b");\n}\n';
const CN = 'export const cn = (...names: string[]) => names.join(" ");\n';
const HAND = "export type Size = { size: 'sm' | 'md' };\n";
const ENTRY = 'export { Button } from "./button.js";\n';
const TYPES = 'export { type ButtonProps } from "./button.js";\n';
const PROPEL_CSS = '/* Tailwind v4 source CSS */\n@import "./variables.css";\n';
const VARIABLES_CSS = ":root {\n  --radius: 4px;\n}\n";
const BUTTON_MAP = map(
  "button.js",
  ["../../../src/components/button/button.tsx", "../../../src/internal/cn.ts"],
  [BUTTON, CN]
);

export const WORLD = {
  "pkg/package.json": PACKAGE,
  "pkg/LICENSE": LICENSE,
  "pkg/dist/components/button/button.js": 'import { cn } from "../../internal/cn.js";\n',
  "pkg/dist/components/button/button.js.map": BUTTON_MAP,
  "pkg/dist/components/button/button.d.ts": "export declare function Button(): string;\n",
  "pkg/dist/components/button/button.d.ts.map": map(
    "button.d.ts",
    ["../../../src/components/button/button.tsx"],
    [null]
  ),
  "pkg/dist/components/button/index.js": ENTRY,
  "pkg/dist/components/button/index.d.ts": ENTRY,
  "pkg/dist/components/button/button-types.d.ts": TYPES,
  "pkg/dist/internal/cn.js": "export const cn = (...n) => n.join(' ');\n",
  "pkg/dist/internal/cn.js.map": map("cn.js", ["../../src/internal/cn.ts"], [CN]),
  "pkg/dist/internal/variant-props.d.ts": HAND,
  "pkg/dist/internal/variant-props.d.ts.map": map(
    "variant-props.d.ts",
    ["../../src/internal/variant-props.ts"],
    [null]
  ),
  "pkg/dist/styles/propel.css": PROPEL_CSS,
  "pkg/dist/styles/variables.css": VARIABLES_CSS,
  lock: `packages:\n\n  '@makeplane/propel@0.3.0':\n    resolution: {integrity: ${INTEGRITY}}\n`,
  "tpp/LICENSE": LICENSE,
  "tpp/package.json": PACKAGE,
  "tpp/README.md": [
    "# propel 0.3.0",
    "",
    `- integrity: \`${INTEGRITY}\``,
    `- \`src/internal/variant-props.ts\` (hand-written): sha256 \`${sha256(HAND)}\``,
    "",
  ].join("\n"),
  "tpp/src/components/button/button.tsx": BUTTON,
  "tpp/src/internal/cn.ts": CN,
  "tpp/src/internal/variant-props.ts": HAND,
  "tpp/dist-unmapped/components/button/index.js": ENTRY,
  "tpp/dist-unmapped/components/button/index.d.ts": ENTRY,
  "tpp/dist-unmapped/components/button/button-types.d.ts": TYPES,
  "tpp/dist-unmapped/styles/propel.css": PROPEL_CSS,
  "tpp/dist-unmapped/styles/variables.css": VARIABLES_CSS,
};

const change = (file, old, text) => ({ file, old, text });
const put = (file, text) => ({ file, text });
const drop = (file) => ({ file, drop: true });
const pass = (name, ...edits) => ({ name, edits, want: null });
const fail = (name, want, ...edits) => ({ name, edits, want });

export const SAMPLES = [
  // ①: name and version, LICENSE and package.json byte for byte, the lock file's integrity in README.md
  fail(
    "the package moves to 0.3.1 while the directory stays 0.3.0",
    "package.json: version is 0.3.1 in the installed package, 0.3.0 here",
    change("pkg/package.json", '"version": "0.3.0"', '"version": "0.3.1"')
  ),
  fail(
    "LICENSE one byte off",
    "LICENSE: not the installed package's, byte for byte",
    change("tpp/LICENSE", "Version 3", "Version 4")
  ),
  fail(
    "README.md records another integrity",
    "README.md: does not record pnpm-lock.yaml's integrity of @makeplane/propel@0.3.0",
    change("tpp/README.md", INTEGRITY, `${INTEGRITY.slice(0, -3)}A==`)
  ),
  // ②: each source a map carries, byte for byte
  fail(
    "a restored file one byte off",
    "src/components/button/button.tsx: not the content dist/components/button/button.js.map carries",
    change("tpp/src/components/button/button.tsx", 'cn("a", "b")', 'cn("a", "c")')
  ),
  fail("a restored file missing", "src/internal/cn.ts: missing", drop("tpp/src/internal/cn.ts")),
  fail(
    "two maps carry different contents for one source",
    "src/internal/cn.ts: two source maps carry different contents",
    change("pkg/dist/internal/cn.js.map", 'join(\\" \\")', 'join(\\"-\\")')
  ),
  fail(
    "a map carries a source outside src/",
    "src/: dist/internal/cn.js.map carries ../cn.ts, outside src/",
    change("pkg/dist/internal/cn.js.map", '"../../src/internal/cn.ts"', '"../cn.ts"')
  ),
  // ③: nothing else in src/ but the hand-written file, whose sha256 README.md records
  fail(
    "one file more in src/",
    "src/components/button/extra.ts: in no source map and not hand-written",
    put("tpp/src/components/button/extra.ts", "")
  ),
  fail(
    "the hand-written file changed",
    "src/internal/variant-props.ts: its sha256",
    change("tpp/src/internal/variant-props.ts", "'md'", "'lg'")
  ),
  // ④: the hand-written file has no content in any map
  fail(
    "a map now carries the hand-written file's content",
    "src/internal/variant-props.ts: dist/internal/variant-props.d.ts.map now carries its content",
    change(
      "pkg/dist/internal/variant-props.d.ts.map",
      '"sourcesContent":[null]',
      `"sourcesContent":[${JSON.stringify(HAND)}]`
    )
  ),
  // ⑤: the package's files without a source map, exactly and byte for byte
  fail(
    "an entry without a map the directory lacks",
    "dist-unmapped/components/badge/index.js: missing",
    put("pkg/dist/components/badge/index.js", 'export { Badge } from "./badge.js";\n')
  ),
  fail(
    "a CSS file in dist-unmapped/ one byte off",
    "dist-unmapped/styles/variables.css: not the package's dist/styles/variables.css, byte for byte",
    change("tpp/dist-unmapped/styles/variables.css", "4px", "5px")
  ),
  fail(
    "one file more in dist-unmapped/",
    "dist-unmapped/components/button/extra.js: not a file of the package without a source map",
    put("tpp/dist-unmapped/components/button/extra.js", ENTRY)
  ),
  fail(
    "a .d.ts whose source is not restored, missing from dist-unmapped/",
    "dist-unmapped/components/button/button-group.d.ts: missing",
    put("pkg/dist/components/button/button-group.d.ts", TYPES)
  ),
  // ⑤ collects by default (fix round C, the whole-branch review's M4): a file of any other type, a .js whose map
  // lacks a source's content or names none; a source named without content anywhere is reported even once copied
  fail(
    "a .mjs without a map, missing from dist-unmapped/",
    "dist-unmapped/components/button/extra.mjs: missing",
    put("pkg/dist/components/button/extra.mjs", "export const extra = 1;\n")
  ),
  fail(
    "a font, missing from dist-unmapped/",
    "dist-unmapped/fonts/inter.woff2: missing",
    put("pkg/dist/fonts/inter.woff2", "wOF2")
  ),
  fail(
    "a JSON file, missing from dist-unmapped/",
    "dist-unmapped/tokens.json: missing",
    put("pkg/dist/tokens.json", "{}\n")
  ),
  fail(
    "a .js whose map lacks a source's content (another map carries it), missing from dist-unmapped/",
    "dist-unmapped/internal/cn2.js: missing",
    put("pkg/dist/internal/cn2.js", "export const cn2 = 2;\n"),
    put("pkg/dist/internal/cn2.js.map", map("cn2.js", ["../../src/internal/cn.ts"], [null]))
  ),
  fail(
    "a .js whose map names no source, missing from dist-unmapped/",
    "dist-unmapped/internal/none.js: missing",
    put("pkg/dist/internal/none.js", "export const none = 0;\n"),
    put("pkg/dist/internal/none.js.map", map("none.js", [], []))
  ),
  fail(
    "a .js whose map has no sourcesContent, copied to dist-unmapped/: its source is in no map and not hand-written",
    "src/internal/lost.ts: dist/internal/lost.js.map names it without its content",
    put("pkg/dist/internal/lost.js", "export const lost = 1;\n"),
    put(
      "pkg/dist/internal/lost.js.map",
      JSON.stringify({ version: 3, file: "lost.js", sources: ["../../src/internal/lost.ts"] })
    ),
    put("tpp/dist-unmapped/internal/lost.js", "export const lost = 1;\n")
  ),
  // a .map without the file it maps: no source map of this package, it is a file like any other (fix round E, the
  // limited re-review's O4; its L/probes/rereview/ps-more.mjs c2)
  fail(
    "a .map in dist/ that maps no file there (JSON, not a source map), missing from dist-unmapped/",
    "dist-unmapped/data/regions.map: missing",
    put("pkg/dist/data/regions.map", JSON.stringify({ eu: ["de", "fr"] }))
  ),
  fail(
    "a map whose source is not a string",
    "dist/internal/cn.js.map: source 0 is not a string",
    change("pkg/dist/internal/cn.js.map", '"../../src/internal/cn.ts"', "null")
  ),
  // ⑥: the root holds exactly LICENSE, package.json, README.md, src/ and dist-unmapped/
  fail("one file more at the root", "NOTES.md: the root holds only", put("tpp/NOTES.md", "notes\n")),
  fail("README.md missing at the root", "README.md: missing at the root", drop("tpp/README.md")),
  pass(
    "a new module with its map, restored",
    put("pkg/dist/internal/size.js", "export const size = 1;\n"),
    put("pkg/dist/internal/size.js.map", map("size.js", ["../../src/internal/size.ts"], ["export const size = 1;\n"])),
    put("tpp/src/internal/size.ts", "export const size = 1;\n")
  ),
  pass(
    "a .mjs with its map, restored (its map, not its type, gives it a home)",
    put("pkg/dist/internal/size.mjs", "export const size = 1;\n"),
    put(
      "pkg/dist/internal/size.mjs.map",
      map("size.mjs", ["../../src/internal/size.ts"], ["export const size = 1;\n"])
    ),
    put("tpp/src/internal/size.ts", "export const size = 1;\n")
  ),
];
