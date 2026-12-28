/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SharedStorage, gate } from "./fake-browser";
import { LEASE_KEY, LOCK_NAME, leaseLock, webLock } from "./refresh-lock";

// The lease (M2 design 7.1) with fake timers: every wait is a timer the test advances, never a sleep.

function tab(storage: SharedStorage, tabId: string) {
  const view = storage.tab(tabId);
  return leaseLock({ storage: view, onStorage: (listener) => view.onStorage(listener), now: () => Date.now(), tabId });
}

/** Runs a task that records when it starts and ends and waits on a gate the test opens. */
function task(log: string[], name: string) {
  const g = gate<string>();
  const run = async () => {
    log.push(`${name} start ${Date.now()}`);
    const value = await g.promise;
    log.push(`${name} end ${Date.now()}`);
    return value;
  };
  return { run, finish: () => g.open(name) };
}

const lease = (storage: SharedStorage) => JSON.parse(storage.data.get(LEASE_KEY) ?? "null") as unknown;

describe("leaseLock", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 0 });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("takes a free lease once it reads it back, and deletes it after the task", async () => {
    const storage = new SharedStorage();
    const log: string[] = [];
    const a = task(log, "a");
    const done = tab(storage, "A").run(a.run);

    await vi.advanceTimersByTimeAsync(99);
    expect(log).toEqual([]);
    expect(LEASE_KEY).toBe("nerve.auth.refresh_lease");
    expect(lease(storage)).toEqual({ owner: "A", expires: 10_000 });
    await vi.advanceTimersByTimeAsync(1);
    expect(log).toEqual(["a start 100"]);

    a.finish();
    await expect(done).resolves.toBe("a");
    expect(storage.data.has(LEASE_KEY)).toBe(false);
  });

  it("makes another tab wait while it holds the lease, and wakes it on the release", async () => {
    const storage = new SharedStorage();
    const log: string[] = [];
    const [a, b] = [task(log, "a"), task(log, "b")];
    const first = tab(storage, "A").run(a.run);
    await vi.advanceTimersByTimeAsync(100);
    const second = tab(storage, "B").run(b.run);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(log).toEqual(["a start 100"]);

    // The release is a storage event for B, which takes the lease at once instead of at its next poll.
    await vi.advanceTimersByTimeAsync(50);
    a.finish();
    await first;
    await vi.advanceTimersByTimeAsync(100);
    expect(log).toEqual(["a start 100", "a end 5150", "b start 5250"]);
    b.finish();
    await second;
  });

  it("finds a released lease by polling when no storage event comes", async () => {
    const storage = new SharedStorage();
    const log: string[] = [];
    const b = task(log, "b");
    // A tab outside the test holds the lease; it expires in 10 s but goes away sooner, silently.
    storage.data.set(LEASE_KEY, JSON.stringify({ owner: "A", expires: 10_000 }));
    const waiting = tab(storage, "B").run(b.run);

    await vi.advanceTimersByTimeAsync(1_250);
    storage.data.delete(LEASE_KEY);
    // The next poll, at 1400 ms, finds it free; B takes it and starts 100 ms later.
    await vi.advanceTimersByTimeAsync(249);
    expect(log).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(log).toEqual(["b start 1500"]);
    b.finish();
    await waiting;
  });

  it("takes over an expired lease", async () => {
    const storage = new SharedStorage();
    const log: string[] = [];
    // A tab took the lease and was frozen: its lease is never released.
    storage.data.set(LEASE_KEY, JSON.stringify({ owner: "A", expires: 10_000 }));
    const b = task(log, "b");
    const waiting = tab(storage, "B").run(b.run);

    await vi.advanceTimersByTimeAsync(10_000 - 1);
    expect(log).toEqual([]);
    await vi.advanceTimersByTimeAsync(200 + 100);
    expect(log).toHaveLength(1);
    expect(lease(storage)).toMatchObject({ owner: "B" });
    b.finish();
    await waiting;
  });

  it("deletes only its own lease", async () => {
    const storage = new SharedStorage();
    const log: string[] = [];
    const [a, b] = [task(log, "a"), task(log, "b")];
    const first = tab(storage, "A").run(a.run);
    await vi.advanceTimersByTimeAsync(100);
    // A holds the lease longer than it lasts; B takes it over.
    const second = tab(storage, "B").run(b.run);
    await vi.advanceTimersByTimeAsync(10_000 + 300);
    expect(lease(storage)).toMatchObject({ owner: "B" });

    a.finish();
    await first;
    expect(lease(storage)).toMatchObject({ owner: "B" });
    b.finish();
    await second;
    expect(storage.data.has(LEASE_KEY)).toBe(false);
  });

  it("waits when another tab wrote its lease over this tab's before the read-back", async () => {
    const storage = new SharedStorage();
    const log: string[] = [];
    const a = task(log, "a");
    const waiting = tab(storage, "A").run(a.run);

    // Another tab saw the lease free at the same moment and wrote its own after A's.
    await vi.advanceTimersByTimeAsync(50);
    storage.write(LEASE_KEY, JSON.stringify({ owner: "B", expires: 50 + 10_000 }));
    await vi.advanceTimersByTimeAsync(3_000);
    expect(log).toEqual([]);
    expect(lease(storage)).toMatchObject({ owner: "B" });

    storage.write(LEASE_KEY, null);
    await vi.advanceTimersByTimeAsync(100);
    expect(log).toEqual(["a start 3150"]);
    a.finish();
    await waiting;
  });

  it("does not hold a lease that expired before the read-back: it takes one again, behind the tab that took it", async () => {
    const storage = new SharedStorage();
    const log: string[] = [];
    const [a, b] = [task(log, "a"), task(log, "b")];
    const first = tab(storage, "A").run(a.run);
    const second = tab(storage, "B").run(b.run);

    // The laptop is closed for a minute between A's write and its read-back.
    await vi.advanceTimersByTimeAsync(50);
    vi.setSystemTime(Date.now() + 60_000);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(log).toEqual([expect.stringMatching(/^b start/)]);

    b.finish();
    await second;
    await vi.advanceTimersByTimeAsync(300);
    expect(log.map((line) => line.replace(/ \d+$/, ""))).toEqual(["b start", "b end", "a start"]);
    a.finish();
    await first;
  });

  it("runs the tasks of one tab one after the other", async () => {
    const storage = new SharedStorage();
    const lock = tab(storage, "A");
    const log: string[] = [];
    const [a, b] = [task(log, "a"), task(log, "b")];
    const first = lock.run(a.run);
    const second = lock.run(b.run);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(log).toEqual(["a start 100"]);
    a.finish();
    await first;
    await vi.advanceTimersByTimeAsync(100);
    expect(log).toEqual(["a start 100", "a end 1000", "b start 1100"]);
    b.finish();
    await second;
  });

  it("releases the lease when the task fails, and passes the failure on", async () => {
    const storage = new SharedStorage();
    const lock = tab(storage, "A");
    const failed = lock.run(async () => {
      throw new Error("refresh failed");
    });
    const caught = expect(failed).rejects.toThrow("refresh failed");
    await vi.advanceTimersByTimeAsync(100);
    await caught;
    expect(storage.data.has(LEASE_KEY)).toBe(false);

    const next = lock.run(async () => "next");
    await vi.advanceTimersByTimeAsync(100);
    await expect(next).resolves.toBe("next");
  });
});

/**
 * A navigator.locks the test grants by hand: the lock is held from the grant until the callback it runs settles, as
 * the browser holds it. `held` tells whether it is held now; `requests` lists each request's arguments but the
 * callback.
 */
function handGrantedLocks() {
  const requests: unknown[][] = [];
  const grant = gate();
  const lock = { held: false };
  const locks = {
    request: (async (...args: unknown[]) => {
      const granted = args.pop() as () => Promise<unknown>;
      requests.push(args);
      await grant.promise;
      lock.held = true;
      try {
        return await granted();
      } finally {
        lock.held = false;
      }
    }) as LockManager["request"],
  };
  return { locks, requests, grant, lock };
}

/** Lets the pending microtasks run, `left` turns of them, and no timer. */
async function microtasks(left = 20): Promise<void> {
  if (left === 0) return;
  await Promise.resolve();
  return microtasks(left - 1);
}

describe("webLock", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs the task under the lock nerve.auth.refresh and passes its result on", async () => {
    const { locks, requests, grant, lock } = handGrantedLocks();
    const body = gate<number>();
    const seen: boolean[] = [];
    const done = webLock(locks).run(async () => {
      seen.push(lock.held);
      const value = await body.promise;
      seen.push(lock.held);
      return value;
    });

    // One exclusive request (no options), and the task waits for the grant.
    expect(requests).toEqual([[LOCK_NAME]]);
    expect(seen).toEqual([]);
    grant.open();
    body.open(42);
    await expect(done).resolves.toBe(42);
    expect(seen).toEqual([true, true]);
    expect(lock.held).toBe(false);
    expect(LOCK_NAME).toBe("nerve.auth.refresh");
  });

  it("holds the lock past the task's settling and its microtasks, and releases it in the next timer task", async () => {
    vi.useFakeTimers();
    const { locks, grant, lock } = handGrantedLocks();
    grant.open();
    const body = gate<string>();
    let settled = false;
    const done = webLock(locks).run(async () => {
      const value = await body.promise;
      settled = true;
      return value;
    });

    body.open("refreshed");
    await microtasks();
    expect(settled).toBe(true);
    expect(lock.held).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(lock.held).toBe(false);
    await expect(done).resolves.toBe("refreshed");
  });

  it("passes the task's failure on, releasing the lock in the next timer task", async () => {
    vi.useFakeTimers();
    const { locks, grant, lock } = handGrantedLocks();
    grant.open();
    const failure = new Error("refresh failed");
    const done = webLock(locks).run(async () => {
      throw failure;
    });
    const caught = expect(done).rejects.toBe(failure);

    await microtasks();
    expect(lock.held).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(lock.held).toBe(false);
    await caught;
  });
});
