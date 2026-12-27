/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue } from "@nerve/api-client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { runInAction, toJS } from "mobx";
import {
  issueDetailOf,
  issueLinkOf,
  issueOf,
  issuePageOf,
  issueStoreTab,
  requestedIssue,
  wholeView,
} from "./fake-issues";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { heldChange } from "@/lib/auth/fake-tab";
import { track, until } from "@/lib/auth/fake-time";
import { IssueListBinding } from "./helpers/issue-list-binding";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
vi.mock("@/hooks/store/store-context", () => ({ rootStore: {} }));
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});
afterEach(() => {
  tab.app.dispose();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const version = (n: number) => `2026-10-28T00:00:00.00000000${n}Z`;
const accept = (issue: Issue) => tab.app.issue.acceptListIssues([issue], tab.app.issue.captureRead());

it("postWriteEvidenceCannotReusePreWriteAuthoritativeGETWithoutFetchedLists", async () => {
  const root = tab.app.issue;
  accept({ ...issueDetailOf("x"), link_count: 5 });
  const old = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), ["GET", "/api/v0/issues/x"]);
  const link = root.issueDetail.link;
  tab.nerve.respond = (call) => {
    if (call.method === "POST" && call.path === "/api/v0/issues/x/links") call.answer(json(201, issueLinkOf("link")));
  };
  vi.spyOn(root.issueDetail.activity, "fetchActivities").mockResolvedValue([]);
  const write = track(link.createLink("ws", "A", "x", { url: "https://example.test/", title: "link" }));
  await vi.advanceTimersByTimeAsync(10);
  old.call.answer(json(200, { ...issueDetailOf("x"), name: "before the link", link_count: 5 }));
  await vi.advanceTimersByTimeAsync(10);
  const reads = tab.nerve.to("/api/v0/issues/x");
  expect.soft(reads).toHaveLength(2);
  expect.soft(root.issues.getIssueById("x")?.name, "the read sent before the link is not taken").toBe("x");
  if (reads[1]) reads[1].answer(json(200, { ...issueDetailOf("x"), link_count: 6, updated_at: version(2) }));
  await until(() => write.settled, "post-write count");
  expect(write.error).toBeUndefined();
  expect(root.issues.getIssueById("x")?.link_count).toBe(6);
  await old.promise;
});

type Kind = "create" | "update" | "delete" | "archive" | "unarchive" | "drag";
const kinds: Kind[] = ["create", "update", "delete", "archive", "unarchive", "drag"];
const endpoint = (kind: Kind): ["GET" | "POST" | "PATCH" | "DELETE", string] => [
  kind === "delete" ? "DELETE" : kind === "update" || kind === "drag" ? "PATCH" : "POST",
  kind === "create"
    ? "/api/v0/projects/A/issues"
    : `/api/v0/issues/x${kind === "archive" || kind === "unarchive" ? "/" + kind : ""}`,
];
function operate(kind: Kind, source?: IssueListBinding): Promise<unknown> {
  const root = tab.app.issue;
  const scope = root.scope("ws", "A");
  if (kind === "create") return root.writes.createIssue(scope, { name: "x" });
  if (kind === "delete") return root.writes.deleteIssue("x", scope);
  if (kind === "archive") return root.writes.archiveIssue("x", scope);
  if (kind === "unarchive") return root.writes.unarchiveIssue("x", scope);
  return root.writes.updateIssue(
    "x",
    () => ({ name: "changed", sort_order: 500 }),
    kind === "drag" ? { group: "", binding: source } : undefined,
    scope
  );
}
const endpointOf = (binding: IssueListBinding): ["GET", string] => [
  "GET",
  binding.scope.scope !== "project"
    ? "/api/v0/workspaces/ws/members/actor/issues"
    : `/api/v0/projects/${binding.scope.projectID}/issues`,
];
const bindingOf = (kind: "project" | "archived" | "profile", group = false, projectID = "A") =>
  new IssueListBinding(
    tab.app.issue,
    kind === "profile"
      ? {
          scope: "member",
          workspaceSlug: "ws",
          workspaceID: "id-ws",
          userID: "actor",
          query: { relation: "created", order_by: "sort_order", ...(group ? { group_by: "state_id" } : {}) },
        }
      : {
          scope: "project",
          workspaceSlug: "ws",
          workspaceID: "id-ws",
          projectID,
          query: {
            order_by: "sort_order",
            ...(kind === "archived" ? { archived: true } : {}),
            ...(group ? { group_by: "state_id" } : {}),
          },
        }
  );
async function load(binding: IssueListBinding, page: unknown) {
  const read = await requestedIssue(tab.nerve, () => binding.fetchFirst(), endpointOf(binding));
  read.call.answer(json(200, page));
  await read.promise;
}
/** The work item before and after a write of the kind, held but for a creation, and three lists read and three not. */
async function copies(kind: Kind) {
  const before = { ...issueDetailOf("x"), archived_at: kind === "unarchive" ? version(1) : null };
  if (kind !== "create") accept(before);
  const lists = [bindingOf("project"), bindingOf("archived"), bindingOf("profile")];
  /** The work item as the i-th list has it before the write: the second is the archive. */
  const held = (i: number) => (kind !== "create" && (i === 1) === !!before.archived_at ? before : undefined);
  /** The i-th list as nerve gives it before the write. */
  const page = (i: number) => {
    const issue = held(i);
    return issuePageOf(issue ? [issue] : []);
  };
  for (const [i, binding] of lists.entries()) {
    // oxlint-disable-next-line no-await-in-loop
    await load(binding, page(i));
  }
  runInAction(() => {
    tab.app.issue.projectIssues.currentList = lists[0];
    tab.app.issue.archivedIssues.currentList = lists[1];
    tab.app.issue.profileIssues.currentList = lists[2];
  });
  const unfetched = [bindingOf("project"), bindingOf("archived"), bindingOf("profile")];
  const after = {
    ...issueDetailOf("x"),
    name: "changed",
    sort_order: 500,
    updated_at: version(2),
    archived_at: kind === "archive" ? version(2) : null,
  };
  /** The work item as the i-th list is to have it after the write. */
  const confirmed = (i: number) => (kind !== "delete" && (i === 1) === !!after.archived_at ? after : undefined);
  return { before, after, lists, unfetched, held, page, confirmed };
}
function assertRows(binding: IssueListBinding, issue: Issue | undefined) {
  const root = tab.app.issue;
  const facade = [root.projectIssues, root.archivedIssues, root.profileIssues].find(
    (store) => store.currentList === binding
  );
  if (facade) expect(facade.getIssueIds()).toEqual(issue ? [issue.id] : []);
  expect(binding.value?.total).toBe(issue ? 1 : 0);
  expect(binding.group()?.total).toBe(issue ? 1 : 0);
  expect(binding.group()?.rows).toEqual(
    issue ? [{ id: issue.id, key: issue.sort_order, updatedAt: issue.updated_at }] : []
  );
}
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
const grouped = (totals = [5, 4]) => ({
  total: 9,
  groups: [
    {
      key: "A",
      total: totals[0],
      data: [{ ...issueOf("edge-a"), state_id: "A", sort_order: 10 }],
      next_cursor: "a-next",
    },
    {
      key: "B",
      total: totals[1],
      data: [{ ...issueOf("edge-b"), state_id: "B", sort_order: 10 }],
      next_cursor: "b-next",
    },
  ],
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
it("queuedBeforeIsFrozenOnlyWhenSentAndPreviousFinallyCannotClearPending", async () => {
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

it.each(["whole", "part", "get", "verify"] as const)(
  "subtreeDeletionInvalidatesUnknownDescendantReplies: %s",
  async (kind) => {
    const root = tab.app.issue;
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
      tab.project,
      projectOf("B", tab.workspace.id, { id: "B" }),
    ]);
    const parent = issueOf("parent");
    const child = { ...issueOf("child"), parent_id: "parent" };
    const grand = { ...issueOf("grand"), parent_id: "child", archived_at: version(1) };
    const unknown = { ...issueDetailOf("Y"), parent_id: "grand", archived_at: version(1) };
    [parent, child, grand].forEach(accept);
    const lists = [bindingOf("project"), bindingOf("archived"), bindingOf("profile")];
    for (const [i, list] of lists.entries()) {
      // oxlint-disable-next-line no-await-in-loop
      await load(list, issuePageOf(i === 1 ? [grand] : [parent, child], "next"));
    }
    const other = bindingOf("project", false, "B");
    await load(other, issuePageOf([issueOf("other", "B")]));
    const stable = structuredClone(toJS(other.value));
    expect(root.issues.held("Y")).toBeUndefined();
    const pending = [];
    if (kind === "whole" || kind === "part") {
      for (const list of lists) {
        pending.push(
          // oxlint-disable-next-line no-await-in-loop
          await requestedIssue(
            tab.nerve,
            () => (kind === "whole" ? list.fetchFirst() : list.fetchNext()),
            endpointOf(list)
          )
        );
      }
    } else if (kind === "get") {
      pending.push(
        await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("Y"), ["GET", "/api/v0/issues/Y"])
      );
    } else {
      root.verification.require("Y");
      await until(() => tab.nerve.to("/api/v0/issues/Y").length === 1, "unknown verification");
    }
    const deleting = await requestedIssue(tab.nerve, () => root.writes.deleteIssue("parent", root.scope("ws", "A")), [
      "DELETE",
      "/api/v0/issues/parent",
    ]);
    deleting.call.answer(noContent());
    await deleting.promise;
    expect(root.issues.held("parent")).toBeNull();
    for (const id of ["parent", "child", "grand"]) expect(root.issues.getIssueById(id)).toBeUndefined();
    const afterDelete = tab.nerve.calls.length;
    pending.forEach((read) => read.call.answer(json(200, kind === "get" ? unknown : issuePageOf([unknown]))));
    if (kind === "verify") tab.nerve.to("/api/v0/issues/Y")[0]!.answer(json(200, unknown));
    // The next page the user asked for is asked for again, as it was not in.
    const again = kind === "part" ? lists.length : 0;
    await until(() => tab.nerve.calls.length === afterDelete + again, "what is asked for again");
    for (const call of tab.nerve.calls.slice(afterDelete)) {
      expect(call.query.cursor).toBe("next");
      call.answer(json(200, issuePageOf([])));
    }
    await Promise.all(pending.map((read) => read.promise.catch((error: unknown) => error)));
    await vi.advanceTimersByTimeAsync(10);
    expect(root.issues.held("Y")).toBeUndefined();
    for (const list of lists) {
      expect(list.group()?.rows).toEqual([]);
      expect(wholeView(list).due()).toEqual([null]);
    }
    expect(other.value).toEqual(stable);
    expect(tab.nerve.calls).toHaveLength(afterDelete + again);
  }
);
it("twoDeletesInvalidateRefreshBetweenThemButKeepAnotherProjectCurrent", async () => {
  const root = tab.app.issue;
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    tab.project,
    projectOf("B", tab.workspace.id, { id: "B" }),
  ]);
  const a = bindingOf("project");
  const b = bindingOf("project", false, "B");
  await load(a, issuePageOf([issueOf("first"), issueOf("second")]));
  await load(b, issuePageOf([issueOf("other", "B")]));
  const first = await requestedIssue(tab.nerve, () => root.writes.deleteIssue("first", root.scope("ws", "A")), [
    "DELETE",
    "/api/v0/issues/first",
  ]);
  const second = await requestedIssue(tab.nerve, () => root.writes.deleteIssue("second", root.scope("ws", "A")), [
    "DELETE",
    "/api/v0/issues/second",
  ]);
  first.call.answer(noContent());
  await first.promise;
  const middle = await requestedIssue(tab.nerve, () => a.fetchFirst(), endpointOf(a));
  const other = await requestedIssue(tab.nerve, () => b.fetchFirst(), endpointOf(b));
  second.call.answer(noContent());
  await second.promise;
  middle.call.answer(json(200, issuePageOf([{ ...issueOf("Y"), parent_id: "second" }])));
  other.call.answer(json(200, issuePageOf([issueOf("other", "B")])));
  await Promise.all([middle.promise, other.promise]);
  expect(root.issues.held("Y")).toBeUndefined();
  expect([wholeView(a).due(), wholeView(b).due()]).toEqual([[null], []]);
  expect(a.group()?.rows).toEqual([]);
  expect(b.group()?.total).toBe(1);
  await load(a, issuePageOf([]));
  expect(wholeView(a).due()).toEqual([]);
});
async function missingReplay() {
  const root = tab.app.issue;
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    tab.project,
    projectOf("B", tab.workspace.id, { id: "B" }),
  ]);
  const other = bindingOf("project", false, "B");
  await load(other, issuePageOf([issueOf("other", "B")]));

  accept({ ...issueOf("x"), state_id: "A", sort_order: 5 });
  const first = bindingOf("project", true);
  const second = bindingOf("profile", true);
  const archive = bindingOf("archived", true);
  const write = await requestedIssue(
    tab.nerve,
    () => root.writes.updateIssue("x", () => ({ state_id: "B", sort_order: 20 }), undefined, root.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  const page = {
    total: 10,
    groups: [
      { key: "A", total: 4, data: [], next_cursor: null },
      { key: "B", total: 6, data: [{ ...issueOf("edge"), state_id: "B", sort_order: 10 }], next_cursor: "next" },
    ],
  };
  await load(first, page);
  await load(second, page);
  await load(archive, issuePageOf([]));
  const after = { ...issueDetailOf("x"), state_id: "B", sort_order: 20, updated_at: version(2) };
  write.call.answer(json(200, after));
  await write.promise;
  await until(
    () => tab.nerve.to("/api/v0/issues/x").filter((call) => call.method === "GET").length === 1,
    "one replay verification"
  );
  expect(root.issues.getIssueById("x")).toEqual(after);
  return { first, second, archive, other, after, verify: tab.nerve.calls.at(-1)! };
}
it.each([404, 403, 500, "retired"] as const)(
  "a list that counted a move by inference is still to be read again once nerve says %s of the work item",
  async (status) => {
    const { first, second, archive, other, after, verify } = await missingReplay();
    const root = tab.app.issue;
    const token = root.captureRead();
    const archiveValue = structuredClone(toJS(archive.value));
    const otherValue = structuredClone(toJS(other.value));
    const at = tab.nerve.calls.length;
    if (status === "retired") root.retire();
    verify.answer(status === "retired" ? json(200, after) : problem(status, "refused"));
    await vi.advanceTimersByTimeAsync(10);
    expect(root.issues.getIssueById("x")).toBeUndefined();
    expect(root.issues.held("x")).not.toBeNull();
    expect([wholeView(first).due(), wholeView(second).due()], "the whole of both").toEqual([[null], [null]]);
    expect(archive.value).toEqual(archiveValue);
    expect(other.value).toEqual(otherValue);
    expect(tab.nerve.calls).toHaveLength(at);
    // That one work item is not there voids no read of the others.
    if (status !== "retired") expect(root.isReadCurrent(token, ["A"], "id-ws")).toBe(true);
    if (status === 403 || status === 500) {
      expect(first.error).toMatchObject({ status });
      expect(second.error).toMatchObject({ status });
      root.verification.require("x");
      await vi.advanceTimersByTimeAsync(20);
      expect(tab.nerve.calls).toHaveLength(at);
    }
    if (status === 404) {
      await load(first, issuePageOf([]));
      await load(second, issuePageOf([]));
      expect(first.group()?.total).toBe(0);
      expect([wholeView(first).due(), wholeView(second).due()]).toEqual([[], []]);
      expect(root.issues.getIssueById("x")).toBeUndefined();
      expect(root.issues.held("x")).toEqual(after);
      expect(other.value).toEqual(otherValue);
    }
  }
);
it.each(["the work item's own read", "a page with it", "a page without it"] as const)(
  "pages sent before nerve said that a work item is not there do not bring it back, and are asked for again: then %s",
  async (recovery) => {
    const root = tab.app.issue;
    const after = { ...issueDetailOf("x"), updated_at: version(2) };
    const first = bindingOf("project");
    const second = bindingOf("profile");
    await load(first, issuePageOf([after]));
    await load(second, issuePageOf([after]));
    const before = await requestedIssue(tab.nerve, () => first.fetchFirst(), endpointOf(first));
    const verify = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), [
      "GET",
      "/api/v0/issues/x",
    ]);
    const during = await requestedIssue(tab.nerve, () => second.fetchFirst(), endpointOf(second));
    verify.call.answer(problem(404, "not_found"));
    await verify.promise;
    const sent = tab.nerve.calls.length;
    before.call.answer(json(200, issuePageOf([after])));
    during.call.answer(json(200, issuePageOf([after])));
    await until(() => tab.nerve.calls.length === sent + 2, "both pages, once more");
    expect(tab.nerve.calls.slice(sent).map(({ method, path }) => [method, path])).toEqual([
      endpointOf(first),
      endpointOf(second),
    ]);
    expect(root.issues.getIssueById("x")).toBeUndefined();
    expect(root.issues.held("x")).not.toBeNull();
    if (recovery === "the work item's own read") {
      const fresh = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), [
        "GET",
        "/api/v0/issues/x",
      ]);
      fresh.call.answer(json(200, after));
      await fresh.promise;
      expect(root.issues.getIssueById("x")).toEqual(after);
    } else {
      const rows = recovery === "a page with it" ? [after] : [];
      tab.nerve.calls.slice(sent).forEach((call) => call.answer(json(200, issuePageOf(rows))));
      await Promise.all([before.promise, during.promise]);
      expect([first.total, wholeView(first).due()]).toEqual([rows.length, []]);
      // The first's page brought it back while the second's, which might not have it, was out.
      const due = rows.length ? [{ group: "" }] : [];
      expect([second.total, wholeView(second).due()]).toEqual([rows.length, due]);
      expect(root.issues.getIssueById("x")).toEqual(rows[0]);
      expect(tab.nerve.calls).toHaveLength(sent + 2);
    }
    expect(root.issues.held("x")).toEqual(after);
  }
);

it.each([200, 404, 403, 500])("R31 superseded GET %s cannot change a completed newer round", async (status) => {
  const root = tab.app.issue;
  accept({ ...issueDetailOf("x"), link_count: 5 });
  const old = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), ["GET", "/api/v0/issues/x"]);
  const fresh = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x", { afterWrite: true }), [
    "GET",
    "/api/v0/issues/x",
  ]);
  const after = { ...issueDetailOf("x"), link_count: 6, updated_at: version(2) };
  fresh.call.answer(json(200, after));
  await fresh.promise;
  old.call.answer(
    status === 200 ? json(200, { ...after, link_count: 5, updated_at: version(9) }) : problem(status, "old-refusal")
  );
  await old.promise;
  expect(root.issues.getIssueDetailById("x")).toEqual(after);
  expect(root.verification.isUnsettled("x")).toBe(false);
  expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(2);
});
it.each([403, 404, 500])("R31 old success cannot clear newer refusal %s", async (status) => {
  const root = tab.app.issue;
  accept({ ...issueDetailOf("x"), link_count: 5 });
  const old = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), ["GET", "/api/v0/issues/x"]);
  const fresh = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x", { afterWrite: true }), [
    "GET",
    "/api/v0/issues/x",
  ]);
  fresh.call.answer(problem(status, "new-refusal"));
  await until(() => fresh.result.settled, "fresh refusal");
  old.call.answer(json(200, { ...issueDetailOf("x"), link_count: 5, updated_at: version(9) }));
  await old.promise;
  expect(root.issues.getIssueById("x")).toBeUndefined();
  expect(root.issues.held("x")?.updated_at).toBe(issueOf("x").updated_at);
  expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(2);
  expect(fresh.result.error).toEqual(status === 404 ? undefined : expect.objectContaining({ status }));
});
it("ordinary concurrent reads dedupe both pending and not-yet-issued GETs", async () => {
  const root = tab.app.issue;
  accept(issueDetailOf("x"));
  const first = root.issues.refreshAuthoritative("x");
  const second = root.issues.refreshAuthoritative("x");
  await until(() => tab.nerve.to("/api/v0/issues/x").length === 1, "one GET");
  const third = root.issues.refreshAuthoritative("x");
  await vi.advanceTimersByTimeAsync(10);
  expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(1);
  tab.nerve.calls.at(-1)!.answer(json(200, issueDetailOf("x")));
  expect(await Promise.all([first, second, third])).toEqual([
    issueDetailOf("x"),
    issueDetailOf("x"),
    issueDetailOf("x"),
  ]);
});
it("post-write callers before actual dispatch share one future evidence token", async () => {
  const root = tab.app.issue;
  accept(issueDetailOf("x"));
  const first = root.issues.refreshAuthoritative("x", { afterWrite: true });
  const second = root.issues.refreshAuthoritative("x", { afterWrite: true });
  await until(() => tab.nerve.to("/api/v0/issues/x").length === 1, "one future GET");
  tab.nerve.calls.at(-1)!.answer(json(200, issueDetailOf("x")));
  await Promise.all([first, second]);
  expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(1);
});
const resources = [
  "createLink",
  "removeLink",
  "createSubIssues",
  "removeSubIssue",
  "deleteSubIssue",
  "triage",
] as const;
async function resourceOperation(kind: (typeof resources)[number], refuse = false): Promise<() => Promise<unknown>> {
  const root = tab.app.issue;
  const detail = root.issueDetail;
  vi.spyOn(detail.activity, "fetchActivities").mockResolvedValue([]);
  const response = <T>(value: T) => (refuse ? Promise.reject(new Error("resource refused")) : Promise.resolve(value));
  if (kind === "createLink" || kind === "removeLink") {
    if (kind === "removeLink") {
      const read = await requestedIssue(tab.nerve, () => detail.link.fetchLinks("ws", "A", "x"), [
        "GET",
        "/api/v0/issues/x/links",
      ]);
      read.call.answer(json(200, { data: [issueLinkOf("link")] }));
      await read.promise;
    }
    tab.nerve.respond = (call) => {
      if (call.method === "POST" && call.path === "/api/v0/issues/x/links")
        call.answer(refuse ? problem(403, "forbidden") : json(201, issueLinkOf("link")));
      if (call.method === "DELETE" && call.path === "/api/v0/issue-links/link")
        call.answer(refuse ? problem(403, "forbidden") : noContent());
    };
    return () =>
      kind === "createLink"
        ? detail.link.createLink("ws", "A", "x", { url: "https://example.test/", title: "link" })
        : detail.link.removeLink("ws", "A", "x", "link");
  }
  if (kind === "createSubIssues") {
    tab.nerve.respond = (call) => {
      if (call.method === "POST" && call.path === "/api/v0/issues/x/sub-issues")
        call.answer(
          refuse ? problem(403, "forbidden") : json(200, { data: [{ ...issueOf("new-child"), parent_id: "x" }] })
        );
      if (call.method === "GET" && call.path === "/api/v0/projects/A/states") call.answer(json(200, { data: [] }));
    };
    return () => detail.subIssues.createSubIssues("ws", "A", "x", ["new-child"]);
  }
  if (kind === "removeSubIssue" || kind === "deleteSubIssue") {
    accept({ ...issueOf("child"), parent_id: "x" });
    tab.nerve.respond = (call) => {
      if (call.method === "GET" && call.path === "/api/v0/projects/A/states") call.answer(json(200, { data: [] }));
    };
    return () =>
      kind === "removeSubIssue"
        ? detail.subIssues.removeSubIssue("ws", "A", "x", "child")
        : detail.subIssues.deleteSubIssue("ws", "A", "x", "child");
  }
  vi.spyOn(root.intakeApi, "triage").mockImplementation(() =>
    response({ ...issueDetailOf("x"), intake: { status: "accepted", snoozed_till: null, duplicate_to_id: null } })
  );
  return () => root.writes.triageIntake("x", { status: "accepted" }, root.scope("ws", "A"));
}
it.each(resources)("resource %s success takes new evidence after a pre-write GET", async (kind) => {
  const root = tab.app.issue;
  accept({ ...issueDetailOf("x"), link_count: 5, sub_issues_count: 5 });
  const operateResource = await resourceOperation(kind);
  const old = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), ["GET", "/api/v0/issues/x"]);
  const write = track(operateResource());
  await vi.advanceTimersByTimeAsync(10);
  if (kind === "removeSubIssue" || kind === "deleteSubIssue") {
    const call = tab.nerve.to("/api/v0/issues/child")[0]!;
    call.answer(kind === "deleteSubIssue" ? noContent() : json(200, { ...issueDetailOf("child"), parent_id: null }));
    await vi.advanceTimersByTimeAsync(10);
  }
  const reads = tab.nerve.to("/api/v0/issues/x");
  expect(reads).toHaveLength(2);
  old.call.answer(json(200, { ...issueDetailOf("x"), name: "before", link_count: 5, sub_issues_count: 5 }));
  await old.promise;
  expect(root.issues.getIssueById("x")?.name, "the read sent before the write is not taken").toBe("x");
  reads[1]!.answer(json(200, { ...issueDetailOf("x"), link_count: 6, sub_issues_count: 6, updated_at: version(2) }));
  await until(() => write.settled, "resource confirmation");
  expect(write.error).toBeUndefined();
  expect(root.issues.getIssueById("x")).toMatchObject({ link_count: 6, sub_issues_count: 6, updated_at: version(2) });
});
it.each(resources)("resource %s rejection does not start post-write evidence", async (kind) => {
  accept(issueDetailOf("x"));
  const operateResource = await resourceOperation(kind, true);
  const write = track(operateResource());
  await vi.advanceTimersByTimeAsync(10);
  if (kind === "removeSubIssue" || kind === "deleteSubIssue")
    tab.nerve.to("/api/v0/issues/child")[0]!.answer(problem(403, "forbidden"));
  await until(() => write.settled, "resource rejection");
  expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(0);
  expect(tab.app.issue.issues.getIssueById("x")).toEqual(issueDetailOf("x"));
});
it.each(resources)("retirement during %s post-write evidence stops legacy followups", async (kind) => {
  accept(issueDetailOf("x"));
  const operateResource = await resourceOperation(kind);
  const write = track(operateResource());
  await vi.advanceTimersByTimeAsync(10);
  if (kind === "removeSubIssue" || kind === "deleteSubIssue")
    tab.nerve
      .to("/api/v0/issues/child")[0]!
      .answer(kind === "deleteSubIssue" ? noContent() : json(200, issueDetailOf("child")));
  await until(() => tab.nerve.to("/api/v0/issues/x").length === 1, "post-write GET");
  const activity = tab.app.issue.issueDetail.activity.fetchActivities;
  tab.app.issue.retire();
  tab.nerve.calls.at(-1)!.answer(json(200, issueDetailOf("x")));
  await until(() => write.settled, "retired resource");
  expect(activity).not.toHaveBeenCalled();
  expect(write.error).toBeInstanceOf(SessionChangedError);
});

it("ordinary fetchSubIssues parent read shares the pre-existing GET", async () => {
  const root = tab.app.issue;
  accept(issueDetailOf("x"));
  const old = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), ["GET", "/api/v0/issues/x"]);
  tab.nerve.respond = (call) => {
    if (call.method === "GET" && call.path === "/api/v0/issues/x/sub-issues") call.answer(json(200, { data: [] }));
    if (call.method === "GET" && call.path === "/api/v0/projects/A/states") call.answer(json(200, { data: [] }));
  };
  const read = track(root.issueDetail.subIssues.fetchSubIssues("ws", "A", "x"));
  await vi.advanceTimersByTimeAsync(10);
  expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(1);
  old.call.answer(json(200, issueDetailOf("x")));
  await until(() => read.settled, "ordinary subissue read");
  expect(read.error).toBeUndefined();
});
it.each(["whole", "part"] as const)(
  "permission identity isolates all copies and GET/verify from %s and other scope",
  async (kind) => {
    const root = tab.app.issue;
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
      tab.project,
      projectOf("B", tab.workspace.id, { id: "B" }),
    ]);
    const active = { ...issueOf("x"), updated_at: version(2) };
    const archived = { ...issueOf("archived"), archived_at: version(1), updated_at: version(2) };
    const lists = [bindingOf("project"), bindingOf("archived"), bindingOf("profile")];
    for (const [i, list] of lists.entries()) {
      // oxlint-disable-next-line no-await-in-loop
      await load(list, issuePageOf(i === 1 ? [archived] : [active], "next"));
    }
    const other = bindingOf("project", false, "B");
    await load(other, issuePageOf([issueOf("other", "B")]));
    const old = [];
    for (const list of lists) {
      old.push(
        // oxlint-disable-next-line no-await-in-loop
        await requestedIssue(
          tab.nerve,
          () => (kind === "whole" ? list.fetchFirst() : list.fetchNext()),
          endpointOf(list)
        )
      );
    }
    const get = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), [
      "GET",
      "/api/v0/issues/x",
    ]);
    root.verification.require("x"); // Same identity: the real pending GET is shared.
    const otherRead = await requestedIssue(tab.nerve, () => other.fetchFirst(), endpointOf(other));
    tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: null }));
    tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: 15 }));
    expect(lists.every((list) => list.value === undefined)).toBe(true);
    expect(root.issues.getIssueById("x")).toBeUndefined();
    const fresh = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), [
      "GET",
      "/api/v0/issues/x",
    ]);
    const recovered = { ...issueDetailOf("x"), name: "recovered", updated_at: version(1) };
    fresh.call.answer(json(200, recovered));
    await fresh.promise;
    get.call.answer(problem(404, "old-permission"));
    old.forEach((read, i) =>
      read.call.answer(json(200, issuePageOf([{ ...(i === 1 ? archived : active), updated_at: version(9) }])))
    );
    otherRead.call.answer(json(200, issuePageOf([{ ...issueOf("other", "B"), updated_at: version(3) }])));
    await Promise.all([
      get.promise,
      otherRead.promise,
      ...old.map((read) => read.promise.catch((error: unknown) => error)),
    ]);
    expect(root.issues.getIssueById("x")).toEqual(recovered);
    expect(lists.every((list) => list.value === undefined)).toBe(true);
    expect(other.group()?.stale).toBe(false);
    expect(other.group()?.rows[0]?.updatedAt, "of a project whose permissions are as they were").toBe(version(3));
    for (const [i, list] of lists.entries()) {
      // oxlint-disable-next-line no-await-in-loop
      await load(list, issuePageOf(i === 1 ? [archived] : [recovered]));
      expect(list.group()?.stale).toBe(false);
      expect(list.group()?.total).toBe(1);
      expect(list.group()?.rows[0]?.updatedAt).toBe(i === 1 ? version(2) : version(1));
    }
    expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(2);
  }
);
it("permission deletion and per-id freshness floors remain independent", async () => {
  const root = tab.app.issue;
  accept(issueDetailOf("x"));
  const beforePermission = root.captureRead();
  tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: null }));
  tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: 15 }));
  expect(root.isReadCurrent(beforePermission, ["A"], "id-ws")).toBe(false);
  accept(issueDetailOf("x"));
  const beforeMissing = root.captureRead();
  const verify = await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x"), [
    "GET",
    "/api/v0/issues/x",
  ]);
  verify.call.answer(problem(404, "missing"));
  await verify.promise;
  expect(root.isReadCurrent(beforeMissing, ["A"], "id-ws")).toBe(true);
  expect(root.verification.canAccept("x", beforeMissing)).toBe(false);
  expect(root.verification.canAccept("other", beforeMissing)).toBe(true);
  const beforeDelete = root.captureRead();
  expect(root.verification.canAccept("x", beforeDelete)).toBe(true);
  const removal = await requestedIssue(
    tab.nerve,
    () => root.writes.deleteIssue("unknown-parent", root.scope("ws", "A")),
    ["DELETE", "/api/v0/issues/unknown-parent"]
  );
  removal.call.answer(noContent());
  await removal.promise;
  expect(root.isReadCurrent(beforeDelete, ["A"], "id-ws")).toBe(false);
  expect(root.verification.canAccept("x", beforeDelete)).toBe(true);
  expect(root.issues.held("unknown-parent")).toBeNull();
  expect(root.issues.held("x")).not.toBeNull();
});

it("a list that counted a move by inference is read again once, as is the work item, however often it is asked", async () => {
  const { first, verify } = await missingReplay();
  const at = tab.nerve.calls.length;
  const again = track(wholeView(first).refreshStale());
  await until(() => tab.nerve.calls.length === at + 1, "the list, read again");
  const repeated = track(wholeView(first).refreshStale());
  await vi.advanceTimersByTimeAsync(10);
  expect(tab.nerve.calls).toHaveLength(at + 1);
  tab.nerve.calls[at]!.answer(json(200, issuePageOf([])));
  await vi.advanceTimersByTimeAsync(10);
  expect(tab.nerve.calls.filter((call) => call.method === "GET" && call.path === "/api/v0/issues/x")).toHaveLength(1);
  expect(again.settled, "before nerve has said what the work item is").toBe(false);
  verify.answer(problem(403, "forbidden"));
  await until(() => again.settled && repeated.settled, "the refusal");
  expect(again.error).toMatchObject({ status: 403 });
  expect(repeated.error).toBeUndefined(); // It had nothing left to read.
  expect(first.error).toMatchObject({ status: 403 });
  expect([first.total, wholeView(first).due()]).toEqual([0, []]);
});

it.each(
  (["createLink", "removeLink"] as const).flatMap((kind) =>
    (["permission", "superseded", "missing"] as const).map((outcome) => ({ kind, outcome }))
  )
)("legacy $kind $outcome invalid evidence stops activity while retaining write success", async ({ kind, outcome }) => {
  const root = tab.app.issue;
  accept(issueDetailOf("x"));
  const operateResource = await resourceOperation(kind);
  const write = track(operateResource());
  await until(() => tab.nerve.to("/api/v0/issues/x").length === 1, "resource evidence");
  const evidence = tab.nerve.to("/api/v0/issues/x")[0]!;
  if (outcome === "permission")
    tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: null }));
  const replacement =
    outcome === "superseded"
      ? await requestedIssue(tab.nerve, () => root.issues.refreshAuthoritative("x", { afterWrite: true }), [
          "GET",
          "/api/v0/issues/x",
        ])
      : undefined;
  evidence.answer(outcome === "missing" ? problem(404, "missing") : json(200, issueDetailOf("x")));
  await until(() => write.settled, "invalid evidence completes");
  if (replacement) {
    replacement.call.answer(json(200, { ...issueDetailOf("x"), link_count: 6, updated_at: version(2) }));
    await replacement.promise;
  }
  expect(root.active).toBe(true);
  if (outcome === "permission") expect(write.error).toBeInstanceOf(SessionChangedError);
  else expect(write.error).toBeUndefined();
  expect(root.issueDetail.activity.fetchActivities).not.toHaveBeenCalled();
  expect(tab.nerve.to("/api/v0/issues/x")).toHaveLength(outcome === "superseded" ? 2 : 1);
  expect(root.issueDetail.link.getLinksByIssueId("x")).toEqual(
    outcome === "permission" ? undefined : kind === "createLink" ? ["link"] : []
  );
});

it.each([false, true])(
  "R32 link publication retains ordered IDs after repeated success; initially loaded=%s",
  async (loaded) => {
    accept(issueDetailOf("x"));
    const root = tab.app.issue;
    const operateResource = await resourceOperation("createLink");
    if (loaded) {
      const reading = await requestedIssue(tab.nerve, () => root.issueDetail.link.fetchLinks("ws", "A", "x"), [
        "GET",
        "/api/v0/issues/x/links",
      ]);
      reading.call.answer(json(200, { data: [issueLinkOf("old")] }));
      await reading.promise;
    }
    let creates = 0;
    tab.nerve.respond = (call) => {
      if (call.method !== "POST" || call.path !== "/api/v0/issues/x/links") return;
      const id = ["one", "two"][creates++];
      call.answer(id ? json(201, { ...issueLinkOf(id), title: id }) : problem(403, "forbidden"));
    };
    const expected = loaded ? ["old"] : [];
    for (const [i, id] of ["one", "two"].entries()) {
      const write = track(operateResource());
      // oxlint-disable-next-line no-await-in-loop
      await until(() => tab.nerve.to("/api/v0/issues/x").length === i + 1, "native link count read");
      const countRead = tab.nerve.to("/api/v0/issues/x")[i]!;
      countRead.answer(json(200, { ...issueDetailOf("x"), link_count: i + 1, updated_at: version(i + 1) }));
      // oxlint-disable-next-line no-await-in-loop
      await until(() => write.settled, "confirmed native link");
      expected.push(id);
      expect(write.value).toMatchObject({ id, title: id });
      expect(root.issueDetail.link.getLinksByIssueId("x")).toEqual(expected);
      expect(root.issueDetail.link.getLinkById("x", id)).toMatchObject({ id, title: id });
    }
    const at = tab.nerve.calls.length;
    await expect(operateResource()).rejects.toMatchObject({ status: 403 });
    expect(root.issueDetail.link.getLinksByIssueId("x")).toEqual(expected);
    expect(root.issueDetail.link.getLinkById("x", "one")).toBeDefined();
    expect(root.issueDetail.link.getLinkById("x", "two")).toBeDefined();
    expect(tab.nerve.calls).toHaveLength(at + 1);
    expect(creates).toBe(3);
  }
);

it.each([2, 3])("newerWholeBeforeOlderWriteAnswerPreservesLatestEvidence version=%s", async (readVersion) => {
  const root = tab.app.issue;
  const list = bindingOf("project");
  const before = { ...issueDetailOf("x"), sort_order: 10, updated_at: version(1) };
  await load(list, issuePageOf([before]));
  const write = await requestedIssue(
    tab.nerve,
    () => root.writes.updateIssue("x", () => ({ sort_order: 20 }), undefined, root.scope("ws", "A")),
    ["PATCH", "/api/v0/issues/x"]
  );
  const after = { ...before, sort_order: 20, updated_at: version(2) };
  const latest = { ...after, sort_order: readVersion * 10, updated_at: version(readVersion) };
  await load(list, issuePageOf([latest]));
  write.call.answer(json(200, after));
  await write.promise;
  expect(root.issues.getIssueById("x")).toEqual(latest);
  expect(list.value?.total).toBe(1);
  expect(list.group()).toEqual({
    total: 1,
    rows: [{ id: "x", key: latest.sort_order, updatedAt: latest.updated_at }],
    nextCursor: null,
    boundary: { id: "x", key: latest.sort_order },
    cursorBoundary: { id: "x", key: latest.sort_order },
    stale: false,
  });
  expect(root.verification.isUnsettled("x")).toBe(false);
  expect(tab.nerve.calls).toHaveLength(3);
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
it("a core change waiting for its list catalog cannot send after permission ABA", async () => {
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
