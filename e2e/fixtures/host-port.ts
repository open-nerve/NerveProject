/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { randomInt } from "node:crypto";
import { createServer } from "node:net";

/**
 * The host ports a test container publishes on. The band lies below the ephemeral ports of macOS (49152–65535),
 * Docker Desktop's VM (55000–65535) and Linux (32768–60999), where outgoing connections hold ports. A port Docker
 * Desktop picked there could be one the Mac held already: the forward then failed without a word and testcontainers
 * waited out its 10 s for the port binding (M6-M8-05). The Go helpers keep the same band
 * (server/internal/platform/postgres/pgtest/hostport.go).
 */
export const hostPortBand = { first: 20000, last: 32767 } as const;

/** Bounds the starts of one container whose host port Docker refuses, and the candidates of one pick. */
const startAttempts = 3;
const pickAttempts = 100;

/**
 * The host ports this process has handed out. Each other process keeps its own (global setup, each S3 child and each
 * worker): they draw at random from the band too, and of two that publish the same port at once Docker refuses one,
 * which starts again on a new port (onHostPort).
 */
const given = new Set<number>();
/** Picks one at a time, so that two picks in flight never hand out the same port. */
let picking: Promise<unknown> = Promise.resolve();

/** A port drawn uniformly at random from the band that this process has not handed out and that binds now. */
export function pickHostPort(): Promise<number> {
  return choosePort(() => randomInt(hostPortBand.first, hostPortBand.last + 1), bindsNow);
}

/**
 * The first of at most pickAttempts candidates that lies in the band, has not been handed out and is bindable,
 * recorded as handed out.
 */
export function choosePort(candidate: () => number, bindable: (port: number) => Promise<boolean>): Promise<number> {
  const turn = picking.then(async () => {
    for (let attempt = 0; attempt < pickAttempts; attempt++) {
      const port = candidate();
      // eslint-disable-next-line no-await-in-loop -- one candidate at a time: the first that binds is the one.
      if (port < hostPortBand.first || port > hostPortBand.last || given.has(port) || !(await bindable(port))) continue;
      given.add(port);
      return port;
    }
    throw new Error(
      `no free host port in [${hostPortBand.first}, ${hostPortBand.last}] among ${pickAttempts} candidates`
    );
  });
  picking = turn.catch(() => undefined);
  return turn;
}

/**
 * Whether port binds now on 127.0.0.1 and on 0.0.0.0. Node has no TCP bind without listen, so this listens and closes
 * at once (with the Mac's firewall on, macOS may ask once whether node may accept incoming connections; it was off
 * where this was written, M8/P1a t8-firewall). libuv listens with SO_REUSEADDR, as Docker Desktop's own listener on the
 * Mac does: a socket that keeps this listen out keeps Docker Desktop's out too. A port held on [::] alone passes, and
 * Docker Desktop, which listens there, refuses it (onHostPort starts again).
 */
export async function bindsNow(port: number): Promise<boolean> {
  for (const host of ["127.0.0.1", "0.0.0.0"]) {
    // eslint-disable-next-line no-await-in-loop -- one address at a time: the second only when the first bound.
    if (!(await listensOnce(port, host))) return false;
  }
  return true;
}

function listensOnce(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(false));
    server.listen({ port, host }, () => server.close(() => resolve(true)));
  });
}

/**
 * The message of Docker refusing to publish a container's port on the host port asked for, because that port is
 * bound already, or of testcontainers' wait for the binding running out; undefined for any other error. A refusal
 * comes from the host (Linux: the bind's errno at the port-publishing step; Docker Desktop: its listen on the Mac,
 * "ports are not available") or from a container another process published on the same port first ("port is
 * already allocated"). The wait runs out after 10 s; a start on a new port costs little against that, and onHostPort
 * prints why it starts again, so that a slow Docker shows. The daemon's cause reaches the client only as message text.
 * An error and the errors it was caused by are read; an AggregateError's members are not (a refusal whose cleanup
 * failed may have left its container, and no start follows it).
 */
function refusal(error: unknown): string | undefined {
  for (let cause = error, depth = 0; cause instanceof Error && depth < 8; cause = cause.cause, depth++) {
    const text = cause.message;
    if (
      text.includes("port is already allocated") ||
      (text.includes("address already in use") &&
        (text.includes("programming external connectivity") || text.includes("ports are not available"))) ||
      (text.startsWith("Timed out after") && text.includes("waiting for container ports to be bound to the host"))
    ) {
      return text;
    }
  }
  return undefined;
}

export function hostPortRefused(error: unknown): boolean {
  return refusal(error) !== undefined;
}

/**
 * Calls start, which creates and starts a container publishing a port on the host port it is given and removes that
 * container when it fails, with a port from pickHostPort until it succeeds or fails otherwise than by
 * hostPortRefused, at most startAttempts times in all, each on a new port, printing why before each new start. Any
 * other error returns at once.
 */
export async function onHostPort<C>(start: (port: number) => Promise<C>): Promise<C> {
  for (let attempt = 1; ; attempt++) {
    // eslint-disable-next-line no-await-in-loop -- each start waits for the one before it to be refused.
    const port = await pickHostPort();
    try {
      // eslint-disable-next-line no-await-in-loop -- as above.
      return await start(port);
    } catch (error) {
      const reason = refusal(error);
      if (reason === undefined) throw error;
      if (attempt === startAttempts) {
        throw new Error(`host port refused on all ${startAttempts} starts`, { cause: error });
      }
      console.warn(
        `host port ${port} refused on start ${attempt} of ${startAttempts}, starting on a new port: ${reason}`
      );
      // eslint-disable-next-line no-await-in-loop -- as above.
      await moveReaperPort();
    }
  }
}

const reaperPortVariable = "TESTCONTAINERS_RYUK_PORT";

/** The environment withReaperPort gave the reaper's port in, and how it picked it. */
let chosenReaperPort: { env: NodeJS.ProcessEnv; pick: () => Promise<number> } | undefined;

/**
 * Gives the testcontainers reaper (Ryuk) a host port from pick in env, unless env names one already. testcontainers
 * 12.1.0 creates the reaper with a run's first container, in whichever process takes its file lock first (global setup
 * or an S3 child, which inherits env), and publishes it on this port (node_modules/testcontainers/build/reaper/reaper.js
 * :31, :77-79); the other processes find it running and use it.
 */
export async function withReaperPort(env: NodeJS.ProcessEnv, pick: () => Promise<number>): Promise<void> {
  if (env[reaperPortVariable]) return;
  env[reaperPortVariable] = String(await pick());
  chosenReaperPort = { env, pick };
}

/**
 * After a refusal, which may have been the reaper's, a reaper port withReaperPort chose moves to a new one: a reaper
 * that failed to start is not kept, and the next start creates it again, reading the variable anew (reaper.js
 * :26-53); one already running keeps its port. A refused reaper leaves no container (Docker removes it, M8/P1a
 * t8-probe-reaper); one bound too late runs on, for the next start to use or to end by itself unconnected.
 */
async function moveReaperPort(): Promise<void> {
  if (chosenReaperPort) chosenReaperPort.env[reaperPortVariable] = String(await chosenReaperPort.pick());
}
