import { execFile } from "node:child_process";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { appendFileSync, chmodSync, copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { test as base, expect, type TestInfo } from "@playwright/test";
import type { QueryResultRow } from "pg";

import { emailFor, password } from "./auth";
import type { Database } from "./db";
import { pickHostPort } from "./host-port";

// nerve installed as README's 安装（示例 compose） says, on a copy of deploy/compose.yaml in a project directory of its
// own (M8 P7b spec §2.6, R4, R13). The image is NERVE_RELEASE_IMAGE, else this machine's nerve:<NERVE_VERSION>-<arch>
// that make dist and make image built; P8 gives the release's on a Linux runner. Before it runs anything, the fixture
// checks that the commands it runs are in README's install block, in order, each by its first occurrence (as
// tools/deploy-docs.mjs's D2 reads it); the key is made by Node's crypto (openssl genpkey's format, which D2 holds README
// to), and README's .env line, key lines and three checks after the install run as README writes them. compose runs as
// it is, no override and no published database port: the database is read through docker compose exec's psql.

const root = path.resolve(import.meta.dirname, "../..");
const readmeFile = path.join(root, "README.md");
const composeFile = path.join(root, "deploy/compose.yaml");
/** Every project of these tests is named so; compose's own name is nerve, which a person installing would use. */
const projectPrefix = "nerve-p7b-compose-";
/** compose mounts this file of the project directory as the signing key (its secrets.nerve-signing-key). */
const keyFile = "nerve-jwt.pem";

/** The install block's commands the fixture runs or checks, in README's order. */
const steps = [
  ["keyMode", `chmod 600 ${keyFile}`, /\bchmod 600 nerve-jwt\.pem(?=\s|$)/],
  ["keyOwner", `chown 65532:65532 ${keyFile}`, /\bchown 65532:65532 nerve-jwt\.pem(?=\s|$)/],
  ["env", "the line that writes .env", /(?:^|\s)>>?\s*\.env(?=\s|$)/],
  ["envMode", "chmod 600 .env", /\bchmod 600 \.env(?=\s|$)/],
  ["up", "docker compose up -d --wait", /\bdocker compose up -d --wait(?=\s|$)/],
  [
    "account",
    "docker compose run --rm -T nerve users create --email",
    /\bdocker compose run --rm -T nerve users create --email\b/,
  ],
  ["locale", "psql reading pg_database's datctype", /\bpsql\b.*\bdatctype\b.*\bpg_database\b/],
  ["ready", "curl …/readyz", /\bcurl\b.*\/readyz\b/],
  ["logs", "docker compose logs nerve", /\bdocker compose logs nerve(?=\s|$)/],
] as const;
type Step = (typeof steps)[number][0];

/**
 * The install block's code lines (between <!-- install:begin --> and <!-- install:end -->, in code fences, comments
 * left out) that hold each step: its first occurrence. Throws naming each step missing or out of README's order.
 */
function installSteps(): Record<Step, string> {
  const lines = readFileSync(readmeFile, "utf8").split("\n");
  const [begin, end] = ["begin", "end"].map((side) => lines.findIndex((l) => l.trim() === `<!-- install:${side} -->`));
  if (begin === undefined || end === undefined || begin < 0 || end < begin) {
    throw new Error("README.md has no install block (<!-- install:begin --> … <!-- install:end -->)");
  }
  const code: { n: number; text: string }[] = [];
  let fenced = false;
  for (let n = begin + 1; n < end; n++) {
    const text = lines[n]?.trim() ?? "";
    if (text.startsWith("```")) fenced = !fenced;
    else if (fenced && !text.startsWith("#")) code.push({ n: n + 1, text });
  }
  const found = new Map<Step, { n: number; column: number; text: string }>();
  const problems: string[] = [];
  let before: { shown: string; n: number; column: number } | undefined;
  for (const [step, shown, re] of steps) {
    const line = code.find(({ text }) => re.test(text));
    if (!line) {
      problems.push(`no ${shown}`);
      continue;
    }
    const at = { n: line.n, column: line.text.search(re) };
    if (before && (at.n < before.n || (at.n === before.n && at.column < before.column))) {
      problems.push(`${shown} (README.md:${at.n}) comes before ${before.shown} (README.md:${before.n})`);
    }
    found.set(step, { ...at, text: line.text });
    before = { shown, ...at };
  }
  if (problems.length > 0) {
    throw new Error(`README.md's install block, whose commands this fixture runs in order: ${problems.join("; ")}`);
  }
  return Object.fromEntries([...found].map(([step, { text }]) => [step, text])) as Record<Step, string>;
}

/** The locale compose initializes the database with: --locale= in its db's POSTGRES_INITDB_ARGS. */
function initdbLocale(compose: string): string {
  const locale = compose.match(/^\s*POSTGRES_INITDB_ARGS:.*--locale=(\S+)/m)?.[1];
  if (!locale) throw new Error(`${composeFile} sets no --locale= in POSTGRES_INITDB_ARGS`);
  return locale;
}

/** Runs file with args and resolves with its stdout; rejects naming the command, its exit code and its output's end. */
async function run(
  file: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv; input?: string; timeout?: number } = {}
): Promise<string> {
  const { cwd, env, input = "", timeout = 60_000 } = options;
  const child = promisify(execFile)(file, args, { cwd, env, timeout, killSignal: "SIGKILL", maxBuffer: 1 << 26 });
  child.child.stdin?.end(input);
  try {
    return (await child).stdout;
  } catch (error) {
    const { code, stdout = "", stderr = "" } = error as { code?: unknown; stdout?: string; stderr?: string };
    const end = `${stdout}${stderr}`.trim().split("\n").slice(-20).join("\n");
    throw new Error(`${[file, ...args].join(" ")} exited ${String(code)}:\n${end}`, { cause: error });
  }
}

/** The image to install, with the version and revision its labels give (GET /api/v0/instance reports both). */
async function releaseImage(): Promise<{ name: string; version: string; revision: string }> {
  const arch = ({ arm64: "arm64", x64: "amd64" } as Record<string, string>)[process.arch];
  const version = process.env.NERVE_VERSION;
  const how = `make dist and make image ARCH=${arch ?? "<amd64|arm64>"} first, or give NERVE_RELEASE_IMAGE`;
  const name = process.env.NERVE_RELEASE_IMAGE || (version && arch ? `nerve:${version}-${arch}` : undefined);
  if (!name) throw new Error(`no image to install: neither NERVE_RELEASE_IMAGE nor NERVE_VERSION is set (${how})`);
  const labels = await run("docker", ["image", "inspect", "-f", "{{json .Config.Labels}}", name]).then(
    (out) => (JSON.parse(out) ?? {}) as Record<string, string>,
    (error: unknown) => {
      throw new Error(`the image ${name} is not here (${how})`, { cause: error });
    }
  );
  const [imageVersion, revision] = ["version", "revision"].map((key) => labels[`org.opencontainers.image.${key}`]);
  if (!imageVersion || !revision) throw new Error(`the image ${name} has no version or revision label`);
  return { name, version: imageVersion, revision };
}

/** A compose project of these tests: every compose call and every README line runs in its directory, under its name. */
function composeProject(dir: string) {
  const name = `${projectPrefix}${randomBytes(4).toString("hex")}`;
  // compose takes its variables from the project's .env alone, and its project from -p and COMPOSE_PROJECT_NAME
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(?:NERVE|COMPOSE)_/.test(key))),
    COMPOSE_PROJECT_NAME: name,
  };
  const compose = (args: string[], input?: string, timeout?: number) =>
    run("docker", ["compose", "-p", name, ...args], { cwd: dir, env, input, timeout });
  return {
    name,
    compose,
    /** Runs one of README's command lines as it is written, through sh, in the project's directory. */
    shell: (line: string) => run("sh", ["-c", line], { cwd: dir, env }),
    /** Removes the project, its volumes too: only a project of these tests (compose's own is nerve). */
    down: async () => {
      if (!name.startsWith(projectPrefix)) throw new Error(`down -v refused: ${name} is no ${projectPrefix}* project`);
      await compose(["down", "-v", "--remove-orphans"], undefined, 120_000);
    },
  };
}

/** Whether sudo runs here without asking for a password (as deploy/smoke.sh asks it). */
const sudoWithoutPassword = () =>
  run("sudo", ["-n", "true"]).then(
    () => true,
    () => false
  );

/** The record nerve logs first, in docker compose logs' output: its effective configuration, secrets masked. */
function loggedConfiguration(logs: string): Record<string, unknown> {
  for (const line of logs.split("\n")) {
    const text = line.slice(line.indexOf("|") + 1).trim();
    if (!text.startsWith("{")) continue;
    const record = JSON.parse(text) as { msg?: string; config?: Record<string, unknown> };
    if (record.msg === "configuration loaded" && record.config) return record.config;
  }
  throw new Error(`no configuration record in docker compose logs nerve:\n${logs.slice(0, 2000)}`);
}

/** Fails unless no container, volume or network of the project is left. */
async function expectNothingLeft(name: string): Promise<void> {
  const label = `label=com.docker.compose.project=${name}`;
  const lists: [string, string[]][] = [
    ["containers", ["ps", "-aq", "--filter", label]],
    ["volumes", ["volume", "ls", "-q", "--filter", label]],
    ["networks", ["network", "ls", "-q", "--filter", label]],
    [`volumes named ${name}*`, ["volume", "ls", "-q", "--filter", `name=${name}`]],
  ];
  const counts = await Promise.all(
    lists.map(async ([what, args]) => `${what} ${(await run("docker", args)).split(/\s+/).filter(Boolean).length}`)
  );
  if (counts.some((count) => !count.endsWith(" 0"))) throw new Error(`the project ${name} left ${counts.join(", ")}`);
}

/** A compose installation that README's steps made: what the tests read it with. */
interface Installed {
  readonly baseURL: string;
  /** The first account's address; its password is fixtures/auth.ts's. */
  readonly email: string;
  /** The installation's database, through docker compose exec's psql: rows as JSON, $1… bound as psql variables. */
  readonly db: Pick<Database, "query">;
  /** The locale compose initialized the database with. */
  readonly locale: string;
  /** The labels of the image installed. */
  readonly image: { readonly version: string; readonly commit: string };
  /** The configuration nerve logged first. */
  readonly configuration: Record<string, unknown>;
}

/** Writes the output of a compose command to a file of the test's and attaches it. */
async function attach(info: TestInfo, file: string, output: Promise<string>, contentType: string): Promise<void> {
  const where = info.outputPath(file);
  writeFileSync(where, await output);
  await info.attach(file, { path: where, contentType });
}

export const composeTest = base.extend<{ installed: Installed }>({
  installed: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright reads a fixture's dependencies from this pattern
    async ({}, use, info) => {
      const lines = installSteps();
      expect(lines.ready, "README's /readyz check, whose port 8080 the fixture swaps for its own").toContain(":8080/");
      const image = await releaseImage();
      const composeText = readFileSync(composeFile, "utf8");
      const locale = initdbLocale(composeText);
      // The project directory holds what compose bind-mounts (the key), so it is a new one under os.tmpdir(), never under
      // the test's output: Playwright deletes and makes e2e/test-results again as each run starts, and Docker Desktop's
      // file sharing then does not see new names under it ("bind source path does not exist", found at M8 P7b's mid
      // checkpoint). The attachments stay in the test's output.
      const dir = mkdtempSync(path.join(tmpdir(), projectPrefix));
      const project = composeProject(dir);
      const errors: unknown[] = [];
      let started = false;
      try {
        // README step 2: compose.yaml (deploy/compose.yaml, byte for byte) and the signing key in one directory
        copyFileSync(composeFile, path.join(dir, "compose.yaml"));
        const key = generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" });
        writeFileSync(path.join(dir, keyFile), key);
        if (process.platform === "linux" && (await sudoWithoutPassword())) {
          // README's two lines, in README's order; sudo may not ask for a password here (M8 P7b spec §2.6, re-122 重要 2)
          await project.shell(lines.keyMode.replaceAll(/\bsudo\b/g, "sudo -n"));
          await project.shell(lines.keyOwner.replaceAll(/\bsudo\b/g, "sudo -n"));
        } else {
          await project.shell(lines.keyMode);
          chmodSync(path.join(dir, keyFile), 0o644);
          const why = process.platform === "linux" ? "no sudo -n here" : "Docker Desktop's mounts keep no owner";
          const deviation = `key: mode 0644, not chown 65532:65532 after chmod 600: ${why} (M8 P7b spec §2.6, P7a R9)`;
          info.annotations.push({ type: "deviation", description: deviation });
          console.log(`compose: ${deviation}`);
        }
        // README step 3: the password in .env, then the image (step 1) and a port of the test's
        await project.shell(lines.env);
        const port = await pickHostPort();
        appendFileSync(path.join(dir, ".env"), `NERVE_IMAGE=${image.name}\nNERVE_PORT=${port}\n`);
        await project.shell(lines.envMode);
        // README steps 4 and 5
        started = true;
        await project.compose(["up", "-d", "--wait", "--wait-timeout", "180"], undefined, 200_000);
        const email = emailFor(info, "owner");
        await project.compose(["run", "--rm", "-T", "nerve", "users", "create", "--email", email], `${password}\n`);
        // README step 6: the three checks after the install, as README writes them, on the test's port
        expect((await project.shell(lines.locale)).trim(), `README's check: ${lines.locale}`).toBe(
          `${locale}|${locale}`
        );
        const ready = lines.ready.replace(":8080/", `:${port}/`);
        expect(JSON.parse(await project.shell(ready)), `README's check: ${ready}`).toEqual({ status: "ok" });
        const configuration = loggedConfiguration(await project.shell(lines.logs));
        expect(configuration, `README's check: ${lines.logs}`).toMatchObject({
          env: "prod",
          database: { auto_migrate: false },
        });
        const db = {
          async query<Row extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<Row[]> {
            const variables = params.flatMap((value, k) => {
              if (typeof value !== "string" && typeof value !== "number") throw new Error(`$${k + 1} is ${value}`);
              return ["-v", `p${k + 1}=${value}`];
            });
            const script = `SELECT coalesce(json_agg(r), '[]'::json) FROM (${sql.replaceAll(/\$(\d+)/g, ":'p$1'")}) r;\n`;
            const psql = ["psql", "-U", "nerve", "-d", "nerve", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1"];
            return JSON.parse(await project.compose(["exec", "-T", "db", ...psql, ...variables, "-f", "-"], script));
          },
        };
        const baseURL = `http://127.0.0.1:${port}`;
        await use({
          baseURL,
          email,
          db,
          locale,
          image: { version: image.version, commit: image.revision },
          configuration,
        });
      } catch (error) {
        errors.push(error);
      } finally {
        const kept = (error: unknown) => errors.push(error);
        if (started && (errors.length || info.status !== info.expectedStatus)) {
          await attach(info, "compose.log", project.compose(["logs", "--no-color"]), "text/plain").catch(kept);
          const dump = project.compose(["exec", "-T", "db", "pg_dump", "-U", "nerve", "nerve"]);
          await attach(info, "compose.sql", dump, "application/sql").catch(kept);
        }
        if (started) await project.down().catch(kept);
        await expectNothingLeft(project.name).catch(kept);
        try {
          // A key chowned to 65532 on Linux goes too: unlinking needs write access to the directory only, which is ours.
          rmSync(dir, { recursive: true, force: true });
        } catch (error) {
          kept(error);
        }
      }
      if (errors.length === 1) throw errors[0];
      if (errors.length > 1) throw new AggregateError(errors, "compose fixture and its cleanup failed");
    },
    // up --wait waits at most 180 s for nerve's health; down waits up to compose's 45 s stop_grace_period
    { timeout: 360_000 },
  ],
});
