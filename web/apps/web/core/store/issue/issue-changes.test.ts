/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What each kind of write of a work item does to the lists that hold it, once nerve confirms it, refuses it, or the
// session or the permission it was sent in is gone.
import { expect, it, vi } from "vitest";
import { toJS } from "mobx";
import { issueDetailOf, issueOf, requestedIssue } from "./fake-issues";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { heldChange } from "@/lib/auth/fake-tab";
import { track, until } from "@/lib/auth/fake-time";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { loadProjects } from "@/store/project/fake-projects";
import {
  tab,
  version,
  accept,
  kinds,
  endpoint,
  operate,
  endpointOf,
  bindingOf,
  load,
  copies,
  assertRows,
  grouped,
} from "./fake-issue-writes";

it.each(kinds)(
  "a %s shows nowhere before nerve confirms it, then everywhere, with nothing more asked",
  async (kind) => {
    const { before, after, lists, unfetched, confirmed } = await copies(kind);
    const snapshots = lists.map((list) => structuredClone(toJS(list.value)));
    const request = await requestedIssue(tab.nerve, () => operate(kind, lists[0]), endpoint(kind));
    const sent = tab.nerve.calls.length;
    expect(lists.map((list) => toJS(list.value))).toEqual(snapshots);
    expect(tab.app.issue.issues.getIssueById("x")).toEqual(kind === "create" ? undefined : before);
    request.call.answer(kind === "delete" ? noContent() : json(kind === "create" ? 201 : 200, after));
    await request.promise;
    for (const [i, list] of lists.entries()) assertRows(list, confirmed(i));
    expect(tab.app.issue.issues.held("x")).toEqual(kind === "delete" ? null : after);
    expect(unfetched.map((list) => list.value)).toEqual([undefined, undefined, undefined]);
    expect(tab.nerve.calls).toHaveLength(sent);
    expect(tab.app.issue.writes.observePendingRead(before), "no write waits for it any more").toBe(false);
  }
);

it.each(kinds.flatMap((kind) => (["refused", "retired"] as const).map((outcome) => ({ kind, outcome }))))(
  "a $kind $outcome changes nothing anywhere, and voids no read of a session that goes on",
  async ({ kind, outcome }) => {
    const { before, after, lists, unfetched } = await copies(kind);
    const snapshots = lists.map((list) => structuredClone(toJS(list.value)));
    const token = tab.app.issue.captureRead();
    const request = await requestedIssue(tab.nerve, () => operate(kind, lists[0]), endpoint(kind));
    const sent = tab.nerve.calls.length;
    if (outcome === "retired") tab.app.issue.retire();
    request.call.answer(
      outcome === "refused" ? problem(403, "forbidden") : kind === "delete" ? noContent() : json(200, after)
    );
    await until(() => request.result.settled, "refused/retired write");
    expect(request.result.error).toBeDefined();
    expect(lists.map((list) => toJS(list.value))).toEqual(snapshots);
    expect(tab.app.issue.issues.held("x")).toEqual(kind === "create" ? undefined : before);
    expect(tab.app.issue.isReadCurrent(token, ["A"], "id-ws")).toBe(outcome === "refused");
    expect(unfetched.map((list) => list.value)).toEqual([undefined, undefined, undefined]);
    expect(tab.nerve.calls).toHaveLength(sent);
  }
);

it.each(kinds)("a confirmed %s is not undone by the lists' reads sent before it and answered after", async (kind) => {
  const { after, lists, unfetched, page, confirmed } = await copies(kind);
  const reads = [];
  for (const list of lists) {
    // oxlint-disable-next-line no-await-in-loop
    reads.push(await requestedIssue(tab.nerve, () => list.fetchFirst(), endpointOf(list)));
  }
  const request = await requestedIssue(tab.nerve, () => operate(kind, lists[0]), endpoint(kind));
  request.call.answer(kind === "delete" ? noContent() : json(200, after));
  await request.promise;
  for (const [i, read] of reads.entries()) read.call.answer(json(200, page(i)));
  await vi.advanceTimersByTimeAsync(10);
  const verifications = tab.nerve.calls.filter((call) => call.method === "GET" && call.path === "/api/v0/issues/x");
  expect(verifications).toHaveLength(["create", "archive", "unarchive"].includes(kind) ? 1 : 0);
  const sent = tab.nerve.calls.length;
  verifications.forEach((call) => call.answer(json(200, after)));
  await Promise.all(reads.map((read) => read.promise));
  for (const [i, list] of lists.entries()) assertRows(list, confirmed(i));
  expect(tab.app.issue.issues.held("x")).toEqual(kind === "delete" ? null : after);
  expect(unfetched.every((list) => list.value === undefined)).toBe(true);
  expect(tab.nerve.calls).toHaveLength(sent);
});

it.each(["own", "third-party"] as const)(
  "ownReadBeforeWriteAnswerKeepsOffWindowBeforeMembership: %s",
  async (readKind) => {
    const before = { ...issueOf("x"), state_id: "A", sort_order: 50, label_ids: ["old"] };
    accept(before);
    const lists = [bindingOf("project", true), bindingOf("profile", true)];
    for (const list of lists) {
      // oxlint-disable-next-line no-await-in-loop
      await load(list, grouped());
    }
    const request = await requestedIssue(
      tab.nerve,
      () =>
        tab.app.issue.writes.updateIssue(
          "x",
          () => ({ state_id: "B", labels: { add: ["new"], remove: ["old"] } }),
          undefined,
          tab.app.issue.scope("ws", "A")
        ),
      ["PATCH", "/api/v0/issues/x"]
    );
    const after = { ...issueDetailOf("x"), state_id: "B", sort_order: 50, label_ids: ["new"], updated_at: version(3) };
    // Same write's read arrives before PATCH; the immutable pending snapshot must still describe A.
    const pendingRead = await requestedIssue(
      tab.nerve,
      () => {
        const root = tab.app.issue;
        const token = root.captureRead();
        return root.api.get("x").then((answer) => root.issues.acceptRead(answer, token));
      },
      ["GET", "/api/v0/issues/x"]
    );
    pendingRead.call.answer(
      json(200, readKind === "own" ? after : { ...after, state_id: "C", updated_at: version(2) })
    );
    await pendingRead.promise;
    const sent = tab.nerve.calls.length;
    request.call.answer(json(200, after));
    await request.promise;
    for (const list of lists) {
      expect(list.value?.total).toBe(9);
      if (readKind === "own") {
        expect([list.group("A")?.total, list.group("B")?.total]).toEqual([4, 5]);
        expect([list.group("A")?.stale, list.group("B")?.stale]).toEqual([false, false]);
      } else expect(list.group("B")?.stale).toBe(true);
      expect(list.group("A")?.rows.map((row) => row.id)).toEqual(["edge-a"]);
      expect(list.group("B")?.rows.map((row) => row.id)).toEqual(["edge-b"]);
    }
    expect(tab.nerve.calls).toHaveLength(sent);
  }
);

it("a write that waits its turn starts from the work item as it is then, and stays under way as the one before it ends", async () => {
  accept({ ...issueOf("x"), state_id: "A", sort_order: 50 });
  const list = bindingOf("project", true);
  await load(list, grouped());
  const first = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.writes.updateIssue("x", () => ({ state_id: "B" }), undefined, tab.app.issue.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  const second = track(
    tab.app.issue.writes.updateIssue("x", () => ({ state_id: "A" }), undefined, tab.app.issue.scope("ws", "A"))
  );
  first.call.answer(json(200, { ...issueDetailOf("x"), state_id: "B", sort_order: 50, updated_at: version(2) }));
  await until(() => tab.nerve.to("/api/v0/issues/x").length === 2, "second queued write");
  expect(tab.app.issue.writes.observePendingRead(tab.app.issue.issues.held("x")!), "the second waits").toBe(true);
  expect([list.group("A")?.total, list.group("B")?.total]).toEqual([4, 5]);
  tab.nerve.calls
    .at(-1)!
    .answer(json(200, { ...issueDetailOf("x"), state_id: "A", sort_order: 50, updated_at: version(3) }));
  await until(() => second.settled, "second confirmation");
  expect(second.error).toBeUndefined();
  expect([list.group("A")?.total, list.group("B")?.total]).toEqual([5, 4]);
  expect(tab.app.issue.writes.observePendingRead(tab.app.issue.issues.held("x")!), "none waits").toBe(false);
});

it.each(kinds)("a confirmed %s from an old permission lifetime cannot update recovered copies", async (kind) => {
  const { before, after, lists, held, page } = await copies(kind);
  const request = await requestedIssue(tab.nerve, () => operate(kind, lists[0]), endpoint(kind));
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  const reads = [];
  for (const list of lists) {
    // oxlint-disable-next-line no-await-in-loop
    reads.push(await requestedIssue(tab.nerve, () => list.fetchFirst(), endpointOf(list)));
  }
  const count = tab.nerve.calls.length;
  request.call.answer(kind === "delete" ? noContent() : json(200, after));
  await until(() => request.result.settled, "old confirmed write");
  for (const [i, read] of reads.entries()) read.call.answer(json(200, page(i)));
  await Promise.all(reads.map((read) => read.promise));
  for (const [i, list] of lists.entries()) assertRows(list, held(i));
  expect(tab.app.issue.issues.held("x")).toEqual(kind === "create" ? undefined : before);
  expect(tab.nerve.calls).toHaveLength(count);
});

it("a change that waits for its list's catalog is not sent once the permission has been lost, though it is back", async () => {
  const { lists } = await copies("update");
  const held = heldChange<void>();
  const prepare = vi.spyOn(lists[0]!, "prepareCatalog").mockImplementation(() => held.sent);
  const request = operate("update", lists[0]);
  const result = track(request);
  await until(() => prepare.mock.calls.length === 1, "held catalog");
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  accept({ ...issueDetailOf("x"), updated_at: "2026-10-31T00:00:00Z" });
  expect(tab.app.issue.issues.getIssueById("x")).toBeDefined();
  const count = tab.nerve.calls.length;
  held.answer();
  await until(() => result.settled || tab.nerve.calls.length > count, "scope checked after catalog");
  expect(tab.nerve.calls).toHaveLength(count);
  await expect(request).rejects.toBeInstanceOf(SessionChangedError);
});
