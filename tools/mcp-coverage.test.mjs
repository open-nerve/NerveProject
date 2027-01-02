import assert from "node:assert/strict";
import test from "node:test";
import { checkM9Exceptions, compare, evidence, late, management } from "./mcp-coverage.mjs";

const row = (lane) => ({
  id: "L10",
  browser: "chromium",
  status: "passed",
  assertions: 3,
  proof: { lane, common: 1, calls: Number(lane === "mcp"), pat: Number(lane === "api"), session: 0, protocol: 0 },
});

test("a page, a native write and an independent RPC each reach the same check", () => {
  const sample = () => ["page", "api", "mcp"].map(row);
  assert.deepEqual(evidence(sample(), 10), [1, 1, 1, 1]);
  for (const [i, change] of [
    [2, (r) => (r.proof.calls = 0)],
    [2, (r) => (r.proof.pat = 1)],
    [1, (r) => (r.proof.pat = 0)],
    [0, (r) => (r.proof.common = 0)],
    [2, (r) => (r.assertions = 0)],
    [1, (r) => (r.status = "skipped")],
  ]) {
    const rows = sample();
    change(rows[i]);
    assert.throws(() => evidence(rows, 10), /L10/);
  }
  assert.throws(() => evidence(sample().slice(0, 2), 10), /L10/);
  assert.throws(() => evidence(sample().concat(row("api")), 10), /L10/);
});

test("an omitted management route cannot fall into the native denominator", () => {
  const before = ["getMe"];
  const current = before.concat(management);
  compare(before, current, management);
  assert.throws(() => compare(before, current, management.slice(1)), /presentConsent/);
  assert.throws(() => compare(before, current.slice(1), management), /getMe/);
});

test("rollback across a milestone leaves all 27 M9 stories invalid", () => {
  const snapshot = Array.from({ length: 27 }, (_, i) => ({ id: "L" + (i + 1), until: "M9/P7" }));
  for (const phase of ["M8/P8", "M8/closeout", "M9/P7"]) assert.equal(late(snapshot, phase).length, 27);
  assert.equal(late(snapshot, "M9/P6").length, 0);
});

test("branch observation requires an actual positive result, validates extensions and excludes pending", async () => {
  const { measure } = await import("./mcp-branches.mjs");
  const cases = [{ right: "W.edit" }, { right: "C.context" }];
  const lines = [
    "M9_BRANCH C.context ok false",
    "M9_BRANCH W.edit pending true",
    "M9_BRANCH W.edit failed false",
    "M9_BRANCH W.edit approval_required true",
  ];
  assert.deepEqual(measure(cases, lines.join("\n")).get("W.edit"), [1, 2, 2]);
  assert.equal(measure(cases, lines.slice(0, 3).join("\n")).get("W.edit")[0], 0);
  assert.throws(() => measure(cases.slice(1), lines.join("\n")), /unclassified/);
  assert.throws(() => measure(cases, "M9_BRANCH undefined ok true"), /malformed/);
});

test("M9 removes exactly the eight P1 deadlines and the tab storage exemption", () => {
  const permanent = { rule: "storage", path: "old.ts", count: 1, until: "never" };
  const pending = Array.from({ length: 8 }, (_, i) => ({ path: "project-" + i, until: "M9/closeout" }));
  const before = [permanent, ...pending];
  const request = {
    path: "web/apps/web/core/lib/connection-request.ts",
    rule: "site-storage",
    match: "sessionStorage",
    count: 1,
    until: "M9/closeout",
  };
  const old = [...before, request];
  checkM9Exceptions(before, old, "M9/P7");
  checkM9Exceptions(before, [permanent], "M9/P8");
  checkM9Exceptions(before, [permanent], "M9/closeout");
  for (const changed of [
    [],
    before,
    old,
    [permanent, request],
    [permanent, { ...request, until: "never" }],
    [permanent, { ...pending[0], until: "never" }],
    [{ ...permanent, count: 2 }],
    [permanent, { ...permanent, path: "new.ts" }],
  ])
    assert.throws(() => checkM9Exceptions(before, changed, "M9/closeout"));
  assert.throws(() => checkM9Exceptions(before, [permanent], "M9/P7"));
  assert.throws(() => checkM9Exceptions(before, old, "M8/closeout"));
  assert.throws(() => checkM9Exceptions(before, old, "M9/P8"));
  assert.throws(() => checkM9Exceptions(before.slice(1, 5), [], "M9/closeout"));
});
