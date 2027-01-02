/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { request, type IncomingMessage } from "node:http";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { expect, type TestFixture } from "@playwright/test";

import { composeFile, run, type ComposeProject } from "./compose-project";

// The measurement (M8 P7c spec §2.11, R5, R6; M8 design §8.5; M2 handoff §2): nerve installed on the example compose as
// README says (fixtures/compose.ts: prod, the release image), started again from README's compose.override.yaml with
// GODEBUG=gctrace=1, and read by a sidecar, nerve-p7c-measure-<8 hex>. The sidecar runs compose's db image (already
// here), shares nerve's PID namespace (--pid=container:, so its /proc/1 is nerve serve, whose distroless image has no
// shell to exec into) and the host's cgroup namespace (--cgroupns=host, /sys/fs/cgroup read-only), and reads
// /proc/1/status's VmRSS, RssAnon, RssFile and VmHWM (kB: KiB), the cgroup's memory.current and cpu.stat's usage_usec,
// and nerve's age from /proc/uptime and /proc/1/stat's starttime. This fixture's teardown runs before the
// installation's: the sidecar goes before compose's down -v (re-123 m10), and none is left. Each test's evidence,
// <name>.json, goes to the directory NERVE_MEASURE_EVIDENCE names, and is attached.

const root = path.resolve(import.meta.dirname, "../..");
/** The web app's build, which the image embeds; not there on runtime-release, which builds nothing (re-124 o5). */
const buildDir = path.join(root, "web/apps/web/build/client");
/** The emoji picker's data under the path the build writes it at (FILES of web/apps/web/emojibase.ts). */
const emojiFiles = ["en/data.json", "en/messages.json", "zh/data.json", "zh/messages.json"];
/** Synthetic origin of the isolated MCP-enabled measurement. */
const measureHost = "measure.example.invalid";
// A real HTTP request to the published loopback port, using the deployment
// host as a reverse proxy would. No redirects, DNS or real client credentials.
async function probeEntry(baseURL: string, enabled: boolean) {
  const url = new URL("/api/mcp", baseURL);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1") throw new Error("expected isolated compose port");
  const req = request(url, { method: "POST", headers: { Host: measureHost }, agent: false });
  req.setTimeout(10_000, () => req.destroy(new Error("MCP entry check timed out")));
  const response = once(req, "response");
  req.end();
  const [res] = (await response) as [IncomingMessage];
  const challenge = res.headers["www-authenticate"] ?? "";
  res.resume();
  await once(res, "end");
  const valid = enabled
    ? res.statusCode === 401 &&
      challenge.includes("https://" + measureHost + "/.well-known/oauth-protected-resource/api/mcp")
    : res.statusCode === 404 && !challenge;
  if (!valid) throw new Error("unexpected MCP entry state");
  return res.statusCode;
}
/** ⑤'s requests of each class, one at a time (re-123 I5): within the anonymous bucket's burst of 100. */
const batch = 90;
const keys = ["VmRSS", "RssAnon", "RssFile", "VmHWM", "memory.current", "usage_usec"] as const;
const readScript = [
  "grep -E '^(VmRSS|RssAnon|RssFile|VmHWM):' /proc/1/status",
  'cg=$(sed -n "s/^0:://p" /proc/1/cgroup)',
  'echo "memory.current: $(cat "/sys/fs/cgroup$cg/memory.current")"',
  'echo "usage_usec: $(sed -n "s/^usage_usec //p" "/sys/fs/cgroup$cg/cpu.stat")"',
].join("\n");
/** /proc/1/stat's fields after "pid (comm) " start at its third: starttime, its 22nd, is their 20th. */
const ageScript = `echo "$(cut -d' ' -f1 /proc/uptime) $(sed 's/^.*) //' /proc/1/stat | cut -d' ' -f20) $(getconf CLK_TCK)"`;
/** Go's gctrace line: gc N @Ts P%: … A->B->C MB, D MB goal, … (the heap at the GC's start and end, live, the goal). */
const gcLine = /^gc (\d+) @([\d.]+)s \d+%: .*? (\d+)->(\d+)->(\d+) MB, (\d+) MB goal/;

/** One read of nerve by the sidecar: /proc/1/status's four in kB (KiB), memory.current in bytes, usage_usec in µs. */
export type Reading = Record<(typeof keys)[number], number>;
/** A gctrace line: @T in seconds since nerve started; the heap's MB at the GC's start and end, live, and the goal. */
type GcLine = Record<"n" | "at" | "start" | "end" | "live" | "goal", number> & { line: string };
/** nerve's age, A, by the sidecar's clocks: /proc/uptime, and /proc/1/stat's starttime in ticks of CLK_TCK. */
type Age = Record<"uptime" | "start" | "ticks" | "age", number>;
type Call = () => Promise<{ response: Response; error?: unknown }>;
/** ⑤'s figures of one class: its requests, each status's count, and the p50 and p95 of their milliseconds. */
type Batch = { requests: number; statuses: Record<string, number>; p50: number; p95: number };
/** What the measurement takes of fixtures/compose.ts's installation. */
interface Measured {
  readonly installed: {
    readonly baseURL: string;
    readonly project: Pick<ComposeProject, "compose" | "dir">;
    readonly image: { readonly version: string; readonly commit: string };
  };
}

export interface Measure {
  /**
   * Writes README's compose.override.yaml (override) and runs docker compose up -d --wait nerve: a new nerve process,
   * on whose container the sidecar starts. Once a test; the evidence is then <evidence>.json.
   */
  start(evidence: string): Promise<void>;
  read(): Promise<Reading>;
  age(): Promise<Age>;
  /** nerve's gctrace lines so far (docker compose logs nerve: the new container's). */
  gctrace(): Promise<GcLine[]>;
  /**
   * Fetches index.html and, from there, every /assets/… its HTML, JavaScript and CSS name, recursively, with the
   * files of the emoji picker's data and the files the page and the web manifest link; then, where the build is here,
   * fails naming each of its files not fetched. Answers the files, requests (one a path), bytes, what was not 200.
   */
  assets(baseURL: string): ReturnType<typeof fetchAssets>;
  /**
   * ⑤: a pause of 15 s that fills the buckets again, then batch calls of one class, one at a time; records each
   * status's count and the p50 and p95 of their milliseconds, and fails naming the first answer that is not 200: a
   * 429 answers fast and would pull the figures down unseen (re-123 I5).
   */
  each(title: string, call: Call): Promise<Batch>;
  record(entries: Record<string, unknown>): void;
}

const percentile = (sorted: number[], p: number) =>
  sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? NaN;
/** How many times each value is in values. */
export function counts(values: (string | number)[]): Record<string, number> {
  const all: Record<string, number> = {};
  for (const value of values) all[value] = (all[value] ?? 0) + 1;
  return all;
}

function parseReading(out: string): Reading {
  const values = new Map([...out.matchAll(/^([\w.]+):\s+(\d+)\b/gm)].map(([, key, value]) => [key, Number(value)]));
  const missing = keys.filter((key) => !values.has(key));
  if (missing.length > 0) throw new Error(`the sidecar's read of nerve lacks ${missing.join(", ")}:\n${out}`);
  return Object.fromEntries(keys.map((key) => [key, values.get(key)])) as Reading;
}

/** The paths a fetched file names (in quotes, backquotes or url()): /assets/… (also Vite's assets/…), ./… beside a script. */
function references(at: string, text: string): string[] {
  const found = [...text.matchAll(/["'`(\s=,]\/?(assets\/[\w\-.~@/]+)/g)].map(
    ([, ref]) => `/${ref?.replace(/\.+$/, "")}`
  );
  if (/\.(?:js|css)$/.test(at)) {
    for (const [, ref] of text.matchAll(/["'`(]\.\/([\w\-.~@]+\.\w+)/g))
      found.push(path.posix.join(path.posix.dirname(at), ref ?? ""));
  }
  if (at === "/" || at.endsWith(".json")) {
    for (const [, ref] of text.matchAll(/["']\/((?:[\w-]+\/)*[\w\-.]+\.\w+)["']/g)) found.push(`/${ref}`);
  }
  return found.flatMap((ref) => {
    if (/^\/assets\/emojibase\/[^/]+$/.test(ref)) return emojiFiles.map((file) => `${ref}/${file}`);
    return /\.\w+$/.test(ref) ? [ref] : [];
  });
}

async function fetchAssets(baseURL: string) {
  const started = performance.now();
  const seen = new Set(["/"]);
  const fetched = new Set<string>();
  const notOk: string[] = [];
  let [bytes, requests] = [0, 0];
  const take = async (at: string, next: string[]) => {
    requests += 1;
    const res = await fetch(new URL(at, baseURL), { signal: AbortSignal.timeout(30_000) });
    const body = Buffer.from(await res.arrayBuffer());
    if (res.status !== 200) return void notOk.push(`${at} ${res.status}`);
    bytes += body.length;
    fetched.add(at);
    const parsed = /^\/$|\.(?:html|js|css|json)$/.test(at) ? references(at, body.toString("utf8")) : [];
    // each path once: a file names a chunk many times, and seen grows as the loop goes
    for (const ref of parsed) {
      if (seen.has(ref)) continue;
      seen.add(ref);
      next.push(ref);
    }
  };
  for (let wave = ["/"]; wave.length > 0; ) {
    const next: string[] = [];
    for (let k = 0; k < wave.length; k += 16) {
      // sixteen files at a time, as a browser takes a few at once
      await Promise.all(wave.slice(k, k + 16).map((at) => take(at, next)));
    }
    wave = next;
  }
  if (existsSync(buildDir)) {
    const files = readdirSync(buildDir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
      .map((entry) => path.relative(buildDir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"));
    const unfetched = files.map((file) => (file === "index.html" ? "/" : `/${file}`)).filter((at) => !fetched.has(at));
    expect(unfetched.toSorted(), `the files of ${buildDir} the recursive fetch from index.html did not take`).toEqual(
      []
    );
  }
  return {
    files: fetched.size,
    requests,
    bytes,
    seconds: (performance.now() - started) / 1000,
    notOk: notOk.toSorted(),
  };
}

/**
 * The measure fixture, which the drill adds to fixtures/compose.ts's test (composeTest.extend): the drill's test is the
 * bare test, which tools/parity-read.mjs reads.
 */
export const measureFixture: [TestFixture<Measure, Measured>, { timeout: number }] = [
  async ({ installed }, use, info) => {
    const evidenceDir = process.env.NERVE_MEASURE_EVIDENCE;
    const mode = process.env.NERVE_MEASURE_MCP ?? "off";
    if (mode !== "off" && mode !== "on") throw new Error("NERVE_MEASURE_MCP must be off or on");
    const override: Record<string, string> = { GODEBUG: "gctrace=1" };
    if (mode === "on") {
      override.NERVE_MCP__ENABLED = "true";
      override.NERVE_MCP__PUBLIC_URL = "https://" + measureHost;
    }
    if (!evidenceDir) {
      throw new Error(
        "NERVE_MEASURE_EVIDENCE is not set: the directory the measurement writes its evidence to (M8 P7c spec §2.11)"
      );
    }
    const sidecar = `nerve-p7c-measure-${randomBytes(4).toString("hex")}`;
    const evidence: Record<string, unknown> = { test: info.title, started: new Date().toISOString() };
    const record = (entries: Record<string, unknown>) => Object.assign(evidence, entries);
    const { compose, dir } = installed.project;
    const exec = (script: string) => run("docker", ["exec", sidecar, "sh", "-c", script], { timeout: 30_000 });
    let name: string | undefined;
    let sidecarRun = false;
    const errors: unknown[] = [];
    try {
      await use({
        async start(file) {
          if (name) throw new Error("one measured nerve a test");
          name = file;
          const environment = Object.entries(override).map(
            ([key, value]) => `      ${key}: ${JSON.stringify(value)}\n`
          );
          writeFileSync(
            path.join(dir, "compose.override.yaml"),
            `services:\n  nerve:\n    environment:\n${environment.join("")}`
          );
          await compose(["up", "-d", "--wait", "--wait-timeout", "180", "nerve"], undefined, 200_000);
          record({ mcp: { mode, entryStatus: await probeEntry(installed.baseURL, mode === "on") } });
          const container = (await compose(["ps", "-q", "nerve"])).trim();
          const db = readFileSync(composeFile, "utf8").match(/^\s*image:\s*(postgres:\S+)\s*$/m)?.[1];
          if (!db) throw new Error(`${composeFile} names no postgres image for the sidecar`);
          sidecarRun = true;
          const options = "-d --pull never --cgroupns=host -v /sys/fs/cgroup:/sys/fs/cgroup:ro --entrypoint sleep";
          const pid = `--pid=container:${container}`;
          await run("docker", ["run", ...options.split(" "), "--name", sidecar, pid, db, "infinity"]);
          expect((await exec("tr '\\0' ' ' </proc/1/cmdline")).trim(), "the sidecar's PID 1, which it reads").toBe(
            "/nerve serve"
          );
          const [image, docker, machine, composeVersion, kernel] = await Promise.all([
            run("docker", ["inspect", "-f", "{{.Config.Image}} {{.Image}}", container]),
            run("docker", ["version", "--format", "{{.Server.Version}} {{.Server.Os}}/{{.Server.Arch}}"]),
            run("docker", ["info", "--format", "{{.NCPU}} {{.MemTotal}}"]),
            run("docker", ["compose", "version", "--short"]),
            exec("uname -srm"),
          ]);
          const [cpus, memory] = machine.trim().split(" ").map(Number);
          const [imageName, imageId] = image.trim().split(" ");
          record({
            image: { name: imageName, id: imageId, ...installed.image },
            host: `${os.type()} ${os.release()} ${os.machine()}`,
            uname: kernel.trim(),
            docker: { server: docker.trim(), compose: composeVersion.trim(), cpus, memory },
            override,
            sidecar: { name: sidecar, image: db, nerve: container },
          });
        },
        read: async () => parseReading(await exec(readScript)),
        async age() {
          const out = await exec(ageScript);
          const [uptime = NaN, start = NaN, ticks = NaN] = out.trim().split(/\s+/).map(Number);
          if (![uptime, start, ticks].every(Number.isFinite) || ticks <= 0)
            throw new Error(`the sidecar read no age of nerve: ${out}`);
          return { uptime, start, ticks, age: uptime - start / ticks };
        },
        async gctrace() {
          const logs = await compose(["logs", "--no-color", "--no-log-prefix", "nerve"], undefined, 60_000);
          return logs.split("\n").flatMap((line): GcLine[] => {
            const numbers = line.match(gcLine)?.slice(1).map(Number);
            if (!numbers) return [];
            const [n = NaN, at = NaN, start = NaN, end = NaN, live = NaN, goal = NaN] = numbers;
            return [{ n, at, start, end, live, goal, line }];
          });
        },
        assets: fetchAssets,
        async each(title, call) {
          await sleep(15_000);
          const answers: { status: number; code?: string; ms: number }[] = [];
          for (let k = 0; k < batch; k++) {
            const at = performance.now();
            // one request at a time: what each costs, not a burst
            const { response, error } = await call();
            const code = (error as { code?: string } | undefined)?.code;
            answers.push({ status: response.status, code, ms: performance.now() - at });
          }
          const ms = answers.map((answer) => answer.ms).toSorted((a, b) => a - b);
          const statuses = counts(answers.map((answer) => answer.status));
          const result = { requests: batch, statuses, p50: percentile(ms, 50), p95: percentile(ms, 95) };
          record({ [`⑤ ${title}`]: result });
          const first = answers.findIndex((answer) => answer.status !== 200);
          const shown = answers[first];
          expect(
            first,
            shown &&
              `⑤ ${title}: every answer 200, but request ${first + 1} of ${batch} answered ${shown.status} ${shown.code ?? ""}`
          ).toBe(-1);
          return result;
        },
        record,
      });
    } catch (error) {
      errors.push(error);
    } finally {
      const kept = (error: unknown) => errors.push(error);
      if (sidecarRun) {
        await run("docker", ["rm", "-f", "-v", sidecar]).catch(() => undefined);
        const left = await run("docker", ["ps", "-aq", "--filter", `name=^/${sidecar}$`]).catch(
          (error: unknown) => (kept(error), "")
        );
        if (left.trim()) kept(new Error(`the sidecar ${sidecar} is left after docker rm -f -v`));
      }
      try {
        mkdirSync(evidenceDir, { recursive: true });
        const file = path.join(evidenceDir, `${name ?? `unstarted-${info.testId}`}.json`);
        const ended = { ended: new Date().toISOString(), status: info.status, errors: errors.map(String) };
        writeFileSync(file, `${JSON.stringify({ ...evidence, ...ended }, null, 2)}\n`);
        await info.attach(path.basename(file), { path: file, contentType: "application/json" });
      } catch (error) {
        kept(error);
      }
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) throw new AggregateError(errors, "measure fixture and its cleanup failed");
  },
  // the fixture's own time, apart from the test's: the sidecar goes and the evidence is written
  { timeout: 60_000 },
];
