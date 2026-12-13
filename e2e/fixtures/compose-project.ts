import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import type { TestInfo } from "@playwright/test";
import type { QueryResultRow } from "pg";

import type { Database } from "./db";

// The compose projects of README's example compose that fixtures/compose.ts installs, backs up and restores on (M8 P7b
// spec §2.6, §2.10, R4, R14). A project is a directory of its own under os.tmpdir() holding a byte copy of
// deploy/compose.yaml, .env and the signing key; every compose call runs in that directory under the project's name (-p
// and COMPOSE_PROJECT_NAME), and README's command lines run as they are written through sh there, so that $(docker
// compose ps -aq nerve) lands on the project. README's blocks are read here: the commands a fixture runs must be in the
// block, in order, each by its first occurrence (as tools/deploy-docs.mjs reads the install block).

const root = path.resolve(import.meta.dirname, "../..");
const readmeFile = path.join(root, "README.md");
export const composeFile = path.join(root, "deploy/compose.yaml");
/** Every project of these tests is named so; compose's own name is nerve, which a person installing would use. */
export const projectPrefix = "nerve-p7b-compose-";
/** compose mounts this file of the project directory as the signing key (its secrets.nerve-signing-key). */
export const keyFile = "nerve-jwt.pem";

/** One of README's commands a fixture runs or checks: its name, how a message shows it, the pattern that finds it. */
type Step<K extends string> = readonly [K, string, RegExp];

/**
 * README's block of name (its fenced code between <!-- name:begin --> and <!-- name:end -->, trimmed): the first code
 * line that holds each step, and the block's comment lines. Throws naming each step missing or out of README's order.
 */
export function readmeSteps<K extends string>(
  name: string,
  steps: readonly Step<K>[]
): { lines: Record<K, string>; comments: string[] } {
  const lines = readFileSync(readmeFile, "utf8").split("\n");
  const [begin, end] = ["begin", "end"].map((side) => lines.findIndex((l) => l.trim() === `<!-- ${name}:${side} -->`));
  if (begin === undefined || end === undefined || begin < 0 || end < begin) {
    throw new Error(`README.md has no ${name} block (<!-- ${name}:begin --> … <!-- ${name}:end -->)`);
  }
  const code: { n: number; text: string }[] = [];
  const comments: string[] = [];
  let fenced = false;
  for (let n = begin + 1; n < end; n++) {
    const text = lines[n]?.trim() ?? "";
    if (text.startsWith("```")) fenced = !fenced;
    else if (fenced && text.startsWith("#")) comments.push(text);
    else if (fenced) code.push({ n: n + 1, text });
  }
  const found = new Map<K, { n: number; column: number; text: string }>();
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
    throw new Error(`README.md's ${name} block, whose commands this fixture runs in order: ${problems.join("; ")}`);
  }
  const texts = Object.fromEntries([...found].map(([step, { text }]) => [step, text])) as Record<K, string>;
  return { lines: texts, comments };
}

/** The locale compose initializes the database with: --locale= in its db's POSTGRES_INITDB_ARGS. */
export function initdbLocale(compose: string): string {
  const locale = compose.match(/^\s*POSTGRES_INITDB_ARGS:.*--locale=(\S+)/m)?.[1];
  if (!locale) throw new Error(`${composeFile} sets no --locale= in POSTGRES_INITDB_ARGS`);
  return locale;
}

/** Runs file with args and resolves with its stdout; rejects naming the command, its exit code and its output's end. */
export async function run(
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
export async function releaseImage(): Promise<{ name: string; version: string; revision: string }> {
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

/** A compose project of these tests in dir: every compose call and every README line runs there, under its name. */
export function composeProject(dir: string) {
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
    dir,
    compose,
    /** Runs one of README's command lines as it is written, through sh, in the project's directory. */
    shell: (line: string, timeout?: number) => run("sh", ["-c", line], { cwd: dir, env, timeout }),
    /** Removes the project, its volumes too: only a project of these tests (compose's own is nerve). */
    down: async () => {
      if (!name.startsWith(projectPrefix)) throw new Error(`down -v refused: ${name} is no ${projectPrefix}* project`);
      await compose(["down", "-v", "--remove-orphans"], undefined, 120_000);
    },
  };
}
export type ComposeProject = ReturnType<typeof composeProject>;

/** Whether this is Linux and sudo runs here without asking for a password (as deploy/smoke.sh asks it). */
export const linuxSudo = async () =>
  process.platform === "linux" &&
  run("sudo", ["-n", "true"]).then(
    () => true,
    () => false
  );
/** One of README's lines with sudo that may not ask for a password here (M8 P7b spec §2.6, re-122 重要 2). */
export const sudoN = (line: string) => line.replaceAll(/\bsudo\b/g, "sudo -n");

/** Notes a deviation from README's steps on the test and in its output. */
export function deviate(info: TestInfo, deviation: string): void {
  info.annotations.push({ type: "deviation", description: deviation });
  console.log(`compose: ${deviation}`);
}

/**
 * Writes key into the project's key file, then sets it as README's install block says: on Linux with sudo -n, README's
 * chmod 600 and sudo chown lines in README's order; elsewhere README's chmod 600, then 0644, a deviation (P7a R9).
 */
export async function writeKey(
  project: ComposeProject,
  key: string,
  lines: { keyMode: string; keyOwner: string },
  info: TestInfo
): Promise<void> {
  writeFileSync(path.join(project.dir, keyFile), key);
  if (await linuxSudo()) {
    await project.shell(sudoN(lines.keyMode));
    await project.shell(sudoN(lines.keyOwner));
    return;
  }
  await project.shell(lines.keyMode);
  chmodSync(path.join(project.dir, keyFile), 0o644);
  const why = process.platform === "linux" ? "no sudo -n here" : "Docker Desktop's mounts keep no owner";
  deviate(info, `key: mode 0644, not chown 65532:65532 after chmod 600: ${why} (M8 P7b spec §2.6, P7a R9)`);
}

/** The record nerve logs first, in docker compose logs' output: its effective configuration, secrets masked. */
export function loggedConfiguration(logs: string): Record<string, unknown> {
  for (const line of logs.split("\n")) {
    const text = line.slice(line.indexOf("|") + 1).trim();
    if (!text.startsWith("{")) continue;
    const record = JSON.parse(text) as { msg?: string; config?: Record<string, unknown> };
    if (record.msg === "configuration loaded" && record.config) return record.config;
  }
  throw new Error(`no configuration record in docker compose logs nerve:\n${logs.slice(0, 2000)}`);
}

/** The project's database, through docker compose exec's psql: rows as JSON, $1… bound as psql variables. */
export function projectDb(project: ComposeProject): Pick<Database, "query"> {
  return {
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
}

/** Fails unless no container, volume or network of the project of name is left. */
export async function expectNothingLeft(name: string): Promise<void> {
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

/** Writes the output of a compose command to a file of the test's and attaches it. */
async function attach(info: TestInfo, file: string, output: Promise<string>, contentType: string): Promise<void> {
  const where = info.outputPath(file);
  writeFileSync(where, await output);
  await info.attach(file, { path: where, contentType });
}

/**
 * Removes a project: when the test or its fixture failed and the project is up, its logs and database dump attached
 * first (as <prefix>.log and <prefix>.sql); then down -v, nothing left, its directory gone. Resolves with the errors.
 */
export async function removeProject(
  project: ComposeProject,
  info: TestInfo,
  { up, failed, prefix }: { up: boolean; failed: boolean; prefix: string }
): Promise<unknown[]> {
  const errors: unknown[] = [];
  const kept = (error: unknown) => errors.push(error);
  if (up && failed) {
    await attach(info, `${prefix}.log`, project.compose(["logs", "--no-color"]), "text/plain").catch(kept);
    const dump = project.compose(["exec", "-T", "db", "pg_dump", "-U", "nerve", "nerve"]);
    await attach(info, `${prefix}.sql`, dump, "application/sql").catch(kept);
  }
  if (up) await project.down().catch(kept);
  await expectNothingLeft(project.name).catch(kept);
  try {
    // A key chowned to 65532 on Linux goes too: unlinking needs write access to the directory only, which is ours.
    rmSync(project.dir, { recursive: true, force: true });
  } catch (error) {
    kept(error);
  }
  return errors;
}
