// The browsers check: a story that drives a page runs in Chromium, Firefox and WebKit, by the e2e configs that have the
// three as projects, or CHROMIUM_ALONE says why it runs in Chromium alone. A new story that no pattern of
// those configs takes would otherwise be left out of the run before a release, and nothing would say so.
// Which config takes which story is Playwright's own answer (`--list`, which starts no browser, server or container).
// usage: node tools/browsers.mjs   (from anywhere)
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { ROOT } from "./repo.mjs";

const E2E = path.join(ROOT, "e2e");
const DEFAULT = "playwright.config.ts";
const THREE = ["chromium", "firefox", "webkit"];

const LATER = "the pages of M2 and M3 run in the three browsers after v0 (M8 design, M3-18 and M3-19)";
// each takes a story by "<its file> <its title>", and must take one that no config of the three browsers does
const CHROMIUM_ALONE = [
  { stories: /^identity\//, why: LATER },
  { stories: /^workspace\//, why: LATER },
  { stories: /^project\//, why: LATER },
  { stories: /^smoke\/s(?:5-maintenance|6-dialogs|7-chinese(?:-\w+)?|8-sidebar)\.spec\.ts /, why: LATER },
  {
    stories: /^smoke\/s5-region-crash\.spec\.ts /,
    why: "a crash is caught as the page renders, by React, which is the same in every browser",
  },
  { stories: /\[s3\]$/, why: "the same story on S3: the three browsers run it on local files, and F4 on S3" },
];

/** The stories a config runs. */
async function list(config) {
  const args = ["test", `--config=${config}`, "--list", "--reporter=./fixtures/mcp-reporter.ts"];
  const { stdout } = await promisify(execFile)(path.join(E2E, "node_modules/.bin/playwright"), args, {
    cwd: E2E,
    env: { ...process.env, NERVE_E2E_LIST_BROWSERS: "1" },
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}

const sources = new Map();
/** Whether the story drives a page: its title says so, or its function takes a page, or what gives one. */
function drivesPage({ file, line, story }) {
  if (/ \(page\b/.test(story)) return true;
  if (!sources.has(file)) sources.set(file, fs.readFileSync(path.join(E2E, "stories", file), "utf8").split("\n"));
  const [, taken = ""] =
    /\(\{([^}]*)\}/.exec(
      sources
        .get(file)
        .slice(line - 1)
        .join("\n")
    ) ?? [];
  return /\b(?:page|context|browser|signedInPage)\b/.test(taken);
}

export function privateCoverage(ordinary, derived, files) {
  const privateRows = ordinary.filter((row) => row.file.startsWith("mcp/"));
  const problems = [];
  for (const file of files) {
    if (!privateRows.some((row) => row.file === file))
      problems.push(`${file}: not collected by the default private project`);
  }
  for (const row of [...ordinary, ...derived]) {
    const sensitive = row.file.startsWith("mcp/");
    if (sensitive !== !!row.private) problems.push(`${row.file}: wrong capture policy in ${row.project}`);
    if (
      sensitive &&
      (ordinary.includes(row)
        ? row.project !== "mcp" || row.browser !== "chromium"
        : row.project !== "mcp-" + row.browser)
    )
      problems.push(`${row.file}: unexpected private project or browser ${row.project}`);
  }
  for (const row of privateRows.filter(drivesPage)) {
    for (const browser of THREE) {
      if (
        derived.filter((other) => other.story === row.story && other.browser === browser && other.private).length !== 1
      )
        problems.push(`${row.story}: expected one private run in ${browser}`);
    }
  }
  return problems;
}

if (import.meta.main) {
  const configs = fs.readdirSync(E2E).filter((file) => /^playwright\..+\.config\.ts$/.test(file));
  const [ordinary, ...others] = await Promise.all([DEFAULT, ...configs].map(list));
  const run = new Set(others.flat().map(({ browser, story }) => `${browser} ${story}`));
  const inThree = (story) => THREE.every((browser) => run.has(`${browser} ${story}`));
  const pages = ordinary.filter(
    (entry) => (entry.project === "chromium" || entry.project === "mcp") && drivesPage(entry)
  );
  const outside = pages.filter(({ story }) => !inThree(story)).map(({ story }) => story);

  const privateDir = path.join(E2E, "stories/mcp");
  const privateFiles = fs.existsSync(privateDir)
    ? fs
        .readdirSync(privateDir, { recursive: true })
        .filter((file) => file.endsWith(".spec.ts"))
        .map((file) => "mcp/" + file.split(path.sep).join("/"))
    : [];
  const problems = [
    ...privateCoverage(ordinary, others.flat(), privateFiles),
    ...outside
      .filter((story) => !CHROMIUM_ALONE.some(({ stories }) => stories.test(story)))
      .map(
        (story) =>
          `${story.slice(0, 160)}\n    runs in Chromium alone: add it to a config of the three browsers, or say why not`
      ),
    ...CHROMIUM_ALONE.filter(({ stories }) => !outside.some((story) => stories.test(story))).map(
      ({ stories }) => `CHROMIUM_ALONE ${stories} takes no story any more: remove it`
    ),
  ];
  if (problems.length > 0) {
    console.error(`browsers (e2e/playwright.*.config.ts, tools/browsers.mjs):\n${problems.join("\n")}`);
    process.exit(1);
  }
  console.log(
    `browsers: ${pages.length} page stories, ${pages.length - outside.length} in Chromium, Firefox and WebKit, ${outside.length} in Chromium alone with a reason.`
  );
}
