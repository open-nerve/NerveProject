/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { reaction } from "mobx";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { Reconciled, ReconciledByKey, type Change } from "@/lib/reconciled";

type Value = { left: number; right: number; mark: string; stale: boolean };
const initial: Value = { left: 1, right: 2, mark: "", stale: false };
const chooseNewer = (old: Value | undefined, answer: Value) => (old && old.left > answer.left ? old : answer);
it("receive initializes and replays its chooser over an outstanding older answer", async () => {
  const held = new ReconciledByKey<Value>();
  const pending = deferred();
  const reading = held.fetch("x", pending.read);
  expect(held.receive("x", { ...initial, left: 9 }, chooseNewer).left).toBe(9);
  expect(held.answeredAt("x")).toBeGreaterThan(0);
  pending.resolve(initial);
  await reading;
  expect(held.get("x")?.left).toBe(9);
  held.receive("x", { ...initial, left: 2 }, chooseNewer);
  expect(held.get("x")?.left).toBe(9);
});
const mergeLeft = (held: Value, answer: Value): Value => ({ ...held, left: answer.left });
const mergeRight = (held: Value, answer: Value): Value => ({ ...held, right: answer.right });

// Only the read's completion is controlled; every reconciliation runs in the real class.
function deferred() {
  let resolve!: (value: Value) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<Value>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { resolve, reject, read: vi.fn((_after?: Value) => promise) };
}

const disposers: (() => void)[] = [];
afterEach(() => disposers.splice(0).forEach((dispose) => dispose()));

function watched() {
  const held = new Reconciled<Value>();
  const history: (Value | undefined)[] = [];
  disposers.push(
    reaction(
      () => held.value,
      (value) => history.push(value),
      { fireImmediately: true }
    )
  );
  return { held, history };
}

describe("Reconciled partial reads", () => {
  // Calling read before a whole value exists would create a partial canonical value.
  it("fetchPartIsInertBeforeFetch", async () => {
    const { held, history } = watched();
    const part = deferred();
    expect(await held.fetchPart("left", part.read, mergeLeft)).toBeUndefined();
    const whole = deferred();
    const fetching = held.fetch(whole.read);
    expect(await held.fetchPart("left", part.read, mergeLeft)).toBeUndefined();
    expect(part.read).not.toHaveBeenCalled();
    expect(history).toEqual([undefined]);
    whole.resolve(initial);
    expect(await fetching).toEqual(initial);
    const reading = held.fetchPart("left", part.read, mergeLeft);
    part.resolve({ ...initial, left: 3 });
    expect(await reading).toEqual({ ...initial, left: 3 });
    expect(whole.read).toHaveBeenCalledTimes(1);
    expect(part.read).toHaveBeenCalledTimes(1);
    expect(history).toEqual([undefined, initial, { ...initial, left: 3 }]);
  });

  // Removing whole-fetch invalidation would let either old part overwrite the newer whole.
  it("wholeFetchSupersedesAllOlderParts", async () => {
    const { held, history } = watched();
    await held.fetch(async () => initial);
    const left = deferred();
    const right = deferred();
    const whole = deferred();
    const readingLeft = held.fetchPart("left", left.read, mergeLeft);
    const readingRight = held.fetchPart("right", right.read, mergeRight);
    const fetching = held.fetch(whole.read);
    const answeredAt = held.answeredAt;
    left.resolve({ ...initial, left: 10 });
    expect(await readingLeft).toBeUndefined();
    expect(held.answeredAt).toBe(answeredAt);
    whole.resolve({ ...initial, left: 20, right: 30 });
    expect(await fetching).toEqual({ ...initial, left: 20, right: 30 });
    const wholeAnsweredAt = held.answeredAt;
    expect(wholeAnsweredAt).toBeGreaterThan(answeredAt);
    right.resolve({ ...initial, right: 11 });
    expect(await readingRight).toBeUndefined();
    expect(held.answeredAt).toBe(wholeAnsweredAt);
    expect(history).toEqual([undefined, initial, { ...initial, left: 20, right: 30 }]);
    for (const read of [left, right, whole]) expect(read.read).toHaveBeenCalledTimes(1);
  });

  // Both arrival orders matter: an obsolete finally must not clear its successor's changes.
  it.each([true, false])("samePartSupersedesOlderAnswer (older first: %s)", async (olderFirst) => {
    const { held, history } = watched();
    await held.fetch(async () => initial);
    const older = deferred();
    const newer = deferred();
    const oldRead = held.fetchPart("left", older.read, mergeLeft);
    const newRead = held.fetchPart("left", newer.read, mergeLeft);
    if (olderFirst) {
      older.resolve({ ...initial, left: 10 });
      expect(await oldRead).toBeUndefined();
    }
    held.confirm((value) => ({ ...value, left: 99 }));
    newer.resolve({ ...initial, left: 20 });
    expect(await newRead).toEqual({ ...initial, left: 99 });
    if (!olderFirst) {
      older.resolve({ ...initial, left: 10 });
      expect(await oldRead).toBeUndefined();
    }
    expect(history).toEqual([undefined, initial, { ...initial, left: 99 }, { ...initial, left: 99 }]);
    expect(older.read).toHaveBeenCalledTimes(1);
    expect(newer.read).toHaveBeenCalledTimes(1);
  });

  // Merging against the value at dispatch loses another part that has already answered.
  it("differentPartsMergeIntoLatestValue", async () => {
    const { held, history } = watched();
    await held.fetch(async () => initial);
    const left = deferred();
    const right = deferred();
    const readingLeft = held.fetchPart("left", left.read, mergeLeft);
    const readingRight = held.fetchPart("right", right.read, mergeRight);
    right.resolve({ ...initial, right: 20 });
    expect(await readingRight).toEqual({ ...initial, right: 20 });
    const firstAnsweredAt = held.answeredAt;
    held.confirm((value) => ({ ...value, left: 99 }));
    left.resolve({ ...initial, left: 10 });
    expect(await readingLeft).toEqual({ ...initial, left: 99, right: 20 });
    expect(held.answeredAt).toBeGreaterThan(firstAnsweredAt);
    expect(history).toEqual([
      undefined,
      initial,
      { ...initial, right: 20 },
      { ...initial, left: 99, right: 20 },
      { ...initial, left: 99, right: 20 },
    ]);
    expect(left.read).toHaveBeenCalledTimes(1);
    expect(right.read).toHaveBeenCalledTimes(1);
  });

  // Passing the merged/replayed value as proof fabricates fields the read never answered.
  it.each(["whole", "part"])("replaysConfirmationsInOrderWithRawAnswer (%s)", async (kind) => {
    const { held, history } = watched();
    await held.fetch(async () => initial);
    const read = deferred();
    const fetching = kind === "whole" ? held.fetch(read.read) : held.fetchPart("left", read.read, mergeLeft);
    const calls: { name: string; value: Value; answered: Value | undefined; arity: number }[] = [];
    const change = (name: string, mark: string): Change<Value> =>
      function (value, answered) {
        calls.push({ name, value, answered, arity: arguments.length });
        return { ...value, mark };
      };
    held.confirm(change("first", "A"));
    held.confirm(change("second", "B"));
    const raw = { ...initial, left: 10, right: 200, mark: "raw" };
    read.resolve(raw);
    const right = kind === "whole" ? 200 : 2;
    expect(await fetching).toEqual({ ...initial, left: 10, right, mark: "B" });
    expect(calls.map(({ name, answered, arity }) => [name, answered, arity])).toEqual([
      ["first", undefined, 1],
      ["second", undefined, 1],
      ["first", raw, 2],
      ["second", raw, 2],
    ]);
    expect(calls[2].answered).toBe(raw);
    expect(calls[3].answered).toBe(raw);
    expect(calls[2].value).toEqual({ ...initial, left: 10, right, mark: kind === "whole" ? "raw" : "B" });
    expect(calls[3].value).toEqual({ ...initial, left: 10, right, mark: "A" });
    expect(history).toEqual([
      undefined,
      initial,
      { ...initial, mark: "A" },
      { ...initial, mark: "B" },
      { ...initial, left: 10, right, mark: "B" },
    ]);
    expect(read.read).toHaveBeenCalledTimes(1);
  });

  // Obsolete rejection and session changes are inert; a live ordinary failure must reach its caller.
  it.each(["whole", "part"])("obsoleteFailureAndSessionChangeDoNotWrite (%s)", async (kind) => {
    const { held, history } = watched();
    await held.fetch(async () => initial);
    const fetch = (read: () => Promise<Value>) =>
      kind === "whole" ? held.fetch(read) : held.fetchPart("left", read, mergeLeft);
    const older = deferred();
    const newer = deferred();
    const oldRead = fetch(older.read);
    const newRead = fetch(newer.read);
    older.reject(new Error("obsolete failure"));
    expect(await oldRead).toBeUndefined();
    held.confirm((value) => ({ ...value, left: 99 }));
    newer.resolve({ ...initial, left: 20 });
    expect(await newRead).toEqual({ ...initial, left: 99 });
    const answeredAt = held.answeredAt;
    const session = deferred();
    const sessionRead = fetch(session.read);
    session.reject(new SessionChangedError());
    expect(await sessionRead).toBeUndefined();
    const failed = deferred();
    const failedRead = fetch(failed.read);
    const error = new Error("current failure");
    const rejection = expect(failedRead).rejects.toBe(error);
    failed.reject(error);
    await rejection;
    expect(held.answeredAt).toBe(answeredAt);
    expect(history).toEqual([undefined, initial, { ...initial, left: 99 }, { ...initial, left: 99 }]);
    for (const read of [older, newer, session, failed]) expect(read.read).toHaveBeenCalledTimes(1);
  });

  // Invalidation preserves held stale data and cannot let an old finally clear a new read's replay.
  it.each(["whole", "part"])("invalidatedReadsCannotClearHeldStaleValue (%s)", async (kind) => {
    const { held, history } = watched();
    await held.fetch(async () => initial);
    const oldWhole = deferred();
    const oldPart = deferred();
    const fetchingWhole = held.fetch(oldWhole.read);
    const fetchingPart = held.fetchPart("left", oldPart.read, mergeLeft);
    held.confirm((value) => ({ ...value, stale: true }));
    const stale = held.value;
    const answeredAt = held.answeredAt;
    held.invalidate();
    expect(held.value).toBe(stale);
    expect(held.answeredAt).toBe(answeredAt);
    const next = deferred();
    const fetchingNext = kind === "whole" ? held.fetch(next.read) : held.fetchPart("left", next.read, mergeLeft);
    oldWhole.resolve({ ...initial, left: 10 });
    expect(await fetchingWhole).toBeUndefined();
    oldPart.resolve({ ...initial, left: 20 });
    expect(await fetchingPart).toBeUndefined();
    expect(held.value).toBe(stale);
    expect(held.answeredAt).toBe(answeredAt);
    held.confirm((value) => ({ ...value, left: 99, stale: true }));
    next.resolve({ ...initial, left: 30 });
    expect(await fetchingNext).toEqual({ ...initial, left: 99, stale: true });
    expect(history).toEqual([
      undefined,
      initial,
      { ...initial, stale: true },
      { ...initial, left: 99, stale: true },
      { ...initial, left: 99, stale: true },
    ]);
    for (const read of [oldWhole, oldPart, next]) expect(read.read).toHaveBeenCalledTimes(1);
  });
});

/** Reads left in two requests, the second sent once the first is in. */
const inTwo = (held: Reconciled<Value>, one: ReturnType<typeof deferred>, two: ReturnType<typeof deferred>) =>
  held.fetchPages(
    "left",
    async (send) => {
      const first = await send(one.read);
      await send(() => two.read(first));
    },
    (value, answer) => ({ ...value, left: value.left + answer.left })
  );

// A part read in several requests is shown once all are in, as if each had been written as it came and what nerve
// confirmed in between made on it.
describe("Reconciled reads of a part in several requests", () => {
  it("shows nothing of it before the last answer, which gets the one before to go on from", async () => {
    const { held, history } = watched();
    await held.fetch(async () => initial);
    const [one, two] = [deferred(), deferred()];
    const reading = inTwo(held, one, two);
    await vi.waitFor(() => expect(one.read).toHaveBeenCalledTimes(1));
    expect(two.read).not.toHaveBeenCalled();
    const first = { ...initial, left: 10 };
    one.resolve(first);
    await vi.waitFor(() => expect(two.read).toHaveBeenCalledExactlyOnceWith(first));
    expect(history).toEqual([undefined, initial]);
    two.resolve({ ...initial, left: 100 });
    expect(await reading).toEqual({ ...initial, left: initial.left + 110 });
    expect(history).toEqual([undefined, initial, { ...initial, left: initial.left + 110 }]);
  });

  it("makes a change on the answers in when it is confirmed, and again on each one still out, by that answer alone", async () => {
    const { held } = watched();
    await held.fetch(async () => initial);
    const [one, two] = [deferred(), deferred()];
    const reading = inTwo(held, one, two);
    const made: [name: string, left: number, answered: number | undefined][] = [];
    const change =
      (name: string): Change<Value> =>
      (value, answer) => {
        made.push([name, value.left, answer?.left]);
        return { ...value, mark: name };
      };
    held.confirm(change("during the first"));
    one.resolve({ ...initial, left: 10 });
    await vi.waitFor(() => expect(two.read).toHaveBeenCalled());
    held.confirm(change("during the second"));
    made.length = 0;
    two.resolve({ ...initial, left: 100 });
    expect(await reading).toMatchObject({ left: initial.left + 110, mark: "during the second" });
    expect(made).toEqual([
      ["during the first", initial.left + 10, 10],
      ["during the second", initial.left + 10, undefined],
      ["during the second", initial.left + 110, 100],
    ]);
  });

  it("tells the read, and nobody else, what its answers make so far of the value as it is by then", async () => {
    const { held, history } = watched();
    await held.fetch(async () => initial);
    const seen: (Value | undefined)[] = [];
    const reading = held.fetchPages(
      "left",
      async (send, soFar) => {
        seen.push(soFar());
        await send(async () => ({ ...initial, left: 10 }));
        held.confirm((value) => ({ ...value, mark: "since" }));
        seen.push(soFar());
        expect(history.at(-1)).toEqual({ ...initial, mark: "since" });
      },
      (value, answer) => ({ ...value, left: value.left + answer.left })
    );
    const last = { ...initial, left: initial.left + 10, mark: "since" };
    expect(await reading).toEqual(last);
    expect(seen).toEqual([initial, last]);
  });

  it("keeps what another part answered, and what the value received, meanwhile", async () => {
    const { held } = watched();
    await held.fetch(async () => initial);
    const [one, two] = [deferred(), deferred()];
    const reading = inTwo(held, one, two);
    one.resolve({ ...initial, left: 10 });
    await vi.waitFor(() => expect(two.read).toHaveBeenCalled());
    await held.fetchPart("right", async () => ({ ...initial, right: 20 }), mergeRight);
    held.receive({ ...initial, mark: "received" }, (value, answer) => ({ ...value!, mark: answer.mark }));
    two.resolve({ ...initial, left: 100 });
    expect(await reading).toEqual({ ...initial, left: initial.left + 110, right: 20, mark: "received" });
  });

  it.each(["a newer read of the part", "an invalidation"])("sends no more once %s has taken over", async (by) => {
    const { held } = watched();
    await held.fetch(async () => initial);
    const [one, two] = [deferred(), deferred()];
    const reading = inTwo(held, one, two);
    if (by === "an invalidation") held.invalidate();
    else await held.fetchPart("left", async () => ({ ...initial, left: 5 }), mergeLeft);
    one.resolve({ ...initial, left: 10 });
    expect(await reading).toBeUndefined();
    expect(two.read).not.toHaveBeenCalled();
    expect(held.value?.left).toBe(by === "an invalidation" ? initial.left : 5);
  });

  it("writes nothing when one of its requests fails, and says why", async () => {
    const { held, history } = watched();
    await held.fetch(async () => initial);
    const [one, two] = [deferred(), deferred()];
    const reading = inTwo(held, one, two);
    one.resolve({ ...initial, left: 10 });
    await vi.waitFor(() => expect(two.read).toHaveBeenCalled());
    const error = new Error("the second page's failure");
    const rejection = expect(reading).rejects.toBe(error);
    two.reject(error);
    await rejection;
    expect(history).toEqual([undefined, initial]);
    held.confirm((value) => ({ ...value, mark: "later" }));
    expect(held.value).toEqual({ ...initial, mark: "later" });
  });
});

// ReconciledByKey.fetchPart delegates to the key's own Reconciled (P4 spec 2.4, R4): each key's whole fetch, parts and
// confirmations are its own, and a key not fetched yet has nothing a part could extend.
describe("ReconciledByKey partial reads", () => {
  /** Keys x and y, each fetched once. */
  async function fetchedKeys() {
    const held = new ReconciledByKey<Value>();
    await held.fetch("x", async () => initial);
    await held.fetch("y", async () => ({ ...initial, mark: "y" }));
    return held;
  }

  it("the newest read of a key's part owns it, whichever answers first", async () => {
    const held = await fetchedKeys();
    const older = deferred();
    const newer = deferred();
    const oldRead = held.fetchPart("x", "left", older.read, mergeLeft);
    const newRead = held.fetchPart("x", "left", newer.read, mergeLeft);
    newer.resolve({ ...initial, left: 20 });
    expect(await newRead).toEqual({ ...initial, left: 20 });
    older.resolve({ ...initial, left: 10 });
    expect(await oldRead).toBeUndefined();
    expect(held.get("x")).toEqual({ ...initial, left: 20 });
    expect(older.read).toHaveBeenCalledTimes(1);
    expect(newer.read).toHaveBeenCalledTimes(1);
  });

  it("a whole fetch of the key supersedes its parts out, which then write nothing", async () => {
    const held = await fetchedKeys();
    const part = deferred();
    const whole = deferred();
    const reading = held.fetchPart("x", "left", part.read, mergeLeft);
    const fetching = held.fetch("x", whole.read);
    whole.resolve({ ...initial, left: 30, right: 30 });
    expect(await fetching).toEqual({ ...initial, left: 30, right: 30 });
    const answeredAt = held.answeredAt("x");
    part.resolve({ ...initial, left: 10 });
    expect(await reading).toBeUndefined();
    expect(held.get("x")).toEqual({ ...initial, left: 30, right: 30 });
    expect(held.answeredAt("x")).toBe(answeredAt);
  });

  it("a change confirmed to the key while its part is out is made again on the part's answer", async () => {
    const held = await fetchedKeys();
    const part = deferred();
    const reading = held.fetchPart("x", "left", part.read, mergeLeft);
    held.confirm("x", (value) => ({ ...value, left: 99 }));
    expect(held.get("x")).toEqual({ ...initial, left: 99 });
    // the part's answer was read before the change: the change holds on it all the same
    part.resolve({ ...initial, left: 10 });
    expect(await reading).toEqual({ ...initial, left: 99 });
    expect(held.get("x")).toEqual({ ...initial, left: 99 });
  });

  it("leaves every other key as it was: its value, its parts, its fetches", async () => {
    const held = await fetchedKeys();
    const y = held.get("y");
    const yAnsweredAt = held.answeredAt("y");
    const xPart = deferred();
    const yPart = deferred();
    const readingX = held.fetchPart("x", "left", xPart.read, mergeLeft);
    const readingY = held.fetchPart("y", "left", yPart.read, mergeLeft);
    // y's whole fetch supersedes y's part alone; x's, of the same name, still writes
    const yWhole = deferred();
    const fetchingY = held.fetch("y", yWhole.read);
    xPart.resolve({ ...initial, left: 10 });
    expect(await readingX).toEqual({ ...initial, left: 10 });
    expect(held.get("y")).toBe(y);
    expect(held.answeredAt("y")).toBe(yAnsweredAt);
    yPart.resolve({ ...initial, left: 99 });
    expect(await readingY).toBeUndefined();
    yWhole.resolve({ ...initial, mark: "y again" });
    expect(await fetchingY).toEqual({ ...initial, mark: "y again" });
    expect(held.get("x")).toEqual({ ...initial, left: 10 });
  });

  it("reads nothing for a key not fetched, nor one whose first fetch is out, and holds nothing for it", async () => {
    const held = await fetchedKeys();
    const part = deferred();
    const reading = held.fetchPart("z", "left", part.read, mergeLeft);
    expect(part.read).not.toHaveBeenCalled();
    expect(await reading).toBeUndefined();
    expect(held.get("z")).toBeUndefined();
    expect(held.answeredAt("z")).toBe(0);
    const whole = deferred();
    const fetching = held.fetch("w", whole.read);
    const early = held.fetchPart("w", "left", part.read, mergeLeft);
    expect(part.read).not.toHaveBeenCalled();
    expect(await early).toBeUndefined();
    whole.resolve({ ...initial, mark: "w" });
    expect(await fetching).toEqual({ ...initial, mark: "w" });
    expect(held.values()).toEqual([initial, { ...initial, mark: "y" }, { ...initial, mark: "w" }]);
  });
});
