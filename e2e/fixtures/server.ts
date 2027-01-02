import { execFile, spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { closeSync, mkdirSync, openSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

/** The binary under test: make build compiles it with the web frontend embedded. */
const binary = path.resolve(import.meta.dirname, "../../bin/nerve");

/** nerve connects with this application_name, so its sessions show in pg_stat_activity. */
export const applicationName = "nerve";

const readyTimeoutMs = 30_000;
const stopTimeoutMs = 30_000;
const commandTimeoutMs = 60_000;
const pollIntervalMs = 100;

/**
 * The worker-fixture timeout for `nerve` in test.ts: the default (the
 * stories' own, 60 s, shared by setup and teardown) is no longer than the
 * fixture's own timeouts together, so those — and the "(log: …)" errors
 * they produce — might not fire first.
 */
export const nerveFixtureTimeoutMs = readyTimeoutMs + stopTimeoutMs + 10_000;

/** How the fixture configures a nerve process. */
export interface NerveOptions {
  /** Private stories discard stdout/stderr before any log file is created. */
  silent?: boolean;
  /**
   * As a deployment runs it: the base configuration, with neither NERVE_ENV=test nor the test upload capacity.
   * env then carries every setting the deployment makes, NERVE_ENV among them.
   */
  deployment?: boolean;
  /**
   * The nerve program to run instead of bin/nerve: a drill's, NERVE_RELEASE_PROGRAM, so that release-build.yml's
   * runtime and runtime-release run the Linux program they check, that job's build and the release's (M8 P7b spec
   * §2.8, R13; M8 P7c spec §2.12).
   */
  program?: string;
}

// Catalog stories upload many real files from one loopback address.
// Keep the limiter enabled with an explicit test-only capacity; reads keep the shipped limits.
const testUploadCapacity = {
  NERVE_FILES__UPLOAD_RATE__PER_MINUTE: "10000",
  NERVE_FILES__UPLOAD_RATE__BURST: "1000",
};

/** A nerve serve process of this run. */
export interface Nerve {
  readonly baseURL: string;
  /** This process's explicit storage root; a clock world reuses it on restart. */
  readonly storageRoot: string;
  /** Exit status of this exact child process; null while it is running. */
  readonly exitCode: number | null;
  /** Sends SIGTERM and waits for nerve to exit with code 0. */
  stop(): Promise<void>;
}

/**
 * Runs a nerve command, such as migrate up or users create, with the test
 * configuration (or, for a deployment, the base one) on the database at
 * databaseUrl, plus the variables of env. input, a password for instance, is
 * its standard input, which is closed after it, so a command that reads more
 * gets end of file rather than waiting. It rejects when the command exits
 * non-zero, with the exit code as the error's code and its stdout and
 * stderr, and kills it after commandTimeoutMs: global setup runs it before
 * any Playwright timeout applies.
 */
export async function runNerve(
  args: string[],
  databaseUrl: string,
  input = "",
  env: Record<string, string> = {},
  options: NerveOptions = {}
): Promise<{ stdout: string; stderr: string }> {
  const run = promisify(execFile)(options.program ?? binary, args, {
    env: { ...nerveEnv(databaseUrl, options), ...env },
    timeout: commandTimeoutMs,
    killSignal: "SIGKILL",
  });
  run.child.stdin?.end(input);
  return run;
}

/**
 * Starts nerve serve with the test configuration (or, for a deployment, the
 * base one), plus the variables of env (e.g. NERVE_AUTH__SIGNUP_ENABLED=false
 * for a nerve with sign-up off), and waits until /readyz answers 200. nerve
 * listens on a port the system picks and writes its address to
 * server.addr_file, next to logFile, which gets its output.
 */
export async function startNerve(
  databaseUrl: string,
  logFile: string,
  env: Record<string, string> = {},
  options: NerveOptions = {}
): Promise<Nerve> {
  mkdirSync(path.dirname(logFile), { recursive: true });
  const addrFile = logFile.replace(/\.log$/, "") + ".addr";
  const storageRoot = env.NERVE_FILES__LOCAL__ROOT ?? path.resolve(logFile.replace(/\.log$/, "") + ".files");
  rmSync(addrFile, { force: true });
  const log = options.silent ? "ignore" : openSync(logFile, "w");
  const child = spawn(options.program ?? binary, ["serve"], {
    env: {
      ...nerveEnv(databaseUrl, options),
      NERVE_SERVER__ADDR: "127.0.0.1:0",
      NERVE_SERVER__ADDR_FILE: addrFile,
      NERVE_FILES__LOCAL__ROOT: storageRoot,
      ...(options.deployment ? {} : testUploadCapacity),
      ...env,
    },
    stdio: ["ignore", log, log],
  });
  if (typeof log === "number") closeSync(log); // the child has its own copy
  // A spawn failure (ENOENT/EACCES) emits "error" instead of "exit"; capture it
  // so waitUntilReady can surface it through the same log-path error below.
  let spawnError: Error | undefined;
  child.once("error", (err) => {
    spawnError = err;
  });
  try {
    const baseURL = await waitUntilReady(child, addrFile, Date.now() + readyTimeoutMs, () => spawnError);
    return {
      baseURL,
      storageRoot,
      get exitCode() {
        return child.exitCode;
      },
      stop: () => stop(child, logFile),
    };
  } catch (err) {
    await kill(child);
    throw new Error(`nerve did not become ready (log: ${logFile})`, { cause: err });
  }
}

/**
 * The test configuration on the given database, or for a deployment only the database; the caller's own NERVE_*
 * variables are left out.
 */
function nerveEnv(databaseUrl: string, { deployment = false }: NerveOptions): NodeJS.ProcessEnv {
  const url = new URL(databaseUrl);
  url.searchParams.set("application_name", applicationName);
  const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith("NERVE_"));
  return {
    ...Object.fromEntries(inherited),
    ...(deployment ? {} : { NERVE_ENV: "test" }),
    NERVE_DATABASE__URL: url.toString(),
  };
}

/** The address nerve wrote to addrFile; undefined until it has. nerve renames the file into place, so it is never partial. */
function readAddr(addrFile: string): string | undefined {
  try {
    return readFileSync(addrFile, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw err;
  }
}

/**
 * Waits until nerve has written its address and /readyz there answers 200,
 * and returns the base URL; fails when nerve exits, fails to spawn, or the
 * deadline passes. Each request may only use the time left, so a server that
 * accepts the connection but never answers cannot hold the wait past the
 * deadline.
 */
async function waitUntilReady(
  child: ChildProcess,
  addrFile: string,
  deadline: number,
  spawnError: () => Error | undefined
): Promise<string> {
  for (;;) {
    const failure = spawnError();
    if (failure) {
      throw failure;
    }
    if (child.exitCode !== null) {
      throw new Error(`nerve exited with code ${child.exitCode}`);
    }
    const timeLeft = deadline - Date.now();
    if (timeLeft <= 0) {
      throw new Error(`nerve did not answer /readyz with 200 within ${readyTimeoutMs} ms`);
    }
    const addr = readAddr(addrFile);
    if (addr !== undefined) {
      const baseURL = `http://${addr}`;
      const ready = await fetch(`${baseURL}/readyz`, { signal: AbortSignal.timeout(timeLeft) }).then(
        (res) => res.ok,
        () => false // no answer before the deadline
      );
      if (ready) {
        return baseURL;
      }
    }
    await sleep(pollIntervalMs);
  }
}

/** Kills a nerve that never became ready and waits until it is gone. */
async function kill(child: ChildProcess): Promise<void> {
  // No pid: the spawn failed, so there is no process and no "exit" to wait for.
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) {
    return;
  }
  const exited = once(child, "exit");
  child.kill("SIGKILL");
  await exited;
}

async function stop(child: ChildProcess, logFile: string): Promise<void> {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    const timer = setTimeout(() => child.kill("SIGKILL"), stopTimeoutMs);
    await exited;
    clearTimeout(timer);
  }
  if (child.exitCode !== 0) {
    throw new Error(`nerve did not exit cleanly: code ${child.exitCode}, signal ${child.signalCode} (log: ${logFile})`);
  }
}
