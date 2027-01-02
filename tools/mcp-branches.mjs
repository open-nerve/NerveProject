// Measure real dispatch, not declarations. Compile a disposable go test overlay;
// neither the executable nor the submitted sources get an instrumentation switch.
// Only allowlisted branch names and counters are printed, even on a failing run.
import { ROOT } from "./repo.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export function measure(cases, stdout) {
  const counters = new Map(cases.map((c) => [c.right, [0, 0, 0]]));
  assert.equal(counters.size, cases.length);
  for (const line of stdout.split("\n")) {
    if (!line.startsWith("M9_BRANCH ")) continue;
    const match = /^M9_BRANCH ([A-Z]\.[a-z_]+) ([a-z_]+) (true|false)$/.exec(line);
    assert.ok(match, "malformed branch record");
    const count = counters.get(match[1]);
    assert.ok(count, "unclassified branch");
    const good = ["ok", "unchanged", "prepared", "previewed", "approval_required"].includes(match[2]);
    count[good ? 0 : 1]++;
    if (match[3] === "true") count[2]++;
  }
  return counters;
}

if (import.meta.main) {
  process.chdir(ROOT);
  const file = path.resolve("server/internal/bootstrap/mcp_dispatch.go");
  const cases = JSON.parse(readFileSync("server/internal/modules/mcp/domain/testdata/branches.json", "utf8"));
  cases.push(...JSON.parse(readFileSync("server/internal/modules/mcp/domain/testdata/release-additions.json", "utf8")));
  assert.equal(cases.length, 136);

  const dir = mkdtempSync(path.join(tmpdir(), "nerve-branches-"));
  try {
    const source = readFileSync(file, "utf8");
    const marker = "return renderMCPAnswer(q, b, result)";
    assert.equal(source.split(marker).length, 2);
    const updated = source.replace(
      marker,
      `
 reply,err = renderMCPAnswer(q,b,result)
 if err == nil {
    forged:=map[string]any{}
    for k,v := range q.Args { forged[k]=v }
    forged["caller"]="admin"
    if _,matched:=q.Match(q.Tool,forged); matched { panic("forged principal accepted for dispatch") }
    next := false
    checkNext := func(value any) {
      if value == nil { return }
      hint, _ := value.(map[string]any)
      tool, _ := hint["tool"].(string)
      args, _ := hint["arguments"].(map[string]any)
      if _, matched := q.Match(tool, args); !matched { panic("unavailable next in dispatched answer") }
      next = true
    }
    checkNext(reply.Structured["next"])
    data,_:=reply.Structured["data"].(map[string]any)
    choices,_:=data["candidates"].([]any)
    for _,choice:=range choices{
      row,_:=choice.(map[string]any)
      checkNext(row["next"])
    }
    status,_:=reply.Structured["status"].(string)
    println("M9_BRANCH",b.Right,status,next)
 }
 return reply, err`
    );
    const target = path.join(dir, "instrumented.go");
    const overlay = path.join(dir, "test.json");
    writeFileSync(target, updated);
    writeFileSync(overlay, JSON.stringify({ Replace: { [file]: target } }));
    const result = spawnSync(
      "go",
      [
        "-C",
        "server",
        "test",
        "-overlay=" + overlay,
        "-v",
        "-count=1",
        "-parallel=3",
        "-run",
        "^TestMCP",
        "-timeout=15m",
        "./internal/bootstrap",
      ],
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GOMAXPROCS: "3" } }
    );
    if (result.status !== 0) {
      for (const match of result.stdout.matchAll(/^--- FAIL: (TestMCP\w+)/gm)) console.error(match[1]);
      throw new Error("instrumented test run failed");
    }
    const counters = measure(cases, result.stdout);
    let missed = 0;
    for (const [name, [positive, other, next]] of counters) {
      console.log(name, positive, other, next);
      if (!positive) missed++;
    }
    if (missed) process.exitCode = 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
