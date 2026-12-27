// The web app's layers (v0 design 7.8): fails when a file of web/apps/web imports what its layer may not know (LAYERS),
// or a directory of shared components imports a feature's (SHARED), type imports included. LAYERS and SHARED are the
// rules themselves; there is no list of exceptions: what a layer needs from one above it moves down.
// An import is read as the app's files write it: a static import or export from a string, on lines of its own, and an
// import("…"); its place is by the path alone, @/ or relative. Tests and their stand-ins (*.test.*, fake-*,
// *.fixture.ts) import what they check, whatever its layer. Cycles are oxlint's (import/no-cycle in .oxlintrc.json).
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

/** The paths the app's tsconfig.json names, the longest first. */
const ALIASES = [
  ["@/app/", "app/"],
  ["@/helpers/", "helpers/"],
  ["@/styles/", "styles/"],
  ["@/", "core/"],
];

// Files with a line of theirs, and whether the rules refuse it: each way of reading an import and each rule has a sample
// that fails once the tool takes it otherwise.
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
  ],
  miss: [
    ["core/lib/today.ts", 'import { apiFor } from "./auth/api-client";'],
    ["core/lib/today.ts", 'import { COVERS } from "@/helpers/covers";'],
    ["core/services/user.service.ts", 'import { unwrap } from "@/lib/api-error";'],
    ["core/store/theme.store.ts", 'import { UserService } from "@/services/user.service";'],
    ["core/hooks/editor/use-images.ts", 'import { useUser } from "../store/user";'],
    ["core/hooks/use-drop.ts", 'import { ALL } from "@/store/drops";'],
    ["core/components/cycles/form.tsx", 'import type { ICycle } from "@/store/cycles";'],
    ["core/components/cycles/form.tsx", 'import {\n  type ICycle,\n  type IModule,\n} from "@/store/cycles";'],
    ["core/components/cycles/form.tsx", 'type Store = import("@/store/cycles").CycleStore;'],
    ["core/components/cycles/form.tsx", 'import { IssueList } from "@/components/issues/list";'],
    ["core/components/cycles/form.tsx", 'import empty from "@/app/assets/empty-state/cycle.svg?url";'],
    ["core/components/common/logo.tsx", 'import { Button } from "../ui/button";'],
    ["core/components/common/logo.tsx", ' * import { CycleForm } from "../cycles/form";'],
    ["core/layouts/wrappers/store-wrapper.tsx", 'import { Logo } from "@/components/common/logo";'],
    ["app/page.tsx", 'import StoreWrapper from "@/layouts/wrappers/store-wrapper";'],
  ],
};

function fail(message) {
  console.error(`web-layers: ${message}`);
  process.exit(1);
}

/** The layer of a path of the app, helpers/ being lib's; none for what is no layer's: a style, a picture. */
function layerOf(file) {
  const [top, second] = file.split("/");
  if (top === "helpers") return "lib";
  if (top === "app") return second === "assets" ? undefined : "app";
  return top === "core" ? second : undefined;
}

/** The directory of core/components a path is under. */
const componentsOf = (file) => /^core\/components\/([^/]+)/.exec(file)?.[1];

/** The path a specifier names, from the app's folder; none for a package. */
function targetOf(file, specifier) {
  if (specifier.startsWith(".")) return path.posix.join(path.posix.dirname(file), specifier);
  const [alias, folder] = ALIASES.find(([prefix]) => specifier.startsWith(prefix)) ?? [];
  return alias && folder + specifier.slice(alias.length);
}

/** A text's imports: each one's specifier, where it is, and whether it takes types alone. */
function* importsOf(text) {
  for (const { 1: type, 2: names, 3: specifier, index } of text.matchAll(
    /^(?:import|export)\s+(type\s+(?!from\b))?(?:([^"';]*?)\s*\bfrom\s+)?"([^"]+)"/gm
  )) {
    const listed = /^\{([^}]*)\}$/.exec(names?.trim() ?? "")?.[1].split(",");
    const named = listed?.map((name) => name.trim()).filter(Boolean);
    yield { specifier, index, type: !!type || (!!named?.length && named.every((name) => name.startsWith("type "))) };
  }
  // a type's import("…").Name, whose names have a capital, unlike a promise's then
  for (const { 1: query, 2: specifier, 3: name, index } of text.matchAll(
    /(\btypeof\s+)?\bimport\(\s*"([^"]+)"\s*\)(\.[A-Z])?/g
  ))
    yield { specifier, index, type: !!query || !!name };
}

/** Why each of a file's imports that the rules refuse is refused. */
function refusals(file, text) {
  const layer = layerOf(file);
  if (!Object.hasOwn(LAYERS, layer))
    return [`${file}: ${layer} is no layer; name it in LAYERS, or put the file in one`];
  const { values, types } = LAYERS[layer];
  const shared = SHARED.includes(componentsOf(file));
  const refused = [];
  for (const { specifier, index, type } of importsOf(text)) {
    const target = targetOf(file, specifier);
    const from = target && layerOf(target);
    if (!from) continue;
    const at = `${file}:${text.slice(0, index).split("\n").length}  "${specifier}"`;
    if (from !== layer && !values.includes(from) && !(type && types.includes(from)))
      refused.push(`${at}: ${layer} may not import ${types.includes(from) ? "a value from" : "from"} ${from}`);
    const directory = componentsOf(target);
    if (shared && directory && !SHARED.includes(directory))
      refused.push(`${at}: components/${componentsOf(file)} is shared, and may not know components/${directory}`);
  }
  return refused;
}

for (const [file, text] of SAMPLES.hit)
  if (refusals(file, text).length === 0) fail(`does not refuse its hit sample of ${file}: ${text}`);
for (const [file, text] of SAMPLES.miss)
  if (refusals(file, text).length > 0) fail(`refuses its miss sample of ${file}: ${text}`);

const files = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "app", "core", "helpers"],
  {
    cwd: path.join(ROOT, APP),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }
)
  .split("\0")
  .filter((file) => /\.tsx?$/.test(file) && !/(?:^|\/)fake-|\.test\.|\.fixture\.ts$/.test(file))
  .filter((file) => fs.existsSync(path.join(ROOT, APP, file)));
const gone = [
  ...Object.keys(LAYERS).filter((layer) => !files.some((file) => layerOf(file) === layer)),
  ...SHARED.filter((directory) => !files.some((file) => componentsOf(file) === directory)),
];
if (gone.length > 0) fail(`LAYERS or SHARED names what is not there: ${gone.join(", ")}`);

const refused = files.flatMap((file) => refusals(file, fs.readFileSync(path.join(ROOT, APP, file), "utf8")));
if (refused.length > 0) {
  console.error(refused.join("\n"));
  fail(`${refused.length} imports against the layers of ${APP} (LAYERS and SHARED in tools/web-layers.mjs)`);
}
console.log(`web-layers: ${files.length} files, each importing from its own layer and those below it.`);
