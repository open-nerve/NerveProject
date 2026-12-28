// What oxlint's no-restricted-imports (.oxlintrc.json) lets through: fails where a file of web/ that the rule holds
// - turns it off for an import that EXCEPTIONS does not name. The list may only get shorter: one that is there no more
//   fails too;
// - imports what the rule refuses by an import("…"), which oxlint does not look at.
// Which files the rule holds and what it refuses are read from .oxlintrc.json. An import("…") takes all of a module, so
// that one of which the rule refuses some names is refused whole: import those it has by name.
// Like the keyword guard, the tool first checks its reading against its own samples (SAMPLES).
// usage: node tools/import-rules.mjs   (from anywhere)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const RULE = "no-restricted-imports";

/** Why the rule is off for an import, and where. Each place says it of its own, too. */
const EXCEPTIONS = {
  "wraps it for the others": {
    "@headlessui/react": [
      "web/packages/ui/src/dropdowns/custom-menu.tsx",
      "web/packages/ui/src/dropdowns/custom-search-select.tsx",
      "web/packages/ui/src/dropdowns/custom-select.tsx",
      "web/packages/ui/src/modals/modal-core.tsx",
      "web/packages/ui/src/popovers/popover.tsx",
    ],
    swr: ["web/apps/web/app/provider.tsx", "web/apps/web/core/lib/use-session-swr.ts"],
  },
  "is of no session, or the same for every one": {
    swr: [
      "web/apps/web/core/hooks/use-invitation-preview.ts",
      "web/apps/web/core/hooks/use-timezone.tsx",
      "web/apps/web/core/layouts/wrappers/instance-wrapper.tsx",
    ],
  },
  "does what @nerve/ui's does not": {
    "@headlessui/react": [
      // many picks, and one made on the way
      "web/apps/web/core/components/issues/select/base.tsx",
      // links inside the entries
      "web/apps/web/core/components/workspace/sidebar/dropdown-item.tsx",
      "web/apps/web/core/components/workspace/sidebar/workspace-menu-root.tsx",
      // keeps within the page by modifiers of its own
      "web/apps/web/core/components/common/filter-menu/dropdown.tsx",
      // a picture over the whole window
      "web/packages/editor/src/extensions/custom-image/components/toolbar/full-screen/modal.tsx",
    ],
  },
  "has a look of its own, to retire": {
    "@headlessui/react": [
      "web/apps/web/core/components/issues/issue-layouts/calendar/dropdowns/months-dropdown.tsx",
      "web/apps/web/core/components/issues/issue-layouts/calendar/dropdowns/options-dropdown.tsx",
      "web/apps/web/core/components/onboarding/switch-account-dropdown.tsx",
    ],
    "@nerve/propel/tooltip": [
      "web/packages/editor/src/components/links/link-preview.tsx",
      "web/packages/editor/src/extensions/code/code-block-node-view.tsx",
      "web/packages/editor/src/extensions/custom-image/components/toolbar/alignment.tsx",
      "web/packages/editor/src/extensions/custom-image/components/toolbar/full-screen/root.tsx",
      "web/packages/ui/src/breadcrumbs/breadcrumbs.tsx",
      "web/packages/ui/src/breadcrumbs/navigation-search-dropdown.tsx",
      "web/packages/ui/src/dropdowns/custom-search-select.tsx",
    ],
  },
};

const exempt = (specifier) => `// oxlint-disable-next-line ${RULE} -- why\nimport { Menu } from "${specifier}";`;
/** A text, and what is said of it: the module of each exception, and of each import("…") that is refused. */
const SAMPLES = [
  [exempt("@headlessui/react"), ["exception @headlessui/react"]],
  [`// eslint-disable-next-line ${RULE}\nimport {\n  A,\n} from 'swr';`, ["exception swr"]],
  [`// oxlint-disable-next-line no-console, eslint/${RULE} -- why\nexport * from "swr";`, ["exception swr"]],
  [`/* oxlint-disable ${RULE} */\nimport useSWR from "swr";`, ["exception of the whole file"]],
  ["/* oxlint-disable */", ["exception of the whole file"]],
  ["// oxlint-disable-next-line\nimport useSWR from 'swr';", ["exception swr"]],
  [`import useSWR from "swr"; // oxlint-disable-line ${RULE}`, ["exception of the whole file"]],
  ["// oxlint-disable-next-line no-console -- why\nconsole.log(1);", []],
  ["/* oxlint-disable no-await-in-loop -- in turn */", []],
  ['const ui = await import("@headlessui/react");', ["import @headlessui/react"]],
  ["lazy(() => import(\n  '@makeplane/propel/components/button'\n))", ["import @makeplane/propel/components/button"]],
  ['import("@makeplane/propel")', ["import @makeplane/propel"]],
  ['import("@/lib/fake-session-swr")', ["import @/lib/fake-session-swr"]],
  ['import("@makeplane/propel/components/tooltip")', []],
  ['import("@/layouts/wrappers/store-wrapper")', []],
  ['type Menu = import("@headlessui/react").MenuProps;', []],
  ['type Headless = typeof import("@headlessui/react");', []],
];

function fail(message) {
  console.error(`import-rules: ${message}`);
  process.exit(1);
}

const { rules, overrides } = JSON.parse(fs.readFileSync(path.join(ROOT, ".oxlintrc.json"), "utf8"));
const [, { paths, patterns }] = rules[RULE];
const free = overrides.filter((override) => override.rules[RULE] === "off").flatMap(({ files }) => files);

/** Whether the rule refuses a module, or some of its names. */
function isRefused(specifier) {
  if (paths.some(({ name }) => name === specifier)) return true;
  // as in a .gitignore: the last pattern of a group that names it decides
  return patterns.some(({ group }) =>
    group.reduce((refused, pattern) => {
      const allows = pattern.startsWith("!");
      return path.matchesGlob(specifier, allows ? pattern.slice(1) : pattern) ? !allows : refused;
    }, false)
  );
}

/** What a text has that oxlint says nothing of, each with its place: an exception, or an import("…") of what is refused. */
function* unsaid(text) {
  for (const { 1: next, 2: names, index, 0: directive } of text.matchAll(
    /(?:ox|es)lint-disable(-next-line)?(?:-line)?\b((?:(?!--|\*\/).)*)/g
  )) {
    const listed = names.split(",").flatMap((name) => name.trim() || []);
    if (listed.length > 0 && !listed.some((name) => name.split("/").at(-1) === RULE)) continue;
    const [, specifier] = /^.*\n(?:import|export)\b[^"';]*["']([^"']+)["']/.exec(text.slice(index)) ?? [];
    if (directive && next && specifier) yield { index, said: `exception ${specifier}`, specifier };
    else yield { index, said: "exception of the whole file" };
  }
  // a type's import("…") leaves nothing at runtime: typeof before it, or a name after it, which has a capital
  for (const { 1: query, 2: specifier, 3: name, index } of text.matchAll(
    /(\btypeof\s+)?\bimport\(\s*["']([^"']+)["']\s*\)(\.[A-Z])?/g
  ))
    if (!query && !name && isRefused(specifier)) yield { index, said: `import ${specifier}` };
}

for (const [text, expected] of SAMPLES) {
  const said = Array.from(unsaid(text), (one) => one.said);
  if (said.join() !== expected.join()) fail(`says ${said.join() || "nothing"} of its sample: ${text}`);
}

const files = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate", "web"],
  {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }
)
  .split("\0")
  .filter((file) => /\.[cm]?[jt]sx?$/.test(file) && !free.some((pattern) => path.matchesGlob(file, pattern)))
  .filter((file) => fs.existsSync(path.join(ROOT, file)));

const missing = new Set(
  Object.values(EXCEPTIONS).flatMap((modules) =>
    Object.entries(modules).flatMap(([specifier, at]) => at.map((file) => `${file}  "${specifier}"`))
  )
);
const count = missing.size;
const refused = [];
for (const file of files) {
  const text = fs.readFileSync(path.join(ROOT, file), "utf8");
  for (const { index, said, specifier } of unsaid(text))
    if (!missing.delete(`${file}  "${specifier}"`))
      refused.push(`${file}:${text.slice(0, index).split("\n").length}  ${said}`);
}
if (refused.length > 0) {
  console.error(refused.join("\n"));
  fail(`${refused.length} ways round ${RULE} (.oxlintrc.json; v0 design 7.7 and 7.9 say what to use)`);
}
if (missing.size > 0) fail(`EXCEPTIONS names what is there no more; remove it:\n${[...missing].join("\n")}`);
console.log(`import-rules: ${files.length} files, ${count} exceptions to ${RULE}, each a named one.`);
