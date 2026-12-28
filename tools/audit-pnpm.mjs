// pnpm itself (make audit): looks up the published advisories of the version that package.json's packageManager pins,
// the one corepack fetches. No lock file holds it, so pnpm audit never sees it. The question goes to the endpoint pnpm
// audit asks (npm's bulk advisories) and holds pnpm's name and version, nothing else. Only a clear "none" passes.
// Anything else fails, exit 1, saying which: the advisories, no answer in time, a network error, another HTTP status,
// an answer it cannot read, or a packageManager without an exact pnpm version (the endpoint answers "none" to a tag or
// a range).
// usage: node tools/audit-pnpm.mjs   (make audit)
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROOT, failing } from "./repo.mjs";

const ENDPOINT = "https://registry.npmjs.org/-/npm/v1/security/advisories/bulk";
const TIMEOUT_MS = 30_000;

// The exact version a packageManager pins; undefined when it is not pnpm's or not exact.
export const pinned = (packageManager) => /^pnpm@(\d+\.\d+\.\d+)(?:\+|$)/.exec(packageManager)?.[1];

// status: the answer's HTTP status, or "timeout" (no whole answer within TIMEOUT_MS) or "network" (no answer); body:
// the answer's text, or the error's message. Returns what is wrong, a line each: nothing when there is no advisory.
export function judge(status, body) {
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

async function main() {
  const fail = failing("audit-pnpm");
  const { packageManager } = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const version = pinned(packageManager);
  if (version === undefined) fail(`package.json's packageManager pins no exact pnpm version: ${packageManager}`);
  const problems = judge(...(await ask(version)));
  if (problems.length > 0) fail(problems.map((line) => `pnpm ${version}: ${line}`).join("\n"));
  console.log(`audit-pnpm: pnpm ${version} has no known advisory`);
}

if (import.meta.main) await main();
