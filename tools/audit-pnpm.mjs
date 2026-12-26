// pnpm itself (make audit): looks up the published advisories of the version that package.json's packageManager pins,
// the one corepack fetches. No lock file holds it, so pnpm audit never sees it. The question goes to the endpoint pnpm
// audit asks (npm's bulk advisories) and holds pnpm's name and version, nothing else. Only a clear "none" passes.
// Anything else fails, exit 1, saying which: the advisories, no answer in time, a network error, another HTTP status,
// an answer it cannot read, or a packageManager without an exact pnpm version (the endpoint answers "none" to a tag or
// a range). The samples are judged first, as in tools/release-gate.mjs.
// usage: node tools/audit-pnpm.mjs                (make audit)
//        node tools/audit-pnpm.mjs --self-check   (the samples only, no request; make lint-web)
import { readFileSync } from "node:fs";
import path from "node:path";

const ENDPOINT = "https://registry.npmjs.org/-/npm/v1/security/advisories/bulk";
const TIMEOUT_MS = 30_000;

// The exact version a packageManager pins; undefined when it is not pnpm's or not exact.
const pinned = (packageManager) => /^pnpm@(\d+\.\d+\.\d+)(?:\+|$)/.exec(packageManager)?.[1];

// status: the answer's HTTP status, or "timeout" (no whole answer within TIMEOUT_MS) or "network" (no answer); body:
// the answer's text, or the error's message. Returns what is wrong, a line each: nothing when there is no advisory.
function judge(status, body) {
  if (status === "timeout") return [`no answer within ${TIMEOUT_MS / 1000} s`];
  if (status === "network") return [`network error: ${body}`];
  if (status !== 200) return [`HTTP ${status}: ${body.slice(0, 200)}`];
  const unreadable = [`cannot read the answer: ${body.slice(0, 200)}`];
  let answer;
  try {
    answer = JSON.parse(body);
  } catch {
    return unreadable;
  }
  const advisories = JSON.stringify(answer) === "{}" ? [] : answer?.pnpm;
  if (!Array.isArray(advisories) || !advisories.every((a) => a?.title && a.url)) return unreadable;
  return advisories.map((a) => `${a.severity}: ${a.title} (${a.vulnerable_versions}) ${a.url}`);
}

const PIN_SAMPLES = [
  ["pnpm@11.11.0+sha512.4463f65f", "11.11.0"],
  ["pnpm@11.11.0", "11.11.0"],
  ["pnpm@11", undefined],
  ["pnpm@latest", undefined],
  ["yarn@4.12.0", undefined],
  [undefined, undefined],
];
const ANSWER_SAMPLES = [
  ["no advisory", 200, "{ }", []],
  [
    "two advisories",
    200,
    '{"pnpm":[{"severity":"high","title":"A","vulnerable_versions":"<2.0.0","url":"u"},{"severity":"low","title":"B","vulnerable_versions":">=1.0.0 <3.0.0","url":"v"}]}',
    ["high: A (<2.0.0) u", "low: B (>=1.0.0 <3.0.0) v"],
  ],
  ["an advisory that is null", 200, '{"pnpm":[null]}', ['cannot read the answer: {"pnpm":[null]}']],
  ["an advisory without a title", 200, '{"pnpm":[{"url":"u"}]}', ['cannot read the answer: {"pnpm":[{"url":"u"}]}']],
  ["an advisory without a link", 200, '{"pnpm":[{"title":"A"}]}', ['cannot read the answer: {"pnpm":[{"title":"A"}]}']],
  ["another package's answer", 200, '{"npm":[]}', ['cannot read the answer: {"npm":[]}']],
  ["a list", 200, "[]", ["cannot read the answer: []"]],
  ["null", 200, "null", ["cannot read the answer: null"]],
  ["not JSON", 200, "<html>", ["cannot read the answer: <html>"]],
  ["another HTTP status", 503, "busy", ["HTTP 503: busy"]],
  ["no answer in time", "timeout", "", ["no answer within 30 s"]],
  ["a network error", "network", "getaddrinfo ENOTFOUND x", ["network error: getaddrinfo ENOTFOUND x"]],
];

function stop(lines) {
  for (const line of lines) console.error(`audit-pnpm: ${line}`);
  process.exit(1);
}

// One question with the name and the version; the timeout covers the headers and the body.
async function ask(version) {
  try {
    const answer = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pnpm: [version] }),
      redirect: "error", // following one could end at a page that answers {}
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return [answer.status, await answer.text()];
  } catch (error) {
    if (error?.name === "TimeoutError") return ["timeout", error.message];
    return ["network", error?.cause?.message ?? error?.message ?? String(error)];
  }
}

const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);
const wrong = [
  ...PIN_SAMPLES.map(([text, want]) => [String(text), pinned(text), want]),
  ...ANSWER_SAMPLES.map(([name, status, body, want]) => [name, judge(status, body), want]),
].filter(([, got, want]) => !same(got, want));
if (wrong.length > 0) {
  stop(
    wrong.map(
      ([name, got, want]) => `judges a sample wrongly: ${name}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`
    )
  );
}
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === "--self-check") {
  console.log(`audit-pnpm: ${PIN_SAMPLES.length + ANSWER_SAMPLES.length} samples judged as expected`);
  process.exit(0);
}
if (args.length > 0) stop(["usage: node tools/audit-pnpm.mjs [--self-check]"]);

const { packageManager } = JSON.parse(readFileSync(path.join(import.meta.dirname, "../package.json"), "utf8"));
const version = pinned(packageManager);
if (version === undefined) stop([`package.json's packageManager pins no exact pnpm version: ${packageManager}`]);
const problems = judge(...(await ask(version)));
if (problems.length > 0) stop(problems.map((line) => `pnpm ${version}: ${line}`));
console.log(`audit-pnpm: pnpm ${version} has no known advisory`);
