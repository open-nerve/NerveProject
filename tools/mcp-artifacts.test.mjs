/* oxlint-disable no-await-in-loop -- mutate one private copy, checking and reverting each fault in sequence */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { inspect, publish } from "./mcp-artifacts.mjs";
import { parse } from "./workflows-read.mjs";

const pw = createRequire(createRequire(import.meta.url).resolve("../e2e/package.json"));
const { yazl } = createRequire(createRequire(pw.resolve("@playwright/test/cli")).resolve("playwright"))(
  "playwright-core/lib/utilsBundle"
);
const run = "123-1-1";
const marker = "M9_SENTINEL_invitation_0123456789abcdef";
const summary = { run, status: "failed", tests: [{ id: "L1", browser: "chromium", status: "failed", assertions: 2 }] };

test("CI cannot upload cancelled, skipped, unverified or stale Playwright output", async () => {
  const ci = parse(await readFile(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8"));
  const { env, steps } = ci.jobs.e2e;
  assert.equal(env.NERVE_E2E_ARTIFACT_RUN, "${{ github.run_id }}-${{ github.run_attempt }}-${{ matrix.shard }}");
  const verify = steps.findIndex((step) => step.id === "inspect");
  assert.equal(steps[verify - 1].id, "stories");
  assert.equal(steps[verify].if, "failure() && !cancelled() && steps.stories.outcome == 'failure'");
  assert.equal(steps[verify].run, "node tools/mcp-artifacts.mjs e2e --ci");
  const uploads = steps.filter((step) => step.uses?.startsWith("actions/upload-artifact@"));
  assert.deepEqual(uploads, [steps[verify + 1]]);
  assert.equal(
    uploads[0].if,
    "failure() && !cancelled() && steps.inspect.outcome == 'success' && steps.inspect.outputs.upload != ''"
  );
  assert.equal(uploads[0].with.path, "${{ steps.inspect.outputs.upload }}");
});

async function zip(name, bytes) {
  const file = new yazl.ZipFile();
  file.addBuffer(Buffer.from(bytes), name);
  file.end();
  const chunks = [];
  for await (const chunk of file.outputStream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function sample(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "nerve-proof-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "test-results"));
  await mkdir(path.join(root, "playwright-report"));
  const report = path.join(root, "playwright-report/index.html");
  const proof = path.join(root, "test-results/run.json");
  await writeFile(proof, JSON.stringify(summary));
  await writeFile(
    report,
    `<template id="playwrightReportBase64">data:application/zip;base64,${(await zip("report.json", "{}")).toString("base64")}</template>`
  );
  return { root, proof, report };
}

test("only a verified run builds a new directory, containing only allowed fields", async (t) => {
  const { root, proof } = await sample(t);
  const candidate = await publish(root, run);
  assert.deepEqual(await readdir(candidate), ["run.json"]);
  await writeFile(path.join(candidate, "added.log"), marker);
  await assert.rejects(inspect(candidate));
  await rm(candidate, { recursive: true });
  for (const bad of [
    { ...summary, status: "interrupted" },
    { ...summary, run: "123-1-2" },
    { ...summary, token: "extra" },
    { ...summary, tests: [{ ...summary.tests[0], id: "full URL" }] },
  ]) {
    await writeFile(proof, JSON.stringify(bad));
    await assert.rejects(publish(root, run));
  }
});

test("no publish on a marker, damaged or nested archive, or a cancelled inspection", async (t) => {
  const { root, report } = await sample(t);
  const files = path.join(root, "test-results");
  const trace = await zip("trace.zip", await zip("test.trace", marker));
  for (const [name, data] of [
    ["nerve.log", marker],
    ["proof.zip", trace],
    ["corrupt.zip", "bad"],
    ["log.gz", gzipSync(marker)],
    ["nested.txt", trace],
  ]) {
    const target = path.join(files, name);
    await writeFile(target, data);
    await assert.rejects(publish(root, run));
    await rm(target);
  }
  await assert.rejects(publish(root, run, AbortSignal.abort()));
  await writeFile(
    report,
    `<template id="playwrightReportBase64">data:application/zip;base64,${trace.toString("base64")}</template>`
  );
  await assert.rejects(publish(root, run));
  assert.deepEqual(await readdir(path.dirname(report)), ["index.html"]);
});

test("runtime evidence accepts fixed counters only, with no text in any field", async (t) => {
  const { root, proof } = await sample(t);
  const counters = { lane: "api", calls: 0, pat: 1, session: 0, protocol: 0, common: 1 };
  const entry = { ...summary.tests[0], proof: counters };
  const store = (p) => writeFile(proof, JSON.stringify({ ...summary, tests: [{ ...entry, proof: p }] }));
  await store(counters);
  await publish(root, run);
  for (const change of [{ extra: marker }, { calls: marker }, { lane: marker }, { protocol: -1 }]) {
    await store({ ...counters, ...change });
    await assert.rejects(publish(root, run));
  }
});
