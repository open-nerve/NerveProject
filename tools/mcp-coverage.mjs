// Run from the repository root against an independent, already sanitized run.json.
// The P1 snapshot is read from git, never checked out over the current worktree.
import { ROOT } from "./repo.mjs";
import assert from "node:assert/strict";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { comparePhase, parsePhase, PHASE_RE } from "./phase.mjs";

export const management = [
  "presentConsent",
  "verifyConsent",
  "decideConsent",
  "listConnections",
  "getConnection",
  "disconnectConnection",
  "listApprovals",
  "presentApproval",
  "verifyApproval",
  "decideApproval",
  "handoffApproval",
  "prepareDestination",
  "listConnectionHistory",
];

export function compare(before, current, additions) {
  const expected = new Set([...before, ...additions]);
  assert.equal(expected.size, before.length + additions.length);
  for (const item of current) assert.ok(expected.delete(item), "duplicate or unclassified " + item);
  assert.equal(expected.size, 0, "missing " + [...expected].join(", "));
}

export function late(reasons, phase) {
  assert.match(phase, PHASE_RE);
  const now = parsePhase(phase);
  return reasons.filter(
    (r) => r.until && (parsePhase(r.until)[0] !== now[0] || comparePhase(now, parsePhase(r.until)) >= 0)
  );
}

// P1 had eight M9 deadlines. P2 added one tab
// storage locator. Preserve every other entry and reject deadline extensions.
export function checkM9Exceptions(before, current, phase) {
  assert.match(phase, PHASE_RE);
  assert.ok(comparePhase(parsePhase(phase), parsePhase("M9/P7")) >= 0);
  const retained = before.filter((e) => e.until !== "M9/closeout");
  assert.equal(before.length - retained.length, 8);
  if (phase === "M9/P7") {
    const request = "web/apps/web/core/lib/connection-request.ts";
    assert.deepEqual(
      current.filter((e) => e.path !== request),
      before
    );
    const added = current.filter((e) => e.path === request);
    assert.equal(added.length, 1);
    const [{ rule, match, count, until }] = added;
    assert.deepEqual([rule, match, count, until], ["site-storage", "sessionStorage", 1, "M9/closeout"]);
    return;
  }
  assert.deepEqual(current, retained);
}

const total = (group, key) => group.reduce((n, r) => n + r.proof[key], 0);
const operations = (s) =>
  Object.values(JSON.parse(s).paths).flatMap((p) =>
    Object.values(p)
      .map((op) => op.operationId)
      .filter(Boolean)
  );
const actions = (s) => [...s.matchAll(/^\s*"([a-z._]+)":\s+\{Level:/gm)].map((m) => m[1]);

// L1–4 exercise an external protocol client in the page and/or API case. L21
// has two storage backends. L26 adds two separate browser-only handoff checks.
export function evidence(tests, i) {
  const id = "L" + i;
  const rows = tests.filter((t) => t.id === id);
  const lane = (kind) => rows.filter((r) => r.proof.lane === kind);
  const protocol = i <= 4;
  const configurations = i === 21 ? 2 : 1;
  const check = (ok, reason) => assert.ok(ok, id + " " + reason);
  for (const r of rows) {
    check(r.status === "passed" && r.assertions > 0 && r.proof, "missing assertions");
    check(["page", "api", "mcp"].includes(r.proof.lane), "unknown channel");
  }
  const api = lane("api");
  const page = lane("page");
  const rpc = lane("mcp");
  check(page.length === configurations && api.length === configurations, "page/API count");
  for (const r of [...page, ...api]) check(r.proof.common > 0, "missing shared assertion");
  if (i === 5 || i === 9 || i === 27) check(total(api, "session") > 0, "missing owner session");
  if (i >= 6 && i !== 9 && i !== 27)
    check(
      api.every((r) => r.proof.pat > 0),
      "missing native PAT"
    );
  check(rpc.length === (protocol ? 0 : i === 26 ? 3 : configurations), "independent cases");
  if (protocol) {
    check(total(api, "protocol") > 0, "external client");
  } else {
    check(
      rpc.every((r) => r.proof.calls > 0 && r.proof.pat === 0),
      "missing targeted tools/call or mixed PAT"
    );
    check(rpc.filter((r) => r.proof.common > 0).length >= configurations, "unverified third effect");
  }
  return [
    total(page, "common"),
    total(api, "common"),
    total(rpc, "common"),
    protocol ? total(api, "protocol") : total(rpc, "calls"),
  ];
}

if (import.meta.main) {
  const reportPath = path.resolve(process.argv[2]);
  process.chdir(ROOT);
  const read = (file) => readFileSync(file, "utf8");
  const baseline = (file) => execFileSync("git", ["show", "79bf193a2:" + file], { encoding: "utf8" });
  const parity = JSON.parse(read("tools/parity.json"));
  const { phase, exceptions } = JSON.parse(read("tools/keywords.json"));
  const oldExceptions = JSON.parse(baseline("tools/keywords.json")).exceptions;
  checkM9Exceptions(oldExceptions, exceptions, phase);
  const old = JSON.parse(baseline("tools/parity.json"));
  assert.deepEqual(parity.before, old.before);
  assert.deepEqual(parity.outside, old.outside);
  assert.deepEqual(
    parity.pairs.filter((p) => !/^L\d+$/.test(p.id)),
    old.pairs
  );
  assert.deepEqual(
    parity.reasons,
    old.reasons.filter((r) => !/^L\d+$/.test(r.id))
  );
  const ideas = old.reasons.filter((r) => /^L\d+$/.test(r.id));
  for (const value of ["M8/P8", "M8/closeout", "M9/P7"]) assert.equal(late(ideas, value).length, 27);
  for (const r of ideas)
    assert.ok(
      parity.pairs.some((p) => p.id === r.id),
      r.id
    );
  assert.equal(late(parity.reasons, phase).length, 0);
  const api = "server/internal/platform/apidoc/openapi.json";
  const native = operations(baseline(api));
  assert.equal(native.length, 169);
  compare(native, operations(read(api)), management);
  const rules = "server/internal/modules/access/domain/rules.go";
  assert.equal(actions(baseline(rules)).length, 83);
  compare(actions(baseline(rules)), actions(read(rules)), []);
  const contracts = JSON.parse(read("server/internal/modules/mcp/domain/testdata/branches.json"));
  assert.equal(new Set(contracts.map((c) => c.tool)).size, 43);
  assert.equal(new Set(contracts.map((c) => c.right)).size, 134);
  assert.equal(contracts.length, 134);
  const additions = JSON.parse(read("server/internal/modules/mcp/domain/testdata/release-additions.json"));
  assert.deepEqual(
    additions.map(({ tool, right }) => [tool, right]),
    [
      ["get_project", "R.cycle_names"],
      ["get_project", "R.module_names"],
    ]
  );
  assert.equal(new Set([...contracts, ...additions].map((c) => c.right)).size, 136);
  const report = JSON.parse(readFileSync(reportPath, "utf8"));
  assert.equal(report.status, "passed");
  const tests = report.tests.filter((r) => r.id !== "ordinary");
  const browsers = process.argv.includes("--browsers") ? ["chromium", "firefox", "webkit"] : ["chromium"];
  for (let i = 1; i <= 27; i++) {
    const id = "L" + i;
    const pair = parity.pairs.find((p) => p.id === id);
    const typed = tests.filter((r) => r.id === id);
    assert.ok(
      typed.every((r) => browsers.includes(r.browser)),
      id
    );
    const expected = process.argv.includes("--browsers") ? 3 * (i <= 4 ? 1 : i === 21 || i === 26 ? 4 : 2) : null;
    if (expected) {
      assert.equal(typed.length, expected, id);
      for (const b of browsers) {
        const rows = typed.filter((r) => r.browser === b);
        assert.equal(rows.length, expected / 3, id);
        assert.ok(
          rows.every((r) => r.assertions > 0 && r.status === "passed"),
          id
        );
        assert.ok(
          rows.some((r) => r.proof?.lane === "page" && r.proof.common > 0),
          id
        );
      }
    } else
      console.log(
        id,
        pair.assert,
        ...evidence(tests, i),
        typed.reduce((n, r) => n + r.assertions, 0)
      );
  }
}
