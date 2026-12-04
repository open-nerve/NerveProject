/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createServer, type Server } from "node:net";

import { expect, test } from "@playwright/test";

import {
  bindsNow,
  choosePort,
  hostPortBand,
  hostPortRefused,
  onHostPort,
  pickHostPort,
  withReaperPort,
} from "../../fixtures/host-port";

const inBand = (port: number) => port >= hostPortBand.first && port <= hostPortBand.last;

/**
 * The ports this file has offered or been handed: the fixture can have handed out no other in this worker, so a port
 * of the band outside this set is one it has not given out yet (the cases hold under --repeat-each too).
 */
const seen = new Set<number>();

/** Servers holding a port until the test ends. */
const holders: Server[] = [];

/** Listens on host:port until the test ends; resolves once the port is held. */
async function hold(port: number, host: string): Promise<void> {
  const server = createServer();
  holders.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen({ port, host }, resolve);
  });
}
test.afterEach(async () => {
  await Promise.all(holders.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});

const warn = console.warn;
test.afterEach(() => {
  console.warn = warn;
});

/**
 * Records what console.warn prints until the test ends, in place of printing it: onHostPort's line before each new
 * start would come from a stand-in refusal here, and read in the run's log as a real one.
 */
function recordWarnings(): string[] {
  const lines: string[] = [];
  console.warn = (...args: unknown[]) => {
    lines.push(args.map(String).join(" "));
  };
  return lines;
}

/** n ports of the band that this file has not seen and that bind now. */
async function freshPorts(n: number): Promise<number[]> {
  const ports: number[] = [];
  for (let port = hostPortBand.first; port <= hostPortBand.last && ports.length < n; port++) {
    // eslint-disable-next-line no-await-in-loop -- one bind check at a time, in the order of the band.
    if (seen.has(port) || !(await bindsNow(port))) continue;
    seen.add(port);
    ports.push(port);
  }
  expect(ports, `fresh ports in [${hostPortBand.first}, ${hostPortBand.last}]`).toHaveLength(n);
  return ports;
}

/** Answers the candidates in turn, then 0, which lies outside the band. */
function script(...candidates: number[]): () => number {
  return () => candidates.shift() ?? 0;
}
const anyPort = () => Promise.resolve(true);

/** Docker Desktop refusing a host port held on the Mac, as the node client reports it (M8/P1a t8-probe-refusal). */
const desktopRefusal = new Error(
  "(HTTP code 500) server error - ports are not available: exposing port TCP 0.0.0.0:25449 -> 127.0.0.1:0: " +
    "listen tcp 0.0.0.0:25449: bind: address already in use"
);

/** lines are onHostPort's, one per start refused on ports in turn: each names its port, the start (k of 3) and why. */
function expectRestarts(lines: string[], ports: number[]): void {
  expect(lines, lines.join("\n")).toHaveLength(ports.length);
  ports.forEach((port, k) => {
    expect(lines[k]).toContain(`port ${port} refused on start ${k + 1} of 3`);
    expect(lines[k]).toContain(desktopRefusal.message);
  });
}

/** A start answering its calls with the next of outcomes (an error to throw, or a value), recording each port. */
function scripted<C>(...outcomes: (Error | C)[]) {
  const ports: number[] = [];
  const start = (port: number) => {
    ports.push(port);
    seen.add(port);
    const outcome = outcomes.shift();
    return outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome as C);
  };
  return { start, ports };
}

test("host port: picks only ports in the band", async () => {
  const [port] = await freshPorts(1);
  expect(await choosePort(script(0, 19999, 32768, 49152, 55000, 60999, 65535, port!), anyPort)).toBe(port);
  const picked = await pickHostPort();
  seen.add(picked);
  expect(inBand(picked), `pickHostPort gave ${picked}`).toBe(true);
});

test("host port: passes over a port held on 127.0.0.1 or 0.0.0.0", async () => {
  const [loopback, wildcard, free] = await freshPorts(3);
  await hold(loopback!, "127.0.0.1");
  await hold(wildcard!, "0.0.0.0");
  expect(await choosePort(script(loopback!, wildcard!, free!), bindsNow)).toBe(free);
});

test("host port: never hands out a port twice in one process", async () => {
  const [first, second] = await freshPorts(2);
  const next = script(first!, first!, second!);
  expect(await choosePort(next, anyPort)).toBe(first);
  expect(await choosePort(next, anyPort)).toBe(second);
});

test("host port: knows Docker's refusals of a host port and the wait for its binding running out", () => {
  const refused = [
    desktopRefusal,
    new Error(
      "(HTTP code 500) server error - ports are not available: exposing port TCP 127.0.0.1:20471 -> 127.0.0.1:0: " +
        "listen tcp4 127.0.0.1:20471: bind: address already in use"
    ),
    new Error(
      "(HTTP code 500) server error - failed to set up container networking: driver failed programming external " +
        "connectivity on endpoint nerve-s3-e2e-1f (3c9a): failed to listen on TCP socket: address already in use"
    ),
    new Error(
      "(HTTP code 500) server error - driver failed programming external connectivity on endpoint nerve-pg (1195ba7d): " +
        "Bind for 0.0.0.0:25449 failed: port is already allocated"
    ),
    new Error("Timed out after 10000ms while waiting for container ports to be bound to the host"),
    new Error("S3 startup failed (nerve-s3-e2e-1f)", {
      cause: new Error("S3 child startup failed", { cause: desktopRefusal }),
    }),
  ];
  for (const error of refused) expect(hostPortRefused(error), error.message).toBe(true);
  const others: unknown[] = [
    new Error("readied hook: listen tcp 127.0.0.1:5432: bind: address already in use"),
    new Error("(HTTP code 404) no such container - No such image: postgres:18.6"),
    new Error("S3 startup exceeded 90s"),
    // A refusal whose cleanup failed: the container may still be there, so no start follows.
    new AggregateError([desktopRefusal, new Error("cleanup refused")], "S3 startup and cleanup failed"),
    undefined,
  ];
  for (const error of others) expect(hostPortRefused(error), String(error)).toBe(false);
});

test("host port: a start Docker refuses starts again on a new port, three starts at most", async () => {
  const printed = recordWarnings();
  const twice = scripted(desktopRefusal, desktopRefusal, "started");
  expect(await onHostPort(twice.start)).toBe("started");
  expect(twice.ports).toHaveLength(3);
  expect(new Set(twice.ports).size, `ports ${twice.ports}`).toBe(3);
  expect(twice.ports.every(inBand), `ports ${twice.ports}`).toBe(true);
  expectRestarts(printed.splice(0), twice.ports.slice(0, 2));

  const always = scripted(desktopRefusal, desktopRefusal, desktopRefusal, "never");
  await expect(onHostPort(always.start)).rejects.toMatchObject({ message: /3 starts/, cause: desktopRefusal });
  expect(always.ports).toHaveLength(3);
  expectRestarts(printed, always.ports.slice(0, 2));
});

test("host port: any other failure of a start returns at once", async () => {
  const other = new Error("(HTTP code 404) no such container - No such image: postgres:18.6");
  const once = scripted(other, "never");
  await expect(onHostPort(once.start)).rejects.toBe(other);
  expect(once.ports).toHaveLength(1);
});

test("host port: the reaper gets a port in the band unless one is given, and a new one after a refusal", async () => {
  const absent: NodeJS.ProcessEnv = {};
  await withReaperPort(absent, pickHostPort);
  const chosen = Number(absent.TESTCONTAINERS_RYUK_PORT);
  seen.add(chosen);
  expect(inBand(chosen), `TESTCONTAINERS_RYUK_PORT=${absent.TESTCONTAINERS_RYUK_PORT}`).toBe(true);

  const given: NodeJS.ProcessEnv = { TESTCONTAINERS_RYUK_PORT: "41234" };
  await withReaperPort(given, () => Promise.reject(new Error("a given reaper port is kept")));
  expect(given.TESTCONTAINERS_RYUK_PORT).toBe("41234");

  // The refusal may have been the reaper's: testcontainers creates it again with the next start, on the new port.
  const printed = recordWarnings();
  const once = scripted(desktopRefusal, "started");
  expect(await onHostPort(once.start)).toBe("started");
  expectRestarts(printed, once.ports.slice(0, 1));
  const moved = Number(absent.TESTCONTAINERS_RYUK_PORT);
  seen.add(moved);
  expect(moved !== chosen && inBand(moved), `reaper port ${chosen} → ${moved}`).toBe(true);
  expect(given.TESTCONTAINERS_RYUK_PORT).toBe("41234");
});
