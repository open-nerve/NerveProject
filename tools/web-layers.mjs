// The web app's layers (v0 design 7.8): fails when a file of web/apps/web imports what its layer may not know (LAYERS),
// when a directory of shared components imports a feature's (SHARED), type imports included, or when a file takes a
// value from the index of a directory it is in, which is for those outside. LAYERS and SHARED are the rules themselves;
// there is no list of exceptions: what a layer needs from one above it moves down.
// An import is read as the app's files write it: a static import or export from a string, at the start of a line, and an
// import("…"); its place is the path it comes to, by @/ or relative. Tests and their stand-ins (*.test.*, fake-*) import
// what they check, whatever its layer. Cycles are oxlint's (import/no-cycle in .oxlintrc.json).
// Like the keyword guard, the tool first checks its reading against its own samples (SAMPLES).
// usage: node tools/web-layers.mjs   (from anywhere)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const APP = "web/apps/web";

/** The layers, the lowest first, and what each may import beside itself: `values`, and `types` for its types alone. */
const LAYERS = {
  lib: { values: [], types: [] },
  services: { values: ["lib"], types: [] },
  store: { values: ["services", "lib"], types: [] },
  hooks: { values: ["store", "services", "lib"], types: [] },
  components: { values: ["hooks", "lib"], types: ["store", "services"] },
  layouts: { values: ["components", "hooks", "lib"], types: ["store", "services"] },
  app: { values: ["layouts", "components", "hooks", "lib"], types: ["store", "services"] },
};

/** The directories of core/components any feature may use, which know none: they import from one another alone. */
const SHARED = [
  "assets",
  "breadcrumbs",
  "comments",
  "common",
  "core",
  "dropdowns",
  "editor",
  "empty-state",
  "icons",
  "rich-filters",
  "ui",
];

/** What any layer may import, being of none: the pictures and the styles. */
const ANYONES = /^(?:app\/assets|styles)\//;

/** The files that are of no layer, which none imports: the app's configuration and the build's plugins at its root. */
const BESIDE = /^(?:[^/]+$|(?:public|scripts|styles)\/)/;

/** Tests and their stand-ins. */
const TESTS = /(?:^|\/)fake-|\.test\./;

/** The paths the app's tsconfig.json names, the longest first. */
const ALIASES = [
  ["@/app/", "app/"],
  ["@/helpers/", "helpers/"],
  ["@/styles/", "styles/"],
  ["@/", "core/"],
];

// Files with a line of theirs, and whether the rules refuse it: each way of reading an import and each rule has a sample
// that fails once the tool takes it otherwise. Theirs is an app of one index, INDEXED's.
const INDEXED = new Set(["core/components/cycles"]);
const SAMPLES = {
  hit: [
    ["core/lib/today.ts", 'import { RootStore } from "@/store/root.store";'],
    ["core/lib/today.ts", 'import type { RootStore } from "@/store/root.store";'],
    ["core/lib/auth/token.ts", 'import { useUser } from "../../hooks/store/user";'],
    ["core/services/user.service.ts", 'export * from "@/store/user";'],
    ["core/store/theme.store.ts", 'import { useUser } from "@/hooks/store/user";'],
    ["core/hooks/use-drop.ts", 'import {\n  A,\n  type B,\n} from "@/components/common/drop";'],
    ["core/hooks/store/use-user.ts", 'const page = () => import("@/components/user");'],
    ["core/components/cycles/form.tsx", 'import { filterKey } from "@/store/cycles";'],
    ["core/components/cycles/form.tsx", 'import { UserService } from "@/services/user.service";'],
    ["core/components/cycles/form.tsx", 'import "@/layouts/wrappers/store-wrapper";'],
    ["core/components/common/logo.tsx", 'import { CycleForm } from "../cycles/form";'],
    ["core/components/common/logo.tsx", 'import type { Cycle } from "@/components/cycles/form";'],
    ["core/layouts/wrappers/store-wrapper.tsx", 'import Page from "@/app/page";'],
    ["app/page.tsx", 'import { inIntake } from "@/store/issue";'],
    ["helpers/covers.ts", 'import { useUser } from "@/hooks/store/user";'],
    ["core/lib/today.ts", 'import { rootStore } from "@/lib/../hooks/store/store-context";'],
    ["core/lib/today.ts", "import { useUser } from '@/hooks/store/user';"],
    ["core/lib/today.ts", 'import { feature } from "../../features/feature";'],
    ["core/lib/today.fixture.ts", 'import { useUser } from "@/hooks/store/user";'],
    ["core/newlayer/today.ts", 'import { clone } from "lodash-es";'],
    ["features/feature.ts", 'import { clone } from "lodash-es";'],
    ["core/components/cycles/form.tsx", 'import { type ICycle } from "@/store/cycles";'],
    ["core/components/cycles/form.tsx", 'import { CycleList } from "@/components/cycles";'],
    ["core/components/cycles/modals/delete.tsx", 'import { CycleList } from "../index";'],
  ],
  miss: [
    ["core/lib/today.ts", 'import { apiFor } from "./auth/api-client";'],
    ["core/lib/today.ts", 'import { COVERS } from "@/helpers/covers";'],
    ["core/services/user.service.ts", 'import { unwrap } from "@/lib/api-error";'],
    ["core/store/theme.store.ts", 'import { UserService } from "@/services/user.service";'],
    ["core/hooks/editor/use-images.ts", 'import { useUser } from "../store/user";'],
    ["core/hooks/use-drop.ts", 'import { ALL } from "@/store/drops";'],
    ["core/components/cycles/form.tsx", 'import type { ICycle } from "@/store/cycles";'],
    ["core/components/cycles/form.tsx", 'type Store = import("@/store/cycles").CycleStore;'],
    ["core/components/cycles/form.tsx", 'import { IssueList } from "@/components/issues/list";'],
    ["core/components/cycles/form.tsx", 'import empty from "@/app/assets/empty-state/cycle.svg?url";'],
    ["core/components/cycles/form.tsx", 'import type { CycleProps } from "@/components/cycles";'],
    ["core/components/issues/list.tsx", 'import { CycleList } from "@/components/cycles";'],
    ["core/components/common/logo.tsx", 'import { Button } from "../ui/button";'],
    ["core/components/common/logo.tsx", ' * import { CycleForm } from "../cycles/form";'],
    ["core/layouts/wrappers/store-wrapper.tsx", 'import { Logo } from "@/components/common/logo";'],
    ["app/page.tsx", 'import StoreWrapper from "@/layouts/wrappers/store-wrapper";'],
    ["app/root.tsx", 'import styles from "@/styles/globals.css?url";'],
    ["core/lib/fake-today.ts", 'import { useUser } from "@/hooks/store/user";'],
    ["core/lib/today.test.ts", 'import { useUser } from "@/hooks/store/user";'],
    ["vite.config.ts", 'import { emojibase } from "./emojibase";'],
  ],
};

function fail(message) {
  console.error(`web-layers: ${message}`);
  process.exit(1);
}

/** The layer of a path of the app, helpers/ being lib's; the name of what is there, where that is no layer. */
function layerOf(file) {
  const [top, second] = file.split("/");
  if (top === "helpers") return "lib";
  return top === "core" ? second : top;
}

/** The directory of core/components a path is under. */
const componentsOf = (file) => /^core\/components\/([^/]+)/.exec(file)?.[1];

/** The path a specifier names, from the app's folder; none for a package. */
function targetOf(file, specifier) {
  if (specifier.startsWith(".")) return path.posix.join(path.posix.dirname(file), specifier);
  const [alias, folder] = ALIASES.find(([prefix]) => specifier.startsWith(prefix)) ?? [];
  return alias && path.posix.join(folder, specifier.slice(alias.length));
}

/**
 * A text's imports: each one's specifier, where it is, and whether it is of types alone, which leaves nothing at runtime.
 * import { type A } is not: its module is still loaded, and oxlint refuses it (typescript/no-import-type-side-effects).
 */
function* importsOf(text) {
  for (const { 1: type, 2: specifier, index } of text.matchAll(
    /^(?:import|export)\s+(type\s+(?!from\b))?(?:[^"';]*?\s*\bfrom\s+)?["']([^"']+)["']/gm
  ))
    yield { specifier, index, type: !!type };
  // a type's import("…").Name, whose names have a capital, unlike a promise's then
  for (const { 1: query, 2: specifier, 3: name, index } of text.matchAll(
    /(\btypeof\s+)?\bimport\(\s*["']([^"']+)["']\s*\)(\.[A-Z])?/g
  ))
    yield { specifier, index, type: !!query || !!name };
}

/** Why a file's imports are refused, each that is; indexed, the directories with an index. */
function refusals(file, text, indexed) {
  if (BESIDE.test(file) || TESTS.test(file)) return [];
  const layer = layerOf(file);
  if (!Object.hasOwn(LAYERS, layer))
    return [`${file}: ${layer} is no layer; name it in LAYERS, or put the file in one`];
  const { values, types } = LAYERS[layer];
  const shared = SHARED.includes(componentsOf(file));
  const refused = [];
  for (const { specifier, index, type } of importsOf(text)) {
    const target = targetOf(file, specifier);
    if (!target || ANYONES.test(target)) continue;
    const from = layerOf(target);
    const at = `${file}:${text.slice(0, index).split("\n").length}  "${specifier}"`;
    if (from !== layer && !values.includes(from) && !(type && types.includes(from)))
      refused.push(`${at}: ${layer} may not import ${types.includes(from) ? "a value from" : "from"} ${from}`);
    const directory = componentsOf(target);
    if (shared && directory && !SHARED.includes(directory))
      refused.push(`${at}: components/${componentsOf(file)} is shared, and may not know components/${directory}`);
    const folder = target.replace(/\/index$/, "");
    if (!type && indexed.has(folder) && file.startsWith(`${folder}/`))
      refused.push(`${at}: the index of a directory the file is in; import the file that has it`);
  }
  return refused;
}

for (const [file, text] of SAMPLES.hit)
  if (refusals(file, text, INDEXED).length === 0) fail(`does not refuse its hit sample of ${file}: ${text}`);
for (const [file, text] of SAMPLES.miss)
  if (refusals(file, text, INDEXED).length > 0) fail(`refuses its miss sample of ${file}: ${text}`);

const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
  cwd: path.join(ROOT, APP),
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
})
  .split("\0")
  .filter((file) => /\.[cm]?[jt]sx?$/.test(file) && !BESIDE.test(file) && !TESTS.test(file))
  .filter((file) => fs.existsSync(path.join(ROOT, APP, file)));
const indexed = new Set(files.filter((file) => /\/index\.tsx?$/.test(file)).map((file) => path.posix.dirname(file)));
const gone = [
  ...Object.keys(LAYERS).filter((layer) => !files.some((file) => layerOf(file) === layer)),
  ...SHARED.filter((directory) => !files.some((file) => componentsOf(file) === directory)),
];
if (gone.length > 0) fail(`LAYERS or SHARED names what is not there: ${gone.join(", ")}`);

const refused = files.flatMap((file) => refusals(file, fs.readFileSync(path.join(ROOT, APP, file), "utf8"), indexed));
if (refused.length > 0) {
  console.error(refused.join("\n"));
  fail(`${refused.length} imports against the layers of ${APP} (LAYERS and SHARED in tools/web-layers.mjs)`);
}
console.log(`web-layers: ${files.length} files, each importing from its own layer and those below it.`);
