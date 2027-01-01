// M9: examine real local reports, but construct the upload from an allowlist of proof fields only.
// The last successful CI step publishes the fresh directory's path. No scan can reuse an old result.
import { createRequire } from "node:module";
import { appendFile, lstat, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { crc32, gunzipSync } from "node:zlib";
import { promisify } from "node:util";
import { ROOT } from "./repo.mjs";

const e2e = path.join(ROOT, "e2e");
// Use Playwright's own pinned ZIP reader (no extra package or extraction to disk).
const requirePW = createRequire(createRequire(path.join(e2e, "package.json")).resolve("@playwright/test/cli"));
const { yauzl } = createRequire(requirePW.resolve("playwright"))("playwright-core/lib/utilsBundle");
const maxFile = 256 * 1024 * 1024;

function check(ok) {
  if (!ok) throw new Error("E2E artifact verification failed");
}

async function zipEntries(bytes, examine) {
  const zip = await promisify(yauzl.fromBuffer)(bytes, { lazyEntries: true });
  try {
    await new Promise((resolve, reject) => {
      zip.on("error", reject);
      zip.on("end", resolve);
      zip.on("entry", (entry) => {
        async function read() {
          check(!entry.isEncrypted() && entry.uncompressedSize <= maxFile);
          const stream = await promisify(zip.openReadStream.bind(zip))(entry);
          const chunks = [];
          for await (const chunk of stream) chunks.push(chunk);
          const data = Buffer.concat(chunks);
          check(data.length === entry.uncompressedSize && crc32(data) === entry.crc32);
          await examine(entry.fileName, data);
          zip.readEntry();
        }
        read().catch(reject);
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
}

// Read one payload at a time to bound peak memory on CI.
/* oxlint-disable no-await-in-loop */
export async function inspect(root, signal) {
  let budget = 2 * 1024 * 1024 * 1024;
  let entries = 100000;
  async function examine(name, data, depth = 0) {
    signal?.throwIfAborted();
    check(depth <= 6 && --entries >= 0 && data.length <= maxFile && (budget -= data.length) >= 0);
    check(!name.includes("M9_SENTINEL_") && !data.includes("M9_SENTINEL_"));
    if (/\.zip$/i.test(name) || data.subarray(0, 2).toString() === "PK") {
      await zipEntries(data, (inner, bytes) => examine(inner, bytes, depth + 1));
    } else if (/\.gz$/i.test(name) || (data[0] === 31 && data[1] === 139)) {
      await examine("expanded", gunzipSync(data, { maxOutputLength: maxFile }), depth + 1);
    } else if (data.includes("data:application/zip;base64,")) {
      // The HTML reporter embeds its JSON and attachments in an inline ZIP.
      for (const part of data.toString("utf8").split("data:application/zip;base64,").slice(1)) {
        const encoded = part.match(/^[A-Za-z0-9+/]+=*/)?.[0];
        check(encoded && encoded.length % 4 === 0);
        await examine("report.zip", Buffer.from(encoded, "base64"), depth + 1);
      }
    }
  }
  async function walk(file) {
    signal?.throwIfAborted();
    const stat = await lstat(file);
    check(!stat.isSymbolicLink() && !file.includes("M9_SENTINEL_"));
    if (stat.isDirectory()) {
      for (const item of await readdir(file)) await walk(path.join(file, item));
    } else {
      check(stat.isFile() && stat.size <= maxFile);
      await examine(path.basename(file), await readFile(file));
    }
  }
  await walk(root);
}

/* oxlint-enable no-await-in-loop */
const keys = (value, names) => Object.keys(value).toSorted().join(" ") === names;

export async function publish(root, run, signal) {
  signal?.throwIfAborted();
  check(typeof run === "string" && /^\d+-\d+-\d+$/.test(run));
  const results = path.join(root, "test-results");
  const report = path.join(root, "playwright-report");
  const proof = JSON.parse(await readFile(path.join(results, "run.json"), "utf8"));
  check(keys(proof, "run status tests") && proof.run === run && ["passed", "failed"].includes(proof.status));
  check(Array.isArray(proof.tests) && proof.tests.length > 0);
  for (const entry of proof.tests) {
    if ("proof" in entry) {
      check(keys(entry, "assertions browser id proof status") && entry.id !== "ordinary");
      check(keys(entry.proof, "calls common lane pat protocol session"));
      check(["page", "api", "mcp"].includes(entry.proof.lane));
      for (const field of ["calls", "common", "pat", "protocol", "session"]) {
        const n = entry.proof[field];
        check(Number.isSafeInteger(n) && n >= 0 && n <= 10000);
      }
    } else check(keys(entry, "assertions browser id status"));
    check(typeof entry.id === "string" && /^(L(?:[1-9]|1[0-9]|2[0-7])|ordinary)$/.test(entry.id));
    check(["chromium", "firefox", "webkit"].includes(entry.browser));
    check(["passed", "failed", "timedOut", "skipped"].includes(entry.status));
    check(Number.isSafeInteger(entry.assertions) && entry.assertions >= 0);
  }
  check((await lstat(path.join(report, "index.html"))).isFile());
  await inspect(report, signal);
  await inspect(results, signal);
  const privatePath = path.join(root, "test-results-mcp");
  if ((await readdir(root)).includes("test-results-mcp")) await inspect(privatePath, signal);
  signal?.throwIfAborted();
  const staging = await mkdtemp(path.join(report, "verified-"));
  try {
    await writeFile(path.join(staging, "run.json"), JSON.stringify(proof), { flag: "wx", mode: 0o600 });
    await inspect(staging, signal);
    check((await readdir(staging)).join() === "run.json");
    signal?.throwIfAborted();
    return staging;
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
}

if (import.meta.main) {
  try {
    if (process.argv[3] === "--inspect") {
      await inspect(process.argv[2]);
    } else {
      const dir = await publish(process.argv[2] ?? e2e, process.env.NERVE_E2E_ARTIFACT_RUN);
      if (process.argv[3] === "--ci") await appendFile(process.env.GITHUB_OUTPUT, `upload=${dir}\n`);
      else console.log(dir);
    }
  } catch {
    console.error("E2E artifacts rejected. No report cleared for upload.");
    process.exitCode = 1;
  }
}
