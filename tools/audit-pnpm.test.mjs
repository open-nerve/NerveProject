import assert from "node:assert/strict";
import test from "node:test";
import { judge, pinned } from "./audit-pnpm.mjs";

const PINS = [
  ["pnpm@11.11.0+sha512.4463f65f", "11.11.0"],
  ["pnpm@11.11.0", "11.11.0"],
  ["pnpm@11", undefined],
  ["pnpm@latest", undefined],
  ["yarn@4.12.0", undefined],
  [undefined, undefined],
];
const ANSWERS = [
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

for (const [packageManager, want] of PINS)
  test(`the version ${packageManager} pins`, () => assert.equal(pinned(packageManager), want));
for (const [name, status, body, want] of ANSWERS) test(name, () => assert.deepEqual(judge(status, body), want));
