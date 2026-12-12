// The release gate (M8 design §8.7 :351, §15 B4; M8 P7a spec §2.13, R3): release.yml's gate job, before anything is
// built or uploaded (re-120 m9). It reads the repository's Environment release with the job's GITHUB_TOKEN
// (GET /repos/<owner>/<repo>/environments/release, 10 s for the whole answer) and passes only when its protection rules
// hold a required_reviewers rule with at least one reviewer, a User or a Team with its account (whole-branch review
// M4). Anything else fails closed, exit 1, saying which: the Environment does not exist (404), it has no required
// reviewers (no rules, or only others such as a wait timer), its required reviewers are empty (or none of them is a
// User or a Team with its account), no answer in time, a network error, another HTTP status, an answer it cannot read.
// A workflow that names a missing Environment makes GitHub create it without protection rules, so a mistaken tag leaves
// an empty Environment release behind: the gate still fails (re-119 o2). Node's built-in modules only (spec R5); the
// samples are judged first.
// usage: node tools/release-gate.mjs                (release.yml's gate job: GITHUB_TOKEN and GITHUB_REPOSITORY)
//        node tools/release-gate.mjs --self-check   (the samples only, no request; make lint-web)

const ENVIRONMENT = "release";
const API = "https://api.github.com";
const TIMEOUT_MS = 10_000;
const REPOSITORY = /^[\w.-]+\/[\w.-]+$/;
const FIX = `set the required reviewers of Environment ${ENVIRONMENT}, then rerun`;

const refuse = (kind, message) => ({ kind, message });

// status: the answer's HTTP status, or "timeout" (no whole answer within TIMEOUT_MS) or "network" (no answer); body:
// the answer's text, or the error's message. Returns its kind ("pass" or why the gate fails) and a message.
function judge(status, body) {
  if (status === "timeout") return refuse("timeout", `no answer within ${TIMEOUT_MS / 1000} s`);
  if (status === "network") return refuse("network", `network error: ${body}`);
  if (status === 404) return refuse("missing", `Environment ${ENVIRONMENT} does not exist (404)`);
  if (status !== 200) return refuse("http", `HTTP ${status}: ${body.slice(0, 200)}`);
  const unreadable = refuse("unreadable", `cannot read the answer: ${body.slice(0, 200)}`);
  let environment;
  try {
    environment = JSON.parse(body);
  } catch {
    return unreadable;
  }
  if (environment === null || typeof environment !== "object" || Array.isArray(environment)) return unreadable;
  const rules = environment.protection_rules ?? [];
  if (!Array.isArray(rules)) return unreadable;
  const required = rules.filter((rule) => rule?.type === "required_reviewers");
  if (required.length === 0) {
    const kinds = rules.map((rule) => rule?.type).join(", ") || "none";
    return refuse("no-reviewers", `Environment ${ENVIRONMENT} has no required reviewers (protection rules: ${kinds})`);
  }
  // a reviewer counts only as a User or a Team with its account: null, {} and a deleted account's reviewer: null name
  // nobody who could approve (whole-branch review M4)
  const reviewers = required
    .flatMap((rule) => (Array.isArray(rule.reviewers) ? rule.reviewers : []))
    .filter((r) => (r?.type === "User" || r?.type === "Team") && r.reviewer != null);
  if (reviewers.length === 0) {
    return refuse(
      "empty",
      `Environment ${ENVIRONMENT}'s required reviewers are empty (no User or Team with its account)`
    );
  }
  const names = reviewers.map((r) => `${r.type} ${r.reviewer.login ?? r.reviewer.slug ?? "?"}`).join(", ");
  return { kind: "pass", message: `Environment ${ENVIRONMENT} has required reviewers (${names})` };
}

const env = (rules) => JSON.stringify({ name: ENVIRONMENT, protection_rules: rules });
const user = { type: "User", reviewer: { login: "owner" } };
const team = { type: "Team", reviewer: { slug: "maintainers" } };
const SAMPLES = [
  ["404: no Environment release", 404, '{"message":"Not Found"}', "missing"],
  ["200 with no protection rules", 200, env([]), "no-reviewers"],
  ["200 without protection_rules", 200, JSON.stringify({ name: ENVIRONMENT }), "no-reviewers"],
  ["only a wait timer", 200, env([{ type: "wait_timer", wait_timer: 30 }]), "no-reviewers"],
  ["required reviewers: []", 200, env([{ type: "required_reviewers", reviewers: [] }]), "empty"],
  ["required reviewers without a list", 200, env([{ type: "required_reviewers" }]), "empty"],
  // a reviewer GitHub cannot name is none (whole-branch review M4)
  ["required reviewers: [null]", 200, env([{ type: "required_reviewers", reviewers: [null] }]), "empty"],
  ["required reviewers: [{}]", 200, env([{ type: "required_reviewers", reviewers: [{}] }]), "empty"],
  [
    "a user whose account is gone",
    200,
    env([{ type: "required_reviewers", reviewers: [{ type: "User", reviewer: null }] }]),
    "empty",
  ],
  ["one user", 200, env([{ type: "required_reviewers", reviewers: [user] }]), "pass"],
  ["one team", 200, env([{ type: "required_reviewers", reviewers: [team] }]), "pass"],
  [
    "a wait timer and one user",
    200,
    env([
      { type: "wait_timer", wait_timer: 5 },
      { type: "required_reviewers", reviewers: [user] },
    ]),
    "pass",
  ],
  ["an answer that is not JSON", 200, "<html>", "unreadable"],
  ["an answer that is JSON null", 200, "null", "unreadable"],
  ["protection_rules not a list", 200, JSON.stringify({ protection_rules: "required_reviewers" }), "unreadable"],
  ["500", 500, '{"message":"Server Error"}', "http"],
  ["401", 401, '{"message":"Bad credentials"}', "http"],
  ["no answer in time", "timeout", "The operation was aborted due to timeout", "timeout"],
  ["a network error", "network", "getaddrinfo ENOTFOUND api.github.com", "network"],
];

function stop(message, code) {
  console.error(`release-gate: ${message}`);
  process.exit(code);
}

// One GET with the job's token; the timeout covers the headers and the body.
async function ask(url, token) {
  try {
    const answer = await fetch(url, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "nerve-release-gate",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return [answer.status, await answer.text()];
  } catch (error) {
    if (error?.name === "TimeoutError") return ["timeout", error.message];
    return ["network", error?.cause?.message ?? error?.message ?? String(error)];
  }
}

const wrong = SAMPLES.map(([name, status, body, want]) => [name, judge(status, body).kind, want])
  .filter(([, got, want]) => got !== want)
  .map(([name, got, want]) => `${name}: ${got}, want ${want}`);
if (wrong.length > 0) stop(`judges its samples wrongly:\n${wrong.join("\n")}`, 1);
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === "--self-check") {
  console.log(`release-gate: ${SAMPLES.length} samples judged as expected`);
  process.exit(0);
}
if (args.length > 0) stop("usage: node tools/release-gate.mjs [--self-check]", 2);

const token = process.env.GITHUB_TOKEN;
const repository = process.env.GITHUB_REPOSITORY ?? "";
if (!token) stop("GITHUB_TOKEN is not set (release.yml's gate job passes the job's token)", 1);
if (!REPOSITORY.test(repository)) stop(`GITHUB_REPOSITORY is not <owner>/<repo>: "${repository}"`, 1);
const [status, body] = await ask(`${API}/repos/${repository}/environments/${ENVIRONMENT}`, token);
const { kind, message } = judge(status, body);
if (kind !== "pass") stop(`${message}; ${FIX}`, 1);
console.log(`release-gate: ${message}: pass`);
