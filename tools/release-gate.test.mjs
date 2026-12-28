import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { judge } from "./release-gate.mjs";

// [what GitHub answers, its status, its body, the kind of the judgement]
const answer = (rules) => JSON.stringify({ name: "release", protection_rules: rules });
const user = { type: "User", reviewer: { login: "owner" } };
const team = { type: "Team", reviewer: { slug: "maintainers" } };
const SAMPLES = [
  ["404: no Environment release", 404, '{"message":"Not Found"}', "missing"],
  ["200 with no protection rules", 200, answer([]), "no-reviewers"],
  ["200 without protection_rules", 200, JSON.stringify({ name: "release" }), "no-reviewers"],
  ["only a wait timer", 200, answer([{ type: "wait_timer", wait_timer: 30 }]), "no-reviewers"],
  ["required reviewers: []", 200, answer([{ type: "required_reviewers", reviewers: [] }]), "empty"],
  ["required reviewers without a list", 200, answer([{ type: "required_reviewers" }]), "empty"],
  // a reviewer GitHub cannot name is none (whole-branch review M4)
  ["required reviewers: [null]", 200, answer([{ type: "required_reviewers", reviewers: [null] }]), "empty"],
  ["required reviewers: [{}]", 200, answer([{ type: "required_reviewers", reviewers: [{}] }]), "empty"],
  [
    "a user whose account is gone",
    200,
    answer([{ type: "required_reviewers", reviewers: [{ type: "User", reviewer: null }] }]),
    "empty",
  ],
  ["one user", 200, answer([{ type: "required_reviewers", reviewers: [user] }]), "pass"],
  ["one team", 200, answer([{ type: "required_reviewers", reviewers: [team] }]), "pass"],
  [
    "a wait timer and one user",
    200,
    answer([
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

for (const [name, status, body, want] of SAMPLES)
  test(name, () => {
    const { kind, message } = judge(status, body);
    assert.equal(kind, want, message);
  });

// A tool runs only where import.meta.main says so. A Node without it would do nothing and leave with 0: the gate, open.
test("the gate itself runs, and fails without a token", () => {
  const { GITHUB_TOKEN: _, ...env } = process.env;
  const gate = spawnSync(process.execPath, [path.join(import.meta.dirname, "release-gate.mjs")], {
    encoding: "utf8",
    env,
  });
  assert.equal(gate.status, 1);
  assert.match(gate.stderr, /GITHUB_TOKEN is not set/);
});
